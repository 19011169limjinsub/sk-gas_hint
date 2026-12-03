import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Bell,
  CheckCheck,
  ChevronDown,
  Cloud,
  Layers,
  Menu,
  PackagePlus,
  RotateCcw,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { PlantTab, usePlantStore } from '../../store/usePlantStore';

interface TopHeaderProps {
  onOpenEventLog: () => void;
  onOpenCloudSync: (section?: 'sync' | 'settings') => void;
}

const TAB_ITEMS: { id: PlantTab; label: string }[] = [
  { id: 'external', label: '외부 지허브' },
  { id: 'internal3d', label: '3D 내부' },
  { id: 'erp', label: 'ERP' },
  { id: 'aps', label: 'APS' },
  { id: 'mes', label: 'MES' },
  { id: 'scada', label: 'SCADA' },
];

const TAB_TITLES: Record<PlantTab, { ko: string; en: string }> = {
  external: { ko: '울산 G-Hub 외부 터미널', en: 'External G-Hub Digital Twin' },
  internal3d: { ko: 'PDH 공정 3D 디지털트윈', en: 'Internal 3D & Dark Factory' },
  erp: { ko: '통합 생산 운영 센터', en: 'Integrated Operations Center' },
  aps: { ko: '통합 생산 운영 센터', en: 'Integrated Operations Center' },
  mes: { ko: '통합 생산 운영 센터', en: 'Integrated Operations Center' },
  scada: { ko: '실시간 SCADA · DCS 제어실', en: 'Process Control & Safety HMI' },
};

const SkGasLogo: React.FC = () => (
  <div className="flex items-center gap-1.5 select-none shrink-0" aria-label="SK가스">
    <svg width="26" height="22" viewBox="0 0 36 30" fill="none" aria-hidden="true">
      <path
        d="M17.5 14.5C15.5 7.5 19.8 2.2 26.8 1.5C25.2 6.8 23.2 11.4 17.5 14.5Z"
        fill="#EA002C"
      />
      <path
        d="M18.2 15.2C23.5 11.4 29.8 10.6 34.5 13.8C29.8 17.4 24.4 18.6 18.2 15.2Z"
        fill="#F47725"
      />
      <path
        d="M16.5 15.1C12.2 10.2 6.5 8.8 1.5 11.2C5.2 15.2 10.5 17.6 16.5 15.1Z"
        fill="#F47725"
      />
      <path
        d="M17.2 15.8C13.8 19.2 11.6 23.5 12.2 28.2C16.2 25.4 18.4 21.2 17.2 15.8Z"
        fill="#FFC423"
      />
    </svg>
    <div className="flex items-baseline leading-none">
      <span className="text-[17px] font-extrabold tracking-tight text-[#EA002C]">SK</span>
      <span className="text-[12px] font-bold text-[#F47725] ml-0.5">가스</span>
    </div>
  </div>
);

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenEventLog,
  onOpenCloudSync,
}) => {
  const {
    state,
    setActiveTab,
    registerErpOrder,
    triggerK101VibrationFault,
    toggleEsdInterlock,
    resetPlantToNormal,
    ackAllAlarms,
  } = usePlantStore();

  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [alarmPopoverOpen, setAlarmPopoverOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const alarmRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setScenarioOpen(false);
      }
      if (alarmRef.current && !alarmRef.current.contains(e.target as Node)) {
        setAlarmPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentTitle = TAB_TITLES[state.activeTab];
  const latestEvent = state.eventLogs[0];
  const unackAlarms = state.alarms.filter((a) => !a.acknowledged);
  const hasCritical =
    state.esdActive || state.alarms.some((a) => a.severity === 'CRITICAL');

  return (
    <>
      <header className="w-full sticky top-0 z-30">
        {/* Top 4px SK 3-color accent bar */}
        <div
          className="h-[4px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #EA002C 0%, #EA002C 34%, #F47725 34%, #F47725 68%, #FFC423 68%, #FFC423 100%)',
          }}
        />

        {/* Slim top brand & utility strip */}
        <div className="h-9 bg-[#ECEFF4] border-b border-slate-200/90 px-4 lg:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="ISA-95 아키텍처 및 시연 시나리오 드로어 열기"
              aria-expanded={drawerOpen}
              className="p-1.5 -ml-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-[11.5px] font-medium text-slate-500 hidden sm:inline truncate">
              SK가스 울산 지허브(G-Hub) · PDH 디지털트윈 통합 플랫폼 v2.0
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Cloud Sync button */}
            <button
              type="button"
              onClick={() => onOpenCloudSync('sync')}
              aria-label="Google Apps Script Cloud Sync 열기"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold bg-white border border-slate-300/90 text-slate-700 hover:bg-slate-50 hover:text-[#D91E36] hover:border-[#D91E36]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 text-[#D91E36]" />
              <span>Cloud Sync</span>
            </button>

            {/* Scenario Quick Menu Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setScenarioOpen((prev) => !prev)}
                aria-expanded={scenarioOpen}
                aria-haspopup="menu"
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  hasCritical
                    ? 'bg-red-50 border-red-300 text-[#D91E36] hover:bg-red-100'
                    : 'bg-white border-slate-300/90 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>시연 퀵 메뉴</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {scenarioOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50"
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-100">
                    폐루프 시연 시나리오 트리거
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      registerErpOrder(2500);
                      setScenarioOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-900 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <PackagePlus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>시나리오1: ERP 긴급수주 +2,500t</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      triggerK101VibrationFault();
                      setScenarioOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-900 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>시나리오2: K-101 진동 이상</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleEsdInterlock(true);
                      setScenarioOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-[#D91E36] flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#D91E36] shrink-0" />
                    <span>시나리오3: ESD 비상차단</span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      resetPlantToNormal();
                      setScenarioOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>정상 상태 복구</span>
                  </button>
                </div>
              )}
            </div>

            {/* Notification Bell with Unacknowledged SCADA Alarm Badge */}
            <div className="relative" ref={alarmRef}>
              <button
                type="button"
                onClick={() => setAlarmPopoverOpen((prev) => !prev)}
                aria-label={`SCADA 미확인 알람 ${unackAlarms.length}건 확인`}
                aria-expanded={alarmPopoverOpen}
                className="relative p-1.5 rounded-md bg-white border border-slate-300/90 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                {unackAlarms.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#EA002C] text-white text-[9.5px] font-bold flex items-center justify-center leading-none shadow-xs">
                    {unackAlarms.length}
                  </span>
                )}
              </button>

              {alarmPopoverOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
                  <div className="px-3.5 py-2.5 bg-[#1B2028] text-white flex items-center justify-between">
                    <span className="text-xs font-bold flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-amber-400" />
                      <span>SCADA 알람 요약 ({unackAlarms.length}건 미확인)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => ackAllAlarms()}
                      className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3 h-3" />
                      <span>Ack All</span>
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {state.alarms.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-400">
                        현재 활성화된 SCADA 알람이 없습니다.
                      </div>
                    ) : (
                      state.alarms.slice(0, 8).map((alarm) => (
                        <div
                          key={alarm.id}
                          className={`px-3.5 py-2.5 text-xs ${
                            alarm.acknowledged ? 'bg-slate-50/70 opacity-70' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800">{alarm.tag}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                alarm.severity === 'CRITICAL'
                                  ? 'bg-red-100 text-[#D91E36]'
                                  : alarm.severity === 'HIGH'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {alarm.severity}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">{alarm.message}</p>
                          <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400 font-mono">
                            <span>{alarm.timestamp}</span>
                            <span>{alarm.acknowledged ? 'ACK 완료' : '미확인'}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('scada');
                        setAlarmPopoverOpen(false);
                      }}
                      className="text-[11px] font-bold text-[#D91E36] hover:underline cursor-pointer"
                    >
                      SCADA 제어실 이동
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenEventLog();
                        setAlarmPopoverOpen(false);
                      }}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      전체 이벤트 로그
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Settings Gear Button (Cloud Sync & Full System Reset) */}
            <button
              type="button"
              onClick={() => onOpenCloudSync('settings')}
              aria-label="시스템 설정 및 전체 초기화 열기"
              className="p-1.5 rounded-md bg-white border border-slate-300/90 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>

            <div className="pl-1">
              <SkGasLogo />
            </div>
          </div>
        </div>

        {/* Main White Navigation Bar */}
        <div className="bg-white border-b border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] px-4 lg:px-5 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          {/* Left: Active Screen Title */}
          <div className="flex items-baseline gap-2 min-w-0">
            <h1 className="text-[19px] font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
              {currentTitle.ko}
            </h1>
            <span className="text-[13.5px] font-medium text-slate-500 hidden xl:inline whitespace-nowrap">
              ({currentTitle.en})
            </span>
          </div>

          {/* Center: 6 ISA-95 / Digital Twin Layer Tabs */}
          <nav
            role="tablist"
            aria-label="디지털트윈 계층 전환"
            className="flex items-center gap-1 overflow-x-auto"
          >
            {TAB_ITEMS.map((tab) => {
              const isActive = state.activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 text-[13px] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#D91E36] text-white font-bold shadow-xs'
                      : 'text-slate-700 font-semibold hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right: ISA-95 BUS Live Status Dark Capsule */}
          <button
            type="button"
            onClick={onOpenEventLog}
            aria-label="ISA-95 BUS 실시간 이벤트 로그 열기"
            className="bg-[#1B2028] hover:bg-[#232A34] text-white rounded-lg px-3 py-1.5 flex items-center gap-3 border border-slate-700/80 transition-colors shrink-0 cursor-pointer text-left"
          >
            <div className="flex flex-col leading-tight pr-2.5 border-r border-slate-700">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 animate-pulse ${
                    hasCritical ? 'bg-red-500' : 'bg-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[10.5px] font-bold tracking-tight text-slate-100 whitespace-nowrap">
                  ISA-95 BUS
                </span>
              </div>
              <span className="text-[10px] text-slate-400 pl-3.5 whitespace-nowrap">
                Live Status
              </span>
            </div>

            <div className="flex flex-col leading-tight font-mono-tabular">
              <span
                className={`text-[10.5px] font-semibold whitespace-nowrap ${
                  hasCritical ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {latestEvent ? `${latestEvent.id} · ${latestEvent.direction}` : 'EVT-100428 · READY'}
              </span>
              <span className="text-[10px] text-slate-400 whitespace-nowrap">
                {state.lastUpdated} · {state.esdActive ? 'ESD TRIP' : `LOAD ${state.loadSP.toFixed(1)}%`}
              </span>
            </div>
          </button>
        </div>
      </header>

      {/* Left Slide-Over Drawer: ISA-95 5-Layer Bidirectional Architecture + 3 Demo Scenarios */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex"
          role="dialog"
          aria-modal="true"
          aria-label="ISA-95 통합 아키텍처 및 시연 시나리오"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="w-[350px] max-w-[92vw] h-full bg-white shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1B2028] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4.5 h-4.5 text-[#FFC423]" />
                <div>
                  <h2 className="text-sm font-bold tracking-tight">ISA-95 5계층 양방향 아키텍처</h2>
                  <p className="text-[10.5px] text-slate-400">SK가스 울산 지허브 · PDH 통합 관제</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="드로어 닫기"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* ISA-95 5-Layer Diagram */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <span>Top-Down 지시 ↔ Bottom-Up 피드백</span>
                  <ArrowDownUp className="w-3.5 h-3.5 text-[#D91E36]" />
                </div>

                {[
                  {
                    lvl: 'L4 · ERP',
                    tab: 'erp' as PlantTab,
                    color: 'border-l-[#D91E36]',
                    summary: `재고 ${state.ghubInventoryTon.toLocaleString()}t · CQDF ${state.cqdfIndex.toFixed(1)} · PCF ${state.carbonIntensity.toFixed(2)}`,
                  },
                  {
                    lvl: 'L3 · APS',
                    tab: 'aps' as PlantTab,
                    color: 'border-l-[#F47725]',
                    summary: `시나리오 ${state.scenario} · 부하 SP ${state.loadSP.toFixed(1)}%`,
                  },
                  {
                    lvl: 'L3 · MES',
                    tab: 'mes' as PlantTab,
                    color: 'border-l-[#0F8B8D]',
                    summary: `OEE ${state.oee.total.toFixed(1)}% · MTBF ${state.mtbfHours}h · PdM ${state.pdmOrders.length}건`,
                  },
                  {
                    lvl: 'L2 · SCADA / DCS',
                    tab: 'scada' as PlantTab,
                    color: 'border-l-[#2563EB]',
                    summary: `R-101 ${state.r101TempPV.toFixed(1)}°C · K-101 ${state.k101Vibration.toFixed(2)} mm/s · ${state.esdActive ? 'ESD TRIP' : 'RUN'}`,
                  },
                  {
                    lvl: 'L0–L1 · 3D 디지털트윈',
                    tab: 'internal3d' as PlantTab,
                    color: 'border-l-[#16A34A]',
                    summary: `KOSMO Lv.${state.kosmoMetrics.kosmoLevel} · 무인화 ${state.kosmoMetrics.unmannedRate}% · 설비 ${state.placedAssets.length}기`,
                  },
                ].map((layer) => (
                  <button
                    key={layer.lvl}
                    type="button"
                    onClick={() => {
                      setActiveTab(layer.tab);
                      setDrawerOpen(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 border-l-4 ${layer.color} transition-colors cursor-pointer`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-900">{layer.lvl}</span>
                      <span className="text-[10px] font-semibold text-[#D91E36]">화면 이동 →</span>
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono mt-0.5 truncate">
                      {layer.summary}
                    </div>
                  </button>
                ))}
              </div>

              {/* 3 One-Click Demo Scenarios */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Activity className="w-3.5 h-3.5 text-[#D91E36]" />
                  <span>원클릭 폐루프 시연 시나리오</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    registerErpOrder(2500);
                    setActiveTab('erp');
                    setDrawerOpen(false);
                  }}
                  className="w-full p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <PackagePlus className="w-3.5 h-3.5 text-blue-600" />
                    <span>시나리오 1: ERP 긴급 수주 (+2,500t)</span>
                  </div>
                  <p className="text-[11px] text-blue-700/80 mt-0.5">
                    출하량 증대 → APS 긴급증산 전환 → SCADA 부하·온도 상향
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerK101VibrationFault();
                    setActiveTab('mes');
                    setDrawerOpen(false);
                  }}
                  className="w-full p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>시나리오 2: K-101 압축기 진동 이상</span>
                  </div>
                  <p className="text-[11px] text-amber-800/80 mt-0.5">
                    진동 6.8 mm/s 급등 → MES 긴급 보전 발행 → OEE·MTBF 연동
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleEsdInterlock(true);
                    setActiveTab('scada');
                    setDrawerOpen(false);
                  }}
                  className="w-full p-2.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#D91E36] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#D91E36]" />
                    <span>시나리오 3: ESD 비상차단 인터록</span>
                  </div>
                  <p className="text-[11px] text-red-700/80 mt-0.5">
                    전 계통 긴급 정지 → 3D/SCADA 적색 경보 → 안전 차단 연동
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetPlantToNormal();
                    setDrawerOpen(false);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>전 계통 정상 운전 복구</span>
                </button>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenEventLog();
                }}
                className="text-xs font-bold text-[#D91E36] hover:underline cursor-pointer"
              >
                ISA-95 이벤트 이력 ({state.eventLogs.length}건)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenCloudSync('sync');
                }}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cloud Sync
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
