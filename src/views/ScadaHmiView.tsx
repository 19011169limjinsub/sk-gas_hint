import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import { SimSpeed, usePlantStore } from '../store/usePlantStore';

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type ScadaSectionId = 'ALL' | 'FEED' | 'REACTION' | 'COMPRESSOR' | 'SEPARATION' | 'EMISSION';

const SCADA_SECTIONS: { id: ScadaSectionId; label: string; x: number; w: number }[] = [
  { id: 'FEED', label: 'LPG Feed', x: 6, w: 188 },
  { id: 'REACTION', label: 'Reaction Section', x: 202, w: 392 },
  { id: 'COMPRESSOR', label: 'Compressor Section', x: 602, w: 249 },
  { id: 'SEPARATION', label: 'Separation', x: 859, w: 167 },
  { id: 'EMISSION', label: 'Emission', x: 1034, w: 160 },
];

function formatClock(now: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
    date: `${pad(now.getDate())} ${MONTHS_EN[now.getMonth()]}`,
  };
}

export const ScadaHmiView: React.FC = () => {
  const {
    state,
    goToPreviousTab,
    toggleSimPaused,
    setSimSpeed,
    togglePump,
    toggleCompressor,
    toggleValveSV201,
    toggleAirFlowCtrl,
    toggleFurnaceDraft,
    setR101TempSP,
    setLoadSP,
    toggleEsdInterlock,
    ackAllAlarms,
    ackTopAlarm,
  } = usePlantStore();

  const [clock, setClock] = useState(() => formatClock(new Date()));
  const [alarmModalOpen, setAlarmModalOpen] = useState(false);
  const [systemModalOpen, setSystemModalOpen] = useState(false);
  const [menuPopoverOpen, setMenuPopoverOpen] = useState(false);
  const [highlightedSection, setHighlightedSection] = useState<ScadaSectionId>('ALL');
  const [selectedPoint, setSelectedPoint] = useState<string>('R-101 PDH');
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [trendSeries, setTrendSeries] = useState<number[]>([]);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const menuPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuPopoverRef.current && !menuPopoverRef.current.contains(e.target as Node)) {
        setMenuPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (!alarmModalOpen && !systemModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAlarmModalOpen(false);
        setSystemModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [alarmModalOpen, systemModalOpen]);

  // Compute live scalar reading for currently selected P&ID point (for Sparkline tracker)
  const getSelectedPointMeta = () => {
    switch (selectedPoint) {
      case 'H-101 FURNACE':
        return { value: state.h101TempPV, unit: '°C', label: 'H-101 가열로 출구온도' };
      case 'R-102 REGEN':
        return { value: state.r102TempPV, unit: '°C', label: 'R-102 촉매 재생기 온도' };
      case 'K-101A':
      case 'K-101B':
        return { value: state.k101Vibration, unit: 'mm/s', label: `${selectedPoint} 압축기 진동` };
      case 'C-201':
        return { value: state.oee.quality, unit: '%', label: 'C-201 프로필렌 순도' };
      case 'P-101A':
      case 'P-101B':
        return {
          value: state.esdActive ? 0 : Number((14.2 + state.loadSP * 0.022).toFixed(2)),
          unit: 'WC',
          label: `${selectedPoint} 토출 압력`,
        };
      case 'SV-201':
        return {
          value: state.esdActive || !state.valveSV201Open ? 0 : Number((state.loadSP * 0.92).toFixed(1)),
          unit: '%',
          label: 'SV-201 개도 출력',
        };
      case 'R-101 PDH':
      default:
        return { value: state.r101TempPV, unit: '°C', label: 'R-101 PDH 반응기 온도' };
    }
  };

  const selectedMeta = getSelectedPointMeta();

  // Seed & append real-time sparkline buffer on tick or point change
  useEffect(() => {
    setTrendSeries([selectedMeta.value]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPoint]);

  useEffect(() => {
    setTrendSeries((prev) => {
      const next = [...prev, selectedMeta.value];
      return next.length > 20 ? next.slice(next.length - 20) : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.tickCount, state.r101TempSP, state.loadSP, state.k101Vibration, state.esdActive]);

  const notify = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  // Dynamic pipe colors & flow animation speeds
  const esd = state.esdActive;
  const feedFlowActive = !esd && (state.pumps.p101a || state.pumps.p101b);
  const reactionFlowActive = !esd && feedFlowActive;
  const downstreamFlowActive = !esd && state.valveSV201Open && (state.compressors.k101a || state.compressors.k101b);

  const flowDurationSec = Math.max(0.35, Number((2.2 - (state.loadSP / 110) * 1.55).toFixed(2)));
  const bluePipe = esd ? '#EF4444' : '#3B82F6';
  const orangePipe = esd ? '#EF4444' : '#F97316';
  const grayPipe = esd ? '#EF4444' : '#B8C0CC';

  const vibCritical = state.k101Vibration > 4.5;
  const r101OverTemp = state.r101TempSP > 622.0 || state.r101TempPV > 622.0;
  const unackedCount = state.alarms.filter((a) => !a.acknowledged).length;

  // Dynamic telemetry values synchronized with load & temp
  const feedPressure = esd ? 0.0 : Number((14.2 + state.loadSP * 0.022).toFixed(2));
  const feedTemp = esd ? 18.2 : Number((18.1 + state.loadSP * 0.01).toFixed(2));
  const r101Dp = esd ? 0.0 : Number((46.5 + state.loadSP * 0.08).toFixed(2));
  const r102Dp = esd ? 0.0 : Number((185.0 + state.loadSP * 0.23).toFixed(1));
  const sv201Out = esd || !state.valveSV201Open ? 0.0 : Number((state.loadSP * 0.92).toFixed(1));

  // 10 PLC I/O Flags
  const plcFlags: { code: string; on: boolean; highlight?: boolean }[] = [
    { code: 'VB1_ON', on: state.valveSV201Open && !esd, highlight: true },
    { code: 'VB1_OFF', on: !state.valveSV201Open || esd, highlight: true },
    { code: 'PBC1_REV', on: state.pumps.p101a && !esd, highlight: true },
    { code: 'ESP2_CON', on: !esd && state.furnaceDraft, highlight: true },
    { code: 'IPBH_ES', on: !esd },
    { code: 'COM_CNV', on: (state.compressors.k101a || state.compressors.k101b) && !esd },
    { code: 'THC_TME', on: !r101OverTemp && !esd },
    { code: 'VB1_ST', on: state.airFlowCtrl && !esd },
    { code: 'VB1_OF', on: !vibCritical && !esd },
    { code: 'IIO_SI', on: !esd },
  ];

  // Slider fill percentages
  const r101SliderPct = ((state.r101TempSP - 575) / (630 - 575)) * 100;
  const loadSliderPct = ((Math.max(50, Math.min(110, state.loadSP)) - 50) / (110 - 50)) * 100;

  return (
    <main className="w-full bg-[#232528] text-slate-100 border-t border-[#3A3D42] select-none">
      <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row min-h-[calc(100vh-98px)] border-x border-[#3A3D42]">
        {/* LEFT 82%: PDH Title Bar + SVG P&ID Canvas + Bottom 56px Control Bar */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#232528]">
          {/* Top Centered PDH Title Bar */}
          <div className="h-8 bg-[#2B2E33] border-b border-[#3A3D42] px-4 flex items-center justify-between">
            <span className="text-[11px] font-mono-tabular text-slate-400">
              UNIT-100 · ULSAN PDH DCS
            </span>
            <h2 className="text-[15px] font-extrabold tracking-widest text-white">PDH</h2>
            <div className="flex items-center gap-2 text-[11px] font-mono-tabular">
              {statusNotice ? (
                <span className="text-amber-300 font-semibold">{statusNotice}</span>
              ) : (
                <span className={esd ? 'text-red-400 font-bold' : 'text-emerald-400'}>
                  {esd ? 'ESD TRIPPED' : `POINT: ${selectedPoint}`}
                </span>
              )}
            </div>
          </div>

          {/* Clickable SVG P&ID Process Canvas */}
          <div className="flex-1 relative bg-[#232528] flex items-center justify-center p-1.5 overflow-hidden">
            <svg
              viewBox="0 0 1200 600"
              className="w-full h-full max-h-[680px]"
              role="img"
              aria-label="PDH 공정 SCADA P&ID 제어 화면"
            >
              <defs>
                {/* H-101 Furnace Firebox Glow */}
                <linearGradient id="furnaceFire" x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#9A3412" />
                  <stop offset="35%" stopColor="#EA580C" />
                  <stop offset="72%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#FEF08A" />
                </linearGradient>
                <linearGradient id="furnaceOff" x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#17191C" />
                  <stop offset="100%" stopColor="#2A2D33" />
                </linearGradient>

                {/* Metallic Silver Vessels (R-101, R-102, C-201) */}
                <linearGradient id="metalVessel" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#525860" />
                  <stop offset="28%" stopColor="#B8C0CC" />
                  <stop offset="52%" stopColor="#E5E9F0" />
                  <stop offset="78%" stopColor="#8E97A4" />
                  <stop offset="100%" stopColor="#464C54" />
                </linearGradient>

                {/* Green Running Equipment Gradient */}
                <linearGradient id="greenEquip" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#166534" />
                  <stop offset="45%" stopColor="#22C55E" />
                  <stop offset="70%" stopColor="#4ADE80" />
                  <stop offset="100%" stopColor="#15803D" />
                </linearGradient>

                {/* Red Stopped / Standby Equipment Gradient */}
                <linearGradient id="redEquip" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7F1D1D" />
                  <stop offset="45%" stopColor="#DC2626" />
                  <stop offset="70%" stopColor="#EF4444" />
                  <stop offset="100%" stopColor="#7F1D1D" />
                </linearGradient>

                {/* Flare Flame Gradient */}
                <radialGradient id="flareGlow" cx="50%" cy="75%" r="60%">
                  <stop offset="0%" stopColor="#FEF08A" />
                  <stop offset="50%" stopColor="#F97316" />
                  <stop offset="100%" stopColor="#DC2626" stopOpacity="0.1" />
                </radialGradient>

                {/* Flare Stack Clip Path */}
                <clipPath id="flareClip">
                  <polygon points="1102,126 1118,126 1134,504 1086,504" />
                </clipPath>
              </defs>

              {/* Background Canvas */}
              <rect x="0" y="0" width="1200" height="600" fill="#232528" />

              {/* Section Highlight Overlay (Activated via Right Menu Popover) */}
              {highlightedSection !== 'ALL' &&
                (() => {
                  const sec = SCADA_SECTIONS.find((s) => s.id === highlightedSection);
                  if (!sec) return null;
                  return (
                    <rect
                      x={sec.x}
                      y={10}
                      width={sec.w}
                      height={574}
                      rx={6}
                      fill="#38BDF8"
                      fillOpacity={0.08}
                      stroke="#38BDF8"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                    />
                  );
                })()}

              {/* 5 Section Vertical Dashed Dividers */}
              {[198, 598, 855, 1030].map((x) => (
                <line
                  key={x}
                  x1={x}
                  y1={12}
                  x2={x}
                  y2={582}
                  stroke="#42464E"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
              ))}

              {/* 5 Section Headers */}
              <g fontSize="16" fontWeight="700" textAnchor="middle">
                <text x="99" y="34" fill={highlightedSection === 'FEED' ? '#38BDF8' : '#E2E8F0'}>
                  LPG Feed
                </text>
                <text x="398" y="34" fill={highlightedSection === 'REACTION' ? '#38BDF8' : '#E2E8F0'}>
                  Reaction Section
                </text>
                <text x="726" y="34" fill={highlightedSection === 'COMPRESSOR' ? '#38BDF8' : '#E2E8F0'}>
                  Compressor Section
                </text>
                <text x="942" y="34" fill={highlightedSection === 'SEPARATION' ? '#38BDF8' : '#E2E8F0'}>
                  Separation
                </text>
                <text x="1115" y="34" fill={highlightedSection === 'EMISSION' ? '#38BDF8' : '#E2E8F0'}>
                  Emission
                </text>
              </g>

              {/* ================================================================= */}
              {/* PIPING NETWORK (Base Pipes + Animated Stroke-Dashoffset Overlays) */}
              {/* ================================================================= */}

              {/* 1. LPG Feed Blue Pipes */}
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                {/* Main Inlet -> P-101A -> H-101 */}
                <path d="M 48 242 H 232" stroke={bluePipe} strokeWidth="6" />
                {/* Parallel branch to P-101B */}
                <path d="M 94 242 V 338 H 188 V 242" stroke={bluePipe} strokeWidth="5" />
                {/* Upper bypass loop */}
                <path d="M 74 242 V 144 H 170 V 242" stroke={bluePipe} strokeWidth="4" />
                <path d="M 94 242 V 188 H 206 V 242" stroke={bluePipe} strokeWidth="4" />
                {/* Lower return loop from compressor/separation back to H-101 */}
                <path
                  d="M 655 270 H 618 V 508 H 298 V 382"
                  stroke={bluePipe}
                  strokeWidth="5"
                />
                <path
                  d="M 632 270 V 554 H 206 V 286 H 232"
                  stroke={bluePipe}
                  strokeWidth="4.5"
                />

                {/* Animated Feed Flow Overlay */}
                {feedFlowActive && (
                  <>
                    <path
                      d="M 48 242 H 232"
                      stroke="#BFDBFE"
                      strokeWidth="2.4"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec}s` }}
                    />
                    {state.pumps.p101b && (
                      <path
                        d="M 94 242 V 338 H 188 V 242"
                        stroke="#BFDBFE"
                        strokeWidth="2"
                        strokeDasharray="10 22"
                        className="scada-flow"
                        style={{ animationDuration: `${flowDurationSec}s` }}
                      />
                    )}
                    <path
                      d="M 655 270 H 618 V 508 H 298 V 382"
                      stroke="#93C5FD"
                      strokeWidth="2"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 1.15}s` }}
                    />
                  </>
                )}
              </g>

              {/* 2. Reaction Section High-Temp Orange Pipes */}
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                {/* H-101 outlet -> Top of R-101 */}
                <path d="M 332 242 H 380 V 126 H 434 V 176" stroke={orangePipe} strokeWidth="5.5" />
                {/* Overhead branch to R-102 */}
                <path d="M 358 242 V 104 H 484 V 214 H 516" stroke={orangePipe} strokeWidth="5" />
                {/* H-101 lower outlet -> R-101 side */}
                <path d="M 332 314 H 408" stroke={orangePipe} strokeWidth="5" />
                {/* R-101 bottom -> R-102 lower inlet */}
                <path d="M 434 356 V 408 H 480 V 322 H 516" stroke={orangePipe} strokeWidth="5.5" />
                {/* H-101 bottom fuel/return -> R-102 bottom */}
                <path d="M 280 382 V 454 H 544 V 356" stroke={orangePipe} strokeWidth="5" />
                {/* R-102 top exit -> SV-201 */}
                <path d="M 544 176 V 144 H 610" stroke={orangePipe} strokeWidth="5.5" />

                {/* Animated Reaction Flow Overlay */}
                {reactionFlowActive && (
                  <>
                    <path
                      d="M 332 242 H 380 V 126 H 434 V 176"
                      stroke="#FEF08A"
                      strokeWidth="2.2"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 0.9}s` }}
                    />
                    <path
                      d="M 434 356 V 408 H 480 V 322 H 516"
                      stroke="#FEF08A"
                      strokeWidth="2.2"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 0.9}s` }}
                    />
                    <path
                      d="M 544 176 V 144 H 610"
                      stroke="#FEF08A"
                      strokeWidth="2.2"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 0.85}s` }}
                    />
                  </>
                )}
              </g>

              {/* 3. Compressor -> Separation -> Emission Gray Process Gas Pipes */}
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                {/* SV-201 -> K-101A & K-101B inlets */}
                <path d="M 638 144 H 712 V 164" stroke={grayPipe} strokeWidth="5" />
                <path d="M 664 144 V 338 H 696" stroke={grayPipe} strokeWidth="5" />
                {/* K-101A & K-101B discharges -> C-201 */}
                <path d="M 762 198 H 842 V 268 H 912" stroke={grayPipe} strokeWidth="5" />
                <path d="M 762 338 H 842 V 268" stroke={grayPipe} strokeWidth="5" />
                {/* Compressor suction/recycle tie-in */}
                <path d="M 655 268 H 842" stroke={grayPipe} strokeWidth="4.5" />
                {/* C-201 Overhead reflux loop */}
                <path d="M 940 120 V 88 H 1004 V 174 H 968" stroke={grayPipe} strokeWidth="4.5" />
                {/* C-201 side return to Reaction lower header */}
                <path d="M 912 374 H 870 V 536 H 362 V 314" stroke={grayPipe} strokeWidth="4.5" />
                {/* C-201 bottom/off-gas -> FLARE */}
                <path d="M 940 456 V 484 H 996 V 374 H 968" stroke={grayPipe} strokeWidth="4.5" />
                <path d="M 996 462 H 1086" stroke={grayPipe} strokeWidth="5" />

                {/* Animated Downstream Gas Flow */}
                {downstreamFlowActive && (
                  <>
                    <path
                      d="M 638 144 H 712 V 164"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 0.85}s` }}
                    />
                    <path
                      d="M 762 198 H 842 V 268 H 912"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                      strokeDasharray="10 22"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 0.85}s` }}
                    />
                    <path
                      d="M 996 462 H 1086"
                      stroke="#FDE68A"
                      strokeWidth="2"
                      strokeDasharray="8 24"
                      className="scada-flow"
                      style={{ animationDuration: `${flowDurationSec * 1.1}s` }}
                    />
                  </>
                )}
              </g>

              {/* ================================================================= */}
              {/* SECTION 1: LPG FEED EQUIPMENT (G-HUB LPG, P-101A, P-101B)         */}
              {/* ================================================================= */}
              <g>
                <text x="34" y="210" fill="#E2E8F0" fontSize="13.5" fontWeight="700" textAnchor="middle">
                  G-HUB
                </text>
                <text x="34" y="226" fill="#E2E8F0" fontSize="13.5" fontWeight="700" textAnchor="middle">
                  LPG
                </text>
                {/* Inlet Arrow */}
                <polygon points="10,238 42,238 42,233 54,242 42,251 42,246 10,246" fill="#CBD5E1" />

                {/* Small Blue Control Valves on Feed Header */}
                <g transform="translate(106,144)">
                  <polygon points="-10,-7 0,0 -10,7" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="1" />
                  <polygon points="10,-7 0,0 10,7" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-13" stroke="#93C5FD" strokeWidth="2" />
                  <path d="M -8,-13 A 8,6 0 0 1 8,-13 Z" fill="#60A5FA" />
                </g>
                <g transform="translate(142,188)">
                  <polygon points="-10,-7 0,0 -10,7" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="1" />
                  <polygon points="10,-7 0,0 10,7" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-13" stroke="#93C5FD" strokeWidth="2" />
                  <path d="M -8,-13 A 8,6 0 0 1 8,-13 Z" fill="#60A5FA" />
                </g>

                {/* LPG Feed Telemetry LCD Readouts */}
                <g fontFamily="JetBrains Mono, monospace" fontSize="10">
                  <rect x="172" y="72" width="64" height="36" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="232" y="85" fill="#4ADE80" textAnchor="end">{feedPressure.toFixed(2)} WC</text>
                  <text x="232" y="101" fill="#4ADE80" textAnchor="end">{feedTemp.toFixed(2)} °C</text>

                  <rect x="172" y="114" width="64" height="36" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="232" y="128" fill="#4ADE80" textAnchor="end">{(feedPressure + 4.5).toFixed(2)} WC</text>
                  <text x="232" y="144" fill="#4ADE80" textAnchor="end">12.51 WC</text>
                </g>

                {/* Clickable Pump P-101A */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`P-101A 펌프 원격 제어 (현재 ${state.pumps.p101a ? 'RUN' : 'STOP'})`}
                  onClick={() => {
                    setSelectedPoint('P-101A');
                    if (esd) {
                      notify('ESD 비상차단 상태에서는 펌프를 조작할 수 없습니다.');
                      return;
                    }
                    togglePump('p101a');
                    notify(`P-101A → ${state.pumps.p101a ? 'STOP' : 'RUN'}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      togglePump('p101a');
                    }
                  }}
                  className="cursor-pointer hover:brightness-110 transition-all"
                >
                  <rect
                    x="116"
                    y="218"
                    width="34"
                    height="12"
                    rx="2"
                    fill={state.pumps.p101a ? '#16A34A' : '#991B1B'}
                    stroke="#111827"
                    strokeWidth="1.2"
                  />
                  <polygon points="122,262 150,262 156,272 116,272" fill={state.pumps.p101a ? '#15803D' : '#7F1D1D'} />
                  <circle
                    cx="136"
                    cy="242"
                    r="23"
                    fill={state.pumps.p101a ? 'url(#greenEquip)' : 'url(#redEquip)'}
                    stroke="#111827"
                    strokeWidth="1.8"
                  />
                  <circle cx="136" cy="242" r="10" fill="none" stroke="#052E16" strokeWidth="1.6" opacity="0.55" />
                  <circle cx="136" cy="242" r="3.5" fill="#052E16" opacity="0.7" />
                  <text x="136" y="290" fill="#E2E8F0" fontSize="13.5" fontWeight="700" textAnchor="middle">
                    P-101A
                  </text>
                </g>

                {/* Clickable Pump P-101B */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`P-101B 펌프 원격 제어 (현재 ${state.pumps.p101b ? 'RUN' : 'Standby'})`}
                  onClick={() => {
                    setSelectedPoint('P-101B');
                    if (esd) {
                      notify('ESD 비상차단 상태에서는 펌프를 조작할 수 없습니다.');
                      return;
                    }
                    togglePump('p101b');
                    notify(`P-101B → ${state.pumps.p101b ? 'Standby' : 'RUN'}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      togglePump('p101b');
                    }
                  }}
                  className="cursor-pointer hover:brightness-110 transition-all"
                >
                  <text
                    x="136"
                    y="310"
                    fill={state.pumps.p101b ? '#4ADE80' : '#CBD5E1'}
                    fontSize="11.5"
                    fontWeight="600"
                    textAnchor="middle"
                  >
                    {state.pumps.p101b ? 'RUN' : 'Standby'}
                  </text>
                  <rect
                    x="116"
                    y="315"
                    width="34"
                    height="12"
                    rx="2"
                    fill={state.pumps.p101b ? '#16A34A' : '#991B1B'}
                    stroke="#111827"
                    strokeWidth="1.2"
                  />
                  <polygon points="122,358 150,358 156,368 116,368" fill={state.pumps.p101b ? '#15803D' : '#7F1D1D'} />
                  <circle
                    cx="136"
                    cy="338"
                    r="23"
                    fill={state.pumps.p101b ? 'url(#greenEquip)' : 'url(#redEquip)'}
                    stroke="#111827"
                    strokeWidth="1.8"
                  />
                  <circle cx="136" cy="338" r="10" fill="none" stroke="#450A0A" strokeWidth="1.6" opacity="0.55" />
                  <circle cx="136" cy="338" r="3.5" fill="#450A0A" opacity="0.7" />
                  <text x="136" y="386" fill="#E2E8F0" fontSize="13.5" fontWeight="700" textAnchor="middle">
                    P-101B
                  </text>
                </g>
              </g>

              {/* ================================================================= */}
              {/* SECTION 2: REACTION SECTION (H-101 FURNACE, R-101 PDH, R-102)     */}
              {/* ================================================================= */}
              <g>
                {/* H-101 FURNACE */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`H-101 가열로 현재 온도 ${state.h101TempPV.toFixed(1)}도`}
                  onClick={() => {
                    setSelectedPoint('H-101 FURNACE');
                    notify(`H-101 출구온도 ${state.h101TempPV.toFixed(1)}°C (연료: ${state.fuelMode})`);
                  }}
                  className="cursor-pointer"
                >
                  {/* Outer Metallic Shell with Chimney */}
                  <polygon
                    points="266,82 302,82 302,164 334,206 334,386 232,386 232,206 266,164"
                    fill="#9CA3AF"
                    stroke="#4B5563"
                    strokeWidth="2"
                  />
                  {/* Inner Radiant Firebox */}
                  <polygon
                    points="271,86 297,86 297,168 328,209 328,380 238,380 238,209 271,168"
                    fill={esd ? 'url(#furnaceOff)' : 'url(#furnaceFire)'}
                    stroke="#1F2937"
                    strokeWidth="1.5"
                  />
                  <text
                    x="283"
                    y="282"
                    fill={esd ? '#94A3B8' : '#111827'}
                    fontSize="14.5"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    H-101
                  </text>
                  <text
                    x="283"
                    y="300"
                    fill={esd ? '#94A3B8' : '#111827'}
                    fontSize="13"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    FURNACE
                  </text>
                  {/* H-101 Digital LCD Readout (Temp + Live Furnace Draft WC) */}
                  <rect x="245" y="306" width="76" height="26" rx="3" fill="#090B0D" stroke={!state.airFlowCtrl ? '#F59E0B' : '#374151'} strokeWidth="1.2" />
                  <text
                    x="283"
                    y="323"
                    fill={esd ? '#EF4444' : !state.airFlowCtrl ? '#FBBF24' : '#4ADE80'}
                    fontSize="13.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {state.h101TempPV.toFixed(1)}°C
                  </text>
                  {/* Live Furnace Draft WC Box */}
                  <rect
                    x="245"
                    y="336"
                    width="76"
                    height="20"
                    rx="2"
                    fill="#090B0D"
                    stroke={!state.furnaceDraft ? '#EF4444' : '#374151'}
                    strokeWidth={!state.furnaceDraft ? '1.5' : '1'}
                  />
                  <text
                    x="283"
                    y="350"
                    fill={!state.furnaceDraft ? '#F87171' : '#38BDF8'}
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                    className={!state.furnaceDraft ? 'animate-pulse' : ''}
                  >
                    {state.furnaceDraftWC >= 0 ? '+' : ''}
                    {state.furnaceDraftWC.toFixed(2)} WC
                  </text>
                  {!state.airFlowCtrl && !esd && (
                    <text
                      x="283"
                      y="372"
                      fill="#FEF08A"
                      fontSize="9.5"
                      fontWeight="800"
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="middle"
                    >
                      AIR OFF · PCF↑
                    </text>
                  )}
                </g>

                {/* Small Orange/Blue Valves around H-101 & R-101 */}
                <g transform="translate(384,314)">
                  <polygon points="-9,-6 0,0 -9,6" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                  <polygon points="9,-6 0,0 9,6" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-11" stroke="#FDBA74" strokeWidth="2" />
                  <path d="M -7,-11 A 7,5 0 0 1 7,-11 Z" fill="#FB923C" />
                </g>
                <g transform="translate(412,126)">
                  <polygon points="-8,-5 0,0 -8,5" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                  <polygon points="8,-5 0,0 8,5" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                </g>
                <g transform="translate(448,454)">
                  <polygon points="-9,-6 0,0 -9,6" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                  <polygon points="9,-6 0,0 9,6" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                </g>
                <g transform="translate(280,418) rotate(90)">
                  <polygon points="-8,-5 0,0 -8,5" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                  <polygon points="8,-5 0,0 8,5" fill={orangePipe} stroke="#7C2D12" strokeWidth="1" />
                </g>
                <g transform="translate(298,418) rotate(90)">
                  <polygon points="-8,-5 0,0 -8,5" fill={bluePipe} stroke="#1E3A8A" strokeWidth="1" />
                  <polygon points="8,-5 0,0 8,5" fill={bluePipe} stroke="#1E3A8A" strokeWidth="1" />
                </g>

                {/* Reaction Section Overhead Telemetry Boxes */}
                <g fontFamily="JetBrains Mono, monospace" fontSize="10">
                  <rect x="424" y="60" width="66" height="32" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="486" y="73" fill="#4ADE80" textAnchor="end">{r101Dp.toFixed(2)} WC</text>
                  <text x="486" y="86" fill="#4ADE80" textAnchor="end">12.82 %</text>

                  <rect x="506" y="60" width="76" height="32" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="578" y="73" fill="#4ADE80" textAnchor="end">{r102Dp.toFixed(1)} mWC</text>
                  <text x="578" y="86" fill="#4ADE80" textAnchor="end">18.88 %</text>

                  {/* Lower ΔT Readouts */}
                  <rect x="372" y="378" width="54" height="18" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="422" y="391" fill="#4ADE80" textAnchor="end">6.59 °C</text>

                  <rect x="556" y="378" width="54" height="18" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="606" y="391" fill="#4ADE80" textAnchor="end">8.38 °C</text>
                </g>

                {/* R-101 PDH Reactor Vessel */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`R-101 PDH 반응기 온도 ${state.r101TempPV.toFixed(1)}도`}
                  onClick={() => {
                    setSelectedPoint('R-101 PDH');
                    notify(`R-101 PV ${state.r101TempPV.toFixed(1)}°C / SP ${state.r101TempSP.toFixed(1)}°C`);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x="406"
                    y="174"
                    width="56"
                    height="184"
                    rx="28"
                    fill="url(#metalVessel)"
                    stroke={r101OverTemp ? '#EF4444' : '#374151'}
                    strokeWidth={r101OverTemp ? '2.5' : '1.5'}
                  />
                  <line x1="406" y1="202" x2="462" y2="202" stroke="#4B5563" strokeWidth="1" />
                  <line x1="406" y1="330" x2="462" y2="330" stroke="#4B5563" strokeWidth="1" />
                  <text x="434" y="242" fill="#111827" fontSize="13.5" fontWeight="800" textAnchor="middle">
                    R-101
                  </text>
                  <text x="434" y="259" fill="#111827" fontSize="13" fontWeight="800" textAnchor="middle">
                    PDH
                  </text>
                  <rect
                    x="408"
                    y="270"
                    width="52"
                    height="22"
                    rx="2"
                    fill="#090B0D"
                    stroke={r101OverTemp ? '#EF4444' : '#374151'}
                    strokeWidth="1.2"
                  />
                  <text
                    x="434"
                    y="285"
                    fill={r101OverTemp ? '#EF4444' : '#4ADE80'}
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                    className={r101OverTemp ? 'animate-pulse' : ''}
                  >
                    {state.r101TempPV.toFixed(1)}°C
                  </text>
                </g>

                {/* R-102 REGEN Reactor Vessel */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`R-102 REGEN 촉매 재생기 온도 ${state.r102TempPV.toFixed(1)}도`}
                  onClick={() => {
                    setSelectedPoint('R-102 REGEN');
                    notify(`R-102 REGEN 온도 ${state.r102TempPV.toFixed(1)}°C`);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x="516"
                    y="174"
                    width="56"
                    height="184"
                    rx="28"
                    fill="url(#metalVessel)"
                    stroke="#374151"
                    strokeWidth="1.5"
                  />
                  <line x1="516" y1="202" x2="572" y2="202" stroke="#4B5563" strokeWidth="1" />
                  <line x1="516" y1="330" x2="572" y2="330" stroke="#4B5563" strokeWidth="1" />
                  <text x="544" y="242" fill="#111827" fontSize="13.5" fontWeight="800" textAnchor="middle">
                    R-102
                  </text>
                  <text x="544" y="259" fill="#111827" fontSize="12.5" fontWeight="800" textAnchor="middle">
                    REGEN
                  </text>
                  <rect x="518" y="270" width="52" height="22" rx="2" fill="#090B0D" stroke="#374151" strokeWidth="1.2" />
                  <text
                    x="544"
                    y="285"
                    fill="#4ADE80"
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {state.r102TempPV.toFixed(1)}°C
                  </text>
                </g>

                {/* Lower Control Valve on Return Line */}
                <g transform="translate(486,508)">
                  <polygon points="-11,-7 0,0 -11,7" fill="#64748B" stroke="#1E293B" strokeWidth="1" />
                  <polygon points="11,-7 0,0 11,7" fill="#64748B" stroke="#1E293B" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-16" stroke="#94A3B8" strokeWidth="2" />
                  <rect x="-11" y="-26" width="22" height="12" rx="2" fill="#334155" stroke="#94A3B8" strokeWidth="1" />
                  <rect x="-7" y="-23" width="14" height="5" fill="#4ADE80" opacity="0.85" />
                </g>
              </g>

              {/* ================================================================= */}
              {/* SECTION 3: COMPRESSOR SECTION (SV-201, K-101A, K-101B)            */}
              {/* ================================================================= */}
              <g>
                {/* Clickable Switching Valve SV-201 */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`SV-201 스위칭 밸브 원격 제어 (현재 ${state.valveSV201Open ? 'OPEN' : 'CLOSED'})`}
                  onClick={() => {
                    setSelectedPoint('SV-201');
                    if (esd) {
                      notify('ESD 비상차단 중 SV-201은 강제 CLOSED 상태입니다.');
                      return;
                    }
                    toggleValveSV201();
                    notify(`SV-201 → ${state.valveSV201Open ? 'CLOSED' : 'OPEN'}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleValveSV201();
                    }
                  }}
                  className="cursor-pointer hover:brightness-110 transition-all"
                >
                  <text x="624" y="106" fill="#E2E8F0" fontSize="13.5" fontWeight="700" textAnchor="middle">
                    SV-201
                  </text>
                  {/* Actuator Stem & Dome */}
                  <line x1="624" y1="144" x2="624" y2="122" stroke="#CBD5E1" strokeWidth="2.5" />
                  <path
                    d="M 612,124 A 12,9 0 0 1 636,124 Z"
                    fill={state.valveSV201Open ? '#22C55E' : '#DC2626'}
                    stroke="#0F172A"
                    strokeWidth="1.4"
                  />
                  {/* Bowtie Valve Body */}
                  <polygon
                    points="608,134 624,144 608,154"
                    fill={state.valveSV201Open ? '#22C55E' : '#DC2626'}
                    stroke="#0F172A"
                    strokeWidth="1.4"
                  />
                  <polygon
                    points="640,134 624,144 640,154"
                    fill={state.valveSV201Open ? '#22C55E' : '#DC2626'}
                    stroke="#0F172A"
                    strokeWidth="1.4"
                  />
                  {/* OPEN / CLOSED LCD Tag */}
                  <rect x="601" y="159" width="46" height="18" rx="2" fill="#090B0D" stroke="#4B5563" strokeWidth="1" />
                  <text
                    x="624"
                    y="172"
                    fill={state.valveSV201Open ? '#4ADE80' : '#EF4444'}
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {state.valveSV201Open ? 'OPEN' : 'CLOSED'}
                  </text>
                </g>

                {/* Upper Right SV-201 PV/SP/OUT 3-Row DCS Faceplate */}
                <g fontFamily="JetBrains Mono, monospace" fontSize="11">
                  <rect x="756" y="96" width="84" height="54" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1.2" />
                  <text x="762" y="111" fill="#CBD5E1" fontWeight="700">PV</text>
                  <text x="835" y="111" fill="#4ADE80" textAnchor="end" fontWeight="700">
                    {state.loadSP.toFixed(1)}%
                  </text>
                  <text x="762" y="127" fill="#CBD5E1" fontWeight="700">SP</text>
                  <text x="835" y="127" fill="#FACC15" textAnchor="end" fontWeight="700">
                    {state.loadSP.toFixed(1)}%
                  </text>
                  <text x="762" y="143" fill="#CBD5E1" fontWeight="700">OUT</text>
                  <text x="835" y="143" fill="#38BDF8" textAnchor="end" fontWeight="700">
                    {sv201Out.toFixed(1)}%
                  </text>
                </g>

                {/* Clickable Compressor K-101A (Upper Trapezoid) */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`K-101A 압축기 교대 운전 제어 (현재 ${state.compressors.k101a ? 'RUN' : 'Standby'})`}
                  onClick={() => {
                    setSelectedPoint('K-101A');
                    if (esd) {
                      notify('ESD 비상차단 상태에서는 압축기를 기동할 수 없습니다.');
                      return;
                    }
                    toggleCompressor('k101a');
                    notify(`압축기 교대 전환 완료 (K-101A → ${state.compressors.k101a ? 'Standby' : 'RUN'})`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleCompressor('k101a');
                    }
                  }}
                  className="cursor-pointer hover:brightness-110 transition-all"
                >
                  <polygon
                    points="694,166 764,182 764,214 694,230"
                    fill={state.compressors.k101a ? 'url(#greenEquip)' : 'url(#redEquip)'}
                    stroke="#111827"
                    strokeWidth="2"
                  />
                  <text x="729" y="248" fill="#E2E8F0" fontSize="14" fontWeight="700" textAnchor="middle">
                    K-101A
                  </text>
                </g>

                {/* Clickable Compressor K-101B (Lower Trapezoid) */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`K-101B 압축기 교대 운전 제어 (현재 ${state.compressors.k101b ? 'RUN' : 'Standby'})`}
                  onClick={() => {
                    setSelectedPoint('K-101B');
                    if (esd) {
                      notify('ESD 비상차단 상태에서는 압축기를 기동할 수 없습니다.');
                      return;
                    }
                    toggleCompressor('k101b');
                    notify(`압축기 교대 전환 완료 (K-101B → ${state.compressors.k101b ? 'Standby' : 'RUN'})`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleCompressor('k101b');
                    }
                  }}
                  className="cursor-pointer hover:brightness-110 transition-all"
                >
                  <text x="729" y="302" fill="#E2E8F0" fontSize="14" fontWeight="700" textAnchor="middle">
                    K-101B
                  </text>
                  <polygon
                    points="694,312 764,328 764,360 694,376"
                    fill={state.compressors.k101b ? 'url(#greenEquip)' : 'url(#redEquip)'}
                    stroke="#111827"
                    strokeWidth="2"
                  />
                </g>

                {/* Compressor Bottom Telemetry Faceplate (PV RPM / VIB / SP / OUT) */}
                <g fontFamily="JetBrains Mono, monospace" fontSize="11">
                  <rect
                    x="678"
                    y="404"
                    width="162"
                    height="72"
                    rx="2"
                    fill="#0B0D0F"
                    stroke={vibCritical ? '#EF4444' : '#525860'}
                    strokeWidth={vibCritical ? '1.8' : '1.2'}
                  />
                  {/* PV RPM */}
                  <text x="685" y="420" fill="#CBD5E1" fontWeight="700">PV</text>
                  <text x="833" y="420" fill="#4ADE80" textAnchor="end" fontWeight="700">
                    {state.k101Rpm} RPM
                  </text>
                  {/* VIB mm/s (Flashes red when > 4.5) */}
                  <text x="685" y="437" fill="#CBD5E1" fontWeight="700">VIB</text>
                  <text
                    x="833"
                    y="437"
                    fill={vibCritical ? '#EF4444' : '#4ADE80'}
                    textAnchor="end"
                    fontWeight="700"
                    className={vibCritical ? 'animate-pulse' : ''}
                  >
                    {state.k101Vibration.toFixed(1)} mm/s
                  </text>
                  {/* SP */}
                  <text x="685" y="454" fill="#CBD5E1" fontWeight="700">SP</text>
                  <text x="774" y="454" fill="#FACC15" textAnchor="end" fontWeight="700">
                    {state.loadSP.toFixed(1)}%
                  </text>
                  <text x="833" y="454" fill={state.compressors.k101a ? '#4ADE80' : '#94A3B8'} textAnchor="end" fontSize="9.5">
                    {state.compressors.k101a ? 'A:RUN' : 'A:STBY'}
                  </text>
                  {/* OUT */}
                  <text x="685" y="470" fill="#CBD5E1" fontWeight="700">OUT</text>
                  <text x="774" y="470" fill="#38BDF8" textAnchor="end" fontWeight="700">
                    {esd ? 'TRIP' : 'AUTO'}
                  </text>
                  <text x="833" y="470" fill={state.compressors.k101b ? '#4ADE80' : '#94A3B8'} textAnchor="end" fontSize="9.5">
                    {state.compressors.k101b ? 'B:RUN' : 'B:STBY'}
                  </text>
                </g>
              </g>

              {/* ================================================================= */}
              {/* SECTION 4: SEPARATION (C-201 SPLITTER COLUMN)                     */}
              {/* ================================================================= */}
              <g>
                {/* Small Isolation Valves on C-201 Feed/Bottoms */}
                <g transform="translate(888,268)">
                  <polygon points="-8,-6 0,0 -8,6" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <polygon points="8,-6 0,0 8,6" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-11" stroke="#CBD5E1" strokeWidth="1.8" />
                  <line x1="-6" y1="-11" x2="6" y2="-11" stroke="#CBD5E1" strokeWidth="2" />
                </g>
                <g transform="translate(888,374)">
                  <polygon points="-8,-6 0,0 -8,6" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <polygon points="8,-6 0,0 8,6" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-11" stroke="#CBD5E1" strokeWidth="1.8" />
                  <line x1="-6" y1="-11" x2="6" y2="-11" stroke="#CBD5E1" strokeWidth="2" />
                </g>
                <g transform="translate(972,88)">
                  <polygon points="-8,-5 0,0 -8,5" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <polygon points="8,-5 0,0 8,5" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-10" stroke="#CBD5E1" strokeWidth="1.8" />
                  <line x1="-6" y1="-10" x2="6" y2="-10" stroke="#CBD5E1" strokeWidth="2" />
                </g>

                {/* C-201 Metallic Distillation Tower */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`C-201 프로필렌 정제탑 순도 ${state.oee.quality.toFixed(1)}%`}
                  onClick={() => {
                    setSelectedPoint('C-201');
                    notify(`C-201 정제탑 품질 순도 ${state.oee.quality.toFixed(1)}%`);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x="912"
                    y="114"
                    width="56"
                    height="350"
                    rx="28"
                    fill="url(#metalVessel)"
                    stroke="#374151"
                    strokeWidth="1.6"
                  />
                  <line x1="912" y1="146" x2="968" y2="146" stroke="#4B5563" strokeWidth="1" />
                  <line x1="912" y1="432" x2="968" y2="432" stroke="#4B5563" strokeWidth="1" />
                  <text x="940" y="156" fill="#111827" fontSize="13.5" fontWeight="800" textAnchor="middle">
                    C-201
                  </text>
                  <rect x="915" y="164" width="50" height="22" rx="2" fill="#090B0D" stroke="#374151" strokeWidth="1.2" />
                  <text
                    x="940"
                    y="179"
                    fill="#4ADE80"
                    fontSize="12"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {state.oee.quality.toFixed(1)}%
                  </text>
                  <text x="940" y="518" fill="#E2E8F0" fontSize="14.5" fontWeight="700" textAnchor="middle">
                    C-201
                  </text>
                </g>

                {/* Side Telemetry Tag IDF-1 */}
                <g fontFamily="JetBrains Mono, monospace" fontSize="10.5">
                  <rect x="974" y="308" width="52" height="19" rx="2" fill="#0B0D0F" stroke="#525860" strokeWidth="1" />
                  <text x="1022" y="321" fill="#4ADE80" textAnchor="end">
                    {esd ? '0.0 %' : `${(state.loadSP * 1.27).toFixed(1)} %`}
                  </text>
                  <text x="1000" y="340" fill="#CBD5E1" fontSize="10.5" textAnchor="middle" fontFamily="sans-serif">
                    IDF-1
                  </text>
                </g>
              </g>

              {/* ================================================================= */}
              {/* SECTION 5: EMISSION (FLARE STACK + ANIMATED FLAME & SMOKE)        */}
              {/* ================================================================= */}
              <g>
                {/* Flare Isolation Valve */}
                <g transform="translate(1058,462)">
                  <polygon points="-8,-6 0,0 -8,6" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <polygon points="8,-6 0,0 8,6" fill="#94A3B8" stroke="#1E293B" strokeWidth="1" />
                  <line x1="0" y1="0" x2="0" y2="-11" stroke="#CBD5E1" strokeWidth="1.8" />
                  <line x1="-6" y1="-11" x2="6" y2="-11" stroke="#CBD5E1" strokeWidth="2" />
                </g>

                {/* Smoke Puffs (Animated) */}
                <g>
                  <circle cx="1114" cy="96" r="14" fill="#94A3B8" opacity="0.35" className="scada-smoke-1" />
                  <circle cx="1126" cy="76" r="18" fill="#CBD5E1" opacity="0.28" className="scada-smoke-2" />
                </g>

                {/* Animated Flare Flame */}
                <g className="scada-flare">
                  <path
                    d={
                      esd
                        ? 'M 1104,126 Q 1110,104 1116,126 Z'
                        : 'M 1098,126 Q 1096,94 1111,76 Q 1126,98 1122,126 Z'
                    }
                    fill="url(#flareGlow)"
                  />
                  {!esd && (
                    <path
                      d="M 1104,126 Q 1106,104 1111,94 Q 1116,106 1116,126 Z"
                      fill="#FEF08A"
                    />
                  )}
                </g>

                {/* Red & White Aviation Striped Tapered Flare Stack */}
                <g clipPath="url(#flareClip)">
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((band) => (
                    <rect
                      key={band}
                      x="1080"
                      y={126 + band * 48}
                      width="62"
                      height="48"
                      fill={band % 2 === 0 ? '#DC2626' : '#E2E8F0'}
                    />
                  ))}
                </g>
                <polygon
                  points="1102,126 1118,126 1134,504 1086,504"
                  fill="none"
                  stroke="#374151"
                  strokeWidth="1.4"
                />
                {/* Pedestal */}
                <rect x="1076" y="504" width="68" height="10" rx="2" fill="#94A3B8" stroke="#374151" strokeWidth="1" />
                <text x="1110" y="534" fill="#E2E8F0" fontSize="14.5" fontWeight="700" textAnchor="middle">
                  FLARE
                </text>
              </g>

              {/* Bottom-Right Branding Badge (Replaces External Watermark) */}
              <g>
                <rect x="1046" y="566" width="142" height="22" rx="3" fill="#0B0D0F" stroke="#3A3D42" strokeWidth="1" />
                <text
                  x="1117"
                  y="581"
                  fill="#FDE68A"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  textAnchor="middle"
                >
                  SK gas CCR v2.0
                </text>
              </g>
            </svg>

            {/* Floating Live Sparkline Mini Trend Overlay (Track Selected Pnt) */}
            {trackingOpen && (
              <div
                aria-label="선택 설비 실시간 스파크라인 트렌드"
                className="absolute left-3 bottom-3 w-[278px] bg-[#14171B]/95 border border-[#38BDF8]/60 rounded-lg shadow-2xl p-2.5 text-slate-100 z-20"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/80">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Activity className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                    <span className="text-[11px] font-bold text-slate-100 truncate">
                      {selectedMeta.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTrackingOpen(false)}
                    aria-label="트렌드 오버레이 닫기"
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-1.5 flex items-baseline justify-between font-mono-tabular">
                  <span className="text-[10px] text-slate-400">TAG: {selectedPoint}</span>
                  <span className="text-[15px] font-extrabold text-[#4ADE80]">
                    {selectedMeta.value.toFixed(2)} {selectedMeta.unit}
                  </span>
                </div>

                {(() => {
                  const pts = trendSeries.length > 1 ? trendSeries : [selectedMeta.value, selectedMeta.value];
                  const minV = Math.min(...pts) - 0.5;
                  const maxV = Math.max(...pts) + 0.5;
                  const span = Math.max(0.01, maxV - minV);
                  const poly = pts
                    .map((v, i) => {
                      const x = 6 + (i / Math.max(1, pts.length - 1)) * 244;
                      const y = 48 - ((v - minV) / span) * 40;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(' ');
                  return (
                    <svg viewBox="0 0 256 56" className="w-full h-14 mt-1 bg-[#0B0D0F] rounded border border-slate-800">
                      <line x1="6" y1="28" x2="250" y2="28" stroke="#1E293B" strokeDasharray="3 3" />
                      <polyline
                        fill="none"
                        stroke="#38BDF8"
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={poly}
                      />
                    </svg>
                  );
                })()}
                <div className="mt-1 flex items-center justify-between text-[9.5px] font-mono text-slate-400">
                  <span>샘플 {trendSeries.length}/20 ticks</span>
                  <span>
                    속도: {state.simPaused ? 'PAUSED' : `${state.simSpeed}x`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom 56px Industrial Control Bar */}
          <div className="h-[56px] bg-[#2B2E33] border-t border-[#3A3D42] px-3 flex items-center justify-between gap-3 overflow-x-auto">
            {/* Left: Simulation Engine Controls (Pause/Play, 0.5x, 1x, 2x) + AIR FLOW CTRL + FURNACE DRAFT */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1" role="group" aria-label="시뮬레이션 속도 제어">
                <button
                  type="button"
                  onClick={() => {
                    toggleSimPaused();
                    notify(state.simPaused ? '실시간 시뮬레이션 재개' : '실시간 시뮬레이션 일시 정지');
                  }}
                  aria-label={state.simPaused ? '시뮬레이션 재생' : '시뮬레이션 일시 정지'}
                  aria-pressed={state.simPaused}
                  className={`w-9 h-9 rounded-xs border flex items-center justify-center shadow-xs cursor-pointer transition-all ${
                    state.simPaused
                      ? 'bg-gradient-to-b from-[#D97706] to-[#B45309] border-amber-300/70 text-white'
                      : 'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] hover:brightness-110 border-[#60A5FA]/50 text-white'
                  }`}
                >
                  {state.simPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                {([0.5, 1, 2] as SimSpeed[]).map((spd) => {
                  const active = !state.simPaused && state.simSpeed === spd;
                  return (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => {
                        setSimSpeed(spd);
                        notify(`시뮬레이션 엔진 속도 ${spd}x 전환 (${Math.round(1000 / spd)}ms/tick)`);
                      }}
                      aria-label={`시뮬레이션 속도 ${spd}배`}
                      aria-pressed={active}
                      className={`h-9 px-2 rounded-xs border text-[11px] font-mono font-extrabold flex items-center justify-center shadow-xs cursor-pointer transition-all ${
                        active
                          ? 'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] border-[#60A5FA]/70 text-white shadow-[inset_0_-2px_0_#4ADE80]'
                          : 'bg-gradient-to-b from-[#9CA3AF] to-[#6B7280] hover:brightness-110 border-slate-300/40 text-slate-950'
                      }`}
                    >
                      {spd}x
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={toggleAirFlowCtrl}
                aria-pressed={state.airFlowCtrl}
                className={`h-9 px-3 rounded-xs border text-[11px] font-extrabold leading-tight tracking-wide transition-all cursor-pointer whitespace-nowrap ${
                  state.airFlowCtrl && !esd
                    ? 'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] border-[#60A5FA]/70 text-white shadow-[inset_0_-2px_0_#4ADE80]'
                    : 'bg-[#374151] border-slate-600 text-slate-400 hover:text-slate-200'
                }`}
              >
                AIR FLOW CTRL
              </button>

              <button
                type="button"
                onClick={toggleFurnaceDraft}
                aria-pressed={state.furnaceDraft}
                className={`h-9 px-3 rounded-xs border text-[11px] font-extrabold leading-tight tracking-wide transition-all cursor-pointer whitespace-nowrap ${
                  state.furnaceDraft && !esd
                    ? 'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] border-[#60A5FA]/70 text-white shadow-[inset_0_-2px_0_#4ADE80]'
                    : 'bg-[#374151] border-slate-600 text-slate-400 hover:text-slate-200'
                }`}
              >
                FURNACE DRAFT
              </button>
            </div>

            {/* Right: R-101 SP Slider (575~630°C) & LOAD SP Slider (50~110%) */}
            <div className="flex items-center gap-5 shrink-0">
              {/* R-101 SP Slider Control */}
              <div className="flex items-center gap-2">
                <div className="flex flex-col items-center">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setR101TempSP(state.r101TempSP - 1)}
                      aria-label="R-101 SP 감소"
                      className="w-5 h-5 rounded-xs bg-slate-500 hover:bg-slate-400 text-slate-950 font-bold text-xs flex items-center justify-center cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="range"
                      aria-label="R-101 SP"
                      min={575}
                      max={630}
                      step={0.5}
                      value={state.r101TempSP}
                      onChange={(e) => setR101TempSP(Number(e.target.value))}
                      className="scada-slider w-32"
                      style={{
                        background: `linear-gradient(90deg, ${r101OverTemp ? '#EF4444' : '#3B82F6'} ${r101SliderPct}%, #4B5563 ${r101SliderPct}%)`,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setR101TempSP(state.r101TempSP + 1)}
                      aria-label="R-101 SP 증가"
                      className="w-5 h-5 rounded-xs bg-slate-500 hover:bg-slate-400 text-slate-950 font-bold text-xs flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  <span className="text-[10.5px] font-bold text-slate-200 mt-0.5 tracking-wide">
                    R-101 SP
                  </span>
                </div>
                <div
                  className={`w-[72px] h-7 rounded-xs bg-[#090B0D] border flex items-center justify-center font-mono-tabular text-[13px] font-bold ${
                    r101OverTemp
                      ? 'border-red-500 text-red-400 animate-pulse'
                      : 'border-slate-600 text-[#4ADE80]'
                  }`}
                >
                  {state.r101TempSP.toFixed(1)}
                </div>
              </div>

              {/* LOAD SP Slider Control */}
              <div className="flex items-center gap-2">
                <div className="flex flex-col items-center">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLoadSP(state.loadSP - 2)}
                      aria-label="LOAD SP 감소"
                      className="w-5 h-5 rounded-xs bg-slate-500 hover:bg-slate-400 text-slate-950 font-bold text-xs flex items-center justify-center cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="range"
                      aria-label="LOAD SP"
                      min={50}
                      max={110}
                      step={1}
                      value={Math.max(50, Math.min(110, state.loadSP))}
                      onChange={(e) => setLoadSP(Number(e.target.value))}
                      className="scada-slider w-32"
                      style={{
                        background: `linear-gradient(90deg, #3B82F6 ${loadSliderPct}%, #4B5563 ${loadSliderPct}%)`,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setLoadSP(state.loadSP + 2)}
                      aria-label="LOAD SP 증가"
                      className="w-5 h-5 rounded-xs bg-slate-500 hover:bg-slate-400 text-slate-950 font-bold text-xs flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  <span className="text-[10.5px] font-bold text-slate-200 mt-0.5 tracking-wide">
                    LOAD SP
                  </span>
                </div>
                <div className="w-[68px] h-7 rounded-xs bg-[#090B0D] border border-slate-600 flex items-center justify-center font-mono-tabular text-[13px] font-bold text-[#4ADE80]">
                  {state.loadSP.toFixed(1)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT 18% (~216px): Industrial Dark Control Sidebar (#1A1C1E) */}
        <aside
          aria-label="SCADA 중앙제어실 우측 제어 패널"
          className="w-full lg:w-[216px] shrink-0 bg-[#1A1C1E] border-t lg:border-t-0 lg:border-l border-[#3A3D42] p-2 flex flex-col justify-between gap-1.5"
        >
          {/* Top Digital Clock + Security Level */}
          <div className="text-center pb-1 border-b border-[#2F3338]">
            <div className="font-mono-tabular text-[18px] font-extrabold text-[#FEF08A] leading-tight tracking-wider">
              {clock.time}
            </div>
            <div className="font-mono-tabular text-[12px] font-bold text-slate-200 leading-tight">
              {clock.date}
            </div>
            <div className="text-[11px] font-bold text-amber-300 mt-0.5">Security: 3</div>
          </div>

          {/* 3 Blue 3D Navigation Buttons */}
          <div className="flex flex-col gap-1 relative" ref={menuPopoverRef}>
            <button
              type="button"
              onClick={() => setMenuPopoverOpen((prev) => !prev)}
              aria-expanded={menuPopoverOpen}
              className="w-full py-1.5 rounded-xs bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] hover:brightness-110 border border-[#60A5FA]/50 text-white text-[13px] font-extrabold shadow-xs cursor-pointer"
            >
              Menu {highlightedSection !== 'ALL' ? '●' : ''}
            </button>

            {menuPopoverOpen && (
              <div className="absolute right-full top-0 mr-2 w-48 bg-[#1E2126] border border-[#38BDF8]/60 rounded-lg shadow-2xl p-1.5 z-40">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-400 border-b border-slate-700">
                  P&amp;ID 공정 섹션 빠른 하이라이트
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedSection('ALL');
                    setMenuPopoverOpen(false);
                    notify('전체 공정 섹션 보기');
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                    highlightedSection === 'ALL'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  전체 섹션 (하이라이트 해제)
                </button>
                {SCADA_SECTIONS.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => {
                      setHighlightedSection(sec.id);
                      setMenuPopoverOpen(false);
                      notify(`P&ID 섹션 강조: ${sec.label}`);
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                      highlightedSection === sec.id
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {sec.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => goToPreviousTab()}
              aria-label="직전 탭으로 즉시 복귀"
              className="w-full py-1.5 rounded-xs bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] hover:brightness-110 border border-[#60A5FA]/50 text-white text-[13px] font-extrabold shadow-xs cursor-pointer"
            >
              Last
            </button>
            <button
              type="button"
              onClick={() => setSystemModalOpen(true)}
              className="w-full py-1.5 rounded-xs bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] hover:brightness-110 border border-[#60A5FA]/50 text-white text-[13px] font-extrabold shadow-xs cursor-pointer"
            >
              System
            </button>
          </div>

          {/* Selected Tag Readout Strip */}
          <div className="bg-[#0F1113] border border-[#2F3338] px-2 py-1 text-[10.5px] font-mono-tabular text-slate-300 flex items-center justify-between">
            <span className="font-bold text-slate-400">TAG</span>
            <span className="font-bold text-white truncate">{selectedPoint}</span>
          </div>

          {/* 2 Gray Utility Buttons */}
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                setTrackingOpen((prev) => !prev);
                notify(
                  trackingOpen
                    ? '실시간 스파크라인 트렌드 숨김'
                    : `스파크라인 추적 시작: ${selectedPoint}`
                );
              }}
              aria-pressed={trackingOpen}
              className={`w-full py-1.5 rounded-xs border text-[11px] font-extrabold leading-tight cursor-pointer transition-all ${
                trackingOpen
                  ? 'bg-gradient-to-b from-[#38BDF8] to-[#0284C7] border-sky-200 text-slate-950'
                  : 'bg-gradient-to-b from-[#B0B6BF] to-[#8C939E] hover:brightness-105 border-slate-300/50 text-slate-950'
              }`}
            >
              Track Selected Pnt
            </button>
            <button
              type="button"
              onClick={() => {
                notify('SCADA 운전 현황 인쇄 대화상자 실행');
                window.print();
              }}
              className="w-full py-1.5 rounded-xs bg-gradient-to-b from-[#B0B6BF] to-[#8C939E] hover:brightness-105 border border-slate-300/50 text-slate-950 text-[11.5px] font-extrabold cursor-pointer"
            >
              Print
            </button>
          </div>

          {/* 3 Dark Crimson Alarm Buttons */}
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setAlarmModalOpen(true)}
              className={`w-full py-1.5 px-2 rounded-xs bg-gradient-to-b from-[#5F121A] to-[#3B0A10] hover:brightness-125 border text-[11.5px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                unackedCount > 0
                  ? 'border-red-400 text-red-200 animate-pulse'
                  : 'border-[#881B26] text-red-200/90'
              }`}
            >
              <span>Alarm Summary</span>
              {state.alarms.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[10px] font-mono-tabular">
                  {state.alarms.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                ackAllAlarms();
                notify('활성 알람 일괄 인지(Ack All) 완료');
              }}
              className="w-full py-1.5 rounded-xs bg-gradient-to-b from-[#5F121A] to-[#3B0A10] hover:brightness-125 border border-[#881B26] text-red-200/90 text-[11.5px] font-extrabold cursor-pointer"
            >
              Ack All
            </button>
            <button
              type="button"
              onClick={() => {
                ackTopAlarm();
                notify('최상위 알람 인지(Ack Top) 완료');
              }}
              className="w-full py-1.5 rounded-xs bg-gradient-to-b from-[#5F121A] to-[#3B0A10] hover:brightness-125 border border-[#881B26] text-red-200/90 text-[11.5px] font-extrabold cursor-pointer"
            >
              Ack Top
            </button>
          </div>

          {/* Large Red ESD INTERLOCK / NORMAL RESET Button */}
          {esd ? (
            <button
              type="button"
              onClick={() => {
                toggleEsdInterlock(false);
                notify('NORMAL RESET 완료 — 전 공정 운전 재개');
              }}
              className="w-full py-2.5 rounded-xs bg-gradient-to-b from-[#16A34A] to-[#15803D] hover:brightness-110 border-2 border-emerald-300 text-white text-[13px] font-extrabold tracking-wide leading-tight animate-pulse cursor-pointer shadow-md"
            >
              NORMAL RESET
              <span className="block text-[9.5px] font-semibold text-emerald-100 mt-0.5">
                ESD 해제 및 복구
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                toggleEsdInterlock(true);
                notify('ESD 비상차단 인터록 작동!');
              }}
              className="w-full py-2.5 rounded-xs bg-gradient-to-b from-[#EF4444] to-[#B91C1C] hover:brightness-110 border-2 border-red-300/70 text-white text-[13px] font-extrabold tracking-wide leading-tight cursor-pointer shadow-md"
            >
              ESD INTERLOCK
            </button>
          )}

          {/* Bottom 10 PLC I/O Flags Matrix */}
          <div className="border border-[#3A3D42] bg-[#0E1012] divide-y divide-[#2A2D33]">
            {plcFlags.map((flag) => (
              <div
                key={flag.code}
                className="grid grid-cols-[1fr_44px] items-center text-[10px] font-mono-tabular leading-none"
              >
                <span
                  className={`px-1.5 py-1 font-bold truncate ${
                    flag.highlight
                      ? 'bg-[#FEF3C7] text-slate-900'
                      : 'bg-[#121417] text-slate-200'
                  }`}
                >
                  {flag.code}
                </span>
                <span
                  className={`py-1 text-center font-extrabold ${
                    flag.on ? 'bg-[#16A34A] text-white' : 'bg-[#DC2626] text-white'
                  }`}
                >
                  {flag.on ? 'ON' : 'OFF'}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Alarm Summary Popup Modal */}
      {alarmModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scada-alarm-modal-title"
          onClick={() => setAlarmModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-[#1E2126] border border-[#3A3D42] rounded-lg shadow-2xl overflow-hidden text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#3B0A10] border-b border-red-900 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400" />
                <h3 id="scada-alarm-modal-title" className="text-sm font-extrabold text-white">
                  SCADA Alarm Summary ({state.alarms.length}건)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAlarmModalOpen(false)}
                aria-label="알람 요약 닫기"
                className="p-1 text-red-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 max-h-[360px] overflow-y-auto">
              {state.alarms.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                  <span>현재 활성 SCADA 경보가 없습니다. 전 공정 정상 운전 중입니다.</span>
                </div>
              ) : (
                <div className="divide-y divide-[#2F3338] border border-[#3A3D42] rounded">
                  {state.alarms.map((alm) => (
                    <div
                      key={alm.id}
                      className="px-3 py-2.5 flex items-center justify-between gap-3 bg-[#15171A]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              alm.severity === 'CRITICAL'
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-600 text-white'
                            }`}
                          >
                            {alm.severity}
                          </span>
                          <span className="font-bold text-amber-300">{alm.tag}</span>
                          <span className="text-slate-400">{alm.timestamp}</span>
                        </div>
                        <div className="text-xs font-semibold text-slate-100 mt-1">
                          {alm.message}
                        </div>
                      </div>
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded shrink-0 ${
                          alm.acknowledged
                            ? 'bg-slate-700 text-slate-300'
                            : 'bg-red-900/80 text-red-200 border border-red-500/50'
                        }`}
                      >
                        {alm.acknowledged ? 'ACK' : 'UNACK'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-[#1A1C1E] border-t border-[#3A3D42] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={ackAllAlarms}
                className="px-3 py-1.5 rounded bg-[#5F121A] hover:bg-[#7A1822] border border-red-800 text-xs font-bold text-red-100 cursor-pointer"
              >
                Ack All
              </button>
              <button
                type="button"
                onClick={() => setAlarmModalOpen(false)}
                className="px-3.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-xs font-bold text-white cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* System Diagnostics Modal */}
      {systemModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scada-sys-modal-title"
          onClick={() => setSystemModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#1E2126] border border-[#3A3D42] rounded-lg shadow-2xl overflow-hidden text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#1D4ED8] flex items-center justify-between">
              <h3 id="scada-sys-modal-title" className="text-sm font-extrabold text-white">
                SK gas CCR v2.0 DCS 시스템 상태
              </h3>
              <button
                type="button"
                onClick={() => setSystemModalOpen(false)}
                aria-label="시스템 상태 닫기"
                className="p-1 text-blue-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs font-mono-tabular">
              <div className="flex justify-between py-1 border-b border-[#2F3338]">
                <span className="text-slate-400">DCS / PLC Controller</span>
                <span className="text-emerald-400 font-bold">REDUNDANT · ONLINE</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#2F3338]">
                <span className="text-slate-400">Fieldbus Protocol</span>
                <span className="text-sky-300 font-bold">OPC-UA / Modbus TCP</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#2F3338]">
                <span className="text-slate-400">PLC Scan Cycle</span>
                <span className="text-emerald-400 font-bold">
                  {state.simPaused
                    ? 'PAUSED'
                    : `${Math.round(1000 / state.simSpeed)} ms (${state.simSpeed}x)`}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#2F3338]">
                <span className="text-slate-400">SIS / ESD Interlock</span>
                <span className={esd ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                  {esd ? 'TRIPPED' : 'ARMED · SIL-3'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#2F3338]">
                <span className="text-slate-400">Furnace Draft / Air</span>
                <span
                  className={
                    !state.furnaceDraft || !state.airFlowCtrl
                      ? 'text-amber-300 font-bold'
                      : 'text-emerald-400 font-bold'
                  }
                >
                  {state.furnaceDraftWC.toFixed(2)} WC / {state.airFlowCtrl ? 'AUTO' : 'OFF'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#2F3338]">
                <span className="text-slate-400">ISA-95 Event Bus</span>
                <span className="text-emerald-400 font-bold">{state.eventLogs.length} Events Synced</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Fuel / Scenario</span>
                <span className="text-amber-300 font-bold">
                  {state.fuelMode} / {state.scenario}
                </span>
              </div>
            </div>
            <div className="px-4 py-2.5 bg-[#1A1C1E] border-t border-[#3A3D42] flex justify-end">
              <button
                type="button"
                onClick={() => setSystemModalOpen(false)}
                className="px-3.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-xs font-bold text-white cursor-pointer"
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
