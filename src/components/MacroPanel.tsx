import React, { useState } from 'react';
import { Code2, Copy, Download, Play, Terminal } from 'lucide-react';
import { MACRO_DEFINITIONS } from '../constants';
import { MacroId, MacroLogEntry } from '../types';
import { downloadVbaBasFile } from '../utils/exporters';
import { generateVbaModuleCode } from '../utils/operations';

interface MacroPanelProps {
  reportDate: string;
  logs: MacroLogEntry[];
  onRunMacro: (macroId: MacroId) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const MacroPanel: React.FC<MacroPanelProps> = ({
  reportDate,
  logs,
  onRunMacro,
  onNotify,
}) => {
  const [showVbaCode, setShowVbaCode] = useState(false);
  const vbaCode = generateVbaModuleCode(reportDate);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(vbaCode);
      onNotify('success', 'Kode Macro VBA berhasil disalin. Paste ke Excel Desktop (Alt+F11).');
    } catch {
      onNotify('error', 'Gagal menyalin kode. Silakan unduh file .bas langsung.');
    }
  };

  const handleDownloadBas = () => {
    const file = downloadVbaBasFile(reportDate);
    onNotify('success', `Modul VBA diunduh: ${file}`);
  };

  return (
    <section
      id="macro-panel"
      className="bg-white border border-slate-200 rounded-xl p-5"
      aria-label="Macro dan Otomatisasi VBA"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Macro Interaktif & Modul VBA
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Jalankan otomatisasi langsung di lembar kerja browser, atau unduh modul .bas asli untuk Excel Desktop.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowVbaCode((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            {showVbaCode ? 'Sembunyikan Kode VBA' : 'Lihat Kode VBA'}
          </button>
          <button
            type="button"
            onClick={handleDownloadBas}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Modul .bas
          </button>
        </div>
      </div>

      {/* Macro Buttons Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {MACRO_DEFINITIONS.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onRunMacro(m.id)}
            className="group text-left p-3 rounded-lg border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-red-300 transition-all cursor-pointer flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500">
                  {m.category}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {m.shortcut}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900 mt-1 group-hover:text-red-800 transition-colors flex items-center gap-1.5">
                <Play className="w-3 h-3 text-red-700 shrink-0" />
                <span>{m.name}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                {m.description}
              </p>
            </div>
            <span className="font-mono text-[10px] text-slate-400">{m.vbaSubName}</span>
          </button>
        ))}
      </div>

      {/* VBA Code Viewer */}
      {showVbaCode && (
        <div className="mt-4 rounded-lg border border-slate-200 overflow-hidden bg-slate-900 text-slate-100">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700 text-xs">
            <span className="font-mono text-slate-300">BigMahjongMacros.bas (VBA Excel)</span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-medium cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              Salin Kode
            </button>
          </div>
          <pre className="p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-64 sheet-scroll">
            {vbaCode}
          </pre>
        </div>
      )}

      {/* Execution Console Log */}
      <div className="mt-4 pt-3 border-t border-slate-100">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
          <Terminal className="w-3.5 h-3.5 text-slate-500" />
          Log Eksekusi Macro
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-400">
            Belum ada macro dijalankan pada sesi ini. Klik salah satu macro di atas untuk otomatisasi cepat.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-36 overflow-y-auto sheet-scroll pr-1">
            {logs.slice(0, 6).map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 text-xs py-1.5 border-b border-slate-100 last:border-b-0"
              >
                <div className="min-w-0">
                  <span className="font-mono text-[11px] text-slate-400 mr-2 tabular-nums">
                    {entry.time}
                  </span>
                  <span
                    className={`font-semibold mr-1.5 ${
                      entry.status === 'warning'
                        ? 'text-amber-700'
                        : entry.status === 'success'
                          ? 'text-emerald-700'
                          : 'text-slate-700'
                    }`}
                  >
                    [{entry.macroName}]
                  </span>
                  <span className="text-slate-600">{entry.message}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                  {entry.affectedRows} baris
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
