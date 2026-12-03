import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Flame,
  ListChecks,
  Send,
  Table2,
  Wrench,
  X,
} from 'lucide-react';
import {
  ApsScenario,
  EquipmentTag,
  FuelMode,
  GanttSegment,
  PdmOrder,
  SPC_LCL,
  SPC_UCL,
  usePlantStore,
} from '../store/usePlantStore';

const HOURS = Array.from({ length: 24 }, (_, i) => i + 1);

const SCENARIO_LABELS: Record<ApsScenario, string> = {
  NORMAL: '현재 실적',
  SURGE: '긴급 증산',
  PM_K101: 'K-101 예방정비 4h',
  REGEN_EARLY: '촉매 조기재생',
};

const EQUIPMENT_OPTIONS: EquipmentTag[] = ['H-101', 'R-101', 'K-101', 'C-201'];

type SopDocKey = 'NORMAL' | 'VIBRATION' | 'ESD';

const SOP_DOCUMENTS: Record<
  SopDocKey,
  {
    code: string;
    title: string;
    scope: string;
    steps: { step: string; detail: string; targetTag: string }[];
  }
> = {
  NORMAL: {
    code: 'SOP-PDH-001',
    title: 'PDH 정상운전 표준절차서',
    scope: 'G-HUB 프로판 공급 → H-101 가열로 → R-101/R-102 반응기 → K-101 압축기 → C-201 분리탑',
    steps: [
      {
        step: '1. 원료 공급 압력 및 펌프 계통 확인',
        detail: 'P-101A 운전 상태 및 P-101B Standby 전환 가능 여부 확인, G-Hub 재고 65% 이상 유지',
        targetTag: 'P-101A / G-HUB',
      },
      {
        step: '2. H-101 가열로 연소 및 노압 안정화',
        detail: 'AIR FLOW CTRL 및 FURNACE DRAFT 자동(ON) 유지, 노압 -2.0 ~ -3.0 WC 범위 준수',
        targetTag: 'H-101 FURNACE',
      },
      {
        step: '3. R-101 반응온도 및 촉매 활성 모니터링',
        detail: 'R-101 목표 온도 595~612°C 구간 유지, R-102 재생기 온도 편차 ±10°C 이내 점검',
        targetTag: 'R-101 / R-102',
      },
      {
        step: '4. C-201 프로필렌 순도 SPC 관리',
        detail: '제품 순도 99.5% 이상(LCL 준수) 및 K-101 진동 3.0 mm/s 이하 실시간 감시',
        targetTag: 'C-201 / K-101',
      },
    ],
  },
  VIBRATION: {
    code: 'SOP-PDH-014',
    title: 'K-101 압축기 진동 이상 대응 SOP',
    scope: 'K-101A/B 원심 압축기 베어링 진동 > 4.5 mm/s 경보 발생 시 단계별 조치',
    steps: [
      {
        step: '1. 진동 스펙트럼 및 부하 즉각 확인',
        detail: 'SCADA에서 K-101A 진동·RPM·베어링 온도 추이 확인 및 APS 부하 72% 이하 감발 검토',
        targetTag: 'K-101A / APS',
      },
      {
        step: '2. 예비기 K-101B 윤활유 예열 및 전환 준비',
        detail: 'Lube Oil 압력 정상 확인 후 K-101B 기동 대기, 서지 방지 밸브(SV-201) 개도 점검',
        targetTag: 'K-101B / SV-201',
      },
      {
        step: '3. MES 긴급 예지보전 오더 및 RCA 착수',
        detail: '현장 자율순찰 로봇(AMR/로봇견) 열화상·음향 진단 수행 및 커플링 정렬 상태 기록',
        targetTag: 'MES PdM / 3D',
      },
      {
        step: '4. 정비 완료 후 단계적 부하 복귀',
        detail: '진동 2.5 mm/s 이하 안정 확인 후 MES [정비 완료·정상화] 처리 및 APS 정상 운전 복원',
        targetTag: 'MES / SCADA',
      },
    ],
  },
  ESD: {
    code: 'SOP-SIS-911',
    title: 'ESD 비상차단 및 안전 복구 SOP',
    scope: 'SIL-3 안전계장시스템(SIS) 비상정지(ESD) 발동 후 안전 확인 및 재기동 절차',
    steps: [
      {
        step: '1. 긴급 차단 밸브 및 플레어 방출 확인',
        detail: 'P-101A/B 및 K-101A/B 정지, SV-201 차단, 잔류 가스 FLARE 안전 소각 상태 확인',
        targetTag: 'SV-201 / FLARE',
      },
      {
        step: '2. 4대 구역 가스 누출 및 인터록 점검',
        detail: 'G-HUB, PDH, KET, GPS 전 구역 LEL 가스 감지기 0% 및 온도 하강 여부 교차 검증',
        targetTag: 'G-HUB / 4-ZONE',
      },
      {
        step: '3. 원인 해소 및 Safety PLC 인터록 리셋',
        detail: 'SCADA 알람 Ack All 수행, Safety PLC 래치 해제 승인 후 질소 퍼지 완료 확인',
        targetTag: 'SAFETY PLC / DCS',
      },
      {
        step: '4. 단계적 재기동 및 전사 상태 동기화',
        detail: 'ESD 해제 후 부하 60% → 85% 순차 승압, ISA-95 BUS 정상화 이벤트 로그 기록',
        targetTag: 'ISA-95 BUS',
      },
    ],
  },
};

const EQUIPMENT_SOP_CHECKLIST: Record<EquipmentTag, string[]> = {
  'H-101': [
    '버너 튜브 스킨 온도 및 열화상 이상 부위 확인',
    'AIR FLOW CTRL 및 FURNACE DRAFT(-2.4 WC) 정상화 점검',
    '연료 압력 조절밸브 개도 및 코킹 차압 기록',
  ],
  'R-101': [
    '반응기 상/하단 온도 프로파일 편차 점검',
    '촉매 순환 밸브 및 재생기(R-102) 압력 밸런스 확인',
    '생성 가스 샘플링 및 프로필렌 선택도 재측정',
  ],
  'K-101': [
    '구동측/비구동측 베어링 진동(FFT) 및 윤활유 온도 점검',
    '예비기 K-101B 전환 가능 상태 및 커플링 정렬 확인',
    '서지 라인 밸브(SV-201) 동작 및 흡입 필터 차압 확인',
  ],
  'C-201': [
    '탑정 환류비(Reflux Ratio) 및 리보일러 열부하 점검',
    '온라인 GC 분석기 교정 상태 및 SPC 순도(≥99.5%) 확인',
    '탑 압력 제어 밸브 및 플레어 릴리프 누설 여부 점검',
  ],
};

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const OperationsCenterView: React.FC = () => {
  const {
    state,
    registerErpOrder,
    adjustInventory,
    setFuelMode,
    applyScenario,
    dispatchApsSchedule,
    issuePdmOrder,
    resolvePdmOrder,
  } = usePlantStore();

  // Local input states for Slim Context Bar
  const [orderTonInput, setOrderTonInput] = useState<string>('2500');
  const [orderError, setOrderError] = useState<string | null>(null);
  const [targetLoadInput, setTargetLoadInput] = useState<string>(state.loadSP.toFixed(1));
  const [targetTempInput, setTargetTempInput] = useState<string>(state.r101TempSP.toFixed(1));
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentTag>('K-101');
  const [barFeedback, setBarFeedback] = useState<string | null>(null);
  const [hoveredSegment, setHoveredSegment] = useState<{
    rowName: string;
    segment: GanttSegment;
  } | null>(null);
  const [activePdmModal, setActivePdmModal] = useState<PdmOrder | null>(null);
  const [checkedSopItems, setCheckedSopItems] = useState<Record<string, boolean>>({});
  const [showOrderTable, setShowOrderTable] = useState(false);
  const [sopModalOpen, setSopModalOpen] = useState(false);
  const [activeSopTab, setActiveSopTab] = useState<SopDocKey>('NORMAL');

  // Reset checklist when opening a different PdM order modal
  useEffect(() => {
    setCheckedSopItems({});
  }, [activePdmModal?.id]);

  // Keep APS target inputs synchronized when scenarios change externally
  useEffect(() => {
    setTargetLoadInput(state.loadSP.toFixed(1));
    setTargetTempInput(state.r101TempSP.toFixed(1));
  }, [state.loadSP, state.r101TempSP]);

  // Close modals with Escape
  useEffect(() => {
    if (!activePdmModal && !sopModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePdmModal(null);
        setSopModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePdmModal, sopModalOpen]);

  const showFeedback = (msg: string) => {
    setBarFeedback(msg);
    window.setTimeout(() => {
      setBarFeedback((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const handleRegisterOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(orderTonInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setOrderError('수주량은 1톤 이상이어야 합니다.');
      return;
    }
    setOrderError(null);
    registerErpOrder(parsed);
    showFeedback(`수주 ${parsed.toLocaleString()} t 등록 → APS 긴급 증산 & SCADA 부하 상향 완료`);
  };

  const handleDispatchSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const loadVal = Number(targetLoadInput);
    const tempVal = Number(targetTempInput);
    if (!Number.isFinite(loadVal) || !Number.isFinite(tempVal)) return;
    dispatchApsSchedule(loadVal, tempVal);
    showFeedback(`확정 스케줄 하달 완료 (부하 ${loadVal.toFixed(1)}% / R-101 ${tempVal.toFixed(1)}°C)`);
  };

  const handleIssuePdm = () => {
    issuePdmOrder(selectedEquipment);
    showFeedback(`${selectedEquipment} 긴급 예지보전 오더 발행 완료`);
  };

  const isWarningStatus =
    state.esdActive ||
    state.alarms.some((a) => a.severity === 'CRITICAL') ||
    state.efficiencyScore < 90;

  // OEE Horseshoe Gauge Geometry (260° sweep from 230° to 490° -> -130° to +130° in top-0 coords)
  const oeeStartAngle = -130;
  const oeeSweepTotal = 260;
  const oeePct = Math.max(0, Math.min(100, state.oee.total));
  const oeeEndAngle = oeeStartAngle + (oeeSweepTotal * oeePct) / 100;
  const oeeStrokeColor =
    oeePct >= 85 ? '#2F9E44' : oeePct >= 70 ? '#D97706' : '#D91E36';

  // SPC Purity Chart Geometry
  const spcMinY = 99.42;
  const spcMaxY = 99.90;
  const svgW = 264;
  const svgH = 114;
  const plotLeft = 6;
  const plotRight = 162;
  const plotTop = 14;
  const plotBottom = 100;

  const mapSpcY = (val: number) => {
    const ratio = (val - spcMinY) / (spcMaxY - spcMinY);
    return plotBottom - ratio * (plotBottom - plotTop);
  };

  const spcPoints = state.spcPurityHistory.map((pt, idx) => {
    const x =
      plotLeft +
      (idx / Math.max(1, state.spcPurityHistory.length - 1)) * (plotRight - plotLeft);
    const y = mapSpcY(pt.value);
    return { x, y, value: pt.value };
  });

  const spcPolyline = spcPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const uclY = mapSpcY(SPC_UCL);
  const lclY = mapSpcY(SPC_LCL);
  const latestPurity =
    state.spcPurityHistory[state.spcPurityHistory.length - 1]?.value ?? 99.74;

  // Determine which context bar mode to show (ERP, APS, MES)
  const contextMode: 'erp' | 'aps' | 'mes' =
    state.activeTab === 'erp' || state.activeTab === 'mes' ? state.activeTab : 'aps';

  return (
    <main className="max-w-[1440px] mx-auto px-4 lg:px-5 py-4 space-y-3.5">
      {/* 1. Top 4-Column KPI Cards with 4px Colored Top Borders */}
      <section aria-label="핵심 운영 KPI" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: G-Hub 저장량 */}
        <article className="bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 overflow-hidden">
          <div className="h-[4px] w-full bg-[#D91E36]" />
          <div className="px-5 pt-3.5 pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-slate-800">G-Hub 저장량</span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold tabular-nums ${
                  state.inventoryDeltaPct >= 0
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {state.inventoryDeltaPct >= 0 ? '▲' : '▼'}{' '}
                {state.inventoryDeltaPct >= 0 ? '+' : ''}
                {state.inventoryDeltaPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-3 text-center tabular-nums">
              <span className="text-[33px] font-extrabold tracking-tight text-slate-900">
                {state.ghubInventoryTon.toLocaleString()}
              </span>
              <span className="text-[19px] font-bold text-slate-800 ml-1.5">t</span>
            </div>
          </div>
        </article>

        {/* KPI 2: 당일 출하량 */}
        <article className="bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 overflow-hidden">
          <div className="h-[4px] w-full bg-[#F47725]" />
          <div className="px-5 pt-3.5 pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-slate-800">당일 출하량</span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold tabular-nums ${
                  state.esdActive
                    ? 'bg-[#FEE2E2] text-[#DC2626]'
                    : state.shipmentDeltaPct >= 0
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {state.esdActive
                  ? 'ESD 차단'
                  : `${state.shipmentDeltaPct >= 0 ? '▲ +' : '▼ '}${state.shipmentDeltaPct.toFixed(1)}%`}
              </span>
            </div>
            <div className="mt-3 text-center tabular-nums">
              <span
                className={`text-[33px] font-extrabold tracking-tight ${
                  state.esdActive ? 'text-[#D91E36]' : 'text-slate-900'
                }`}
              >
                {state.dailyShipmentTon.toLocaleString()}
              </span>
              <span className="text-[19px] font-bold text-slate-800 ml-1.5">t/d</span>
            </div>
          </div>
        </article>

        {/* KPI 3: 종합 효율 */}
        <article className="bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 overflow-hidden">
          <div className="h-[4px] w-full bg-[#2E9E7B]" />
          <div className="px-5 pt-3.5 pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-slate-800">종합 효율</span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold ${
                  isWarningStatus
                    ? 'bg-[#FEE2E2] text-[#DC2626]'
                    : 'bg-[#CCFBF1] text-[#0F766E]'
                }`}
              >
                {isWarningStatus ? '경고' : '정상'}
              </span>
            </div>
            <div className="mt-3 text-center tabular-nums">
              <span
                className={`text-[33px] font-extrabold tracking-tight ${
                  isWarningStatus ? 'text-[#D91E36]' : 'text-slate-900'
                }`}
              >
                {state.efficiencyScore.toFixed(1)}
              </span>
              <span className="text-[19px] font-bold text-slate-800 ml-1.5">pt</span>
            </div>
          </div>
        </article>

        {/* KPI 4: 탄소 집적도 */}
        <article className="bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 overflow-hidden">
          <div className="h-[4px] w-full bg-[#1E6F5C]" />
          <div className="px-5 pt-3.5 pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-slate-800">탄소 집적도</span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold tabular-nums ${
                  state.carbonDeltaPct <= 0
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {state.carbonDeltaPct <= 0 ? '▼' : '▲'}{' '}
                {state.carbonDeltaPct > 0 ? '+' : ''}
                {state.carbonDeltaPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-3 text-center tabular-nums">
              <span className="text-[33px] font-extrabold tracking-tight text-slate-900">
                {state.carbonIntensity.toFixed(2)}
              </span>
              <span className="text-[18px] font-bold text-slate-800 ml-1.5">tCO2/t</span>
            </div>
          </div>
        </article>
      </section>

      {/* 2. Slim 1-Row Context Control Bar (ERP / APS / MES specific) */}
      <section
        aria-label="컨텍스트 운영 제어 바"
        className="bg-white rounded-xl shadow-[0_1px_4px_rgba(15,23,42,0.05)] border border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
      >
        {contextMode === 'erp' && (
          <>
            <form onSubmit={handleRegisterOrder} noValidate className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-slate-700 pr-2 border-r border-slate-200 whitespace-nowrap">
                ERP 수주 · 재고 연동
              </span>
              <label htmlFor="erp-order-ton" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                수주량(t)
              </label>
              <input
                id="erp-order-ton"
                type="number"
                min={1}
                step={1}
                value={orderTonInput}
                onChange={(e) => {
                  setOrderTonInput(e.target.value);
                  setOrderError(null);
                }}
                className="w-24 px-2.5 py-1 text-xs font-semibold tabular-nums rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#D91E36]/30 focus:border-[#D91E36]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-md bg-[#D91E36] hover:bg-[#BE182E] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                수주 등록
              </button>
              {orderError && (
                <span className="text-xs font-medium text-[#D91E36]" role="alert">
                  {orderError}
                </span>
              )}
              <div className="h-4 w-px bg-slate-200 mx-1 hidden sm:block" />
              <button
                type="button"
                onClick={() => {
                  adjustInventory(15000);
                  showFeedback('G-Hub 프로판 입고 +15kt 반영 완료');
                }}
                className="px-2.5 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                프로판 +15kt
              </button>
              <button
                type="button"
                onClick={() => {
                  adjustInventory(-15000);
                  showFeedback('G-Hub 원료 출하 -15kt 반영 완료');
                }}
                className="px-2.5 py-1.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                출하 -15kt
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* CQDF Unit Cost Index Badge */}
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs tabular-nums"
                title="단위원가 효율 지수 (연료모드 · 가동률 · 설비이상 연동)"
              >
                <span className="font-bold text-slate-500">CQDF 지수</span>
                <strong
                  className={
                    state.cqdfIndex >= 94
                      ? 'text-emerald-700'
                      : state.cqdfIndex >= 86
                      ? 'text-amber-700'
                      : 'text-[#D91E36]'
                  }
                >
                  {state.cqdfIndex.toFixed(1)}
                </strong>
              </div>

              <button
                type="button"
                onClick={() => setShowOrderTable((prev) => !prev)}
                aria-expanded={showOrderTable}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  showOrderTable
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>수주 이력 테이블 ({state.orders.length})</span>
                {showOrderTable ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <span className="text-xs font-medium text-slate-500 flex items-center gap-1 whitespace-nowrap">
                <Flame className="w-3.5 h-3.5 text-[#F47725]" />
                연료 모드
              </span>
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
                {(['DUAL', 'LPG', 'ETHANE'] as FuelMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setFuelMode(mode);
                      showFeedback(`H-101 연료 모드 ${mode} 전환 완료`);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                      state.fuelMode === mode
                        ? 'bg-white text-[#D91E36] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Collapsible ERP Customer Order History Table */}
            {showOrderTable && (
              <div className="w-full pt-2.5 mt-1 border-t border-slate-200/90">
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">수주 번호</th>
                        <th className="px-3 py-2">고객사 / 출하처</th>
                        <th className="px-3 py-2 text-right">수주량 (t)</th>
                        <th className="px-3 py-2">연동 상태</th>
                        <th className="px-3 py-2 text-right">등록 시각</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {state.orders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono font-bold text-slate-700">{ord.id}</td>
                          <td className="px-3 py-2 font-semibold text-slate-800">{ord.customer}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                            {ord.quantityTon.toLocaleString()} t
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                                ord.status === 'IN_PRODUCTION'
                                  ? 'bg-red-50 text-[#D91E36] border border-red-200'
                                  : ord.status === 'DISPATCHED'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}
                            >
                              {ord.status === 'IN_PRODUCTION'
                                ? '생산 중'
                                : ord.status === 'DISPATCHED'
                                ? '출하 완료'
                                : '수주 확정'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-500">
                            {ord.createdAt}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {contextMode === 'aps' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-700 pr-2 border-r border-slate-200 whitespace-nowrap">
                APS What-if
              </span>
              {(['NORMAL', 'SURGE', 'PM_K101', 'REGEN_EARLY'] as ApsScenario[]).map((sc) => {
                const active = state.scenario === sc;
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => {
                      applyScenario(sc);
                      showFeedback(`APS 시나리오 '${SCENARIO_LABELS[sc]}' 적용 완료`);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#D91E36] text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {SCENARIO_LABELS[sc]}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleDispatchSchedule} noValidate className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label htmlFor="aps-load-sp" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  목표 부하(%)
                </label>
                <input
                  id="aps-load-sp"
                  type="number"
                  step="any"
                  min={40}
                  max={105}
                  value={targetLoadInput}
                  onChange={(e) => setTargetLoadInput(e.target.value)}
                  className="w-16 px-2 py-1 text-xs font-semibold tabular-nums rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#D91E36]/30 focus:border-[#D91E36]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label htmlFor="aps-temp-sp" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  목표 온도(°C)
                </label>
                <input
                  id="aps-temp-sp"
                  type="number"
                  step="any"
                  min={580}
                  max={625}
                  value={targetTempInput}
                  onChange={(e) => setTargetTempInput(e.target.value)}
                  className="w-[70px] px-2 py-1 text-xs font-semibold tabular-nums rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#D91E36]/30 focus:border-[#D91E36]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E293B] hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>확정 스케줄 하달</span>
              </button>
            </form>
          </>
        )}

        {contextMode === 'mes' && (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-slate-700 pr-2 border-r border-slate-200 whitespace-nowrap">
                MES 보전 작업 발행
              </span>
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">설비 선택</span>
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
                {EQUIPMENT_OPTIONS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedEquipment(tag)}
                    className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                      selectedEquipment === tag
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleIssuePdm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#D91E36] hover:bg-[#BE182E] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>긴급 보전 발행</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50/80 border border-emerald-200 text-emerald-800 font-semibold">
                MTBF <strong className="font-mono">{state.mtbfHours.toLocaleString()} h</strong>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50/80 border border-amber-200 text-amber-900 font-semibold">
                MTTR <strong className="font-mono">{state.mttrMin} min</strong>
              </span>
              <button
                type="button"
                onClick={() => setSopModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1E293B] hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>SOP 표준절차서</span>
              </button>
              <span className="hidden xl:inline pl-1">
                미처리 <strong className="text-slate-900">{state.pdmOrders.length}건</strong> · 순도{' '}
                <strong className="text-emerald-700">{latestPurity.toFixed(3)}%</strong>
              </span>
            </div>
          </>
        )}

        {barFeedback && (
          <div className="w-full pt-1.5 border-t border-slate-100 text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{barFeedback}</span>
          </div>
        )}
      </section>

      {/* 3. Lower 2-Column Grid (Left 7 cols / Right 5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left 7 cols: 24시간 유한능력 스케줄링 */}
        <div className="lg:col-span-7 bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900">
                24시간 유한능력 스케줄링
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                적용 모드: <strong className="text-slate-800">{SCENARIO_LABELS[state.scenario]}</strong>
              </span>
            </div>

            {/* Gantt Schedule Container */}
            <div className="overflow-x-auto">
              <div className="min-w-[560px]">
                {/* Hour Header Axis (1..24) */}
                <div className="flex items-center pb-1.5 border-b border-slate-200">
                  <div className="w-[132px] shrink-0" />
                  <div
                    className="flex-1 grid text-center text-[11px] font-semibold text-slate-600 tabular-nums"
                    style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                  >
                    {HOURS.map((h) => (
                      <div key={h} className="leading-none py-1">
                        {h}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 5 Equipment Rows */}
                <div className="divide-y divide-slate-200 border-b border-slate-200">
                  {state.ganttRows.map((row) => (
                    <div key={row.id} className="flex items-center h-[64px]">
                      {/* Row Name */}
                      <div className="w-[132px] shrink-0 pr-3 text-[13.5px] font-semibold text-slate-800 whitespace-nowrap">
                        {row.name}
                      </div>

                      {/* 24-Hour Grid + Capsule Bars */}
                      <div className="flex-1 relative h-full">
                        {/* Vertical Hour Gridlines */}
                        <div
                          className="absolute inset-0 grid pointer-events-none"
                          style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                        >
                          {HOURS.map((h) => (
                            <div
                              key={h}
                              className="border-l border-slate-200/80 last:border-r h-full"
                            />
                          ))}
                        </div>

                        {/* Horizontal Capsule Bars */}
                        {row.segments.map((seg) => {
                          const leftPct = ((seg.startHour - 1) / 24) * 100;
                          const spanHours = seg.endHour - seg.startHour + 1;
                          const widthPct = (spanHours / 24) * 100;
                          const isMaintenance =
                            seg.kind === 'MAINTENANCE' || seg.kind === 'REGEN';

                          return (
                            <button
                              key={seg.id}
                              type="button"
                              onClick={() =>
                                setHoveredSegment({ rowName: row.name, segment: seg })
                              }
                              onMouseEnter={() =>
                                setHoveredSegment({ rowName: row.name, segment: seg })
                              }
                              onMouseLeave={() => setHoveredSegment(null)}
                              onFocus={() =>
                                setHoveredSegment({ rowName: row.name, segment: seg })
                              }
                              onBlur={() => setHoveredSegment(null)}
                              aria-label={`${row.name} ${seg.startHour}시~${seg.endHour}시 ${seg.label}`}
                              style={{
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                backgroundColor: seg.color,
                              }}
                              className={`absolute top-1/2 -translate-y-1/2 h-[26px] rounded-[6px] transition-all duration-200 cursor-pointer flex items-center justify-center px-1.5 overflow-hidden shadow-xs hover:brightness-105 focus:outline-none focus:ring-2 focus:ring-slate-900/40 ${
                                isMaintenance
                                  ? 'gantt-hatch border border-amber-900/40'
                                  : ''
                              }`}
                            >
                              {isMaintenance && (
                                <span className="text-[10.5px] font-extrabold text-white drop-shadow-xs whitespace-nowrap">
                                  {seg.kind === 'MAINTENANCE' ? '4h 정비' : '조기재생'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Schedule Hover Readout Footer */}
          <div className="mt-3 pt-2.5 flex items-center justify-between text-xs text-slate-500 min-h-[24px]">
            {hoveredSegment ? (
              <div className="flex items-center gap-2 text-slate-700 font-medium">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: hoveredSegment.segment.color }}
                />
                <strong>{hoveredSegment.rowName}</strong>
                <span>·</span>
                <span className="tabular-nums">
                  {hoveredSegment.segment.startHour}:00 ~ {hoveredSegment.segment.endHour}:00
                </span>
                <span>·</span>
                <span>{hoveredSegment.segment.label}</span>
              </div>
            ) : (
              <span>간트 바에 마우스를 올리면 시간대별 설비 운전 부하 및 공정 계획을 확인할 수 있습니다.</span>
            )}
            <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0 hidden sm:inline">
              LOAD SP {state.loadSP.toFixed(1)}% · R-101 {state.r101TempPV.toFixed(1)}°C
            </span>
          </div>
        </div>

        {/* Right 5 cols: Top (OEE & SPC Purity) + Bottom (PdM Work Orders) */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Top Card: 설비 종합 효율 및 순도 */}
          <div className="bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 p-5">
            <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900 mb-3.5">
              설비 종합 효율 및 순도
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              {/* Left: OEE Arc Donut + 3 Progress Bars */}
              <div className="sm:col-span-7 sm:pr-4 sm:border-r border-slate-200/80">
                <div className="text-xs font-bold text-slate-700 mb-1">OEE</div>
                <div className="flex items-center gap-3.5">
                  {/* SVG Open-Arc Donut Gauge */}
                  <div className="relative w-[108px] h-[108px] shrink-0">
                    <svg
                      viewBox="0 0 120 120"
                      className="w-full h-full"
                      role="img"
                      aria-label={`OEE ${state.oee.total.toFixed(1)}%`}
                    >
                      <path
                        d={describeArc(60, 60, 46, oeeStartAngle, oeeStartAngle + oeeSweepTotal)}
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="11"
                        strokeLinecap="round"
                      />
                      {oeePct > 0.5 && (
                        <path
                          d={describeArc(60, 60, 46, oeeStartAngle, oeeEndAngle)}
                          fill="none"
                          stroke={oeeStrokeColor}
                          strokeWidth="11"
                          strokeLinecap="round"
                          className="transition-all duration-300"
                        />
                      )}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                      <span className="text-[20px] font-extrabold text-slate-900 tabular-nums leading-none">
                        {state.oee.total.toFixed(1)}%
                      </span>
                      <span className="text-[11px] font-bold text-slate-600 mt-1">OEE</span>
                    </div>
                  </div>

                  {/* 3 Horizontal Progress Bars */}
                  <div className="flex-1 space-y-2.5 min-w-0">
                    <div>
                      <div className="flex items-center justify-between text-[12px] font-bold text-slate-700 mb-1">
                        <span>가동률</span>
                        <span className="tabular-nums text-[11px] font-semibold text-slate-500">
                          {state.oee.availability.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-[7px] w-full bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2F9E44] rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, state.oee.availability)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[12px] font-bold text-slate-700 mb-1">
                        <span>성능</span>
                        <span className="tabular-nums text-[11px] font-semibold text-slate-500">
                          {state.oee.performance.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-[7px] w-full bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2F9E44] rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, state.oee.performance)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[12px] font-bold text-slate-700 mb-1">
                        <span>품질</span>
                        <span className="tabular-nums text-[11px] font-semibold text-slate-500">
                          {state.oee.quality.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-[7px] w-full bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0D9488] rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, state.oee.quality)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: SPC 순도 관리도 */}
              <div className="sm:col-span-5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-800">SPC 순도 관리도</span>
                  <span className="font-mono-tabular text-[11px] font-bold text-blue-700">
                    {latestPurity.toFixed(2)}%
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-[112px]"
                  role="img"
                  aria-label={`SPC 순도 관리도 최근 값 ${latestPurity.toFixed(2)}%`}
                >
                  {/* Subtle plot axes */}
                  <line
                    x1={plotLeft}
                    y1={plotTop - 4}
                    x2={plotLeft}
                    y2={plotBottom + 4}
                    stroke="#CBD5E1"
                    strokeWidth="1"
                  />
                  {/* UCL Green Solid Line */}
                  <line
                    x1={plotLeft}
                    y1={uclY}
                    x2={plotRight}
                    y2={uclY}
                    stroke="#2F9E44"
                    strokeWidth="1.6"
                  />
                  <text
                    x={plotRight + 5}
                    y={uclY + 3.5}
                    fontSize="9.5"
                    fontWeight="700"
                    fill="#15803D"
                  >
                    상한선 (UCL)
                  </text>

                  {/* LCL Red Dashed Line */}
                  <line
                    x1={plotLeft}
                    y1={lclY}
                    x2={plotRight}
                    y2={lclY}
                    stroke="#DC2626"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={plotRight + 5}
                    y={lclY + 3.5}
                    fontSize="9.5"
                    fontWeight="700"
                    fill="#DC2626"
                  >
                    하한선 (LCL 99.5%)
                  </text>

                  {/* Blue Purity Polyline */}
                  <polyline
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={spcPolyline}
                  />
                  {spcPoints.length > 0 && (
                    <circle
                      cx={spcPoints[spcPoints.length - 1].x}
                      cy={spcPoints[spcPoints.length - 1].y}
                      r="3"
                      fill="#2563EB"
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                  )}
                </svg>
              </div>
            </div>
          </div>

          {/* Bottom Card: 예지보전 작업 오더 */}
          <div className="bg-white rounded-xl shadow-[0_2px_6px_rgba(15,23,42,0.06)] border border-slate-200/70 p-5 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[17px] font-extrabold tracking-tight text-slate-900">
                예지보전 작업 오더
              </h2>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                활성 {state.pdmOrders.length}건
              </span>
            </div>

            <div className="flex-1 flex flex-col">
              {/* Table Header */}
              <div className="grid grid-cols-[72px_1fr_92px] items-center bg-[#F1F5F9] rounded-md px-3 py-2 text-[12px] font-bold text-slate-600">
                <span>Alert</span>
                <span>작업 내용</span>
                <span className="text-right">Action Button</span>
              </div>

              {/* Table Body */}
              {state.pdmOrders.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-7 text-center">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500 mb-1.5" />
                  <p className="text-xs font-semibold text-slate-700">
                    모든 예지보전 작업 오더가 정상 완료되었습니다.
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    전 설비 진동·온도·압력 지표가 정상 범위 내 운전 중입니다.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 mt-1 max-h-[168px] overflow-y-auto">
                  {state.pdmOrders.map((order) => (
                    <div
                      key={order.id}
                      className="grid grid-cols-[72px_1fr_92px] items-center px-3 py-3 gap-2 hover:bg-slate-50/80 transition-colors"
                    >
                      <div>
                        <span className="inline-flex items-center justify-center bg-[#D91E36] text-white text-[11.5px] font-bold px-3 py-1 rounded-full">
                          긴급
                        </span>
                      </div>
                      <div className="min-w-0 pr-2">
                        <div className="text-[13.5px] font-semibold text-slate-800 truncate">
                          {order.title}
                        </div>
                      </div>
                      <div className="text-right">
                        <button
                          type="button"
                          onClick={() => setActivePdmModal(order)}
                          aria-label={`${order.title} 상태 확인`}
                          className="px-3 py-1.5 rounded-md bg-[#4A6580] hover:bg-[#3A5168] text-white text-[12px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                        >
                          상태 확인
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* PdM Root Cause Analysis (RCA) Detail Modal */}
      {activePdmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdm-rca-title"
          onClick={() => setActivePdmModal(null)}
        >
          <div
            className="w-full max-w-xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#D91E36] text-white">
                    긴급 보전
                  </span>
                  <span className="font-mono-tabular text-xs font-bold text-slate-600">
                    {activePdmModal.id} · {activePdmModal.equipmentTag}
                  </span>
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    감지 {activePdmModal.detectedAt}
                  </span>
                </div>
                <h3 id="pdm-rca-title" className="text-base font-extrabold text-slate-900">
                  {activePdmModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActivePdmModal(null)}
                aria-label="상세 모달 닫기"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              <div className="rounded-lg bg-red-50/70 border border-red-200/80 p-3.5">
                <div className="text-xs font-bold text-[#D91E36] mb-1">이상 징후 및 실시간 계측</div>
                <p className="text-[13px] font-semibold text-slate-900">
                  {activePdmModal.symptom}
                </p>
                <p className="text-xs font-mono-tabular text-slate-600 mt-1">
                  {activePdmModal.telemetrySummary}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-extrabold text-slate-800 mb-2 flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-[#4A6580]" />
                  근본원인분석 (RCA) 진단 가이드
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {activePdmModal.rcaCauses.map((cause, idx) => (
                    <li key={cause} className="flex items-start gap-2">
                      <span className="font-mono-tabular font-bold text-slate-400">
                        0{idx + 1}.
                      </span>
                      <span>{cause}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <ListChecks className="w-4 h-4 text-emerald-600" />
                    설비별 SOP 현장 점검 체크리스트 ({activePdmModal.equipmentTag})
                  </h4>
                  <span className="text-[11px] font-mono text-slate-500">
                    {
                      (EQUIPMENT_SOP_CHECKLIST[activePdmModal.equipmentTag] || []).filter(
                        (_, i) => checkedSopItems[`${activePdmModal.id}-${i}`]
                      ).length
                    }
                    /{(EQUIPMENT_SOP_CHECKLIST[activePdmModal.equipmentTag] || []).length} 완료
                  </span>
                </div>
                <div className="space-y-1.5">
                  {(EQUIPMENT_SOP_CHECKLIST[activePdmModal.equipmentTag] || []).map((item, idx) => {
                    const key = `${activePdmModal.id}-${idx}`;
                    const checked = Boolean(checkedSopItems[key]);
                    return (
                      <label
                        key={key}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                            : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/80'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCheckedSopItems((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                          className="accent-emerald-600 w-3.5 h-3.5 rounded cursor-pointer"
                        />
                        <span className={checked ? 'line-through opacity-80' : ''}>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-extrabold text-slate-800 mb-2">
                  권장 정비 조치 (예상 소요 {activePdmModal.estimatedDowntimeHours}시간)
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {activePdmModal.recommendedActions.map((act) => (
                    <li key={act} className="flex items-start gap-2">
                      <span className="text-emerald-600 font-bold">•</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setActivePdmModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => {
                  resolvePdmOrder(activePdmModal.id);
                  setActivePdmModal(null);
                  showFeedback(`${activePdmModal.equipmentTag} 정비 완료 및 설비 정상화 반영`);
                }}
                className="px-4 py-2 rounded-lg bg-[#2F9E44] hover:bg-[#278639] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                정비 완료·정상화
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MES Standard Operating Procedure (SOP) 3-Document Modal */}
      {sopModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mes-sop-modal-title"
          onClick={() => setSopModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1B2028] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4.5 h-4.5 text-[#FFC423]" />
                <div>
                  <h3 id="mes-sop-modal-title" className="text-sm font-bold">
                    PDH 공정 표준운전절차서 (SOP) 라이브러리
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    MES 현장 보전 및 운전원 표준 대응 매뉴얼 (3종)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSopModalOpen(false)}
                aria-label="SOP 모달 닫기"
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3 Switchable SOP Tabs */}
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
              {(
                [
                  { key: 'NORMAL', label: 'PDH 정상운전' },
                  { key: 'VIBRATION', label: '진동 이상 대응' },
                  { key: 'ESD', label: 'ESD 비상복구' },
                ] as { key: SopDocKey; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveSopTab(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeSopTab === tab.key
                      ? 'bg-[#D91E36] text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-slate-900">
                    {SOP_DOCUMENTS[activeSopTab].title}
                  </span>
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                    {SOP_DOCUMENTS[activeSopTab].code}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{SOP_DOCUMENTS[activeSopTab].scope}</p>
              </div>

              <ol className="space-y-2.5">
                {SOP_DOCUMENTS[activeSopTab].steps.map((item) => (
                  <li
                    key={item.step}
                    className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900">{item.step}</span>
                      <span className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {item.targetTag}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                현재 운전 지표: MTBF {state.mtbfHours}h · MTTR {state.mttrMin}min · OEE{' '}
                {state.oee.total.toFixed(1)}%
              </span>
              <button
                type="button"
                onClick={() => setSopModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
