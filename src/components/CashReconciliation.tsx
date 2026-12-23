import React from 'react';
import { CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { CashState, Transaction } from '../types';
import { computeCashReconciliation, formatCashStatusLabel, rp } from '../utils/operations';

interface CashReconciliationProps {
  cash: CashState;
  transactions: Transaction[];
  onChange: (next: CashState) => void;
}

export const CashReconciliation: React.FC<CashReconciliationProps> = ({
  cash,
  transactions,
  onChange,
}) => {
  const rekon = computeCashReconciliation(cash, transactions);
  const isUncounted = rekon.status === 'BELUM_DIHITUNG';
  const isBalanced = rekon.status === 'KLOP';
  const statusLabel = formatCashStatusLabel(rekon.status);

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl p-5"
      aria-label="Rekonsiliasi Kas Laci"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Rekonsiliasi Kas Laci (Closing)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pastikan uang fisik sesuai dengan modal awal ditambah pemasukan Cash dikurangi pengeluaran.
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
            isUncounted ? 'text-slate-600' : isBalanced ? 'text-emerald-700' : 'text-red-700'
          }`}
        >
          {isUncounted ? (
            <Clock className="w-4 h-4" />
          ) : isBalanced ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
          <span>Status Kas: {statusLabel}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label htmlFor="cashModal" className="block text-xs font-semibold text-slate-700 mb-1">
            Modal Awal / Petty Cash (Rp)
          </label>
          <input
            id="cashModal"
            type="number"
            min={0}
            step={1000}
            value={cash.modal}
            onChange={(e) => onChange({ ...cash, modal: Number(e.target.value) || 0 })}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-800/20"
          />
        </div>
        <div>
          <label htmlFor="cashExpense" className="block text-xs font-semibold text-slate-700 mb-1">
            Pengeluaran Operasional (Rp)
          </label>
          <input
            id="cashExpense"
            type="number"
            min={0}
            step={1000}
            value={cash.expense}
            onChange={(e) => onChange({ ...cash, expense: Number(e.target.value) || 0 })}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-800/20"
          />
        </div>
        <div>
          <label htmlFor="cashActual" className="block text-xs font-semibold text-slate-700 mb-1">
            Uang Fisik di Laci (Rp)
          </label>
          <input
            id="cashActual"
            type="number"
            min={0}
            step={1000}
            placeholder="Belum dihitung"
            value={rekon.physicalCounted ? cash.actual : ''}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                onChange({ ...cash, actual: 0, physicalCounted: false });
              } else {
                onChange({ ...cash, actual: Math.max(0, Number(raw) || 0), physicalCounted: true });
              }
            }}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-800/20"
          />
        </div>
      </div>

      <div className="mt-3">
        <label htmlFor="cashNote" className="block text-xs font-semibold text-slate-700 mb-1">
          Catatan Pengeluaran / Selisih Kas
        </label>
        <input
          id="cashNote"
          value={cash.note}
          onChange={(e) => onChange({ ...cash, note: e.target.value })}
          placeholder="Contoh: Beli es batu Rp10.000, selebihnya klop"
          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-800/20"
        />
      </div>

      <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <span className="text-[11px] font-medium text-slate-500">Pemasukan Tunai (Cash)</span>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {rp(rekon.cashIn)}
          </div>
        </div>
        <div>
          <span className="text-[11px] font-medium text-slate-500">Kas Seharusnya di Laci</span>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {rp(rekon.expected)}
          </div>
        </div>
        <div>
          <span className="text-[11px] font-medium text-slate-500">
            Selisih (Fisik − Seharusnya)
          </span>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              isUncounted ? 'text-slate-600' : isBalanced ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {isUncounted
              ? 'Belum dihitung'
              : `${rekon.diff > 0 ? `+${rp(rekon.diff)}` : rp(rekon.diff)} · ${statusLabel}`}
          </div>
        </div>
      </div>
    </section>
  );
};
