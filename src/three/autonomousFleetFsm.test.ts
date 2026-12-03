import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFacilityWorkpoints,
  createAutonomousUnitRuntime,
  stepAutonomousFleetFsm,
  buildUnitTelemetrySnapshot,
  PlantEventSignals,
  InspectionFeedbackEvent,
  LANE_PATROL_Z,
  LANE_LOGISTICS_OUT_Z,
  LANE_LOGISTICS_RET_Z,
  MIN_GROUND_SEPARATION,
  MIN_AERIAL_SEPARATION,
} from './autonomousFleetFsm';
import { PlacedAsset } from '../store/plantEngine';

const NORMAL_SIGNALS: PlantEventSignals = {
  esdActive: false,
  k101Vibration: 2.3,
  faultedEquipmentIds: [],
  simPaused: false,
  simSpeed: 1,
};

function makeDynamicProcessAsset(
  id: string,
  label: string,
  paletteKind: PlacedAsset['paletteKind'],
  type: PlacedAsset['type']
): PlacedAsset {
  return {
    id,
    type,
    paletteKind,
    label,
    zone: 'PDH',
    active: true,
    position: [-2.0, 0, 3.8],
    isDynamic: true,
  };
}

describe('Autonomous Fleet Task-Driven FSM', () => {
  it('generates facility workpoints for PDH & G-Hub including dynamic Add Palette assets, Staging Dock, and Charging Pad', () => {
    const dynamicAssets: PlacedAsset[] = [
      makeDynamicProcessAsset('dyn-r103', 'R-103', 'Reactor', 'REACTOR'),
      makeDynamicProcessAsset('dyn-p201', 'P-201', 'Pump', 'PUMP'),
    ];

    const pdhWps = buildFacilityWorkpoints('pdh', dynamicAssets);
    const pdhGroundIds = new Set(pdhWps.groundWorkpoints.map((w) => w.id));
    const pdhAerialIds = new Set(pdhWps.aerialWorkpoints.map((w) => w.id));

    for (const coreId of ['core-h101', 'core-r101', 'core-r102', 'core-k101', 'core-c201']) {
      assert.ok(pdhGroundIds.has(coreId), `PDH ground workpoints should include ${coreId}`);
      assert.ok(pdhAerialIds.has(coreId), `PDH aerial workpoints should include ${coreId}`);
    }
    assert.ok(pdhGroundIds.has('dyn-r103'), 'Dynamic Reactor should join ground workpoints');
    assert.ok(pdhAerialIds.has('dyn-r103'), 'Dynamic Reactor should join aerial workpoints');
    assert.ok(pdhGroundIds.has('dyn-p201'), 'Dynamic Pump should join ground workpoints');
    assert.ok(pdhGroundIds.has(pdhWps.stagingDock.id), 'Staging Dock must exist');
    assert.ok(pdhGroundIds.has(pdhWps.chargingPad.id), 'Charging Pad must exist');

    const ghubWps = buildFacilityWorkpoints('ghub', []);
    const ghubIds = new Set(ghubWps.groundWorkpoints.map((w) => w.id));
    assert.ok(ghubIds.has('ghub-tk01'));
    assert.ok(ghubIds.has('ghub-tk02'));
    assert.ok(ghubIds.has('ghub-manifold'));

    const ketWps = buildFacilityWorkpoints('ket', []);
    const ketIds = new Set(ketWps.groundWorkpoints.map((w) => w.id));
    assert.ok(ketIds.has('ket-lng01'));
    assert.ok(ketIds.has('ket-lng02'));
    assert.ok(ketIds.has('ket-orv301'));
    assert.ok(ketIds.has('ket-bog301'));

    const gpsWps = buildFacilityWorkpoints('gps', []);
    const gpsIds = new Set(gpsWps.groundWorkpoints.map((w) => w.id));
    assert.ok(gpsIds.has('gps-gt401'));
    assert.ok(gpsIds.has('gps-hrsg401'));
    assert.ok(gpsIds.has('gps-st401'));
    assert.ok(gpsIds.has('gps-ct401'));

    // Drone H landing pad (radius 1.48m) must stay completely clear of concrete plinth east edge (x = 8.4)
    assert.ok(
      pdhWps.droneLandingPad.x - 1.48 > 8.4,
      `Drone landing pad overlaps concrete plinth: west edge = ${(pdhWps.droneLandingPad.x - 1.48).toFixed(2)}`
    );
    assert.ok(
      pdhWps.chargingPad.standPos.x - 1.48 > 8.4,
      `Charging pad overlaps concrete plinth: west edge = ${(pdhWps.chargingPad.standPos.x - 1.48).toFixed(2)}`
    );
  });

  it('distributes targets across multiple units of the same role so they collaborate without overlap', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const r1 = createAutonomousUnitRuntime({
      unitId: 'fleet-spot',
      label: 'SPOT-01',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: -4.2, y: 0, z: 6.2 },
    });
    const r2 = createAutonomousUnitRuntime({
      unitId: 'dyn-robot-2',
      label: 'ROBOT-02',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: true,
      startPos: { x: 2.0, y: 0, z: 6.2 },
    });
    const d1 = createAutonomousUnitRuntime({
      unitId: 'fleet-drone',
      label: 'DRN-01',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: 7.5, y: 3.5, z: 4.0 },
    });
    const d2 = createAutonomousUnitRuntime({
      unitId: 'dyn-drone-2',
      label: 'DRN-02',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: true,
      startPos: { x: -5.5, y: 3.5, z: 4.0 },
    });

    stepAutonomousFleetFsm([r1, r2, d1, d2], wps, NORMAL_SIGNALS, 0.05, 0.05, []);

    assert.ok(r1.assignedTargetId && r2.assignedTargetId);
    assert.notEqual(r1.assignedTargetId, r2.assignedTargetId, 'Two Robots should pick distinct equipment');
    assert.ok(d1.assignedTargetId && d2.assignedTargetId);
    assert.notEqual(d1.assignedTargetId, d2.assignedTargetId, 'Two Drones should pick distinct aerial targets');
  });

  it('runs Robot FSM lifecycle DISPATCHING -> ALIGNING -> INSPECTING -> completion feedback & task counter', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const robot = createAutonomousUnitRuntime({
      unitId: 'fleet-spot',
      label: 'SPOT-01',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: -5.0, y: 0, z: 5.9 },
    });

    const seenStates = new Set<string>();
    let sawScanActive = false;
    let sawFeedback = false;
    let feedbacks: InspectionFeedbackEvent[] = [];

    for (let i = 0; i < 300; i++) {
      feedbacks = stepAutonomousFleetFsm([robot], wps, NORMAL_SIGNALS, 0.05, i * 0.05, feedbacks);
      seenStates.add(robot.fsmState);
      if (robot.fsmState === 'INSPECTING' && robot.scanActive) {
        sawScanActive = true;
      }
      if (feedbacks.some((f) => f.message.includes('점검 완료 ✓'))) {
        sawFeedback = true;
      }
      if (robot.completedTasks >= 1) break;
    }

    assert.ok(seenStates.has('DISPATCHING'), 'Robot should enter DISPATCHING');
    assert.ok(seenStates.has('ALIGNING'), 'Robot should enter ALIGNING');
    assert.ok(seenStates.has('INSPECTING'), 'Robot should enter INSPECTING');
    assert.ok(sawScanActive, 'Robot laser scan fan should activate during INSPECTING');
    assert.ok(sawFeedback, 'Inspection completion should emit 점검 완료 ✓ feedback event');
    assert.ok(robot.completedTasks >= 1, 'Completed task counter should increment');
  });

  it('runs Drone FSM lifecycle CLIMBING_TO_TARGET -> ORBIT_SCAN -> periodic DOCK_CHARGE', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const drone = createAutonomousUnitRuntime({
      unitId: 'fleet-drone',
      label: 'DRN-01',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: 6.0, y: 4.0, z: 3.5 },
    });

    const seenStates = new Set<string>();
    let sawSurfaceRing = false;
    let feedbacks: InspectionFeedbackEvent[] = [];

    for (let i = 0; i < 900; i++) {
      feedbacks = stepAutonomousFleetFsm([drone], wps, NORMAL_SIGNALS, 0.05, i * 0.05, feedbacks);
      seenStates.add(drone.fsmState);
      if (drone.fsmState === 'ORBIT_SCAN' && drone.scanActive && drone.scanRingVisible) {
        sawSurfaceRing = true;
      }
      if (seenStates.has('DOCK_CHARGE')) break;
    }

    assert.ok(seenStates.has('CLIMBING_TO_TARGET'));
    assert.ok(seenStates.has('ORBIT_SCAN'));
    assert.ok(sawSurfaceRing, 'Drone should project thermal cone + surface scan ring during ORBIT_SCAN');
    assert.ok(seenStates.has('DOCK_CHARGE'), 'Drone should periodically return to charging station');
    assert.ok(drone.completedTasks >= 3);
  });

  it('runs AMR logistics FSM cycle TO_DOCK -> LOADING -> TO_EQUIPMENT -> UNLOADING with cargo and beacon toggles', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const amr = createAutonomousUnitRuntime({
      unitId: 'fleet-amr',
      label: 'AMR-01',
      role: 'AMR',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: -7.5, y: 0, z: 6.4 },
    });

    const seenStates = new Set<string>();
    let sawCargoDuringTransit = false;
    let sawAmberBeaconUnloading = false;
    let feedbacks: InspectionFeedbackEvent[] = [];

    for (let i = 0; i < 450; i++) {
      feedbacks = stepAutonomousFleetFsm([amr], wps, NORMAL_SIGNALS, 0.05, i * 0.05, feedbacks);
      seenStates.add(amr.fsmState);
      if (amr.fsmState === 'TO_EQUIPMENT' && amr.cargoVisible) {
        sawCargoDuringTransit = true;
      }
      if (amr.fsmState === 'UNLOADING' && amr.beaconMode === 'AMBER_BLINK') {
        sawAmberBeaconUnloading = true;
      }
      if (amr.completedTasks >= 1) break;
    }

    assert.ok(seenStates.has('TO_DOCK'));
    assert.ok(seenStates.has('LOADING'));
    assert.ok(seenStates.has('TO_EQUIPMENT'));
    assert.ok(seenStates.has('UNLOADING'));
    assert.ok(sawCargoDuringTransit, 'Cargo should be visible while transporting to equipment');
    assert.ok(sawAmberBeaconUnloading, 'Amber warning beacon should blink during unloading');
    assert.equal(amr.cargoVisible, false, 'Cargo should clear after unloading completes');
    assert.ok(amr.completedTasks >= 1);
  });

  it('dispatches ONLY nearest Robot + nearest Drone in red emergency mode on K-101 fault and resumes patrol on recovery', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const nearRobot = createAutonomousUnitRuntime({
      unitId: 'robot-near',
      label: 'SPOT-NEAR',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: 2.3, y: 0, z: 5.8 }, // right near K-101
    });
    const farRobot = createAutonomousUnitRuntime({
      unitId: 'robot-far',
      label: 'SPOT-FAR',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: true,
      startPos: { x: -8.0, y: 0, z: 6.2 },
    });
    const nearDrone = createAutonomousUnitRuntime({
      unitId: 'drone-near',
      label: 'DRN-NEAR',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: 3.0, y: 4.5, z: 2.5 },
    });
    const farDrone = createAutonomousUnitRuntime({
      unitId: 'drone-far',
      label: 'DRN-FAR',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: true,
      startPos: { x: -8.0, y: 7.0, z: -2.0 },
    });

    const faultSignals: PlantEventSignals = {
      ...NORMAL_SIGNALS,
      k101Vibration: 6.8,
      faultedEquipmentIds: ['core-k101'],
    };

    const fleet = [nearRobot, farRobot, nearDrone, farDrone];
    for (let i = 0; i < 80; i++) {
      stepAutonomousFleetFsm(fleet, wps, faultSignals, 0.05, i * 0.05, []);
    }

    assert.equal(nearRobot.isEmergency, true);
    assert.equal(nearRobot.assignedTargetId, 'core-k101');
    assert.equal(nearRobot.fsmState, 'EMERGENCY_INSPECTING');
    assert.equal(nearRobot.scanColorMode, 'EMERGENCY');
    assert.ok(nearRobot.statusText.includes('긴급 고장 진단 중'));
    assert.equal(farRobot.isEmergency, false, 'Second Robot should continue normal patrol');

    assert.equal(nearDrone.isEmergency, true);
    assert.equal(nearDrone.assignedTargetId, 'core-k101');
    assert.equal(nearDrone.fsmState, 'EMERGENCY_ORBIT');
    assert.equal(nearDrone.scanColorMode, 'EMERGENCY');
    assert.equal(farDrone.isEmergency, false, 'Second Drone should continue normal patrol');

    // Recover from fault -> resume normal patrol automatically
    stepAutonomousFleetFsm(fleet, wps, NORMAL_SIGNALS, 0.05, 5.0, []);
    assert.equal(nearRobot.isEmergency, false);
    assert.equal(nearDrone.isEmergency, false);
  });

  it('enforces ESD Interlock: Drone lands & stops rotors, AMR stops with red beacon, Robot holds red standoff scan', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const robot = createAutonomousUnitRuntime({
      unitId: 'fleet-spot',
      label: 'SPOT-01',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: -1.5, y: 0, z: 5.9 },
    });
    const drone = createAutonomousUnitRuntime({
      unitId: 'fleet-drone',
      label: 'DRN-01',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: 8.6, y: 4.5, z: 6.0 },
    });
    const amr = createAutonomousUnitRuntime({
      unitId: 'fleet-amr',
      label: 'AMR-01',
      role: 'AMR',
      zone: 'pdh',
      isDynamic: false,
      startPos: { x: 1.0, y: 0, z: 6.2 },
    });

    const esdSignals: PlantEventSignals = {
      ...NORMAL_SIGNALS,
      esdActive: true,
    };

    const fleet = [robot, drone, amr];
    for (let i = 0; i < 80; i++) {
      stepAutonomousFleetFsm(fleet, wps, esdSignals, 0.05, i * 0.05, []);
    }

    assert.equal(drone.fsmState, 'ESD_LANDED');
    assert.equal(drone.rotorSpeed, 0, 'Drone rotors must stop after ESD landing');
    assert.equal(amr.fsmState, 'ESD_STOP');
    assert.equal(amr.beaconMode, 'RED_EMERGENCY');
    assert.equal(robot.fsmState, 'ESD_STANDOFF');
    assert.equal(robot.scanActive, true);
    assert.equal(robot.scanColorMode, 'EMERGENCY');

    const telemetry = buildUnitTelemetrySnapshot(fleet);
    assert.equal(telemetry['fleet-drone'].isEsd, true);
    assert.equal(telemetry['fleet-amr'].isEsd, true);
    assert.equal(telemetry['fleet-spot'].isEsd, true);
  });

  it('maintains collision-free separation across 6 ground units and 2 drones over 600 ticks without entering the concrete plinth', () => {
    const wps = buildFacilityWorkpoints('pdh', []);
    const fleet = [
      createAutonomousUnitRuntime({
        unitId: 'fleet-spot',
        label: 'SPOT-01',
        role: 'Robot',
        zone: 'pdh',
        isDynamic: false,
        startPos: { x: -4.2, y: 0, z: LANE_PATROL_Z },
      }),
      createAutonomousUnitRuntime({
        unitId: 'dyn-robot-2',
        label: 'ROBOT-02',
        role: 'Robot',
        zone: 'pdh',
        isDynamic: true,
        startPos: { x: 2.8, y: 0, z: LANE_PATROL_Z },
      }),
      createAutonomousUnitRuntime({
        unitId: 'fleet-amr',
        label: 'AMR-01',
        role: 'AMR',
        zone: 'pdh',
        isDynamic: false,
        startPos: { x: -6.5, y: 0, z: LANE_LOGISTICS_OUT_Z },
      }),
      createAutonomousUnitRuntime({
        unitId: 'dyn-amr-2',
        label: 'AMR-02',
        role: 'AMR',
        zone: 'pdh',
        isDynamic: true,
        startPos: { x: -1.5, y: 0, z: LANE_LOGISTICS_OUT_Z },
      }),
      createAutonomousUnitRuntime({
        unitId: 'dyn-amr-3',
        label: 'AMR-03',
        role: 'AMR',
        zone: 'pdh',
        isDynamic: true,
        startPos: { x: 4.5, y: 0, z: LANE_LOGISTICS_RET_Z },
      }),
      createAutonomousUnitRuntime({
        unitId: 'fleet-ugv',
        label: 'UGV-01',
        role: 'UGV',
        zone: 'pdh',
        isDynamic: false,
        startPos: { x: -2.0, y: 0, z: LANE_LOGISTICS_RET_Z },
      }),
      createAutonomousUnitRuntime({
        unitId: 'fleet-drone',
        label: 'DRN-01',
        role: 'Drone',
        zone: 'pdh',
        isDynamic: false,
        startPos: { x: 7.5, y: 3.5, z: 4.0 },
      }),
      createAutonomousUnitRuntime({
        unitId: 'dyn-drone-2',
        label: 'DRN-02',
        role: 'Drone',
        zone: 'pdh',
        isDynamic: true,
        startPos: { x: -5.5, y: 4.0, z: 3.5 },
      }),
    ];

    let minGroundDist = Infinity;
    let minAerialDist = Infinity;
    let plinthViolations = 0;
    let feedbacks: InspectionFeedbackEvent[] = [];

    for (let tick = 0; tick < 600; tick++) {
      feedbacks = stepAutonomousFleetFsm(fleet, wps, NORMAL_SIGNALS, 0.05, tick * 0.05, feedbacks);

      const ground = fleet.filter((u) => u.role !== 'Drone');
      for (let i = 0; i < ground.length; i++) {
        const a = ground[i];
        // Concrete process plinth occupies x in [-8.4, 8.4], z in [-5.1, 5.5]
        if (a.pos.x > -8.2 && a.pos.x < 8.2 && a.pos.z > -4.9 && a.pos.z < 5.3) {
          plinthViolations += 1;
        }
        for (let j = i + 1; j < ground.length; j++) {
          const b = ground[j];
          const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
          if (d < minGroundDist) minGroundDist = d;
        }
      }

      const drones = fleet.filter((u) => u.role === 'Drone');
      for (let i = 0; i < drones.length; i++) {
        for (let j = i + 1; j < drones.length; j++) {
          const a = drones[i];
          const b = drones[j];
          const d = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z);
          if (d < minAerialDist) minAerialDist = d;
        }
      }
    }

    assert.equal(plinthViolations, 0, 'Ground units must never enter the concrete process plinth');
    assert.ok(
      minGroundDist >= MIN_GROUND_SEPARATION - 0.15,
      `Ground units overlapped: min distance was ${minGroundDist.toFixed(3)}m (threshold ${MIN_GROUND_SEPARATION}m)`
    );
    assert.ok(
      minAerialDist >= MIN_AERIAL_SEPARATION - 0.15,
      `Drones overlapped: min distance was ${minAerialDist.toFixed(3)}m (threshold ${MIN_AERIAL_SEPARATION}m)`
    );
  });
});
