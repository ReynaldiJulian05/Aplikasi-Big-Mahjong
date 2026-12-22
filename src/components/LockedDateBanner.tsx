import React from 'react';
import { Clock, Lock } from 'lucide-react';
import { formatIndoDate } from '../utils/operations';

interface LockedDateBannerProps {
  dateISO: string;
  todayISO: string;
  yesterdayISO: string;
  graceActive: boolean;
  clockStr: string;
  petugas: string;
  admin: string;
  onSelectGraceDate: (iso: string) => void;
  onChangePetugas: (val: string) => void;
  onChangeAdmin: (val: string) => void;
}

export const LockedDateBanner: React.FC<LockedDateBannerProps> = ({
  dateISO,
  todayISO,
  yesterdayISO,
  graceActive,
  clockStr,
  petugas,
  admin,
  onSelectGraceDate,
  onChangePetugas,
  onChangeAdmin,
}) => {
  return (
    <section
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5"
      aria-label="Identitas Operasional Harian"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Strictly Locked Real-Time Date + Late Closing Grace Rule */}
        <div>
          <label
            htmlFor="lockedOpDate"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1"
          >
            {graceActive ? (
              <Clock className="w-3.5 h-3.5 text-amber-600" />
            ) : (
              <Lock className="w-3.5 h-3.5" style={{ color: 'var(--brand-primary, #991B1B)' }} />
            )}
            <span>
              {graceActive
                ? 'Tanggal Operasional (Grace Period 00:00–03:00)'
                : 'Tanggal Operasional (Terkunci Real-Time)'}
            </span>
          </label>
          <div
            id="lockedOpDate"
            aria-readonly={!graceActive}
            data-testid="locked-date-display"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 select-none"
          >
            <span className="text-sm font-semibold text-slate-900 truncate">
              {formatIndoDate(dateISO)}
            </span>
            <span
              className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0"
              style={{ color: 'var(--brand-primary, #991B1B)' }}
            >
              {clockStr}
            </span>
          </div>

          {graceActive ? (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => onSelectGraceDate(yesterdayISO)}
                className={`px-2 py-0.5 rounded border font-semibold cursor-pointer ${
                  dateISO === yesterdayISO
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Shift Kemarin ({yesterdayISO.slice(5)})
              </button>
              <button
                type="button"
                onClick={() => onSelectGraceDate(todayISO)}
                className={`px-2 py-0.5 rounded border font-semibold cursor-pointer ${
                  dateISO === todayISO
                    ? 'text-white border-transparent'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
                style={dateISO === todayISO ? { backgroundColor: 'var(--brand-primary, #991B1B)' } : undefined}
              >
                Hari Ini ({todayISO.slice(5)})
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 mt-1">
              Otomatis mengikuti tanggal hari ini ({dateISO}) dan tidak dapat diubah manual.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="petugasList" className="block text-xs font-semibold text-slate-700 mb-1">
            Petugas Bertugas (pisahkan koma)
          </label>
          <input
            id="petugasList"
            value={petugas}
            onChange={(e) => onChangePetugas(e.target.value)}
            placeholder="Contoh: Winda, Tati"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>

        <div>
          <label htmlFor="adminName" className="block text-xs font-semibold text-slate-700 mb-1">
            Admin / Penanggung Jawab
          </label>
          <input
            id="adminName"
            value={admin}
            onChange={(e) => onChangeAdmin(e.target.value)}
            placeholder="Nama admin / supervisor"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
      </div>
    </section>
  );
};
