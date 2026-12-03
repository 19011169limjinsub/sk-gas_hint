export type PlantTab = 'external' | 'internal3d' | 'erp' | 'aps' | 'mes' | 'scada';

export type FuelMode = 'DUAL' | 'LPG' | 'ETHANE';

export type ApsScenario = 'NORMAL' | 'SURGE' | 'PM_K101' | 'REGEN_EARLY';

export type EventDirection = 'TOP-DOWN' | 'BOTTOM-UP' | 'SAFETY';

export type EquipmentTag = 'H-101' | 'R-101' | 'K-101' | 'C-201';

export interface ErpOrder {
  id: string;
  customer: string;
  product: string;
  quantityTon: number;
  status: 'CONFIRMED' | 'IN_PRODUCTION' | 'DISPATCHED';
  createdAt: string;
}

export interface GanttSegment {
  id: string;
  startHour: number; // 1 to 24
  endHour: number; // 1 to 24 (inclusive visual span: start..end)
  color: string;
  label: string;
  kind: 'NORMAL' | 'HIGH_LOAD' | 'MAINTENANCE' | 'REGEN';
  loadPct?: number;
}

export interface GanttRow {
  id: string;
  tag: string;
  name: string;
  segments: GanttSegment[];
}

export interface OeeMetrics {
  total: number;
  availability: number;
  performance: number;
  quality: number;
}

export interface SpcPurityPoint {
  timeLabel: string;
  value: number;
}

export interface PdmOrder {
  id: string;
  equipmentTag: EquipmentTag;
  title: string;
  severity: 'CRITICAL' | 'WARNING';
  status: 'OPEN' | 'RESOLVED';
  detectedAt: string;
  symptom: string;
  telemetrySummary: string;
  rcaCauses: string[];
  recommendedActions: string[];
  estimatedDowntimeHours: number;
}

export interface ScadaAlarm {
  id: string;
  tag: string;
  message: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  timestamp: string;
  acknowledged: boolean;
}

export type Internal3DZone = 'pdh' | 'ghub' | 'ket' | 'gps';

export type SimSpeed = 0.5 | 1 | 2;

export type PaletteAssetKind =
  | 'Reactor'
  | 'Compressor'
  | 'Tank'
  | 'Robot'
  | 'Drone'
  | 'Sensor'
  | 'Pump'
  | 'AMR'
  | 'SafetyPLC';

export interface PlacedAsset {
  id: string;
  type:
    | 'ROBOT'
    | 'DRONE'
    | 'IIOT_SENSOR'
    | 'SAFETY_INTERLOCK'
    | 'REACTOR'
    | 'COMPRESSOR'
    | 'TANK'
    | 'PUMP'
    | 'AMR';
  paletteKind?: PaletteAssetKind;
  label: string;
  zone: string;
  position: [number, number, number];
  active: boolean;
  isDynamic?: boolean;
}

export interface KosmoMetrics {
  unmannedRate: number; // %
  iiotCoverage: number; // %
  safetyInterlockScore: number; // %
  kosmoLevel: 2 | 3 | 4;
}

export interface Isa95Event {
  id: string;
  timestamp: string;
  direction: EventDirection;
  sourceLayer: string;
  targetLayer: string;
  title: string;
  detail: string;
}

export interface PlantState {
  activeTab: PlantTab;
  previousTab: PlantTab;
  internal3dZone: Internal3DZone;
  simPaused: boolean;
  simSpeed: SimSpeed;
  tickCount: number;
  lastUpdated: string;
  eventSeq: number;

  // ERP
  ghubInventoryTon: number;
  inventoryDeltaPct: number;
  dailyShipmentTon: number;
  shipmentDeltaPct: number;
  efficiencyScore: number;
  cqdfIndex: number; // Unit manufacturing Cost/Quality/Delivery/Flexibility index
  carbonIntensity: number;
  carbonDeltaPct: number;
  fuelMode: FuelMode;
  orders: ErpOrder[];

  // APS
  scenario: ApsScenario;
  ganttRows: GanttRow[];

  // MES
  oee: OeeMetrics;
  mtbfHours: number;
  mttrMin: number;
  spcPurityHistory: SpcPurityPoint[];
  pdmOrders: PdmOrder[];

  // SCADA/DCS
  r101TempSP: number;
  r101TempPV: number;
  h101TempPV: number;
  r102TempPV: number;
  loadSP: number;
  k101Rpm: number;
  k101Vibration: number;
  furnaceDraftWC: number; // H-101 firebox draft pressure (mmH2O / WC)
  pumps: { p101a: boolean; p101b: boolean };
  compressors: { k101a: boolean; k101b: boolean };
  valveSV201Open: boolean;
  airFlowCtrl: boolean;
  furnaceDraft: boolean;
  esdActive: boolean;
  alarms: ScadaAlarm[];

  // 3D & Dark Factory
  darkFactoryMode: boolean;
  placedAssets: PlacedAsset[];
  faultedEquipmentIds: string[];
  kosmoMetrics: KosmoMetrics;

  // ISA-95 Event Bus
  eventLogs: Isa95Event[];
}

export const SPC_LCL = 99.5;
export const SPC_UCL = 99.85;

export function formatTimeStamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatFullDateTime(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function makeEventId(seq: number): string {
  return `EVT-${String(seq).padStart(6, '0')}`;
}

export function computeCqdfIndex(
  fuelMode: FuelMode,
  loadSP: number,
  oeeTotal: number,
  faultCount: number,
  esdActive: boolean
): number {
  if (esdActive) return 54.0;
  const fuelBonus = fuelMode === 'ETHANE' ? 1.8 : fuelMode === 'DUAL' ? 0.8 : -1.2;
  const loadFactor = Math.max(-4, Math.min(2.5, (loadSP - 85) * 0.14));
  const oeeDelta = (oeeTotal - 92.4) * 0.42;
  const faultPenalty = faultCount * 5.2;
  return Number(Math.max(48, Math.min(99.8, 95.6 + fuelBonus + loadFactor + oeeDelta - faultPenalty)).toFixed(1));
}

export function computeCarbonIntensity(
  fuelMode: FuelMode,
  airFlowCtrl: boolean,
  faultCount: number
): { intensity: number; delta: number } {
  const baseMap: Record<FuelMode, { intensity: number; delta: number }> = {
    DUAL: { intensity: 0.84, delta: -4.1 },
    LPG: { intensity: 0.89, delta: 1.8 },
    ETHANE: { intensity: 0.76, delta: -13.2 },
  };
  const base = baseMap[fuelMode];
  const airPenalty = airFlowCtrl ? 0 : 0.11;
  const faultPenalty = faultCount * 0.03;
  const intensity = Number((base.intensity + airPenalty + faultPenalty).toFixed(2));
  const delta = Number((base.delta + (airFlowCtrl ? 0 : 12.6) + faultCount * 3.4).toFixed(1));
  return { intensity, delta };
}

export function computeKosmoMetrics(
  assets: PlacedAsset[],
  darkFactoryMode: boolean,
  esdActive: boolean
): KosmoMetrics {
  const activeAssets = assets.filter((a) => a.active);
  const robots = activeAssets.filter((a) => a.type === 'ROBOT' || a.type === 'AMR').length;
  const drones = activeAssets.filter((a) => a.type === 'DRONE').length;
  const sensors = activeAssets.filter((a) => a.type === 'IIOT_SENSOR').length;
  const interlocks = activeAssets.filter((a) => a.type === 'SAFETY_INTERLOCK').length;
  const processUnits = activeAssets.filter(
    (a) =>
      a.type === 'REACTOR' ||
      a.type === 'COMPRESSOR' ||
      a.type === 'TANK' ||
      a.type === 'PUMP'
  ).length;

  const autoRatioBonus = Math.min(18, ((robots + drones) / Math.max(1, 3 + processUnits)) * 12);
  const baseUnmanned = Math.min(
    98.5,
    Math.max(40, 50 + robots * 7.5 + drones * 7 + autoRatioBonus - processUnits * 1.5 + (darkFactoryMode ? 12 : 0))
  );
  const iiotCoverage = Math.min(
    99.5,
    Math.max(55, 72 + sensors * 4.8 - processUnits * 1.2 + (darkFactoryMode ? 3.5 : 0))
  );
  const safetyInterlockScore = esdActive
    ? 100
    : Math.min(99.8, 84 + interlocks * 4.2 + sensors * 0.9 + (darkFactoryMode ? 2.5 : 0));

  const composite = baseUnmanned * 0.45 + iiotCoverage * 0.35 + safetyInterlockScore * 0.2;
  let kosmoLevel: 2 | 3 | 4 = 2;
  if (composite >= 88) {
    kosmoLevel = 4;
  } else if (composite >= 74) {
    kosmoLevel = 3;
  }

  return {
    unmannedRate: Number(baseUnmanned.toFixed(1)),
    iiotCoverage: Number(iiotCoverage.toFixed(1)),
    safetyInterlockScore: Number(safetyInterlockScore.toFixed(1)),
    kosmoLevel,
  };
}

export function buildGanttForScenario(scenario: ApsScenario): GanttRow[] {
  if (scenario === 'SURGE') {
    return [
      {
        id: 'ghub-feed',
        tag: 'G-HUB',
        name: 'G-Hub Feed',
        segments: [
          {
            id: 'ghub-1',
            startHour: 1,
            endHour: 23,
            color: '#38A169',
            label: '프로판 원료 증량 이송 (112% 부하)',
            kind: 'HIGH_LOAD',
            loadPct: 112,
          },
        ],
      },
      {
        id: 'h101',
        tag: 'H-101',
        name: 'H-101 가열로',
        segments: [
          {
            id: 'h101-1',
            startHour: 3,
            endHour: 13,
            color: '#ED8936',
            label: '예열 및 고부하 승온 운전',
            kind: 'HIGH_LOAD',
            loadPct: 96,
          },
          {
            id: 'h101-2',
            startHour: 14,
            endHour: 24,
            color: '#D91E36',
            label: '피크 반응 열공급 (618°C)',
            kind: 'HIGH_LOAD',
            loadPct: 102,
          },
        ],
      },
      {
        id: 'r101',
        tag: 'R-101',
        name: 'R-101 PDH 반응기',
        segments: [
          {
            id: 'r101-1',
            startHour: 6,
            endHour: 22,
            color: '#D91E36',
            label: '긴급 증산 탈수소 반응 운전',
            kind: 'HIGH_LOAD',
            loadPct: 98,
          },
        ],
      },
      {
        id: 'k101',
        tag: 'K-101',
        name: 'K-101 압축기',
        segments: [
          {
            id: 'k101-1',
            startHour: 1,
            endHour: 21,
            color: '#0D9488',
            label: '고압 가스 압축 연속 가동',
            kind: 'HIGH_LOAD',
            loadPct: 95,
          },
        ],
      },
      {
        id: 'jt01',
        tag: 'JT-01',
        name: 'Jetty JT-01',
        segments: [
          {
            id: 'jt01-1',
            startHour: 10,
            endHour: 24,
            color: '#5B738B',
            label: '긴급 출하 선적 스케줄 확장',
            kind: 'HIGH_LOAD',
            loadPct: 100,
          },
        ],
      },
    ];
  }

  if (scenario === 'PM_K101') {
    return [
      {
        id: 'ghub-feed',
        tag: 'G-HUB',
        name: 'G-Hub Feed',
        segments: [
          {
            id: 'ghub-1',
            startHour: 1,
            endHour: 18,
            color: '#38A169',
            label: '프로판 원료 공급 (감량 운전)',
            kind: 'NORMAL',
            loadPct: 76,
          },
        ],
      },
      {
        id: 'h101',
        tag: 'H-101',
        name: 'H-101 가열로',
        segments: [
          {
            id: 'h101-1',
            startHour: 5,
            endHour: 12,
            color: '#ED8936',
            label: '1차 승온 운전',
            kind: 'NORMAL',
            loadPct: 82,
          },
          {
            id: 'h101-2',
            startHour: 17,
            endHour: 24,
            color: '#D91E36',
            label: '정비 후 재가열 운전',
            kind: 'NORMAL',
            loadPct: 86,
          },
        ],
      },
      {
        id: 'r101',
        tag: 'R-101',
        name: 'R-101 PDH 반응기',
        segments: [
          {
            id: 'r101-1',
            startHour: 8,
            endHour: 18,
            color: '#D91E36',
            label: '부분 부하 반응 유지 (75%)',
            kind: 'NORMAL',
            loadPct: 75,
          },
        ],
      },
      {
        id: 'k101',
        tag: 'K-101',
        name: 'K-101 압축기',
        segments: [
          {
            id: 'k101-1',
            startHour: 2,
            endHour: 12,
            color: '#0D9488',
            label: '압축기 정상 가동',
            kind: 'NORMAL',
            loadPct: 85,
          },
          {
            id: 'k101-pm',
            startHour: 13,
            endHour: 17,
            color: '#D97706',
            label: 'K-101 베어링 4h 예방정비',
            kind: 'MAINTENANCE',
            loadPct: 0,
          },
          {
            id: 'k101-2',
            startHour: 18,
            endHour: 23,
            color: '#0D9488',
            label: '정비 완료 후 재기동',
            kind: 'NORMAL',
            loadPct: 88,
          },
        ],
      },
      {
        id: 'jt01',
        tag: 'JT-01',
        name: 'Jetty JT-01',
        segments: [
          {
            id: 'jt01-1',
            startHour: 14,
            endHour: 24,
            color: '#5B738B',
            label: '출하 선적 윈도우 조정',
            kind: 'NORMAL',
            loadPct: 80,
          },
        ],
      },
    ];
  }

  if (scenario === 'REGEN_EARLY') {
    return [
      {
        id: 'ghub-feed',
        tag: 'G-HUB',
        name: 'G-Hub Feed',
        segments: [
          {
            id: 'ghub-1',
            startHour: 1,
            endHour: 19,
            color: '#38A169',
            label: '프로판 원료 공급',
            kind: 'NORMAL',
            loadPct: 84,
          },
        ],
      },
      {
        id: 'h101',
        tag: 'H-101',
        name: 'H-101 가열로',
        segments: [
          {
            id: 'h101-1',
            startHour: 4,
            endHour: 11,
            color: '#ED8936',
            label: '촉매 재생 전 온도 제어',
            kind: 'NORMAL',
            loadPct: 80,
          },
          {
            id: 'h101-2',
            startHour: 14,
            endHour: 24,
            color: '#D91E36',
            label: '고활성 촉매 본가동 승온',
            kind: 'NORMAL',
            loadPct: 92,
          },
        ],
      },
      {
        id: 'r101',
        tag: 'R-101',
        name: 'R-101 PDH 반응기',
        segments: [
          {
            id: 'r101-regen',
            startHour: 6,
            endHour: 10,
            color: '#D97706',
            label: '촉매 조기 재생 (CCR)',
            kind: 'REGEN',
            loadPct: 40,
          },
          {
            id: 'r101-1',
            startHour: 11,
            endHour: 22,
            color: '#D91E36',
            label: '재생 후 고순도 PDH 운전',
            kind: 'NORMAL',
            loadPct: 94,
          },
        ],
      },
      {
        id: 'k101',
        tag: 'K-101',
        name: 'K-101 압축기',
        segments: [
          {
            id: 'k101-1',
            startHour: 2,
            endHour: 19,
            color: '#0D9488',
            label: '공정 가스 압축 안정 운전',
            kind: 'NORMAL',
            loadPct: 88,
          },
        ],
      },
      {
        id: 'jt01',
        tag: 'JT-01',
        name: 'Jetty JT-01',
        segments: [
          {
            id: 'jt01-1',
            startHour: 13,
            endHour: 24,
            color: '#5B738B',
            label: '프로필렌 출하 선적',
            kind: 'NORMAL',
            loadPct: 90,
          },
        ],
      },
    ];
  }

  // NORMAL baseline matching the reference image exactly
  return [
    {
      id: 'ghub-feed',
      tag: 'G-HUB',
      name: 'G-Hub Feed',
      segments: [
        {
          id: 'ghub-1',
          startHour: 1,
          endHour: 20,
          color: '#38A169',
          label: 'G-Hub 프로판 원료 공급 (1~20시)',
          kind: 'NORMAL',
          loadPct: 85,
        },
      ],
    },
    {
      id: 'h101',
      tag: 'H-101',
      name: 'H-101 가열로',
      segments: [
        {
          id: 'h101-1',
          startHour: 5,
          endHour: 12,
          color: '#ED8936',
          label: 'H-101 1차 예열 및 승온 (5~12시)',
          kind: 'NORMAL',
          loadPct: 84,
        },
        {
          id: 'h101-2',
          startHour: 15,
          endHour: 24,
          color: '#D91E36',
          label: 'H-101 고온 반응 열공급 (15~24시)',
          kind: 'NORMAL',
          loadPct: 88,
        },
      ],
    },
    {
      id: 'r101',
      tag: 'R-101',
      name: 'R-101 PDH 반응기',
      segments: [
        {
          id: 'r101-1',
          startHour: 8,
          endHour: 18,
          color: '#D91E36',
          label: 'R-101 프로필렌 탈수소 반응 (8~18시)',
          kind: 'NORMAL',
          loadPct: 86,
        },
      ],
    },
    {
      id: 'k101',
      tag: 'K-101',
      name: 'K-101 압축기',
      segments: [
        {
          id: 'k101-1',
          startHour: 2,
          endHour: 17,
          color: '#0D9488',
          label: 'K-101 공정가스 압축 운전 (2~17시)',
          kind: 'NORMAL',
          loadPct: 85,
        },
      ],
    },
    {
      id: 'jt01',
      tag: 'JT-01',
      name: 'Jetty JT-01',
      segments: [
        {
          id: 'jt01-1',
          startHour: 12,
          endHour: 24,
          color: '#5B738B',
          label: 'Jetty JT-01 해상 출하 선적 (12~24시)',
          kind: 'NORMAL',
          loadPct: 82,
        },
      ],
    },
  ];
}

const INITIAL_SPC_VALUES = [
  99.69, 99.61, 99.72, 99.64, 99.80, 99.56, 99.67, 99.63, 99.68, 99.65,
  99.71, 99.58, 99.70, 99.78, 99.69, 99.73, 99.65, 99.79, 99.66, 99.74,
];

function createInitialAssets(): PlacedAsset[] {
  return [
    { id: 'ast-r1', type: 'ROBOT', label: '사족보행 순찰로봇 SPOT-01', zone: 'R-101 반응기 구역', position: [4, 0, 2], active: true },
    { id: 'ast-r2', type: 'ROBOT', label: '자율주행 점검로봇 AMR-02', zone: 'K-101 압축기동', position: [-3, 0, 5], active: true },
    { id: 'ast-d1', type: 'DRONE', label: '열화상 점검드론 DRN-01', zone: 'H-101 가열로 상부', position: [0, 8, -4], active: true },
    { id: 'ast-s1', type: 'IIOT_SENSOR', label: '진동/초음파 센서 VIB-K101', zone: 'K-101 베어링', position: [-3, 1.5, 4], active: true },
    { id: 'ast-s2', type: 'IIOT_SENSOR', label: '가스누출 광학센서 GAS-H101', zone: 'H-101 버너 데크', position: [2, 2.2, -3], active: true },
    { id: 'ast-s3', type: 'IIOT_SENSOR', label: '촉매 차압 센서 DPT-R101', zone: 'R-101 베드', position: [5, 3, 1], active: true },
    { id: 'ast-i1', type: 'SAFETY_INTERLOCK', label: 'SIS 비상차단 밸브 SV-201', zone: '원료 인입 라인', position: [-6, 1, 0], active: true },
    { id: 'ast-i2', type: 'SAFETY_INTERLOCK', label: '화염감지 인터록 BMS-101', zone: 'H-101 연소실', position: [1, 2.5, -3], active: true },
  ];
}

export function createInitialPdmOrders(): PdmOrder[] {
  return [
    {
      id: 'PDM-2026-101',
      equipmentTag: 'H-101',
      title: 'H-101 가열로 이상 (H-101 Furnace)',
      severity: 'CRITICAL',
      status: 'OPEN',
      detectedAt: '14:12:08',
      symptom: '복사부 튜브 스킨 온도 편차(+14.2°C) 및 연소실 통풍압 미세 변동 감지',
      telemetrySummary: 'H-101 출구온도 614.5°C / 튜브 스킨 최고 648.1°C / 연소 공기비 1.09',
      rcaCauses: [
        '버너 #3 노즐 코킹(Coking) 누적으로 인한 국부 화염 편향 가능성',
        '연료가스 조성 변동(DUAL 모드 전환 구간)에 따른 열량 편차',
        '댐퍼 개도 피드백 지연으로 인한 연소실 Draft -3.2 mmH2O 일시 이탈',
      ],
      recommendedActions: [
        'H-101 버너 #3 현장 열화상 점검 및 노즐 스팀 퍼지(Steam Purge) 수행',
        'Air-Fuel Ratio 제어 루프 튜닝 및 Draft 제어기 수동 보정 검토',
        '튜브 스킨 온도 650°C 초과 전 부하 5% 감발 대비',
      ],
      estimatedDowntimeHours: 2,
    },
    {
      id: 'PDM-2026-102',
      equipmentTag: 'K-101',
      title: 'K-101 압축기 이상 (K-101 Compressor)',
      severity: 'CRITICAL',
      status: 'OPEN',
      detectedAt: '14:25:41',
      symptom: '구동측(DE) 저널 베어링 고주파 진동 스펙트럼 상승 추세 포착',
      telemetrySummary: 'K-101 진동 2.4 mm/s (주의 추세) / 회전수 4,200 RPM / 윤활유 온도 58.4°C',
      rcaCauses: [
        '압축기 구동측 베어링 윤활유 점도 저하 또는 필터 차압 증가',
        '공정가스 서지(Surge) 마진 근접 운전에 따른 축방향 추력 변동',
        '커플링 미세 오정렬(Misalignment) 2X 주파수 성분 증가',
      ],
      recommendedActions: [
        '윤활유 쿨러 출구 온도 및 Lube Oil 필터 차압 즉시 확인',
        '예비기 K-101B 자동 절체 준비 및 4시간 예방정비 창(APS) 반영 검토',
        '진동 4.5 mm/s 초과 시 즉시 부하 감발 및 베어링 점검 실행',
      ],
      estimatedDowntimeHours: 4,
    },
  ];
}

export function createInitialPlantState(): PlantState {
  const placedAssets = createInitialAssets();
  const nowStr = formatTimeStamp();
  const baseMinute = 0;

  return {
    activeTab: 'external',
    previousTab: 'external',
    internal3dZone: 'pdh',
    simPaused: false,
    simSpeed: 1,
    tickCount: 0,
    lastUpdated: nowStr,
    eventSeq: 100428,

    ghubInventoryTon: 128400,
    inventoryDeltaPct: 1.2,
    dailyShipmentTon: 1680,
    shipmentDeltaPct: -2.4,
    efficiencyScore: 98.2,
    cqdfIndex: 96.4,
    carbonIntensity: 0.84,
    carbonDeltaPct: -4.1,
    fuelMode: 'DUAL',
    orders: [
      {
        id: 'ORD-261201-01',
        customer: 'SK어드밴스드 울산',
        product: 'Polymer-Grade Propylene (99.6%)',
        quantityTon: 1200,
        status: 'IN_PRODUCTION',
        createdAt: '09:15:00',
      },
      {
        id: 'ORD-261201-02',
        customer: '대한유화 온산공장',
        product: 'Polymer-Grade Propylene (99.6%)',
        quantityTon: 480,
        status: 'CONFIRMED',
        createdAt: '11:40:00',
      },
    ],

    scenario: 'NORMAL',
    ganttRows: buildGanttForScenario('NORMAL'),

    oee: {
      total: 92.4,
      availability: 96.2,
      performance: 96.8,
      quality: 99.4,
    },
    mtbfHours: 1420,
    mttrMin: 38,
    spcPurityHistory: INITIAL_SPC_VALUES.map((val, idx) => ({
      timeLabel: `T-${20 - idx - baseMinute}m`,
      value: val,
    })),
    pdmOrders: createInitialPdmOrders(),

    r101TempSP: 602.0,
    r101TempPV: 602.4,
    h101TempPV: 614.5,
    r102TempPV: 635.2,
    loadSP: 85.0,
    k101Rpm: 4200,
    k101Vibration: 2.4,
    furnaceDraftWC: -2.4,
    pumps: { p101a: true, p101b: false },
    compressors: { k101a: true, k101b: false },
    valveSV201Open: true,
    airFlowCtrl: true,
    furnaceDraft: true,
    esdActive: false,
    alarms: [],

    darkFactoryMode: false,
    placedAssets,
    faultedEquipmentIds: [],
    kosmoMetrics: computeKosmoMetrics(placedAssets, false, false),

    eventLogs: [
      {
        id: 'EVT-100428',
        timestamp: nowStr,
        direction: 'TOP-DOWN',
        sourceLayer: 'APS',
        targetLayer: 'SCADA/DCS',
        title: '24시간 유한능력 생산 스케줄 동기화 완료',
        detail: '정상 운전(NORMAL) 기준 R-101 목표온도 602.0°C, 플랜트 부하 85.0% 하달 유지',
      },
      {
        id: 'EVT-100427',
        timestamp: '14:25:41',
        direction: 'BOTTOM-UP',
        sourceLayer: 'MES/PdM',
        targetLayer: 'OPERATIONS',
        title: 'K-101 압축기 예지보전 작업 오더 발행',
        detail: '구동측 베어링 고주파 스펙트럼 추세 감지 — 점검 오더 PDM-2026-102 생성',
      },
      {
        id: 'EVT-100426',
        timestamp: '14:12:08',
        direction: 'BOTTOM-UP',
        sourceLayer: 'SCADA/DCS',
        targetLayer: 'MES',
        title: 'H-101 가열로 복사부 온도 편차 감지',
        detail: '튜브 스킨 편차 +14.2°C 감지 — 예지보전 오더 PDM-2026-101 등록',
      },
    ],
  };
}

function appendEvent(
  state: PlantState,
  direction: EventDirection,
  sourceLayer: string,
  targetLayer: string,
  title: string,
  detail: string
): { eventSeq: number; eventLogs: Isa95Event[]; lastUpdated: string } {
  const nextSeq = state.eventSeq + 1;
  const nowStr = formatTimeStamp();
  const evt: Isa95Event = {
    id: makeEventId(nextSeq),
    timestamp: nowStr,
    direction,
    sourceLayer,
    targetLayer,
    title,
    detail,
  };
  return {
    eventSeq: nextSeq,
    lastUpdated: nowStr,
    eventLogs: [evt, ...state.eventLogs].slice(0, 60),
  };
}

/**
 * Pure 1-second simulation tick. Keeps numbers stable, realistic, and bounded.
 */
export function stepSimulationTick(state: PlantState): PlantState {
  const nextTick = state.tickCount + 1;
  const wave = Math.sin(nextTick * 0.45);
  const microWave = Math.cos(nextTick * 0.72);
  const nowStr = formatTimeStamp();

  if (state.esdActive) {
    // Plant safely tripped: temperatures slowly cool down, RPM & shipment remain 0
    const nextR101PV = Math.max(380, Number((state.r101TempPV - 1.2).toFixed(1)));
    const nextH101PV = Math.max(360, Number((state.h101TempPV - 1.5).toFixed(1)));
    const nextR102PV = Math.max(390, Number((state.r102TempPV - 1.1).toFixed(1)));

    return {
      ...state,
      tickCount: nextTick,
      lastUpdated: nowStr,
      r101TempPV: nextR101PV,
      h101TempPV: nextH101PV,
      r102TempPV: nextR102PV,
      furnaceDraftWC: 0.0,
      k101Rpm: 0,
      k101Vibration: 0.2,
    };
  }

  const hasVibFault =
    state.alarms.some((a) => a.tag === 'K-101' && a.severity === 'CRITICAL') ||
    state.faultedEquipmentIds.includes('core-k101');
  // Incomplete combustion drift when AIR FLOW CTRL is OFF
  const airDriftOffset = state.airFlowCtrl ? 0 : 9.2 + wave * 3.8;
  const targetH101 = state.r101TempSP + 12.2 + airDriftOffset;
  const targetR102 = state.r101TempSP + 33.0;
  const targetRpm = Math.round(3500 + state.loadSP * 8.2);

  const nextR101PV = Number(
    (state.r101TempPV + (state.r101TempSP - state.r101TempPV) * 0.25 + wave * 0.35).toFixed(1)
  );
  const nextH101PV = Number(
    (
      state.h101TempPV +
      (targetH101 - state.h101TempPV) * 0.24 +
      microWave * (state.airFlowCtrl ? 0.45 : 1.65)
    ).toFixed(1)
  );
  const nextR102PV = Number(
    (state.r102TempPV + (targetR102 - state.r102TempPV) * 0.2 + wave * 0.4).toFixed(1)
  );
  const nextRpm = Math.round(state.k101Rpm + (targetRpm - state.k101Rpm) * 0.25 + microWave * 8);

  // Firebox draft pressure WC: steady negative draft (-2.4 WC) when ON; rises unstably (+2.4~+4.4 WC) when OFF
  const nextDraftWC = state.furnaceDraft
    ? Number((-2.4 + wave * 0.14).toFixed(2))
    : Number((3.15 + wave * 1.15 + microWave * 0.45).toFixed(2));

  const vibCenter = hasVibFault ? 6.8 : 2.35;
  const nextVib = Number(
    Math.max(0.5, vibCenter + (hasVibFault ? wave * 0.22 : wave * 0.08)).toFixed(2)
  );

  // Update SPC purity history every 2 ticks for crisp living chart without jitter chaos
  let nextSpc = state.spcPurityHistory;
  if (nextTick % 2 === 0) {
    const purityBase = hasVibFault ? 99.56 : state.scenario === 'SURGE' ? 99.64 : 99.71;
    const rawVal = purityBase + wave * 0.075 + microWave * 0.045;
    const clamped = Number(Math.min(99.84, Math.max(99.46, rawVal)).toFixed(3));
    nextSpc = [
      ...state.spcPurityHistory.slice(1),
      { timeLabel: nowStr.slice(3), value: clamped },
    ];
  }

  return {
    ...state,
    tickCount: nextTick,
    lastUpdated: nowStr,
    r101TempPV: nextR101PV,
    h101TempPV: nextH101PV,
    r102TempPV: nextR102PV,
    furnaceDraftWC: nextDraftWC,
    k101Rpm: nextRpm,
    k101Vibration: nextVib,
    spcPurityHistory: nextSpc,
  };
}

/**
 * Closed-loop Action 1: ERP Order Registration -> APS Surge -> SCADA loadSP up
 */
export function applyRegisterErpOrder(state: PlantState, ton: number): PlantState {
  if (!Number.isFinite(ton) || ton <= 0) {
    return state;
  }
  const cleanTon = Math.round(ton);
  const nextLoadSP = Number(Math.min(100, Math.max(state.loadSP + 7.5, 92.5)).toFixed(1));
  const nextTempSP = Number(Math.min(612, Math.max(state.r101TempSP + 2.5, 604.5)).toFixed(1));
  const nextShipment = state.esdActive ? 0 : state.dailyShipmentTon + Math.round(cleanTon * 0.25);
  const nextShipmentDelta = Number((state.shipmentDeltaPct + Math.min(8.5, cleanTon / 400)).toFixed(1));
  const nextInventory = Math.max(40000, state.ghubInventoryTon - Math.round(cleanTon * 0.4));
  const nextInvDelta = Number(((nextInventory - 126877) / 126877 * 100).toFixed(1));

  const newOrder: ErpOrder = {
    id: `ORD-${String(state.eventSeq + 1).slice(-5)}`,
    customer: '신규 긴급 수주 (울산 석유화학단지)',
    product: 'Polymer-Grade Propylene (99.6%)',
    quantityTon: cleanTon,
    status: 'CONFIRMED',
    createdAt: formatTimeStamp(),
  };

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'ERP',
    'APS → SCADA',
    `긴급 수주 등록 (${cleanTon.toLocaleString()} t) → APS 증산 및 SCADA 부하 상향`,
    `수주번호 ${newOrder.id} 등록 완료. APS 시나리오 '긴급 증산(SURGE)' 전환, 간트 바 확장, SCADA loadSP ${nextLoadSP}% / R-101 SP ${nextTempSP}°C 자동 상향.`
  );

  return {
    ...state,
    ...ev,
    ghubInventoryTon: nextInventory,
    inventoryDeltaPct: nextInvDelta,
    dailyShipmentTon: nextShipment,
    shipmentDeltaPct: nextShipmentDelta,
    orders: [newOrder, ...state.orders],
    scenario: 'SURGE',
    ganttRows: buildGanttForScenario('SURGE'),
    loadSP: nextLoadSP,
    r101TempSP: nextTempSP,
  };
}

/**
 * Closed-loop Action 2: K-101 Vibration Fault -> SCADA Alarm -> MES Urgent PdM & OEE drop -> APS 4h PM block
 */
export function applyTriggerK101VibrationFault(state: PlantState): PlantState {
  const nowStr = formatTimeStamp();
  const faultAlarm: ScadaAlarm = {
    id: `ALM-K101-${state.eventSeq + 1}`,
    tag: 'K-101',
    message: 'K-101 압축기 구동측 베어링 진동 고고경보 (6.8 mm/s 초과)',
    severity: 'CRITICAL',
    timestamp: nowStr,
    acknowledged: false,
  };

  const pdmOrder: PdmOrder = {
    id: `PDM-K101-${String(state.eventSeq + 1).slice(-4)}`,
    equipmentTag: 'K-101',
    title: 'K-101 압축기 진동 급등 이상 (6.8 mm/s)',
    severity: 'CRITICAL',
    status: 'OPEN',
    detectedAt: nowStr,
    symptom: 'K-101 구동측(DE) 베어링 진동 6.8 mm/s 급등 — ISO 10816 위험 임계치 초과',
    telemetrySummary: '진동 6.8 mm/s (정상 ≤ 2.8) / RPM 3,840 / 베어링 온도 89.4°C',
    rcaCauses: [
      '구동측 저널 베어링 손상 또는 윤활유 공급 압력 저하(1.1 bar)',
      '압축기 로터 불균형(Unbalance) 및 서지 영역 진입으로 인한 과진동',
      '축 커플링 볼트 이완에 따른 1X/2X 조화 진동 급증',
    ],
    recommendedActions: [
      '즉시 예비 압축기 K-101B 기동 후 부하 절체 수행',
      'APS 자동 편성된 4시간 정비창(13~17시) 내 베어링 교체 및 얼라인먼트 보정',
      '정비 완료 후 [정비 완료·정상화] 버튼으로 진동 2.3 mm/s 복구 확인',
    ],
    estimatedDowntimeHours: 4,
  };

  // Replace any older open K-101 order at top or prepend so it's immediately visible
  const filteredExisting = state.pdmOrders.filter(
    (o) => !(o.equipmentTag === 'K-101' && o.title.includes('진동 급등'))
  );

  const ev = appendEvent(
    state,
    'BOTTOM-UP',
    'SCADA/DCS',
    'MES → APS',
    'K-101 진동 이상 (6.8 mm/s) → 긴급 PdM 발행 & 4h 정비창 자동 삽입',
    `SCADA 고고경보(${faultAlarm.id}) 발령 → MES OEE 73.6% 하락 및 긴급 보전 오더(${pdmOrder.id}) 생성 → APS K-101 13~17시 4시간 정비 블록 자동 삽입.`
  );

  const nextOee: OeeMetrics = {
    total: 73.6,
    availability: 82.4,
    performance: 90.5,
    quality: 98.7,
  };
  const nextFaults = state.faultedEquipmentIds.includes('core-k101')
    ? state.faultedEquipmentIds
    : [...state.faultedEquipmentIds, 'core-k101'];

  return {
    ...state,
    ...ev,
    k101Vibration: 6.8,
    k101Rpm: 3840,
    loadSP: Math.min(state.loadSP, 76.0),
    efficiencyScore: 84.6,
    cqdfIndex: computeCqdfIndex(state.fuelMode, Math.min(state.loadSP, 76.0), nextOee.total, nextFaults.length, state.esdActive),
    mtbfHours: Math.max(640, state.mtbfHours - 240),
    mttrMin: Math.min(125, state.mttrMin + 28),
    oee: nextOee,
    scenario: 'PM_K101',
    ganttRows: buildGanttForScenario('PM_K101'),
    alarms: [faultAlarm, ...state.alarms.filter((a) => a.tag !== 'K-101')],
    pdmOrders: [pdmOrder, ...filteredExisting],
    faultedEquipmentIds: nextFaults,
  };
}

/**
 * Closed-loop Action 3: Resolve PdM Order -> Vibration normalizes (2.3 mm/s), alarms cleared, OEE restored
 */
export function applyResolvePdmOrder(state: PlantState, orderId: string): PlantState {
  const target = state.pdmOrders.find((o) => o.id === orderId);
  if (!target) {
    return state;
  }

  const remainingOrders = state.pdmOrders.filter((o) => o.id !== orderId);
  const remainingAlarms = state.alarms.filter((a) => a.tag !== target.equipmentTag);
  const isK101 = target.equipmentTag === 'K-101';
  const stillHasCriticalAlarm = remainingAlarms.some((a) => a.severity === 'CRITICAL');

  const nextOee: OeeMetrics = stillHasCriticalAlarm
    ? {
        total: Math.min(92.4, Number((state.oee.total + 8.5).toFixed(1))),
        availability: Math.min(96.2, Number((state.oee.availability + 6.5).toFixed(1))),
        performance: Math.min(96.8, Number((state.oee.performance + 3.2).toFixed(1))),
        quality: 99.4,
      }
    : {
        total: 92.4,
        availability: 96.2,
        performance: 96.8,
        quality: 99.4,
      };

  const nextScenario: ApsScenario =
    isK101 && state.scenario === 'PM_K101' ? 'NORMAL' : state.scenario;

  const ev = appendEvent(
    state,
    'BOTTOM-UP',
    'MES/PdM',
    'SCADA → APS',
    `${target.equipmentTag} 예지보전 정비 완료 · 설비 정상화 (${target.id})`,
    isK101
      ? `K-101 베어링 정비 완료. 진동 2.3 mm/s 정상화, SCADA 알람 해제, OEE ${nextOee.total}% 복구 및 정상 운전 스케줄 복원.`
      : `${target.equipmentTag} 점검 및 조치 완료. 관련 알람 해제 및 OEE ${nextOee.total}% 정상 복구.`
  );

  const tagToCoreId: Record<EquipmentTag, string> = {
    'H-101': 'core-h101',
    'R-101': 'core-r101',
    'K-101': 'core-k101',
    'C-201': 'core-c201',
  };
  const nextFaults = state.faultedEquipmentIds.filter((fid) => fid !== tagToCoreId[target.equipmentTag]);
  const nextLoadSP = isK101 && !state.esdActive ? 85.0 : state.loadSP;
  const carbon = computeCarbonIntensity(state.fuelMode, state.airFlowCtrl, nextFaults.length);

  return {
    ...state,
    ...ev,
    pdmOrders: remainingOrders,
    alarms: remainingAlarms,
    k101Vibration: isK101 ? 2.3 : state.k101Vibration,
    k101Rpm: isK101 && !state.esdActive ? 4200 : state.k101Rpm,
    loadSP: nextLoadSP,
    efficiencyScore: stillHasCriticalAlarm ? 93.4 : 98.2,
    cqdfIndex: computeCqdfIndex(state.fuelMode, nextLoadSP, nextOee.total, nextFaults.length, state.esdActive),
    carbonIntensity: carbon.intensity,
    carbonDeltaPct: carbon.delta,
    mtbfHours: Math.min(1480, state.mtbfHours + 180),
    mttrMin: Math.max(32, state.mttrMin - 18),
    oee: nextOee,
    scenario: nextScenario,
    ganttRows: buildGanttForScenario(nextScenario),
    faultedEquipmentIds: nextFaults,
  };
}

/**
 * Closed-loop Action 4: ESD Emergency Interlock Toggle / Normal Reset
 */
export function applyToggleEsdInterlock(state: PlantState, active: boolean): PlantState {
  if (active) {
    const nowStr = formatTimeStamp();
    const esdAlarm: ScadaAlarm = {
      id: `ALM-ESD-${state.eventSeq + 1}`,
      tag: 'SIS/ESD',
      message: '비상차단 인터록(ESD) 작동 — 전 펌프/압축기 정지 및 SV-201 긴급 차단',
      severity: 'CRITICAL',
      timestamp: nowStr,
      acknowledged: false,
    };

    const ev = appendEvent(
      state,
      'SAFETY',
      'SIS/ESD',
      'ALL LAYERS',
      'ESD 비상차단 인터록 작동 (Plant Safe Shutdown)',
      'P-101A/B 펌프 및 K-101A/B 압축기 전면 정지, SV-201 원료 차단밸브 닫힘, 당일 출하량 0 t/d 전환.'
    );

    return {
      ...state,
      ...ev,
      esdActive: true,
      pumps: { p101a: false, p101b: false },
      compressors: { k101a: false, k101b: false },
      valveSV201Open: false,
      airFlowCtrl: false,
      furnaceDraft: false,
      dailyShipmentTon: 0,
      shipmentDeltaPct: -100.0,
      loadSP: 0,
      k101Rpm: 0,
      k101Vibration: 0.2,
      efficiencyScore: 42.0,
      cqdfIndex: 54.0,
      furnaceDraftWC: 0.0,
      mtbfHours: Math.max(520, state.mtbfHours - 300),
      mttrMin: Math.min(150, state.mttrMin + 45),
      oee: {
        total: 38.5,
        availability: 40.0,
        performance: 0,
        quality: 99.4,
      },
      alarms: [esdAlarm, ...state.alarms.filter((a) => a.tag !== 'SIS/ESD')],
      kosmoMetrics: computeKosmoMetrics(state.placedAssets, state.darkFactoryMode, true),
    };
  }

  // NORMAL RESET
  const ev = appendEvent(
    state,
    'SAFETY',
    'SIS/ESD',
    'ALL LAYERS',
    '정상 상태 복구 (NORMAL RESET) — 전 계통 운전 재개',
    'ESD 인터록 해제, P-101A/K-101A 기동 및 SV-201 개방, 당일 출하량 1,680 t/d 및 OEE 92.4% 정상 복귀.'
  );
  const carbon = computeCarbonIntensity(state.fuelMode, true, 0);

  return {
    ...state,
    ...ev,
    esdActive: false,
    pumps: { p101a: true, p101b: false },
    compressors: { k101a: true, k101b: false },
    valveSV201Open: true,
    airFlowCtrl: true,
    furnaceDraft: true,
    furnaceDraftWC: -2.4,
    dailyShipmentTon: 1680,
    shipmentDeltaPct: -2.4,
    efficiencyScore: 98.2,
    cqdfIndex: computeCqdfIndex(state.fuelMode, 85.0, 92.4, 0, false),
    carbonIntensity: carbon.intensity,
    carbonDeltaPct: carbon.delta,
    mtbfHours: 1420,
    mttrMin: 38,
    r101TempSP: 602.0,
    r101TempPV: 602.4,
    h101TempPV: 614.5,
    r102TempPV: 635.2,
    loadSP: 85.0,
    k101Rpm: 4200,
    k101Vibration: 2.4,
    scenario: 'NORMAL',
    ganttRows: buildGanttForScenario('NORMAL'),
    oee: {
      total: 92.4,
      availability: 96.2,
      performance: 96.8,
      quality: 99.4,
    },
    alarms: [],
    pdmOrders: createInitialPdmOrders(),
    faultedEquipmentIds: [],
    kosmoMetrics: computeKosmoMetrics(state.placedAssets, state.darkFactoryMode, false),
  };
}

export function applyAdjustInventory(state: PlantState, deltaTon: number): PlantState {
  const nextInventory = Math.max(20000, Math.min(220000, state.ghubInventoryTon + deltaTon));
  const nextInvDelta = Number((((nextInventory - 126877) / 126877) * 100).toFixed(1));
  const isShipment = deltaTon < 0;
  const nextShipment =
    isShipment && !state.esdActive
      ? state.dailyShipmentTon + Math.round(Math.abs(deltaTon) * 0.05)
      : state.dailyShipmentTon;
  const nextShipmentDelta =
    isShipment && !state.esdActive
      ? Number((state.shipmentDeltaPct + 3.2).toFixed(1))
      : state.shipmentDeltaPct;

  const label = deltaTon > 0 ? `프로판 입고 (+${(deltaTon / 1000).toFixed(0)}kt)` : `원료 출하 (${(deltaTon / 1000).toFixed(0)}kt)`;
  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'ERP/G-HUB',
    'APS',
    `G-Hub 저장량 갱신: ${label}`,
    `울산 지허브 총 저장량 ${nextInventory.toLocaleString()} t (${nextInvDelta >= 0 ? '+' : ''}${nextInvDelta}%) 반영 완료.`
  );

  return {
    ...state,
    ...ev,
    ghubInventoryTon: nextInventory,
    inventoryDeltaPct: nextInvDelta,
    dailyShipmentTon: nextShipment,
    shipmentDeltaPct: nextShipmentDelta,
  };
}

export function applySetFuelMode(state: PlantState, fuelMode: FuelMode): PlantState {
  const cfg = computeCarbonIntensity(fuelMode, state.airFlowCtrl, state.faultedEquipmentIds.length);
  const nextCqdf = computeCqdfIndex(
    fuelMode,
    state.loadSP,
    state.oee.total,
    state.faultedEquipmentIds.length,
    state.esdActive
  );

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'ERP/ENERGY',
    'SCADA/H-101',
    `연료 운전 모드 전환: ${fuelMode}`,
    `H-101 가열로 연료 공급 계통을 ${fuelMode} 모드로 전환 — 탄소 집적도 ${cfg.intensity} tCO2/t (${cfg.delta > 0 ? '+' : ''}${cfg.delta}%), CQDF ${nextCqdf} 반영.`
  );

  return {
    ...state,
    ...ev,
    fuelMode,
    cqdfIndex: nextCqdf,
    carbonIntensity: cfg.intensity,
    carbonDeltaPct: cfg.delta,
  };
}

export function applyApsScenario(state: PlantState, scenario: ApsScenario): PlantState {
  const scenarioNames: Record<ApsScenario, string> = {
    NORMAL: '현재 실적 (NORMAL)',
    SURGE: '긴급 증산 (SURGE)',
    PM_K101: 'K-101 예방정비 4h (PM_K101)',
    REGEN_EARLY: '촉매 조기재생 (REGEN_EARLY)',
  };

  const loadByScenario: Record<ApsScenario, number> = {
    NORMAL: 85.0,
    SURGE: 95.0,
    PM_K101: 76.0,
    REGEN_EARLY: 88.0,
  };

  const tempByScenario: Record<ApsScenario, number> = {
    NORMAL: 602.0,
    SURGE: 605.5,
    PM_K101: 598.0,
    REGEN_EARLY: 603.2,
  };

  const nextLoad = state.esdActive ? 0 : loadByScenario[scenario];
  const nextTemp = tempByScenario[scenario];

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'APS',
    'MES → SCADA',
    `APS What-if 시나리오 전환: ${scenarioNames[scenario]}`,
    `24시간 유한능력 간트 스케줄 재편성 완료 (목표 부하 ${nextLoad}%, R-101 목표온도 ${nextTemp}°C).`
  );

  return {
    ...state,
    ...ev,
    scenario,
    ganttRows: buildGanttForScenario(scenario),
    loadSP: nextLoad,
    r101TempSP: nextTemp,
  };
}

export function applyDispatchApsSchedule(
  state: PlantState,
  loadSP: number,
  r101TempSP: number
): PlantState {
  const clampedLoad = Number(Math.min(105, Math.max(40, loadSP)).toFixed(1));
  const clampedTemp = Number(Math.min(625, Math.max(580, r101TempSP)).toFixed(1));
  const nextShipment = state.esdActive
    ? 0
    : Math.round(1680 * (clampedLoad / 85.0));

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'APS',
    'SCADA/DCS',
    `확정 생산 스케줄 하달 (부하 ${clampedLoad}% / R-101 ${clampedTemp}°C)`,
    `APS 확정 스케줄을 DCS 제어 루프에 하달 완료. 예상 일일 출하량 ${nextShipment.toLocaleString()} t/d 동기화.`
  );

  return {
    ...state,
    ...ev,
    loadSP: state.esdActive ? 0 : clampedLoad,
    r101TempSP: clampedTemp,
    dailyShipmentTon: nextShipment,
  };
}

export function applyIssuePdmOrder(state: PlantState, equipmentTag: EquipmentTag): PlantState {
  const nowStr = formatTimeStamp();
  const catalog: Record<
    EquipmentTag,
    { title: string; symptom: string; telemetry: string; causes: string[]; actions: string[]; downtime: number }
  > = {
    'H-101': {
      title: 'H-101 가열로 긴급 점검 오더 (H-101 Furnace)',
      symptom: '버너 복사부 국부 과열 및 연소 공기비 편차 감지',
      telemetry: `H-101 출구 ${state.h101TempPV}°C / Draft ${state.furnaceDraft ? '정상' : '차단'}`,
      causes: ['버너 팁 코킹 누적', '연료 압력 제어 밸브 헌팅'],
      actions: ['열화상 카메라 국부 점검', '예비 버너 절체 및 팁 클리닝'],
      downtime: 2,
    },
    'R-101': {
      title: 'R-101 PDH 반응기 촉매 점검 (R-101 Reactor)',
      symptom: '반응기 베드 차압 상승 및 전환율 미세 저하 감지',
      telemetry: `R-101 PV ${state.r101TempPV}°C (SP ${state.r101TempSP}°C) / 부하 ${state.loadSP}%`,
      causes: ['촉매 표면 탄소 침적(Coking) 가속', '분배기 국부 편류 현상'],
      actions: ['CCR 촉매 순환 속도 증속', '조기 재생 시나리오(REGEN_EARLY) 검토'],
      downtime: 3,
    },
    'K-101': {
      title: 'K-101 압축기 긴급 점검 오더 (K-101 Compressor)',
      symptom: '압축기 베어링 진동 상승 및 토출 압력 미세 맥동 감지',
      telemetry: `K-101 진동 ${state.k101Vibration} mm/s / ${state.k101Rpm} RPM`,
      causes: ['베어링 윤활유 점도 저하', '서지 방지 밸브 응답 지연'],
      actions: ['윤활유 계통 점검', 'K-101B 예비기 스탠바이 확인'],
      downtime: 4,
    },
    'C-201': {
      title: 'C-201 프로필렌 정류탑 이상 (C-201 Splitter)',
      symptom: '정류탑 상부 환류비 변동 및 프로필렌 순도 하한선 근접',
      telemetry: `최근 SPC 순도 ${state.spcPurityHistory[state.spcPurityHistory.length - 1]?.value.toFixed(3) ?? '99.650'}% (LCL 99.50%)`,
      causes: ['리보일러 스팀 유량 헌팅', '트레이 파울링으로 인한 분리 효율 저하'],
      actions: ['환류 드럼 레벨 및 스팀 제어밸브 점검', '온라인 GC 분석기 교정 확인'],
      downtime: 2,
    },
  };

  const info = catalog[equipmentTag];
  const newOrder: PdmOrder = {
    id: `PDM-${equipmentTag}-${String(state.eventSeq + 1).slice(-4)}`,
    equipmentTag,
    title: info.title,
    severity: 'CRITICAL',
    status: 'OPEN',
    detectedAt: nowStr,
    symptom: info.symptom,
    telemetrySummary: info.telemetry,
    rcaCauses: info.causes,
    recommendedActions: info.actions,
    estimatedDowntimeHours: info.downtime,
  };

  const newAlarm: ScadaAlarm = {
    id: `ALM-${equipmentTag}-${state.eventSeq + 1}`,
    tag: equipmentTag,
    message: `${info.title} — 현장 보전팀 출동 요청`,
    severity: 'HIGH',
    timestamp: nowStr,
    acknowledged: false,
  };

  const ev = appendEvent(
    state,
    'BOTTOM-UP',
    'MES',
    'MAINTENANCE',
    `${equipmentTag} 긴급 보전 작업 오더 발행 (${newOrder.id})`,
    `${info.symptom}. 예상 정비 소요 ${info.downtime}시간.`
  );

  return {
    ...state,
    ...ev,
    pdmOrders: [newOrder, ...state.pdmOrders],
    alarms: [newAlarm, ...state.alarms],
  };
}

/**
 * SCADA Remote Control Actions (Single Source of Truth)
 */
export function applyTogglePump(state: PlantState, pump: 'p101a' | 'p101b'): PlantState {
  if (state.esdActive) return state;
  const nextVal = !state.pumps[pump];
  const tag = pump === 'p101a' ? 'P-101A' : 'P-101B';
  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'SCADA/HMI',
    'PLC/FIELD',
    `${tag} 피드 펌프 원격 ${nextVal ? '기동(RUN)' : '정지(STOP)'}`,
    `중앙제어실 P&ID 조작으로 ${tag} 펌프 상태를 ${nextVal ? 'RUN' : 'STOP'}으로 전환 완료.`
  );
  return {
    ...state,
    ...ev,
    pumps: { ...state.pumps, [pump]: nextVal },
  };
}

export function applyToggleCompressor(state: PlantState, comp: 'k101a' | 'k101b'): PlantState {
  if (state.esdActive) return state;
  const isTargetRunning = state.compressors[comp];
  // Clicking Standby switches duty cleanly (K-101A <-> K-101B); clicking active toggles standby on
  const nextCompressors =
    comp === 'k101a'
      ? { k101a: !isTargetRunning, k101b: isTargetRunning }
      : { k101a: isTargetRunning, k101b: !isTargetRunning };

  const activeTag = nextCompressors.k101a ? 'K-101A' : 'K-101B';
  const standbyTag = nextCompressors.k101a ? 'K-101B' : 'K-101A';

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'SCADA/HMI',
    'DCS/COMPRESSOR',
    `압축기 교대 운전 전환 (${activeTag} RUN / ${standbyTag} Standby)`,
    `SCADA HMI에서 ${activeTag} 압축기 가동 및 ${standbyTag} 예비 대기 모드로 절체 완료.`
  );

  // Switching from faulted K-101A to healthy standby K-101B lowers vibration immediately
  const nextVib =
    activeTag === 'K-101B' && state.k101Vibration > 4.5 ? 2.6 : state.k101Vibration;

  return {
    ...state,
    ...ev,
    compressors: nextCompressors,
    k101Vibration: nextVib,
  };
}

export function applyToggleValveSV201(state: PlantState): PlantState {
  if (state.esdActive) return state;
  const nextOpen = !state.valveSV201Open;
  const nextShipment = nextOpen ? Math.round(1680 * (state.loadSP / 85.0)) : 0;

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'SCADA/HMI',
    'PLC/SV-201',
    `스위칭 밸브 SV-201 원격 ${nextOpen ? '개방(OPEN)' : '차단(CLOSED)'}`,
    `공정가스 이송 밸브 SV-201을 ${nextOpen ? 'OPEN' : 'CLOSED'} 상태로 전환 — 당일 출하량 ${nextShipment.toLocaleString()} t/d 반영.`
  );

  return {
    ...state,
    ...ev,
    valveSV201Open: nextOpen,
    dailyShipmentTon: nextShipment,
  };
}

export function applyToggleAirFlowCtrl(state: PlantState): PlantState {
  if (state.esdActive) return state;
  const next = !state.airFlowCtrl;
  const carbon = computeCarbonIntensity(state.fuelMode, next, state.faultedEquipmentIds.length);
  const nextH101 = next
    ? Number((state.r101TempSP + 12.2).toFixed(1))
    : Number((state.h101TempPV + 8.6).toFixed(1));
  const ev = appendEvent(
    state,
    next ? 'TOP-DOWN' : 'BOTTOM-UP',
    'SCADA/HMI',
    'DCS/H-101 → ERP',
    `연소 공기 유량 제어(AIR FLOW CTRL) ${next ? 'AUTO 복귀' : 'OFF (불완전 연소 주의)'}`,
    next
      ? `H-101 연소 공기비 자동 제어 복구 — H-101 온도 안정화 및 탄소 집적도(PCF) ${carbon.intensity} tCO2/t 정상화.`
      : `공기 유량 제어 해제 → 불완전 연소로 H-101 온도 편차(+8.6°C) 확대 및 ERP 탄소 집적도(PCF) ${carbon.intensity} tCO2/t 상승.`
  );
  return {
    ...state,
    ...ev,
    airFlowCtrl: next,
    h101TempPV: nextH101,
    carbonIntensity: carbon.intensity,
    carbonDeltaPct: carbon.delta,
  };
}

export function applyToggleFurnaceDraft(state: PlantState): PlantState {
  if (state.esdActive) return state;
  const next = !state.furnaceDraft;
  const nowStr = formatTimeStamp();
  const nextDraftWC = next ? -2.4 : 3.45;
  const nextAlarms = next
    ? state.alarms.filter((a) => a.tag !== 'H-101 DRAFT')
    : [
        {
          id: `ALM-DRAFT-${state.eventSeq + 1}`,
          tag: 'H-101 DRAFT',
          message: `H-101 가열로 노내 압력 상승/불안정 (+${nextDraftWC.toFixed(2)} WC · 통풍 제어 OFF)`,
          severity: 'HIGH' as const,
          timestamp: nowStr,
          acknowledged: false,
        },
        ...state.alarms.filter((a) => a.tag !== 'H-101 DRAFT'),
      ];

  const ev = appendEvent(
    state,
    next ? 'TOP-DOWN' : 'BOTTOM-UP',
    'SCADA/HMI',
    'DCS/H-101',
    `가열로 통풍압 제어(FURNACE DRAFT) ${next ? 'AUTO 복귀' : 'OFF (노내압 상승 경보)'}`,
    next
      ? `H-101 연소실 Draft 댐퍼 자동 제어 복귀 — 노내 압력 -2.40 WC 안정화 및 경보 해제.`
      : `가열로 통풍 제어 해제 → 노내 압력 +${nextDraftWC.toFixed(2)} WC 상승·불안정 변동 및 SCADA 주의 경보 발령.`
  );
  return {
    ...state,
    ...ev,
    furnaceDraft: next,
    furnaceDraftWC: nextDraftWC,
    alarms: nextAlarms,
  };
}

export function applySetR101TempSP(state: PlantState, temp: number): PlantState {
  const clamped = Number(Math.min(630, Math.max(575, temp)).toFixed(1));
  const isOverTemp = clamped > 622.0;

  if (isOverTemp) {
    const nowStr = formatTimeStamp();
    const alreadyHasHiTempAlarm = state.alarms.some((a) => a.tag === 'R-101' && a.severity === 'CRITICAL');
    const alreadyHasHiTempPdm = state.pdmOrders.some(
      (o) => o.equipmentTag === 'R-101' && o.title.includes('고온')
    );

    const nextAlarms = alreadyHasHiTempAlarm
      ? state.alarms
      : [
          {
            id: `ALM-R101-HI-${state.eventSeq + 1}`,
            tag: 'R-101',
            message: `R-101 PDH 반응기 고온 경보 (SP ${clamped.toFixed(1)}°C > 622.0°C 임계 초과)`,
            severity: 'CRITICAL' as const,
            timestamp: nowStr,
            acknowledged: false,
          },
          ...state.alarms,
        ];

    const nextPdmOrders = alreadyHasHiTempPdm
      ? state.pdmOrders
      : [
          {
            id: `PDM-R101-${String(state.eventSeq + 1).slice(-4)}`,
            equipmentTag: 'R-101' as const,
            title: `R-101 반응기 고온 경보 (${clamped.toFixed(1)}°C 초과)`,
            severity: 'CRITICAL' as const,
            status: 'OPEN' as const,
            detectedAt: nowStr,
            symptom: `R-101 목표온도 SP ${clamped.toFixed(1)}°C 설정 — 촉매 과열 임계치(622°C) 초과 감지`,
            telemetrySummary: `R-101 SP ${clamped.toFixed(1)}°C / PV ${state.r101TempPV.toFixed(1)}°C / H-101 ${state.h101TempPV.toFixed(1)}°C`,
            rcaCauses: [
              '반응기 목표온도 과상향(622°C 초과)으로 인한 촉매 소결(Sintering) 및 급격한 코킹 위험',
              'H-101 가열로 열부하 과다 투입에 따른 반응 베드 국부 핫스팟(Hot Spot) 발생',
            ],
            recommendedActions: [
              'R-101 SP를 즉시 605°C 이하 안전 운전 구간으로 하향 조정',
              'CCR 촉매 순환량 점검 및 R-101 베드 온도 프로파일 모니터링',
            ],
            estimatedDowntimeHours: 3,
          },
          ...state.pdmOrders,
        ];

    const ev = appendEvent(
      state,
      'BOTTOM-UP',
      'SCADA/DCS',
      'MES/PdM',
      `R-101 고온 경보 자동 발령 (SP ${clamped.toFixed(1)}°C) → MES 긴급 PdM 생성`,
      `R-101 설정온도가 622.0°C를 초과하여 SCADA 고온 알람 및 MES 긴급 예지보전 작업 오더를 자동 발행했습니다.`
    );

    return {
      ...state,
      ...ev,
      r101TempSP: clamped,
      efficiencyScore: Math.min(state.efficiencyScore, 88.5),
      alarms: nextAlarms,
      pdmOrders: nextPdmOrders,
    };
  }

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'SCADA/HMI',
    'DCS/R-101',
    `R-101 반응기 목표온도(SP) 조정: ${clamped.toFixed(1)}°C`,
    `SCADA 하단 컨트롤 바에서 R-101 SP를 ${clamped.toFixed(1)}°C로 변경 완료.`
  );

  return {
    ...state,
    ...ev,
    r101TempSP: clamped,
  };
}

export function applySetLoadSP(state: PlantState, load: number): PlantState {
  const clamped = Number(Math.min(110, Math.max(50, load)).toFixed(1));
  const nextShipment =
    state.esdActive || !state.valveSV201Open ? 0 : Math.round(1680 * (clamped / 85.0));

  const ev = appendEvent(
    state,
    'TOP-DOWN',
    'SCADA/HMI',
    'DCS/APS',
    `플랜트 목표 부하(LOAD SP) 조정: ${clamped.toFixed(1)}%`,
    `SCADA 컨트롤 바에서 공정 부하를 ${clamped.toFixed(1)}%로 설정 — 예상 출하량 ${nextShipment.toLocaleString()} t/d 연동.`
  );

  return {
    ...state,
    ...ev,
    loadSP: state.esdActive ? 0 : clamped,
    dailyShipmentTon: nextShipment,
  };
}

export function applyAckAllAlarms(state: PlantState): PlantState {
  if (state.alarms.length === 0) return state;
  const ev = appendEvent(
    state,
    'SAFETY',
    'SCADA/HMI',
    'ALARM_MGR',
    `전체 알람 인지 완료 (Ack All · ${state.alarms.length}건)`,
    '중앙제어실 운전원이 활성 SCADA 경보를 일괄 인지(Acknowledge) 처리했습니다.'
  );
  return {
    ...state,
    ...ev,
    alarms: state.alarms.map((a) => ({ ...a, acknowledged: true })),
  };
}

export function applyAckTopAlarm(state: PlantState): PlantState {
  const idx = state.alarms.findIndex((a) => !a.acknowledged);
  if (idx === -1) return state;
  const target = state.alarms[idx];
  const nextAlarms = state.alarms.map((a, i) => (i === idx ? { ...a, acknowledged: true } : a));
  const ev = appendEvent(
    state,
    'SAFETY',
    'SCADA/HMI',
    'ALARM_MGR',
    `최상위 알람 인지 완료 (Ack Top · ${target.tag})`,
    `경보 ${target.id} (${target.message}) 인지 처리 완료.`
  );
  return {
    ...state,
    ...ev,
    alarms: nextAlarms,
  };
}

/**
 * 3D Internal Plant Dynamic Asset Placement Actions
 */
export function applyAddPlacedAsset(
  state: PlantState,
  kind: PaletteAssetKind,
  position: [number, number, number],
  explicitId?: string
): { nextState: PlantState; createdId: string } {
  const typeMap: Record<PaletteAssetKind, PlacedAsset['type']> = {
    Reactor: 'REACTOR',
    Compressor: 'COMPRESSOR',
    Tank: 'TANK',
    Robot: 'ROBOT',
    Drone: 'DRONE',
    Sensor: 'IIOT_SENSOR',
    Pump: 'PUMP',
    AMR: 'AMR',
    SafetyPLC: 'SAFETY_INTERLOCK',
  };
  const labelMap: Record<PaletteAssetKind, string> = {
    Reactor: '보조 반응기 R-20X',
    Compressor: '보조 압축기 K-20X',
    Tank: '버퍼 탱크 V-20X',
    Robot: '자율 순찰 로봇 SPOT',
    Drone: '감시 드론 DRN',
    Sensor: 'IIoT 복합 센서',
    Pump: '이송 펌프 P-20X',
    AMR: '물류 자율이송 AMR',
    SafetyPLC: '안전 인터록 SIS PLC',
  };

  const count = state.placedAssets.filter((a) => a.paletteKind === kind).length + 1;
  const createdId = explicitId ?? `dyn-${kind.toLowerCase()}-${state.eventSeq + 1}`;
  const asset: PlacedAsset = {
    id: createdId,
    type: typeMap[kind],
    paletteKind: kind,
    label: `${labelMap[kind]}-${String(count).padStart(2, '0')}`,
    zone:
      state.internal3dZone === 'ghub'
        ? '지허브 저장동'
        : state.internal3dZone === 'ket'
          ? 'KET LNG 터미널동'
          : state.internal3dZone === 'gps'
            ? 'GPS 복합발전동'
            : '3D PDH 공정동',
    position,
    active: true,
    isDynamic: true,
  };

  const nextAssets = [...state.placedAssets, asset];
  const nextKosmo = computeKosmoMetrics(nextAssets, state.darkFactoryMode, state.esdActive);
  const ev = appendEvent(
    state,
    'TOP-DOWN',
    '3D_TWIN',
    'KOSMO_ENGINE',
    `3D 설비 배치 추가: ${asset.label} (${kind})`,
    `좌표 (${position[0].toFixed(1)}, ${position[2].toFixed(1)}) 배치 완료 — KOSMO Lv.${nextKosmo.kosmoLevel} (무인화 ${nextKosmo.unmannedRate}%, 안전 인터록 ${nextKosmo.safetyInterlockScore}%).`
  );

  return {
    createdId,
    nextState: {
      ...state,
      ...ev,
      placedAssets: nextAssets,
      kosmoMetrics: nextKosmo,
    },
  };
}

export function applyMovePlacedAsset(
  state: PlantState,
  id: string,
  position: [number, number, number]
): PlantState {
  const target = state.placedAssets.find((a) => a.id === id);
  if (!target) return state;
  const nextAssets = state.placedAssets.map((a) => (a.id === id ? { ...a, position } : a));
  const ev = appendEvent(
    state,
    'TOP-DOWN',
    '3D_TWIN',
    'LAYOUT',
    `3D 설비 위치 이동: ${target.label}`,
    `배치 좌표를 (${position[0].toFixed(1)}, ${position[2].toFixed(1)})으로 갱신했습니다.`
  );
  return {
    ...state,
    ...ev,
    placedAssets: nextAssets,
  };
}

export function applyRemovePlacedAsset(state: PlantState, id: string): PlantState {
  const target = state.placedAssets.find((a) => a.id === id);
  if (!target || !target.isDynamic) return state;
  const nextAssets = state.placedAssets.filter((a) => a.id !== id);
  const nextFaults = state.faultedEquipmentIds.filter((f) => f !== id);
  const nextKosmo = computeKosmoMetrics(nextAssets, state.darkFactoryMode, state.esdActive);
  const ev = appendEvent(
    state,
    'TOP-DOWN',
    '3D_TWIN',
    'KOSMO_ENGINE',
    `3D 배치 설비 삭제: ${target.label}`,
    `설비 제거 완료 — KOSMO Lv.${nextKosmo.kosmoLevel} (무인화 ${nextKosmo.unmannedRate}%, IIoT ${nextKosmo.iiotCoverage}%).`
  );
  return {
    ...state,
    ...ev,
    placedAssets: nextAssets,
    faultedEquipmentIds: nextFaults,
    kosmoMetrics: nextKosmo,
  };
}

/**
 * 3D Equipment Fault Simulation Toggle (recalculates OEE, CQDF, PCF, MTBF/MTTR, and issues/resolves MES PdM)
 */
export function applyToggleEquipmentFault(
  state: PlantState,
  equipmentId: string,
  equipmentLabel: string
): PlantState {
  const isCurrentlyFaulted = state.faultedEquipmentIds.includes(equipmentId);
  const nowStr = formatTimeStamp();

  const resolveTag = (): EquipmentTag => {
    const upper = `${equipmentId} ${equipmentLabel}`.toUpperCase();
    if (upper.includes('H-101') || upper.includes('FURNACE')) return 'H-101';
    if (upper.includes('R-101') || upper.includes('R-102') || upper.includes('REACTOR')) return 'R-101';
    if (upper.includes('C-201') || upper.includes('TANK') || upper.includes('GH-TK')) return 'C-201';
    return 'K-101';
  };
  const equipTag = resolveTag();
  const faultPdmId = `PDM-3D-${equipmentId.toUpperCase()}`;

  if (!isCurrentlyFaulted) {
    const nextFaults = [...state.faultedEquipmentIds, equipmentId];
    const faultCount = nextFaults.length;
    const nextAvail = Number(Math.max(58.0, 96.2 - faultCount * 11.4).toFixed(1));
    const nextPerf = Number(Math.max(64.0, 96.8 - faultCount * 5.8).toFixed(1));
    const nextQual = Number(Math.max(97.5, 99.4 - faultCount * 0.4).toFixed(1));
    const nextTotal = Number(((nextAvail * nextPerf * nextQual) / 10000).toFixed(1));
    const nextCqdf = computeCqdfIndex(state.fuelMode, state.loadSP, nextTotal, faultCount, state.esdActive);
    const carbon = computeCarbonIntensity(state.fuelMode, state.airFlowCtrl, faultCount);

    const pdmOrder: PdmOrder = {
      id: faultPdmId,
      equipmentTag: equipTag,
      title: `[3D 고장 시뮬레이션] ${equipmentLabel} 긴급 이상 발생`,
      severity: 'CRITICAL',
      status: 'OPEN',
      detectedAt: nowStr,
      symptom: `3D 디지털트윈 설비(${equipmentLabel}) 강제 고장 주입 — 전사 OEE ${nextTotal}%·CQDF ${nextCqdf}·PCF ${carbon.intensity} 연동 반영`,
      telemetrySummary: `설비 ID ${equipmentId} / OEE ${nextTotal}% / CQDF ${nextCqdf} / PCF ${carbon.intensity} tCO2/t`,
      rcaCauses: [
        `${equipmentLabel} 핵심 구동부·센서 계통 이상 신호 감지`,
        '공정 부하 불균형으로 인한 연료 효율 저하 및 단위 제조원가(CQDF) 상승',
        '예비 계통 절체 및 현장 긴급 정비 작업 오더 수행 필요',
      ],
      recommendedActions: [
        `${equipmentLabel} 현장 안전 격리(LOTO) 및 표준절차서(SOP) 점검 수행`,
        '예비 설비 절체 후 진동·온도·압력 정상 범위 복귀 확인',
        '조치 완료 후 [정비 완료·정상화] 또는 3D 패널 [정상 복구] 실행',
      ],
      estimatedDowntimeHours: 3,
    };

    const faultAlarm: ScadaAlarm = {
      id: `ALM-3D-${equipmentId}-${state.eventSeq + 1}`,
      tag: equipTag,
      message: `3D 설비 고장 감지: ${equipmentLabel} — MES 긴급 PdM 자동 발행`,
      severity: 'CRITICAL',
      timestamp: nowStr,
      acknowledged: false,
    };

    const ev = appendEvent(
      state,
      'BOTTOM-UP',
      '3D_TWIN',
      'MES → ERP',
      `3D 설비 고장 전환: ${equipmentLabel} → OEE ${nextTotal}% · CQDF ${nextCqdf}`,
      `${equipmentLabel} 고장 상태로 전환. 바닥 적색 경고 링 점등, OEE ${nextTotal}% 하락, CQDF ${nextCqdf}, PCF ${carbon.intensity} tCO2/t 재산출 및 긴급 PdM(${faultPdmId}) 발행.`
    );

    return {
      ...state,
      ...ev,
      faultedEquipmentIds: nextFaults,
      k101Vibration: equipmentId === 'core-k101' ? 6.8 : state.k101Vibration,
      efficiencyScore: Number(Math.max(62, 98.2 - faultCount * 9.5).toFixed(1)),
      cqdfIndex: nextCqdf,
      carbonIntensity: carbon.intensity,
      carbonDeltaPct: carbon.delta,
      mtbfHours: Math.max(580, state.mtbfHours - 190),
      mttrMin: Math.min(130, state.mttrMin + 22),
      oee: {
        total: nextTotal,
        availability: nextAvail,
        performance: nextPerf,
        quality: nextQual,
      },
      pdmOrders: [pdmOrder, ...state.pdmOrders.filter((o) => o.id !== faultPdmId)],
      alarms: [faultAlarm, ...state.alarms],
    };
  }

  // Restore equipment to normal
  const nextFaults = state.faultedEquipmentIds.filter((f) => f !== equipmentId);
  const faultCount = nextFaults.length;
  const nextAvail = faultCount === 0 ? 96.2 : Number(Math.max(58.0, 96.2 - faultCount * 11.4).toFixed(1));
  const nextPerf = faultCount === 0 ? 96.8 : Number(Math.max(64.0, 96.8 - faultCount * 5.8).toFixed(1));
  const nextQual = faultCount === 0 ? 99.4 : Number(Math.max(97.5, 99.4 - faultCount * 0.4).toFixed(1));
  const nextTotal = faultCount === 0 ? 92.4 : Number(((nextAvail * nextPerf * nextQual) / 10000).toFixed(1));
  const nextCqdf = computeCqdfIndex(state.fuelMode, state.loadSP, nextTotal, faultCount, state.esdActive);
  const carbon = computeCarbonIntensity(state.fuelMode, state.airFlowCtrl, faultCount);

  const ev = appendEvent(
    state,
    'BOTTOM-UP',
    '3D_TWIN',
    'MES → ERP',
    `3D 설비 정상 복구: ${equipmentLabel} → OEE ${nextTotal}% · CQDF ${nextCqdf}`,
    `${equipmentLabel} 정상 상태 복귀 완료. 경고 링 소등, OEE ${nextTotal}%, CQDF ${nextCqdf}, PCF ${carbon.intensity} tCO2/t 정상 복원.`
  );

  return {
    ...state,
    ...ev,
    faultedEquipmentIds: nextFaults,
    k101Vibration: equipmentId === 'core-k101' ? 2.3 : state.k101Vibration,
    efficiencyScore: faultCount === 0 ? 98.2 : Number(Math.max(62, 98.2 - faultCount * 9.5).toFixed(1)),
    cqdfIndex: nextCqdf,
    carbonIntensity: carbon.intensity,
    carbonDeltaPct: carbon.delta,
    mtbfHours: faultCount === 0 ? 1420 : Math.min(1420, state.mtbfHours + 190),
    mttrMin: faultCount === 0 ? 38 : Math.max(38, state.mttrMin - 22),
    oee: {
      total: nextTotal,
      availability: nextAvail,
      performance: nextPerf,
      quality: nextQual,
    },
    pdmOrders: state.pdmOrders.filter((o) => o.id !== faultPdmId),
    alarms: state.alarms.filter((a) => !a.id.startsWith(`ALM-3D-${equipmentId}-`)),
  };
}

/**
 * Cloud Sync & JSON Backup Snapshot Restore + Event Logger
 */
export function applyLogSyncEvent(
  state: PlantState,
  title: string,
  detail: string
): PlantState {
  const ev = appendEvent(state, 'TOP-DOWN', 'CLOUD_SYNC', 'ALL LAYERS', title, detail);
  return { ...state, ...ev };
}

export function applyImportPlantSnapshot(
  state: PlantState,
  raw: Partial<PlantState>,
  sourceLabel: string
): PlantState {
  const mergedAssets = Array.isArray(raw.placedAssets) ? raw.placedAssets : state.placedAssets;
  const mergedDark = typeof raw.darkFactoryMode === 'boolean' ? raw.darkFactoryMode : state.darkFactoryMode;
  const mergedEsd = typeof raw.esdActive === 'boolean' ? raw.esdActive : state.esdActive;
  const mergedFuel = raw.fuelMode ?? state.fuelMode;
  const mergedLoad = typeof raw.loadSP === 'number' ? raw.loadSP : state.loadSP;
  const mergedFaults = Array.isArray(raw.faultedEquipmentIds)
    ? raw.faultedEquipmentIds
    : state.faultedEquipmentIds;
  const mergedOee = raw.oee ?? state.oee;

  const nextBase: PlantState = {
    ...state,
    ghubInventoryTon: typeof raw.ghubInventoryTon === 'number' ? raw.ghubInventoryTon : state.ghubInventoryTon,
    inventoryDeltaPct: typeof raw.inventoryDeltaPct === 'number' ? raw.inventoryDeltaPct : state.inventoryDeltaPct,
    dailyShipmentTon: typeof raw.dailyShipmentTon === 'number' ? raw.dailyShipmentTon : state.dailyShipmentTon,
    shipmentDeltaPct: typeof raw.shipmentDeltaPct === 'number' ? raw.shipmentDeltaPct : state.shipmentDeltaPct,
    efficiencyScore: typeof raw.efficiencyScore === 'number' ? raw.efficiencyScore : state.efficiencyScore,
    cqdfIndex:
      typeof raw.cqdfIndex === 'number'
        ? raw.cqdfIndex
        : computeCqdfIndex(mergedFuel, mergedLoad, mergedOee.total, mergedFaults.length, mergedEsd),
    carbonIntensity: typeof raw.carbonIntensity === 'number' ? raw.carbonIntensity : state.carbonIntensity,
    carbonDeltaPct: typeof raw.carbonDeltaPct === 'number' ? raw.carbonDeltaPct : state.carbonDeltaPct,
    fuelMode: mergedFuel,
    orders: Array.isArray(raw.orders) ? raw.orders : state.orders,
    scenario: raw.scenario ?? state.scenario,
    ganttRows: Array.isArray(raw.ganttRows) ? raw.ganttRows : buildGanttForScenario(raw.scenario ?? state.scenario),
    oee: mergedOee,
    mtbfHours: typeof raw.mtbfHours === 'number' ? raw.mtbfHours : state.mtbfHours,
    mttrMin: typeof raw.mttrMin === 'number' ? raw.mttrMin : state.mttrMin,
    pdmOrders: Array.isArray(raw.pdmOrders) ? raw.pdmOrders : state.pdmOrders,
    r101TempSP: typeof raw.r101TempSP === 'number' ? raw.r101TempSP : state.r101TempSP,
    r101TempPV: typeof raw.r101TempPV === 'number' ? raw.r101TempPV : state.r101TempPV,
    h101TempPV: typeof raw.h101TempPV === 'number' ? raw.h101TempPV : state.h101TempPV,
    r102TempPV: typeof raw.r102TempPV === 'number' ? raw.r102TempPV : state.r102TempPV,
    loadSP: mergedLoad,
    k101Rpm: typeof raw.k101Rpm === 'number' ? raw.k101Rpm : state.k101Rpm,
    k101Vibration: typeof raw.k101Vibration === 'number' ? raw.k101Vibration : state.k101Vibration,
    airFlowCtrl: typeof raw.airFlowCtrl === 'boolean' ? raw.airFlowCtrl : state.airFlowCtrl,
    furnaceDraft: typeof raw.furnaceDraft === 'boolean' ? raw.furnaceDraft : state.furnaceDraft,
    esdActive: mergedEsd,
    alarms: Array.isArray(raw.alarms) ? raw.alarms : state.alarms,
    darkFactoryMode: mergedDark,
    internal3dZone:
      raw.internal3dZone === 'ghub' ||
      raw.internal3dZone === 'pdh' ||
      raw.internal3dZone === 'ket' ||
      raw.internal3dZone === 'gps'
        ? raw.internal3dZone
        : state.internal3dZone,
    placedAssets: mergedAssets,
    faultedEquipmentIds: mergedFaults,
    kosmoMetrics: computeKosmoMetrics(mergedAssets, mergedDark, mergedEsd),
  };

  const ev = appendEvent(
    nextBase,
    'TOP-DOWN',
    'CLOUD_SYNC',
    'ALL LAYERS',
    `클라우드/백업 상태 동기화 불러오기 완료 (${sourceLabel})`,
    `전사 운영 데이터 및 3D 배치 설비 ${mergedAssets.length}건 복원 완료 (G-Hub ${nextBase.ghubInventoryTon.toLocaleString()} t, OEE ${nextBase.oee.total}%).`
  );
  return { ...nextBase, ...ev };
}


