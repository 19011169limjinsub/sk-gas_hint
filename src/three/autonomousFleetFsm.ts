import { Internal3DZone, PlacedAsset } from '../store/plantEngine';

export type AutonomousUnitRole = 'Robot' | 'Drone' | 'AMR' | 'UGV';

export type UnitFsmState =
  // Robot states
  | 'DISPATCHING'
  | 'ALIGNING'
  | 'INSPECTING'
  | 'NEXT_TASK'
  // Drone states
  | 'CLIMBING_TO_TARGET'
  | 'ORBIT_SCAN'
  | 'TRANSIT_NEXT'
  | 'DOCK_CHARGE'
  // AMR / UGV states
  | 'TO_DOCK'
  | 'LOADING'
  | 'TO_EQUIPMENT'
  | 'UNLOADING'
  // Emergency & ESD override states
  | 'EMERGENCY_DISPATCH'
  | 'EMERGENCY_INSPECTING'
  | 'EMERGENCY_ORBIT'
  | 'ESD_LANDING'
  | 'ESD_LANDED'
  | 'ESD_STOP'
  | 'ESD_STANDOFF';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface GroundWorkpoint {
  id: string;
  tag: string;
  /** Safe inspection/delivery stand position (offset outside equipment radius) */
  standPos: Vec3Tuple;
  /** Equipment center coordinate the unit faces when inspecting/unloading */
  lookAtPos: Vec3Tuple;
  kind: 'EQUIPMENT' | 'STAGING_DOCK' | 'CHARGING_PAD';
  taskLabel: string;
  cargoLabel: string;
}

export interface AerialWorkpoint {
  id: string;
  tag: string;
  /** Center of orbit directly above equipment (topHeight + ~2.5m) */
  orbitCenter: Vec3Tuple;
  /** Top surface of equipment where thermal/gas scan ring projects */
  surfacePos: Vec3Tuple;
  orbitRadius: number;
  taskLabel: string;
}

export interface FacilityWorkpointSet {
  zone: Internal3DZone;
  groundWorkpoints: GroundWorkpoint[];
  aerialWorkpoints: AerialWorkpoint[];
  stagingDock: GroundWorkpoint;
  chargingPad: GroundWorkpoint;
  droneLandingPad: Vec3Tuple;
}

export interface AutonomousUnitTelemetry {
  unitId: string;
  label: string;
  role: AutonomousUnitRole;
  fsmState: UnitFsmState;
  statusText: string;
  targetEquipmentId: string | null;
  targetEquipmentTag: string;
  progressPct: number;
  completedTasks: number;
  isEmergency: boolean;
  isEsd: boolean;
}

export interface InspectionFeedbackEvent {
  id: string;
  equipmentId: string;
  equipmentTag: string;
  worldPos: Vec3Tuple;
  message: string;
  remainingSec: number;
}

export interface AutonomousUnitRuntime {
  unitId: string;
  label: string;
  role: AutonomousUnitRole;
  zone: Internal3DZone;
  isDynamic: boolean;

  // Spatial kinematics
  pos: Vec3Tuple;
  yaw: number;
  pitch: number;
  roll: number;
  rotorSpeed: number;
  legPhase: number;

  // FSM control
  fsmState: UnitFsmState;
  stateTimer: number;
  stateDuration: number;
  assignedTargetId: string | null;
  assignedTargetTag: string;
  lastCompletedTargetId: string | null;
  waypoints: Vec3Tuple[];
  waypointIndex: number;

  // Visual effect drivers (read directly by rAF mesh updates, zero allocation)
  scanActive: boolean;
  scanSweepAngle: number;
  scanColorMode: 'NORMAL' | 'THERMAL_ALT' | 'EMERGENCY';
  scanTargetPos: Vec3Tuple;
  scanRingPos: Vec3Tuple;
  scanRingVisible: boolean;
  radarPulseSpeed: number;

  // Logistics cargo & beacon drivers (AMR / UGV)
  cargoVisible: boolean;
  cargoDropProgress: number; // 0 = lifted above deck, 1 = seated on deck
  beaconMode: 'OFF' | 'AMBER_BLINK' | 'RED_EMERGENCY';

  // Drone cycle tracking
  scansSinceCharge: number;
  orbitAngle: number;
  flightStartPos: Vec3Tuple;
  flightTargetPos: Vec3Tuple;
  flightProgress: number;
  flightDuration: number;

  // Emergency & telemetry counters
  isEmergency: boolean;
  emergencyTargetId: string | null;
  completedTasks: number;
  statusText: string;
  progressPct: number;
}

export interface PlantEventSignals {
  esdActive: boolean;
  k101Vibration: number;
  faultedEquipmentIds: string[];
  simPaused: boolean;
  simSpeed: number;
}

export const ROBOT_INSPECT_DURATION_SEC = 3.5;
export const DRONE_ORBIT_DURATION_SEC = 4.0;
export const DRONE_CHARGE_DURATION_SEC = 3.0;
export const AMR_LOAD_DURATION_SEC = 1.5;
export const AMR_UNLOAD_DURATION_SEC = 2.0;

export const LANE_PATROL_Z = 6.15;
export const LANE_LOGISTICS_OUT_Z = 7.55;
export const LANE_LOGISTICS_RET_Z = 8.95;
export const MIN_GROUND_SEPARATION = 1.65;
export const MIN_AERIAL_SEPARATION = 1.85;

const CORRIDOR_LEFT_X = -9.1;
const CORRIDOR_RIGHT_X = 9.0;

function dist2D(a: Vec3Tuple, b: Vec3Tuple): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.hypot(dx, dz);
}

function dist3D(a: Vec3Tuple, b: Vec3Tuple): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * Math.min(1, alpha));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function isInsideProcessPlinth(x: number, z: number): boolean {
  return x > -8.55 && x < 8.55 && z > -5.2 && z < 5.65;
}

function clampGroundSafePos(pos: Vec3Tuple): void {
  pos.x = clamp(pos.x, -10.8, 11.4);
  pos.z = clamp(pos.z, -5.8, 9.65);
  if (isInsideProcessPlinth(pos.x, pos.z)) {
    // Push neatly out to the closest perimeter safety aisle
    const dFront = Math.abs(5.78 - pos.z);
    const dRight = Math.abs(8.75 - pos.x);
    const dLeft = Math.abs(-8.75 - pos.x);
    if (dFront <= dRight && dFront <= dLeft) {
      pos.z = 5.82;
    } else if (dRight <= dLeft) {
      pos.x = 8.78;
    } else {
      pos.x = -8.78;
    }
  }
}

/**
 * Computes lane-separated, perimeter-safe waypoints around the concrete process plinth:
 * - Robots travel on the inner patrol corridor (LANE_PATROL_Z = 5.55)
 * - Loaded AMRs/UGVs travel eastbound on the mid logistics lane (LANE_LOGISTICS_OUT_Z = 7.05)
 * - Returning AMRs/UGVs travel westbound on the outer return lane (LANE_LOGISTICS_RET_Z = 8.45)
 */
export function buildCorridorRoute(
  from: Vec3Tuple,
  to: Vec3Tuple,
  laneZ: number = LANE_PATROL_Z
): Vec3Tuple[] {
  const pts: Vec3Tuple[] = [];
  const needsHorizontalLane =
    Math.abs(from.x - to.x) > 1.8 ||
    (from.z < 5.0 && to.z < 5.0 && Math.abs(from.x - to.x) > 2.5);

  if (from.z < 5.0) {
    // Exit side bay cleanly to front road lane first
    const exitX = from.x >= 0 ? Math.max(from.x, CORRIDOR_RIGHT_X) : Math.min(from.x, CORRIDOR_LEFT_X);
    pts.push({ x: exitX, y: 0, z: laneZ });
  }

  if (needsHorizontalLane) {
    if (Math.abs(from.z - laneZ) > 0.35 && from.z >= 5.0) {
      pts.push({ x: from.x, y: 0, z: laneZ });
    }
    const targetLaneX =
      to.z < 5.0
        ? to.x >= 0
          ? Math.max(to.x, CORRIDOR_RIGHT_X)
          : Math.min(to.x, CORRIDOR_LEFT_X)
        : to.x;
    pts.push({ x: targetLaneX, y: 0, z: laneZ });
  } else if (to.z < 5.0) {
    const sideX = to.x >= 0 ? Math.max(to.x, CORRIDOR_RIGHT_X) : Math.min(to.x, CORRIDOR_LEFT_X);
    pts.push({ x: sideX, y: 0, z: laneZ });
  }

  pts.push({ x: to.x, y: 0, z: to.z });
  return pts;
}

/**
 * Advances a ground unit toward a waypoint while applying smooth dynamic sidestep & yield
 * around nearby ground peers so robots glide past each other without colliding.
 */
function advanceGroundWithAvoidance(
  unit: AutonomousUnitRuntime,
  targetWp: Vec3Tuple,
  speed: number,
  dt: number,
  groundUnits: AutonomousUnitRuntime[]
): { arrived: boolean } {
  const dx = targetWp.x - unit.pos.x;
  const dz = targetWp.z - unit.pos.z;
  const d = Math.hypot(dx, dz);
  if (d <= 0.16) {
    unit.pos.x = targetWp.x;
    unit.pos.z = targetWp.z;
    return { arrived: true };
  }

  let dirX = dx / d;
  let dirZ = dz / d;
  let speedScale = 1.0;

  // Dynamic obstacle avoidance against peer ground units
  for (const peer of groundUnits) {
    if (peer.unitId === unit.unitId) continue;
    const ox = unit.pos.x - peer.pos.x;
    const oz = unit.pos.z - peer.pos.z;
    const pd = Math.hypot(ox, oz);
    if (pd < 2.65 && pd > 0.001) {
      // Check if peer lies ahead of our travel vector
      const aheadDot = (-ox / pd) * dirX + (-oz / pd) * dirZ;
      const urgency = (2.65 - pd) / 2.65;
      if (aheadDot > 0.15) {
        // Right-hand perpendicular sidestep + gentle yield slowdown
        const rightX = -dirZ;
        const rightZ = dirX;
        const steerSign = ox * rightX + oz * rightZ >= 0 ? 1 : -1;
        dirX += (ox / pd) * urgency * 1.45 + rightX * steerSign * urgency * 1.15;
        dirZ += (oz / pd) * urgency * 1.45 + rightZ * steerSign * urgency * 1.15;
        // Yield slightly if lower priority and very close
        const peerHigherPriority =
          (peer.isEmergency && !unit.isEmergency) ||
          (peer.role === 'Robot' && unit.role !== 'Robot') ||
          (peer.role === unit.role && peer.unitId < unit.unitId);
        if (peerHigherPriority && pd < 2.05) {
          speedScale = Math.min(speedScale, 0.45);
        }
      } else if (pd < MIN_GROUND_SEPARATION * 1.12) {
        dirX += (ox / pd) * urgency * 1.2;
        dirZ += (oz / pd) * urgency * 1.2;
      }
    }
  }

  const norm = Math.hypot(dirX, dirZ) || 1;
  dirX /= norm;
  dirZ /= norm;

  const step = Math.min(d, dt * speed * speedScale);
  unit.pos.x += dirX * step;
  unit.pos.z += dirZ * step;
  clampGroundSafePos(unit.pos);

  const moveYaw = Math.atan2(-dirZ, dirX);
  unit.yaw = lerpAngle(unit.yaw, moveYaw, Math.min(1, dt * 8.5));
  return { arrived: false };
}

/**
 * Post-step iterative pairwise separation solver guaranteeing ZERO overlap or pass-through
 * between any ground units (Robot/AMR/UGV) and between any aerial Drones.
 */
function resolveFleetSeparation(units: AutonomousUnitRuntime[], esdActive: boolean): void {
  const groundUnits = units.filter((u) => u.role !== 'Drone');
  const drones = units.filter((u) => u.role === 'Drone');

  // 4 relaxation iterations guarantee non-overlapping clearance even in crowded multi-unit fleets
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < groundUnits.length; i++) {
      for (let j = i + 1; j < groundUnits.length; j++) {
        const a = groundUnits[i];
        const b = groundUnits[j];
        let dx = b.pos.x - a.pos.x;
        let dz = b.pos.z - a.pos.z;
        let d = Math.hypot(dx, dz);
        if (d < MIN_GROUND_SEPARATION) {
          if (d < 0.001) {
            // Deterministic tie-break along X/Z corridor
            dx = i % 2 === 0 ? 1 : -1;
            dz = 0.25;
            d = Math.hypot(dx, dz);
          }
          const overlap = (MIN_GROUND_SEPARATION - d) * 0.52;
          const nx = dx / d;
          const nz = dz / d;

          // Anchored units (actively inspecting/unloading) yield less than moving units
          const aBusy =
            a.fsmState === 'INSPECTING' ||
            a.fsmState === 'EMERGENCY_INSPECTING' ||
            a.fsmState === 'LOADING' ||
            a.fsmState === 'UNLOADING';
          const bBusy =
            b.fsmState === 'INSPECTING' ||
            b.fsmState === 'EMERGENCY_INSPECTING' ||
            b.fsmState === 'LOADING' ||
            b.fsmState === 'UNLOADING';

          const aWeight = aBusy && !bBusy ? 0.15 : !aBusy && bBusy ? 0.85 : 0.5;
          const bWeight = 1 - aWeight;

          a.pos.x -= nx * overlap * 2 * aWeight;
          a.pos.z -= nz * overlap * 2 * aWeight;
          b.pos.x += nx * overlap * 2 * bWeight;
          b.pos.z += nz * overlap * 2 * bWeight;

          clampGroundSafePos(a.pos);
          clampGroundSafePos(b.pos);
        }
      }
    }
  }

  // Enforce 3D airspace separation for Drones (staggered side-by-side when ESD-landed too)
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < drones.length; i++) {
      for (let j = i + 1; j < drones.length; j++) {
        const a = drones[i];
        const b = drones[j];
        const minDist = esdActive ? 1.25 : MIN_AERIAL_SEPARATION;
        let dx = b.pos.x - a.pos.x;
        let dy = esdActive ? 0 : b.pos.y - a.pos.y;
        let dz = b.pos.z - a.pos.z;
        let d = Math.hypot(dx, dy, dz);
        if (d < minDist) {
          if (d < 0.001) {
            dx = 1;
            dy = esdActive ? 0 : 0.35;
            dz = 0.2;
            d = Math.hypot(dx, dy, dz);
          }
          const push = (minDist - d) * 0.52;
          a.pos.x -= (dx / d) * push;
          a.pos.z -= (dz / d) * push;
          b.pos.x += (dx / d) * push;
          b.pos.z += (dz / d) * push;
          if (!esdActive) {
            a.pos.y = Math.max(1.2, a.pos.y - (dy / d) * push);
            b.pos.y = Math.max(1.2, b.pos.y + (dy / d) * push);
          }
        }
      }
    }
  }
}

/**
 * Generates real-time ground & aerial workpoints from active facility core equipment
 * plus any dynamically placed Add Palette equipment (Reactor, Compressor, Tank, Pump, etc.).
 */
export function buildFacilityWorkpoints(
  zone: Internal3DZone,
  placedAssets: PlacedAsset[],
  livePositions?: Map<string, Vec3Tuple>
): FacilityWorkpointSet {
  const stagingDock: GroundWorkpoint = {
    id: `${zone}-staging-dock`,
    tag: '자재 적재 구역',
    standPos: { x: -8.65, y: 0, z: LANE_LOGISTICS_OUT_Z },
    lookAtPos: { x: -10.1, y: 0.6, z: LANE_LOGISTICS_OUT_Z },
    kind: 'STAGING_DOCK',
    taskLabel: '자재 적재 구역 상차 대기',
    cargoLabel: '촉매·예비부품 적재',
  };

  const chargingPad: GroundWorkpoint = {
    id: `${zone}-charging-pad`,
    tag: '충전 스테이션',
    standPos: { x: 10.55, y: 0, z: 2.9 },
    lookAtPos: { x: 9.2, y: 0.5, z: 2.9 },
    kind: 'CHARGING_PAD',
    taskLabel: '자동 유도 충전 스테이션',
    cargoLabel: '배터리 충전',
  };

  const droneLandingPad: Vec3Tuple = { x: 10.55, y: 0.36, z: 2.9 };

  const groundWorkpoints: GroundWorkpoint[] = [];
  const aerialWorkpoints: AerialWorkpoint[] = [];

  if (zone === 'pdh') {
    const h101 = livePositions?.get('core-h101') ?? { x: -5.3, y: 0.48, z: 0.35 };
    const r101 = livePositions?.get('core-r101') ?? { x: -1.55, y: 0.48, z: 1.0 };
    const r102 = livePositions?.get('core-r102') ?? { x: 0.75, y: 0.48, z: -1.25 };
    const k101 = livePositions?.get('core-k101') ?? { x: 2.45, y: 0.48, z: 2.35 };
    const c201 = livePositions?.get('core-c201') ?? { x: 5.45, y: 0.48, z: -0.75 };

    groundWorkpoints.push(
      {
        id: 'core-h101',
        tag: 'H-101',
        standPos: { x: h101.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: h101.x, y: 1.8, z: h101.z },
        kind: 'EQUIPMENT',
        taskLabel: '가열로 화염·튜브 스킨 열화상 진단',
        cargoLabel: 'H-101 버너 노즐 파츠',
      },
      {
        id: 'core-r101',
        tag: 'R-101',
        standPos: { x: r101.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: r101.x, y: 2.3, z: r101.z },
        kind: 'EQUIPMENT',
        taskLabel: 'PDH 반응기 플랜지 누설·온도 진단',
        cargoLabel: 'R-101 촉매 드럼',
      },
      {
        id: 'core-r102',
        tag: 'R-102',
        standPos: { x: r102.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: r102.x, y: 2.6, z: r102.z },
        kind: 'EQUIPMENT',
        taskLabel: '재생기 촉매 순환 라인 점검',
        cargoLabel: 'R-102 재생 촉매 팩',
      },
      {
        id: 'core-k101',
        tag: 'K-101',
        standPos: { x: k101.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: k101.x, y: 1.5, z: k101.z },
        kind: 'EQUIPMENT',
        taskLabel: '압축기 진동·열화상 정밀 스캔',
        cargoLabel: 'K-101 베어링 정비 파츠',
      },
      {
        id: 'core-c201',
        tag: 'C-201',
        standPos: { x: Math.min(8.35, c201.x + 2.85), y: 0, z: Math.max(0.8, c201.z + 1.4) },
        lookAtPos: { x: c201.x, y: 2.4, z: c201.z },
        kind: 'EQUIPMENT',
        taskLabel: '분리탑 하부 리보일러 밸브 점검',
        cargoLabel: 'C-201 계장 캘리브레이션 키트',
      }
    );

    aerialWorkpoints.push(
      {
        id: 'core-c201',
        tag: 'C-201',
        orbitCenter: { x: c201.x, y: c201.y + 7.5 + 1.55, z: c201.z },
        surfacePos: { x: c201.x, y: c201.y + 7.85, z: c201.z },
        orbitRadius: 2.05,
        taskLabel: 'C-201 탑정 가스 누출 감시',
      },
      {
        id: 'core-h101',
        tag: 'H-101',
        orbitCenter: { x: h101.x, y: h101.y + 4.2 + 2.4, z: h101.z },
        surfacePos: { x: h101.x, y: h101.y + 4.15, z: h101.z },
        orbitRadius: 2.35,
        taskLabel: 'H-101 연돌 상부 배기가스·적외선 감시',
      },
      {
        id: 'core-r101',
        tag: 'R-101',
        orbitCenter: { x: r101.x, y: r101.y + 5.5 + 2.3, z: r101.z },
        surfacePos: { x: r101.x, y: r101.y + 5.55, z: r101.z },
        orbitRadius: 1.95,
        taskLabel: 'R-101 반응기 상부 노즐 열화상 감시',
      },
      {
        id: 'core-r102',
        tag: 'R-102',
        orbitCenter: { x: r102.x, y: r102.y + 6.0 + 2.3, z: r102.z },
        surfacePos: { x: r102.x, y: r102.y + 6.0, z: r102.z },
        orbitRadius: 1.95,
        taskLabel: 'R-102 재생기 상부 안전밸브 감시',
      },
      {
        id: 'core-k101',
        tag: 'K-101',
        orbitCenter: { x: k101.x, y: k101.y + 2.2 + 2.5, z: k101.z },
        surfacePos: { x: k101.x, y: k101.y + 1.85, z: k101.z },
        orbitRadius: 2.1,
        taskLabel: 'K-101 압축기 상부 가스·열화상 감시',
      }
    );
  } else if (zone === 'ghub') {
    // G-Hub Cryogenic Propane Storage Bay
    const tk01 = livePositions?.get('ghub-tk01') ?? { x: -3.75, y: 0.32, z: -0.55 };
    const tk02 = livePositions?.get('ghub-tk02') ?? { x: 3.75, y: 0.32, z: -0.55 };
    const manifold = livePositions?.get('ghub-manifold') ?? { x: 0, y: 0.32, z: 3.1 };

    groundWorkpoints.push(
      {
        id: 'ghub-tk01',
        tag: 'GH-TK01',
        standPos: { x: tk01.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: tk01.x, y: 2.2, z: tk01.z },
        kind: 'EQUIPMENT',
        taskLabel: 'GH-TK01 초저온 보냉재·누설 스캔',
        cargoLabel: 'GH-TK01 안전밸브 예비 키트',
      },
      {
        id: 'ghub-manifold',
        tag: 'G-HUB 매니폴드',
        standPos: { x: manifold.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: manifold.x, y: 1.0, z: manifold.z },
        kind: 'EQUIPMENT',
        taskLabel: '입출하 매니폴드 플랜지 가스 검지',
        cargoLabel: '매니폴드 가스켓 팩',
      },
      {
        id: 'ghub-tk02',
        tag: 'GH-TK02',
        standPos: { x: tk02.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: tk02.x, y: 2.2, z: tk02.z },
        kind: 'EQUIPMENT',
        taskLabel: 'GH-TK02 액위계·방폭 센서 진단',
        cargoLabel: 'GH-TK02 초저온 센서 모듈',
      }
    );

    aerialWorkpoints.push(
      {
        id: 'ghub-tk01',
        tag: 'GH-TK01',
        orbitCenter: { x: tk01.x, y: tk01.y + 6.9 + 2.4, z: tk01.z },
        surfacePos: { x: tk01.x, y: tk01.y + 6.9, z: tk01.z },
        orbitRadius: 3.2,
        taskLabel: 'GH-TK01 탱크 돔 안전밸브 가스 감시',
      },
      {
        id: 'ghub-tk02',
        tag: 'GH-TK02',
        orbitCenter: { x: tk02.x, y: tk02.y + 6.9 + 2.4, z: tk02.z },
        surfacePos: { x: tk02.x, y: tk02.y + 6.9, z: tk02.z },
        orbitRadius: 3.2,
        taskLabel: 'GH-TK02 탱크 상부 배관 열화상 감시',
      },
      {
        id: 'ghub-manifold',
        tag: 'G-HUB 매니폴드',
        orbitCenter: { x: manifold.x, y: manifold.y + 1.6 + 2.6, z: manifold.z },
        surfacePos: { x: manifold.x, y: manifold.y + 1.2, z: manifold.z },
        orbitRadius: 2.1,
        taskLabel: 'G-HUB 매니폴드 상부 누출 감시',
      }
    );
  } else if (zone === 'ket') {
    // KET Korea Energy Terminal (LNG Cryogenic Storage Tanks + ORV Vaporizer + BOG Compressor)
    const lng01 = livePositions?.get('ket-lng01') ?? { x: -4.4, y: 0.32, z: -0.9 };
    const lng02 = livePositions?.get('ket-lng02') ?? { x: 1.5, y: 0.32, z: -0.9 };
    const orv = livePositions?.get('ket-orv301') ?? { x: -1.8, y: 0.32, z: 3.0 };
    const bog = livePositions?.get('ket-bog301') ?? { x: 5.5, y: 0.32, z: 1.6 };

    groundWorkpoints.push(
      {
        id: 'ket-lng01',
        tag: 'LNG-TK01',
        standPos: { x: lng01.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: lng01.x, y: 2.6, z: lng01.z },
        kind: 'EQUIPMENT',
        taskLabel: 'LNG-TK01 초저온 외벽 결로·누설 스캔',
        cargoLabel: 'LNG 극저온 씰 키트',
      },
      {
        id: 'ket-orv301',
        tag: 'ORV-301',
        standPos: { x: orv.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: orv.x, y: 1.5, z: orv.z },
        kind: 'EQUIPMENT',
        taskLabel: 'ORV 해수 기화기 튜브 성에·유량 진단',
        cargoLabel: 'ORV 기화기 매니폴드 패킹',
      },
      {
        id: 'ket-lng02',
        tag: 'LNG-TK02',
        standPos: { x: lng02.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: lng02.x, y: 2.6, z: lng02.z },
        kind: 'EQUIPMENT',
        taskLabel: 'LNG-TK02 탱크 압력·액위계 정밀 점검',
        cargoLabel: 'LNG 레벨 트랜스미터 모듈',
      },
      {
        id: 'ket-bog301',
        tag: 'BOG-K301',
        standPos: { x: bog.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: bog.x, y: 1.4, z: bog.z },
        kind: 'EQUIPMENT',
        taskLabel: 'BOG 증발가스 압축기 진동·온도 스캔',
        cargoLabel: 'BOG 압축기 베어링 파츠',
      }
    );

    aerialWorkpoints.push(
      {
        id: 'ket-lng01',
        tag: 'LNG-TK01',
        orbitCenter: { x: lng01.x, y: lng01.y + 6.8 + 2.1, z: lng01.z },
        surfacePos: { x: lng01.x, y: lng01.y + 6.7, z: lng01.z },
        orbitRadius: 2.9,
        taskLabel: 'LNG-TK01 돔 상부 릴리프 밸브 감시',
      },
      {
        id: 'ket-lng02',
        tag: 'LNG-TK02',
        orbitCenter: { x: lng02.x, y: lng02.y + 6.8 + 2.1, z: lng02.z },
        surfacePos: { x: lng02.x, y: lng02.y + 6.7, z: lng02.z },
        orbitRadius: 2.9,
        taskLabel: 'LNG-TK02 상부 BOG 헤더 적외선 감시',
      },
      {
        id: 'ket-bog301',
        tag: 'BOG-K301',
        orbitCenter: { x: bog.x, y: bog.y + 2.4 + 2.2, z: bog.z },
        surfacePos: { x: bog.x, y: bog.y + 2.2, z: bog.z },
        orbitRadius: 2.0,
        taskLabel: 'BOG-K301 압축기 상부 메탄 누출 감시',
      }
    );
  } else {
    // GPS Ulsan Combined-Cycle Power Plant (GT-401 Gas Turbine + HRSG-401 Twin Stack + ST-401 + CT-401)
    const gt = livePositions?.get('gps-gt401') ?? { x: -4.8, y: 0.32, z: 0.8 };
    const hrsg = livePositions?.get('gps-hrsg401') ?? { x: -0.6, y: 0.32, z: -0.7 };
    const st = livePositions?.get('gps-st401') ?? { x: 2.6, y: 0.32, z: 2.1 };
    const ct = livePositions?.get('gps-ct401') ?? { x: 5.7, y: 0.32, z: -0.9 };

    groundWorkpoints.push(
      {
        id: 'gps-gt401',
        tag: 'GT-401',
        standPos: { x: gt.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: gt.x, y: 1.8, z: gt.z },
        kind: 'EQUIPMENT',
        taskLabel: 'GT-401 가스터빈 연소실 열화상·소음 진단',
        cargoLabel: 'GT-401 연료 노즐 예비 키트',
      },
      {
        id: 'gps-hrsg401',
        tag: 'HRSG-401',
        standPos: { x: hrsg.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: hrsg.x, y: 2.5, z: hrsg.z },
        kind: 'EQUIPMENT',
        taskLabel: 'HRSG 배열회수보일러 스팀 드럼 점검',
        cargoLabel: 'HRSG 고압 밸브 씰 팩',
      },
      {
        id: 'gps-st401',
        tag: 'ST-401',
        standPos: { x: st.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: st.x, y: 1.5, z: st.z },
        kind: 'EQUIPMENT',
        taskLabel: 'ST-401 증기터빈 발전기 축진동 스캔',
        cargoLabel: 'ST-401 윤활유 필터 카트리지',
      },
      {
        id: 'gps-ct401',
        tag: 'CT-401',
        standPos: { x: ct.x, y: 0, z: LANE_PATROL_Z },
        lookAtPos: { x: ct.x, y: 2.1, z: ct.z },
        kind: 'EQUIPMENT',
        taskLabel: 'CT-401 냉각탑 팬·순환수 펌프 점검',
        cargoLabel: '냉각탑 진동 센서 모듈',
      }
    );

    aerialWorkpoints.push(
      {
        id: 'gps-hrsg401',
        tag: 'HRSG-401',
        orbitCenter: { x: hrsg.x, y: hrsg.y + 7.6 + 1.8, z: hrsg.z },
        surfacePos: { x: hrsg.x, y: hrsg.y + 7.5, z: hrsg.z },
        orbitRadius: 2.3,
        taskLabel: 'HRSG-401 쌍둥이 연돌 배기가스(NOx/CO2) 감시',
      },
      {
        id: 'gps-gt401',
        tag: 'GT-401',
        orbitCenter: { x: gt.x, y: gt.y + 3.4 + 2.2, z: gt.z },
        surfacePos: { x: gt.x, y: gt.y + 3.2, z: gt.z },
        orbitRadius: 2.2,
        taskLabel: 'GT-401 흡기 필터·케이싱 상부 열화상 감시',
      },
      {
        id: 'gps-ct401',
        tag: 'CT-401',
        orbitCenter: { x: ct.x, y: ct.y + 3.6 + 2.2, z: ct.z },
        surfacePos: { x: ct.x, y: ct.y + 3.4, z: ct.z },
        orbitRadius: 2.2,
        taskLabel: 'CT-401 냉각탑 백연·팬 온도 감시',
      }
    );
  }

  // Append workpoints for dynamically placed Process Equipment from Add Palette
  const dynamicProcessAssets = placedAssets.filter(
    (a) =>
      a.isDynamic &&
      (a.paletteKind === 'Reactor' ||
        a.paletteKind === 'Compressor' ||
        a.paletteKind === 'Tank' ||
        a.paletteKind === 'Pump' ||
        a.paletteKind === 'SafetyPLC')
  );

  for (const asset of dynamicProcessAssets) {
    const pos = livePositions?.get(asset.id) ?? {
      x: asset.position[0],
      y: asset.position[1],
      z: asset.position[2],
    };
    const isOnPlinth = pos.x >= -8.1 && pos.x <= 8.1 && pos.z >= -4.8 && pos.z <= 5.2;
    const standZ = isOnPlinth ? 5.95 : clamp(pos.z + 2.1, -6.0, 7.6);
    const standX = clamp(pos.x, -9.2, 8.6);
    const heightMap: Record<string, number> = {
      Reactor: 3.1,
      Compressor: 1.6,
      Tank: 2.4,
      Pump: 1.4,
      SafetyPLC: 2.0,
    };
    const eqHeight = heightMap[asset.paletteKind ?? 'Tank'] ?? 2.2;

    groundWorkpoints.push({
      id: asset.id,
      tag: asset.label,
      standPos: { x: standX, y: 0, z: standZ },
      lookAtPos: { x: pos.x, y: pos.y + eqHeight * 0.5, z: pos.z },
      kind: 'EQUIPMENT',
      taskLabel: `${asset.label} 추가 설비 정밀 진단`,
      cargoLabel: `${asset.label} 예비 모듈`,
    });

    aerialWorkpoints.push({
      id: asset.id,
      tag: asset.label,
      orbitCenter: { x: pos.x, y: pos.y + eqHeight + 2.5, z: pos.z },
      surfacePos: { x: pos.x, y: pos.y + eqHeight, z: pos.z },
      orbitRadius: 1.85,
      taskLabel: `${asset.label} 상부 가스·열화상 감시`,
    });
  }

  // Add Staging Dock & Charging Pad to groundWorkpoints list as infrastructure points
  groundWorkpoints.push(stagingDock, chargingPad);

  return {
    zone,
    groundWorkpoints,
    aerialWorkpoints,
    stagingDock,
    chargingPad,
    droneLandingPad,
  };
}

/**
 * Picks an equipment workpoint while distributing targets among units of the same role
 * so multiple robots / drones / AMRs collaborate across distinct equipment simultaneously.
 */
function pickDistributedTarget<T extends { id: string }>(
  candidates: T[],
  sameRoleUnits: AutonomousUnitRuntime[],
  selfId: string,
  lastTargetId: string | null
): T | null {
  if (candidates.length === 0) return null;
  const takenIds = new Set<string>();
  for (const u of sameRoleUnits) {
    if (u.unitId !== selfId && u.assignedTargetId) {
      takenIds.add(u.assignedTargetId);
    }
  }

  // 1st choice: neither taken by peer nor the unit's own immediately previous target
  const freshAvailable = candidates.filter((c) => !takenIds.has(c.id) && c.id !== lastTargetId);
  if (freshAvailable.length > 0) {
    // Rotate deterministically using unit index hash + completed count
    const selfUnit = sameRoleUnits.find((u) => u.unitId === selfId);
    const idx = ((selfUnit?.completedTasks ?? 0) + sameRoleUnits.indexOf(selfUnit!)) % freshAvailable.length;
    return freshAvailable[Math.abs(idx) % freshAvailable.length];
  }

  // 2nd choice: not taken by peer
  const peerFree = candidates.filter((c) => !takenIds.has(c.id));
  if (peerFree.length > 0) return peerFree[0];

  // 3rd choice: different from last target
  const diffFromLast = candidates.filter((c) => c.id !== lastTargetId);
  if (diffFromLast.length > 0) return diffFromLast[0];

  return candidates[0];
}

export function createAutonomousUnitRuntime(params: {
  unitId: string;
  label: string;
  role: AutonomousUnitRole;
  zone: Internal3DZone;
  isDynamic: boolean;
  startPos: Vec3Tuple;
}): AutonomousUnitRuntime {
  const initialState: UnitFsmState =
    params.role === 'Robot'
      ? 'NEXT_TASK'
      : params.role === 'Drone'
      ? 'TRANSIT_NEXT'
      : 'TO_DOCK';

  return {
    unitId: params.unitId,
    label: params.label,
    role: params.role,
    zone: params.zone,
    isDynamic: params.isDynamic,
    pos: { ...params.startPos },
    yaw: 0,
    pitch: 0,
    roll: 0,
    rotorSpeed: params.role === 'Drone' ? 28 : 0,
    legPhase: 0,
    fsmState: initialState,
    stateTimer: 0,
    stateDuration: 1,
    assignedTargetId: null,
    assignedTargetTag: '대기 중',
    lastCompletedTargetId: null,
    waypoints: [],
    waypointIndex: 0,
    scanActive: false,
    scanSweepAngle: 0,
    scanColorMode: 'NORMAL',
    scanTargetPos: { x: 0, y: 1.5, z: 0 },
    scanRingPos: { x: 0, y: 0.1, z: 0 },
    scanRingVisible: false,
    radarPulseSpeed: 3.0,
    cargoVisible: false,
    cargoDropProgress: 1,
    beaconMode: 'OFF',
    scansSinceCharge: 0,
    orbitAngle: 0,
    flightStartPos: { ...params.startPos },
    flightTargetPos: { ...params.startPos },
    flightProgress: 0,
    flightDuration: 2.5,
    isEmergency: false,
    emergencyTargetId: null,
    completedTasks: 0,
    statusText: '작업 배정 대기 중',
    progressPct: 0,
  };
}

/**
 * Pure per-frame step for the entire autonomous fleet in the active facility.
 * Handles:
 *  - Distributed task assignment across multiple Robot / Drone / AMR / UGV units
 *  - Priority emergency dispatch of the nearest Robot + nearest Drone to faulted equipment
 *  - ESD emergency interlock (Drone safe landing, AMR/UGV immediate stop, Robot standoff scan)
 *  - Inspection/delivery completion feedback toast events
 */
export function stepAutonomousFleetFsm(
  units: AutonomousUnitRuntime[],
  workpoints: FacilityWorkpointSet,
  signals: PlantEventSignals,
  dtRaw: number,
  elapsed: number,
  activeFeedbacks: InspectionFeedbackEvent[]
): InspectionFeedbackEvent[] {
  const speedMult = signals.simPaused ? 0 : Math.max(0.5, signals.simSpeed);
  const dt = Math.min(dtRaw, 0.1) * speedMult;

  // Decay existing feedback events (1.5s lifetime)
  const nextFeedbacks: InspectionFeedbackEvent[] = [];
  for (const fb of activeFeedbacks) {
    const rem = fb.remainingSec - Math.min(dtRaw, 0.1);
    if (rem > 0) {
      nextFeedbacks.push({ ...fb, remainingSec: rem });
    }
  }

  const equipmentGroundWps = workpoints.groundWorkpoints.filter((w) => w.kind === 'EQUIPMENT');
  const aerialWps = workpoints.aerialWorkpoints;

  // Determine active faulted equipment IDs that exist in this facility
  const activeFaultIds = new Set<string>(signals.faultedEquipmentIds);
  if (workpoints.zone === 'pdh' && signals.k101Vibration > 4.5) {
    activeFaultIds.add('core-k101');
  }
  const facilityFaultGroundWp = equipmentGroundWps.find((w) => activeFaultIds.has(w.id)) ?? null;
  const facilityFaultAerialWp = aerialWps.find((w) => activeFaultIds.has(w.id)) ?? null;

  // Choose closest 1 Robot and closest 1 Drone for priority emergency dispatch when a fault is active
  let emergencyRobotId: string | null = null;
  let emergencyDroneId: string | null = null;

  if (!signals.esdActive && facilityFaultGroundWp) {
    const robots = units.filter((u) => u.role === 'Robot');
    let bestDist = Infinity;
    for (const r of robots) {
      const d = dist2D(r.pos, facilityFaultGroundWp.standPos);
      if (d < bestDist) {
        bestDist = d;
        emergencyRobotId = r.unitId;
      }
    }
  }

  if (!signals.esdActive && facilityFaultAerialWp) {
    const drones = units.filter((u) => u.role === 'Drone');
    let bestDist = Infinity;
    for (const dr of drones) {
      const d = dist3D(dr.pos, facilityFaultAerialWp.orbitCenter);
      if (d < bestDist) {
        bestDist = d;
        emergencyDroneId = dr.unitId;
      }
    }
  }

  const pushFeedback = (equipmentId: string, equipmentTag: string, worldPos: Vec3Tuple, message: string) => {
    const existingIdx = nextFeedbacks.findIndex((f) => f.equipmentId === equipmentId);
    const entry: InspectionFeedbackEvent = {
      id: `fb-${equipmentId}-${Math.round(elapsed * 10)}`,
      equipmentId,
      equipmentTag,
      worldPos: { x: worldPos.x, y: worldPos.y + 1.1, z: worldPos.z },
      message,
      remainingSec: 1.5,
    };
    if (existingIdx >= 0) nextFeedbacks[existingIdx] = entry;
    else nextFeedbacks.push(entry);
  };

  for (const unit of units) {
    // ------------------------------------------------------------------
    // A. ESD EMERGENCY INTERLOCK OVERRIDE (Highest Priority)
    // ------------------------------------------------------------------
    if (signals.esdActive) {
      unit.isEmergency = true;
      if (unit.role === 'Drone') {
        const pad = workpoints.droneLandingPad;
        const d = dist3D(unit.pos, pad);
        if (d > 0.14) {
          unit.fsmState = 'ESD_LANDING';
          const step = Math.min(d, Math.max(dt, 0.016) * 4.2);
          unit.pos.x += ((pad.x - unit.pos.x) / d) * step;
          unit.pos.y += ((pad.y - unit.pos.y) / d) * step;
          unit.pos.z += ((pad.z - unit.pos.z) / d) * step;
          unit.pitch = lerpAngle(unit.pitch, 0, Math.min(1, dt * 6));
          unit.roll = lerpAngle(unit.roll, 0, Math.min(1, dt * 6));
          unit.rotorSpeed = Math.max(8, unit.rotorSpeed - dt * 10);
          unit.scanActive = false;
          unit.scanRingVisible = false;
          unit.assignedTargetTag = '안전 착륙 구역';
          unit.statusText = 'ESD 발령 — 안전 착륙 구역 비상 하강 중';
          unit.progressPct = Math.round(clamp((1 - d / 10) * 100, 10, 95));
        } else {
          unit.fsmState = 'ESD_LANDED';
          unit.pos.x = pad.x;
          unit.pos.y = pad.y;
          unit.pos.z = pad.z;
          unit.pitch = 0;
          unit.roll = 0;
          unit.rotorSpeed = Math.max(0, unit.rotorSpeed - dt * 22);
          unit.scanActive = false;
          unit.scanRingVisible = false;
          unit.assignedTargetTag = '안전 착륙 구역';
          unit.statusText = 'ESD 안전 착륙 완료 — 프로펠러 정지';
          unit.progressPct = 100;
        }
      } else if (unit.role === 'AMR' || unit.role === 'UGV') {
        unit.fsmState = 'ESD_STOP';
        unit.beaconMode = 'RED_EMERGENCY';
        unit.scanActive = false;
        unit.radarPulseSpeed = 1.2;
        unit.assignedTargetTag = '현재 위치 정지';
        unit.statusText = 'ESD 비상 정지 — 적색 정지등 점등';
        unit.progressPct = 0;
      } else {
        // Explosion-proof Robot maintains red emergency standoff surveillance scan
        unit.fsmState = 'ESD_STANDOFF';
        const watchWp = equipmentGroundWps[0] ?? workpoints.stagingDock;
        const safeStandZ = Math.max(6.75, watchWp.standPos.z + 0.85);
        const safeTarget = { x: unit.pos.x, y: 0, z: safeStandZ };
        const d = dist2D(unit.pos, safeTarget);
        if (d > 0.15 && dt > 0) {
          const step = Math.min(d, dt * 2.2);
          unit.pos.z += ((safeTarget.z - unit.pos.z) / d) * step;
          unit.legPhase += dt * 7.5;
        }
        const desiredYaw = Math.atan2(
          watchWp.lookAtPos.z - unit.pos.z,
          watchWp.lookAtPos.x - unit.pos.x
        );
        // Three.js +X forward orientation uses atan2(-dz, dx)
        const threeYaw = Math.atan2(
          -(watchWp.lookAtPos.z - unit.pos.z),
          watchWp.lookAtPos.x - unit.pos.x
        );
        void desiredYaw;
        unit.yaw = lerpAngle(unit.yaw, threeYaw, Math.min(1, Math.max(dt, 0.016) * 5));
        unit.scanActive = true;
        unit.scanColorMode = 'EMERGENCY';
        unit.scanSweepAngle = Math.sin(elapsed * 4.2) * 0.28;
        unit.scanTargetPos = { ...watchWp.lookAtPos };
        unit.radarPulseSpeed = 7.5;
        unit.assignedTargetId = watchWp.id;
        unit.assignedTargetTag = watchWp.tag;
        unit.statusText = `ESD 안전 이격 비상 감시 스캔 중 (${watchWp.tag})`;
        unit.progressPct = 100;
      }
      continue;
    }

    // Recover gracefully if previously locked in ESD state
    if (
      unit.fsmState === 'ESD_LANDING' ||
      unit.fsmState === 'ESD_LANDED' ||
      unit.fsmState === 'ESD_STOP' ||
      unit.fsmState === 'ESD_STANDOFF'
    ) {
      unit.isEmergency = false;
      unit.emergencyTargetId = null;
      unit.scanActive = false;
      unit.scanRingVisible = false;
      unit.beaconMode = 'OFF';
      unit.fsmState =
        unit.role === 'Robot'
          ? 'NEXT_TASK'
          : unit.role === 'Drone'
          ? 'TRANSIT_NEXT'
          : 'TO_DOCK';
      unit.waypoints = [];
    }

    // If simulation is paused, hold kinematics but keep UI telemetry readable
    if (dt <= 0) continue;

    // ------------------------------------------------------------------
    // B. ROBOT FSM (Explosion-proof Quadruped Patrol & Inspection)
    // ------------------------------------------------------------------
    if (unit.role === 'Robot') {
      const shouldEmergency = unit.unitId === emergencyRobotId && facilityFaultGroundWp !== null;

      if (shouldEmergency && facilityFaultGroundWp) {
        if (!unit.isEmergency || unit.emergencyTargetId !== facilityFaultGroundWp.id) {
          unit.isEmergency = true;
          unit.emergencyTargetId = facilityFaultGroundWp.id;
          unit.assignedTargetId = facilityFaultGroundWp.id;
          unit.assignedTargetTag = facilityFaultGroundWp.tag;
          unit.fsmState = 'EMERGENCY_DISPATCH';
          unit.waypoints = buildCorridorRoute(unit.pos, facilityFaultGroundWp.standPos);
          unit.waypointIndex = 0;
          unit.scanActive = false;
        }
      } else if (unit.isEmergency) {
        // Fault resolved -> return smoothly to standard patrol
        unit.isEmergency = false;
        unit.emergencyTargetId = null;
        unit.scanActive = false;
        unit.scanColorMode = 'NORMAL';
        unit.fsmState = 'NEXT_TASK';
        unit.waypoints = [];
      }

      const robots = units.filter((u) => u.role === 'Robot');
      const groundUnits = units.filter((u) => u.role !== 'Drone');

      if (unit.fsmState === 'NEXT_TASK') {
        const nextWp = pickDistributedTarget(
          equipmentGroundWps,
          robots,
          unit.unitId,
          unit.lastCompletedTargetId
        );
        if (nextWp) {
          unit.assignedTargetId = nextWp.id;
          unit.assignedTargetTag = nextWp.tag;
          // Dedicated inner patrol lane (LANE_PATROL_Z) for inspection Robots
          unit.waypoints = buildCorridorRoute(unit.pos, nextWp.standPos, LANE_PATROL_Z);
          unit.waypointIndex = 0;
          unit.fsmState = 'DISPATCHING';
          unit.scanActive = false;
          unit.radarPulseSpeed = 3.2;
          unit.progressPct = 0;
          unit.statusText = `${nextWp.tag} 순찰 점검 지점으로 이동 중`;
        }
      } else if (unit.fsmState === 'DISPATCHING' || unit.fsmState === 'EMERGENCY_DISPATCH') {
        const targetWp =
          (unit.isEmergency ? facilityFaultGroundWp : null) ??
          equipmentGroundWps.find((w) => w.id === unit.assignedTargetId) ??
          equipmentGroundWps[0];
        if (!targetWp) {
          unit.fsmState = 'NEXT_TASK';
          continue;
        }
        const wp = unit.waypoints[unit.waypointIndex] ?? targetWp.standPos;
        const speed = unit.isEmergency ? 3.8 : 2.35;
        const { arrived } = advanceGroundWithAvoidance(unit, wp, speed, dt, groundUnits);
        if (!arrived) {
          unit.legPhase += dt * (unit.isEmergency ? 12.5 : 8.2);
          unit.radarPulseSpeed = unit.isEmergency ? 8.0 : 3.4;
          unit.scanActive = false;
          unit.scanColorMode = unit.isEmergency ? 'EMERGENCY' : 'NORMAL';
          const totalDist = Math.max(0.5, dist2D(unit.pos, targetWp.standPos));
          unit.progressPct = Math.round(clamp((1 - totalDist / 12) * 100, 12, 92));
          unit.statusText = unit.isEmergency
            ? `[긴급 출동] ${targetWp.tag} 고장 설비로 급파 중`
            : `${targetWp.tag} 안전 점검 지점으로 이동 중`;
        } else {
          if (unit.waypointIndex < unit.waypoints.length - 1) {
            unit.waypointIndex += 1;
          } else {
            unit.fsmState = 'ALIGNING';
            unit.stateTimer = 0;
            unit.stateDuration = 0.55;
          }
        }
      } else if (unit.fsmState === 'ALIGNING') {
        const targetWp =
          (unit.isEmergency ? facilityFaultGroundWp : null) ??
          equipmentGroundWps.find((w) => w.id === unit.assignedTargetId);
        if (!targetWp) {
          unit.fsmState = 'NEXT_TASK';
          continue;
        }
        const faceYaw = Math.atan2(
          -(targetWp.lookAtPos.z - unit.pos.z),
          targetWp.lookAtPos.x - unit.pos.x
        );
        unit.yaw = lerpAngle(unit.yaw, faceYaw, Math.min(1, dt * 7.5));
        unit.stateTimer += dt;
        const angleErr = Math.abs(normalizeAngle(faceYaw - unit.yaw));
        unit.statusText = unit.isEmergency
          ? `[긴급 진단 준비] ${targetWp.tag} 방향 정렬 중`
          : `${targetWp.tag} 정면 스캔 방향 정렬 중`;
        if (angleErr < 0.08 || unit.stateTimer >= unit.stateDuration) {
          unit.yaw = faceYaw;
          unit.stateTimer = 0;
          unit.stateDuration = ROBOT_INSPECT_DURATION_SEC;
          unit.fsmState = unit.isEmergency ? 'EMERGENCY_INSPECTING' : 'INSPECTING';
          unit.scanActive = true;
          unit.scanColorMode = unit.isEmergency ? 'EMERGENCY' : 'NORMAL';
          unit.scanTargetPos = { ...targetWp.lookAtPos };
        }
      } else if (unit.fsmState === 'INSPECTING' || unit.fsmState === 'EMERGENCY_INSPECTING') {
        const targetWp =
          (unit.isEmergency ? facilityFaultGroundWp : null) ??
          equipmentGroundWps.find((w) => w.id === unit.assignedTargetId);
        if (!targetWp) {
          unit.fsmState = 'NEXT_TASK';
          unit.scanActive = false;
          continue;
        }
        const faceYaw = Math.atan2(
          -(targetWp.lookAtPos.z - unit.pos.z),
          targetWp.lookAtPos.x - unit.pos.x
        );
        unit.yaw = lerpAngle(unit.yaw, faceYaw, Math.min(1, dt * 6));
        unit.scanActive = true;
        unit.scanColorMode = unit.isEmergency ? 'EMERGENCY' : 'NORMAL';
        unit.scanSweepAngle = Math.sin(elapsed * (unit.isEmergency ? 6.8 : 4.4)) * 0.34;
        unit.scanTargetPos = { ...targetWp.lookAtPos };
        unit.radarPulseSpeed = unit.isEmergency ? 10.0 : 8.2;

        if (unit.isEmergency) {
          // Stay locked on faulted equipment until resolved
          unit.progressPct = 100;
          unit.statusText = `[긴급 고장 진단 중] ${targetWp.tag} 적색 집중 스캔`;
        } else {
          unit.stateTimer += dt;
          const pct = Math.round(clamp((unit.stateTimer / unit.stateDuration) * 100, 0, 100));
          unit.progressPct = pct;
          unit.statusText = `${targetWp.tag} ${targetWp.taskLabel} (${pct}%)`;
          if (unit.stateTimer >= unit.stateDuration) {
            unit.completedTasks += 1;
            unit.lastCompletedTargetId = targetWp.id;
            unit.scanActive = false;
            unit.radarPulseSpeed = 3.0;
            pushFeedback(targetWp.id, targetWp.tag, targetWp.lookAtPos, `${targetWp.tag} 점검 완료 ✓`);
            unit.fsmState = 'NEXT_TASK';
          }
        }
      }
      continue;
    }

    // ------------------------------------------------------------------
    // C. DRONE FSM (3D Curved Aerial Flight + Overhead Orbit Thermal/Gas Scan)
    // ------------------------------------------------------------------
    if (unit.role === 'Drone') {
      const shouldEmergency = unit.unitId === emergencyDroneId && facilityFaultAerialWp !== null;

      if (shouldEmergency && facilityFaultAerialWp) {
        if (!unit.isEmergency || unit.emergencyTargetId !== facilityFaultAerialWp.id) {
          unit.isEmergency = true;
          unit.emergencyTargetId = facilityFaultAerialWp.id;
          unit.assignedTargetId = facilityFaultAerialWp.id;
          unit.assignedTargetTag = facilityFaultAerialWp.tag;
          unit.fsmState = 'EMERGENCY_DISPATCH';
          unit.flightStartPos = { ...unit.pos };
          unit.flightTargetPos = {
            x: facilityFaultAerialWp.orbitCenter.x + facilityFaultAerialWp.orbitRadius,
            y: facilityFaultAerialWp.orbitCenter.y,
            z: facilityFaultAerialWp.orbitCenter.z,
          };
          unit.flightProgress = 0;
          unit.flightDuration = Math.max(
            1.1,
            dist3D(unit.pos, unit.flightTargetPos) / 5.4
          );
          unit.scanActive = false;
          unit.scanRingVisible = false;
        }
      } else if (unit.isEmergency) {
        unit.isEmergency = false;
        unit.emergencyTargetId = null;
        unit.scanActive = false;
        unit.scanRingVisible = false;
        unit.fsmState = 'TRANSIT_NEXT';
      }

      const drones = units.filter((u) => u.role === 'Drone');

      if (unit.fsmState === 'TRANSIT_NEXT') {
        if (unit.scansSinceCharge >= 3) {
          // Periodic dock charge cycle
          unit.scansSinceCharge = 0;
          unit.assignedTargetId = workpoints.chargingPad.id;
          unit.assignedTargetTag = '충전 스테이션';
          unit.fsmState = 'DOCK_CHARGE';
          unit.stateTimer = 0;
          unit.stateDuration = DRONE_CHARGE_DURATION_SEC;
          unit.flightStartPos = { ...unit.pos };
          unit.flightTargetPos = { ...workpoints.droneLandingPad };
          unit.flightProgress = 0;
          unit.flightDuration = Math.max(1.6, dist3D(unit.pos, workpoints.droneLandingPad) / 4.0);
          unit.scanActive = false;
          unit.scanRingVisible = false;
          unit.statusText = '충전 스테이션으로 귀환 비행 중';
        } else {
          const nextWp = pickDistributedTarget(
            aerialWps,
            drones,
            unit.unitId,
            unit.lastCompletedTargetId
          );
          if (nextWp) {
            unit.assignedTargetId = nextWp.id;
            unit.assignedTargetTag = nextWp.tag;
            unit.orbitAngle = (unit.completedTasks * 1.1) % (Math.PI * 2);
            unit.flightStartPos = { ...unit.pos };
            unit.flightTargetPos = {
              x: nextWp.orbitCenter.x + Math.cos(unit.orbitAngle) * nextWp.orbitRadius,
              y: nextWp.orbitCenter.y,
              z: nextWp.orbitCenter.z + Math.sin(unit.orbitAngle) * nextWp.orbitRadius,
            };
            unit.flightProgress = 0;
            unit.flightDuration = Math.max(1.5, dist3D(unit.pos, unit.flightTargetPos) / 3.8);
            unit.fsmState = 'CLIMBING_TO_TARGET';
            unit.scanActive = false;
            unit.scanRingVisible = false;
            unit.statusText = `${nextWp.tag} 상부 감시 고도로 비행 중`;
          }
        }
      } else if (unit.fsmState === 'CLIMBING_TO_TARGET' || unit.fsmState === 'EMERGENCY_DISPATCH') {
        unit.rotorSpeed = unit.isEmergency ? 36 : 28;
        unit.flightProgress = Math.min(1, unit.flightProgress + dt / Math.max(0.4, unit.flightDuration));
        // Smoothstep S-curve + parabolic altitude arc
        const t = unit.flightProgress;
        const smooth = t * t * (3 - 2 * t);
        const arcLift = Math.sin(t * Math.PI) * 1.65;
        const nextX = unit.flightStartPos.x + (unit.flightTargetPos.x - unit.flightStartPos.x) * smooth;
        const nextY =
          unit.flightStartPos.y +
          (unit.flightTargetPos.y - unit.flightStartPos.y) * smooth +
          arcLift;
        const nextZ = unit.flightStartPos.z + (unit.flightTargetPos.z - unit.flightStartPos.z) * smooth;

        const vx = nextX - unit.pos.x;
        const vz = nextZ - unit.pos.z;
        if (Math.hypot(vx, vz) > 0.002) {
          const desiredYaw = Math.atan2(-vz, vx);
          unit.yaw = lerpAngle(unit.yaw, desiredYaw, Math.min(1, dt * 6.5));
        }
        // Subtle aerodynamic forward pitch & bank roll during transit
        unit.pitch = lerpAngle(unit.pitch, -0.16 * Math.sin(t * Math.PI), Math.min(1, dt * 8));
        unit.roll = lerpAngle(unit.roll, Math.sin(t * Math.PI * 2) * 0.08, Math.min(1, dt * 6));

        unit.pos.x = nextX;
        unit.pos.y = nextY;
        unit.pos.z = nextZ;
        unit.progressPct = Math.round(t * 100);
        unit.statusText = unit.isEmergency
          ? `[긴급 출동] ${unit.assignedTargetTag} 상부로 고속 급파 중 (${unit.progressPct}%)`
          : `${unit.assignedTargetTag} 상부 감시 고도 이동 중 (${unit.progressPct}%)`;

        if (unit.flightProgress >= 1) {
          unit.stateTimer = 0;
          unit.stateDuration = DRONE_ORBIT_DURATION_SEC;
          unit.fsmState = unit.isEmergency ? 'EMERGENCY_ORBIT' : 'ORBIT_SCAN';
          unit.scanActive = true;
          unit.scanRingVisible = true;
        }
      } else if (unit.fsmState === 'ORBIT_SCAN' || unit.fsmState === 'EMERGENCY_ORBIT') {
        const targetWp =
          (unit.isEmergency ? facilityFaultAerialWp : null) ??
          aerialWps.find((w) => w.id === unit.assignedTargetId) ??
          aerialWps[0];
        if (!targetWp) {
          unit.fsmState = 'TRANSIT_NEXT';
          continue;
        }
        unit.rotorSpeed = unit.isEmergency ? 34 : 26;
        unit.orbitAngle += dt * (unit.isEmergency ? 1.25 : 0.88);
        const bob = Math.sin(elapsed * 2.4) * 0.14;
        unit.pos.x = targetWp.orbitCenter.x + Math.cos(unit.orbitAngle) * targetWp.orbitRadius;
        unit.pos.y = targetWp.orbitCenter.y + bob;
        unit.pos.z = targetWp.orbitCenter.z + Math.sin(unit.orbitAngle) * targetWp.orbitRadius;

        // Point camera/nose inward toward equipment center while gently banking into orbit
        const inwardYaw = Math.atan2(
          -(targetWp.orbitCenter.z - unit.pos.z),
          targetWp.orbitCenter.x - unit.pos.x
        );
        unit.yaw = lerpAngle(unit.yaw, inwardYaw, Math.min(1, dt * 8));
        unit.pitch = lerpAngle(unit.pitch, -0.06, Math.min(1, dt * 6));
        unit.roll = lerpAngle(unit.roll, 0.11, Math.min(1, dt * 6));

        unit.scanActive = true;
        unit.scanColorMode = unit.isEmergency ? 'EMERGENCY' : 'THERMAL_ALT';
        unit.scanTargetPos = { ...targetWp.surfacePos };
        unit.scanRingPos = { ...targetWp.surfacePos };
        unit.scanRingVisible = true;

        if (unit.isEmergency) {
          unit.progressPct = 100;
          unit.statusText = `[긴급 고장 진단 중] ${targetWp.tag} 상부 적색 집중 감시`;
        } else {
          unit.stateTimer += dt;
          const pct = Math.round(clamp((unit.stateTimer / unit.stateDuration) * 100, 0, 100));
          unit.progressPct = pct;
          unit.statusText = `${targetWp.taskLabel} 중 (${pct}%)`;
          if (unit.stateTimer >= unit.stateDuration) {
            unit.completedTasks += 1;
            unit.scansSinceCharge += 1;
            unit.lastCompletedTargetId = targetWp.id;
            unit.scanActive = false;
            unit.scanRingVisible = false;
            pushFeedback(targetWp.id, targetWp.tag, targetWp.surfacePos, `${targetWp.tag} 상부 감시 완료 ✓`);
            unit.fsmState = 'TRANSIT_NEXT';
          }
        }
      } else if (unit.fsmState === 'DOCK_CHARGE') {
        if (unit.flightProgress < 1) {
          unit.rotorSpeed = 24;
          unit.flightProgress = Math.min(1, unit.flightProgress + dt / Math.max(0.5, unit.flightDuration));
          const t = unit.flightProgress;
          const smooth = t * t * (3 - 2 * t);
          unit.pos.x = unit.flightStartPos.x + (unit.flightTargetPos.x - unit.flightStartPos.x) * smooth;
          unit.pos.y = unit.flightStartPos.y + (unit.flightTargetPos.y - unit.flightStartPos.y) * smooth;
          unit.pos.z = unit.flightStartPos.z + (unit.flightTargetPos.z - unit.flightStartPos.z) * smooth;
          unit.pitch = lerpAngle(unit.pitch, 0, Math.min(1, dt * 6));
          unit.roll = lerpAngle(unit.roll, 0, Math.min(1, dt * 6));
          unit.statusText = '충전 스테이션 착륙 접근 중';
          unit.progressPct = Math.round(t * 40);
        } else {
          unit.rotorSpeed = Math.max(0, unit.rotorSpeed - dt * 18);
          unit.stateTimer += dt;
          const chargePct = Math.round(clamp((unit.stateTimer / unit.stateDuration) * 100, 0, 100));
          unit.progressPct = chargePct;
          unit.statusText = `충전 스테이션 자동 급속 충전 중 (${chargePct}%)`;
          if (unit.stateTimer >= unit.stateDuration) {
            unit.fsmState = 'TRANSIT_NEXT';
          }
        }
      }
      continue;
    }

    // ------------------------------------------------------------------
    // D. AMR & UGV LOGISTICS FSM (Divided Outbound z=7.05 / Return z=8.45 Road Loop)
    // ------------------------------------------------------------------
    const logisticsPeers = units.filter((u) => u.role === 'AMR' || u.role === 'UGV');
    const groundUnits = units.filter((u) => u.role !== 'Drone');
    const slotIdx = Math.max(0, logisticsPeers.findIndex((u) => u.unitId === unit.unitId));

    if (unit.fsmState === 'TO_DOCK') {
      const dock = workpoints.stagingDock;
      // Dedicated staggered Staging Dock bays along X/Z so multiple AMRs/UGVs never stack
      const dockTarget: Vec3Tuple = {
        x: dock.standPos.x + (slotIdx % 3) * 1.9,
        y: 0,
        z: slotIdx % 2 === 0 ? LANE_LOGISTICS_OUT_Z : LANE_LOGISTICS_RET_Z,
      };
      if (unit.waypoints.length === 0) {
        // Return westbound strictly along the OUTER logistics return lane (LANE_LOGISTICS_RET_Z)
        unit.waypoints = buildCorridorRoute(unit.pos, dockTarget, LANE_LOGISTICS_RET_Z);
        unit.waypointIndex = 0;
      }
      unit.assignedTargetId = dock.id;
      unit.assignedTargetTag = dock.tag;
      unit.cargoVisible = false;
      unit.beaconMode = 'OFF';
      unit.radarPulseSpeed = 2.8;

      const wp = unit.waypoints[unit.waypointIndex] ?? dockTarget;
      const { arrived } = advanceGroundWithAvoidance(unit, wp, 2.55, dt, groundUnits);
      if (!arrived) {
        unit.progressPct = Math.round(clamp((1 - dist2D(unit.pos, dockTarget) / 14) * 100, 10, 95));
        unit.statusText = '자재 적재 구역(Staging Dock)으로 복귀 중';
      } else {
        if (unit.waypointIndex < unit.waypoints.length - 1) {
          unit.waypointIndex += 1;
        } else {
          unit.waypoints = [];
          unit.fsmState = 'LOADING';
          unit.stateTimer = 0;
          unit.stateDuration = AMR_LOAD_DURATION_SEC;
          unit.cargoVisible = true;
          unit.cargoDropProgress = 0;
          unit.beaconMode = 'AMBER_BLINK';
        }
      }
    } else if (unit.fsmState === 'LOADING') {
      unit.stateTimer += dt;
      const t = clamp(unit.stateTimer / unit.stateDuration, 0, 1);
      unit.cargoVisible = true;
      unit.cargoDropProgress = t * t * (3 - 2 * t); // smooth drop onto deck
      unit.beaconMode = 'AMBER_BLINK';
      unit.radarPulseSpeed = 5.5;
      unit.progressPct = Math.round(t * 100);
      unit.statusText = `자재 적재 구역 화물 상차 중 (${unit.progressPct}%)`;

      if (unit.stateTimer >= unit.stateDuration) {
        const nextWp = pickDistributedTarget(
          equipmentGroundWps,
          logisticsPeers,
          unit.unitId,
          unit.lastCompletedTargetId
        );
        if (nextWp) {
          unit.assignedTargetId = nextWp.id;
          unit.assignedTargetTag = nextWp.tag;
          // Unload bay stays strictly in the MID logistics lane (z = LANE_LOGISTICS_OUT_Z = 7.05),
          // keeping a full 1.5m clearance behind inspecting Robots on LANE_PATROL_Z (5.55)!
          const deliverPos: Vec3Tuple =
            nextWp.standPos.z < 5.0
              ? {
                  x: Math.min(9.1, nextWp.standPos.x + 0.85),
                  y: 0,
                  z: nextWp.standPos.z + (slotIdx % 2 === 0 ? 1.1 : -1.1),
                }
              : {
                  x: clamp(nextWp.standPos.x + (unit.role === 'UGV' ? -1.05 : 1.05), -8.2, 8.2),
                  y: 0,
                  z: LANE_LOGISTICS_OUT_Z,
                };
          unit.waypoints = buildCorridorRoute(unit.pos, deliverPos, LANE_LOGISTICS_OUT_Z);
          unit.waypointIndex = 0;
          unit.fsmState = 'TO_EQUIPMENT';
          unit.beaconMode = 'OFF';
          unit.cargoVisible = true;
          unit.cargoDropProgress = 1;
          unit.statusText = `${nextWp.cargoLabel} 이송 중`;
        } else {
          unit.fsmState = 'TO_DOCK';
        }
      }
    } else if (unit.fsmState === 'TO_EQUIPMENT') {
      const targetWp =
        equipmentGroundWps.find((w) => w.id === unit.assignedTargetId) ?? equipmentGroundWps[0];
      if (!targetWp) {
        unit.fsmState = 'TO_DOCK';
        continue;
      }
      const deliverPos = unit.waypoints[unit.waypoints.length - 1] ?? targetWp.standPos;
      const wp = unit.waypoints[unit.waypointIndex] ?? deliverPos;
      unit.cargoVisible = true;
      unit.cargoDropProgress = 1;
      unit.beaconMode = 'OFF';
      unit.radarPulseSpeed = 3.2;

      const { arrived } = advanceGroundWithAvoidance(unit, wp, 2.3, dt, groundUnits);
      if (!arrived) {
        unit.progressPct = Math.round(clamp((1 - dist2D(unit.pos, deliverPos) / 14) * 100, 10, 95));
        unit.statusText = `${targetWp.cargoLabel} 이송 중 (${unit.progressPct}%)`;
      } else {
        if (unit.waypointIndex < unit.waypoints.length - 1) {
          unit.waypointIndex += 1;
        } else {
          unit.waypoints = [];
          unit.fsmState = 'UNLOADING';
          unit.stateTimer = 0;
          unit.stateDuration = AMR_UNLOAD_DURATION_SEC;
          unit.beaconMode = 'AMBER_BLINK';
        }
      }
    } else if (unit.fsmState === 'UNLOADING') {
      const targetWp = equipmentGroundWps.find((w) => w.id === unit.assignedTargetId);
      if (targetWp) {
        const faceYaw = Math.atan2(
          -(targetWp.lookAtPos.z - unit.pos.z),
          targetWp.lookAtPos.x - unit.pos.x
        );
        unit.yaw = lerpAngle(unit.yaw, faceYaw, Math.min(1, dt * 6));
      }
      unit.stateTimer += dt;
      const t = clamp(unit.stateTimer / unit.stateDuration, 0, 1);
      unit.beaconMode = 'AMBER_BLINK';
      unit.radarPulseSpeed = 6.5;
      unit.progressPct = Math.round(t * 100);
      unit.cargoVisible = t < 0.72;
      unit.cargoDropProgress = 1 - Math.min(1, t * 1.2) * 0.3;
      unit.statusText = `${targetWp?.cargoLabel ?? '자재'} 하차·공급 중 (${unit.progressPct}%)`;

      if (unit.stateTimer >= unit.stateDuration) {
        unit.cargoVisible = false;
        unit.beaconMode = 'OFF';
        unit.completedTasks += 1;
        if (targetWp) {
          unit.lastCompletedTargetId = targetWp.id;
          pushFeedback(targetWp.id, targetWp.tag, targetWp.lookAtPos, `${targetWp.tag} 공급 완료 ✓`);
        }
        unit.waypoints = [];
        unit.fsmState = 'TO_DOCK';
      }
    }
  }

  // Enforce strict pairwise separation so no two ground robots or drones ever clip or overlap
  if (dt > 0 || signals.esdActive) {
    resolveFleetSeparation(units, signals.esdActive);
  }

  return nextFeedbacks;
}

export function buildUnitTelemetrySnapshot(
  units: AutonomousUnitRuntime[]
): Record<string, AutonomousUnitTelemetry> {
  const map: Record<string, AutonomousUnitTelemetry> = {};
  for (const u of units) {
    map[u.unitId] = {
      unitId: u.unitId,
      label: u.label,
      role: u.role,
      fsmState: u.fsmState,
      statusText: u.statusText,
      targetEquipmentId: u.assignedTargetId,
      targetEquipmentTag: u.assignedTargetTag,
      progressPct: u.progressPct,
      completedTasks: u.completedTasks,
      isEmergency: u.isEmergency,
      isEsd:
        u.fsmState === 'ESD_LANDING' ||
        u.fsmState === 'ESD_LANDED' ||
        u.fsmState === 'ESD_STOP' ||
        u.fsmState === 'ESD_STANDOFF',
    };
  }
  return map;
}
