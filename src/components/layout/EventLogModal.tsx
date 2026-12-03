import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ShieldAlert, X } from 'lucide-react';
import { EventDirection, usePlantStore } from '../../store/usePlantStore';

interface EventLogModalProps {
  open: boolean;
  onClose: () => void;
}

const DIRECTION_STYLES: Record<
  EventDirection,
  { badge: string; label: string; icon: React.ReactNode }
> = {
  'TOP-DOWN': {
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    label: 'TOP-DOWN',
    icon: <ArrowDownRight className="w-3.5 h-3.5" />,
  },
  'BOTTOM-UP': {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    label: 'BOTTOM-UP',
    icon: <ArrowUpRight className="w-3.5 h-3.5" />,
  },
  SAFETY: {
    badge: 'bg-red-50 text-[#D91E36] border-red-200',
    label: 'SAFETY',
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
};

export const EventLogModal: React.FC<EventLogModalProps> = ({ open, onClose }) => {
  const { state } = usePlantStore();
  const [filter, setFilter] = useState<'ALL' | EventDirection>('ALL');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filteredLogs =
    filter === 'ALL'
      ? state.eventLogs
      : state.eventLogs.filter((evt) => evt.direction === filter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="isa95-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark ISA-95 Header */}
        <div className="bg-[#1B2028] text-white px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              <h2 id="isa95-modal-title" className="text-base font-bold tracking-tight">
                ISA-95 통합 이벤트 버스 실시간 로그
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              ERP · APS · MES · SCADA/DCS · SIS 전 계층 폐루프 연동 이력 ({state.eventLogs.length}건 기록)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="이벤트 로그 창 닫기"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {(['ALL', 'TOP-DOWN', 'BOTTOM-UP', 'SAFETY'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setFilter(dir)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  filter === dir
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {dir === 'ALL' ? '전체' : dir}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 font-mono-tabular">
            최신 갱신: {state.lastUpdated}
          </span>
        </div>

        {/* Event Stream List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5 py-2">
          {filteredLogs.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              선택한 방향의 ISA-95 이벤트 기록이 없습니다.
            </div>
          ) : (
            filteredLogs.map((evt) => {
              const style = DIRECTION_STYLES[evt.direction];
              return (
                <div key={evt.id} className="py-3.5 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-slate-900">
                        {evt.id}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded border ${style.badge}`}
                      >
                        {style.icon}
                        {style.label}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        {evt.sourceLayer} → {evt.targetLayer}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-xs text-slate-400">
                      {evt.timestamp}
                    </span>
                  </div>
                  <div className="text-[13.5px] font-bold text-slate-900">{evt.title}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{evt.detail}</p>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
