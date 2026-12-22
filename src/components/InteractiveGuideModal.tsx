import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { GUIDE_STEPS } from '../constants';

interface InteractiveGuideModalProps {
  open: boolean;
  onClose: () => void;
  onJump: (target: 'absen' | 'closing' | 'stats' | 'archive' | 'foto' | 'export' | 'settings') => void;
}

export const InteractiveGuideModal: React.FC<InteractiveGuideModalProps> = ({
  open,
  onClose,
  onJump,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [completed, setCompleted] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const step = GUIDE_STEPS[stepIdx];
  const pct = Math.round(((stepIdx + 1) / GUIDE_STEPS.length) * 100);

  const handleMarkAndJump = () => {
    setCompleted((prev) => ({ ...prev, [step.id]: true }));
    onJump(step.targetTab);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-6 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Panduan Penggunaan Interaktif"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Panduan Penggunaan Interaktif</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              Langkah {stepIdx + 1} dari {GUIDE_STEPS.length} ({pct}%)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1 bg-slate-100">
          <div
            className="h-full bg-red-800 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="p-5 overflow-y-auto sheet-scroll flex flex-col md:flex-row gap-5">
          {/* Step Index Sidebar */}
          <nav className="md:w-52 shrink-0 space-y-1" aria-label="Daftar langkah panduan">
            {GUIDE_STEPS.map((s, i) => {
              const isActive = i === stepIdx;
              const isDone = !!completed[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStepIdx(i)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-red-50 text-red-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{s.title}</span>
                  {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                </button>
              );
            })}
          </nav>

          {/* Active Step Detail */}
          <div className="flex-1 flex flex-col justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{step.title}</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{step.summary}</p>
              <div className="mt-4 pt-3 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-800 mb-2">Tips Cepat</div>
                <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4 leading-relaxed">
                  {step.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleMarkAndJump}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-red-800 text-white hover:bg-red-900 cursor-pointer"
              >
                {step.actionLabel}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Kembali
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCompleted((prev) => ({ ...prev, [step.id]: true }));
                    if (stepIdx < GUIDE_STEPS.length - 1) {
                      setStepIdx((i) => i + 1);
                    } else {
                      onClose();
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  {stepIdx === GUIDE_STEPS.length - 1 ? 'Selesai' : 'Lanjut'}
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
