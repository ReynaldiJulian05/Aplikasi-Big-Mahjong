import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileDown,
  LayoutList,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CashLedgerCategory,
  CashLedgerEntry,
  CashState,
  Transaction,
} from '../types';
import {
  computeCashLedger,
  formatCashStatusLabel,
  getShortTimeStr,
  makeId,
  rp,
} from '../utils/operations';

const MANUAL_CATEGORIES: CashLedgerCategory[] = [
  'Belanja Operasional',
  'Petty Cash',
  'Kasbon',
  'Setoran ke Owner/Bank',
  'Lainnya',
];

interface CashLedgerSectionProps {
  cash: CashState;
  transactions: Transaction[];
  cashEntries: CashLedgerEntry[];
  petugasLabel: string;
  onChangeCash: (next: CashState) => void;
  onChangeEntries: (next: CashLedgerEntry[]) => void;
  onUpdateLedger?: (nextCash: CashState, nextEntries: CashLedgerEntry[]) => void;
  onPullPreviousBalance?: () => void;
  onSaveTxtArchive?: () => void;
  readOnly?: boolean;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const CashLedgerSection: React.FC<CashLedgerSectionProps> = ({
  cash,
  transactions,
  cashEntries,
  petugasLabel,
  onChangeCash,
  onChangeEntries,
  onUpdateLedger,
  onPullPreviousBalance,
  onSaveTxtArchive,
  readOnly = false,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'auto' | 'table' | 'cards'>('auto');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [time, setTime] = useState<string>(getShortTimeStr());
  const [description, setDescription] = useState<string>('');
  const [category, setCategory] = useState<CashLedgerCategory>('Belanja Operasional');
  const [flowType, setFlowType] = useState<'credit' | 'debit'>('credit');
  const [amount, setAmount] = useState<string>('');
  const [staff, setStaff] = useState<string>(petugasLabel.split(',')[0]?.trim() || 'Kasir');

  const ledger = useMemo(
    () => computeCashLedger(cash, transactions, cashEntries, petugasLabel),
    [cash, transactions, cashEntries, petugasLabel],
  );

  const resetForm = () => {
    setEditingId(null);
    setTime(getShortTimeStr());
    setDescription('');
    setCategory('Belanja Operasional');
    setFlowType('credit');
    setAmount('');
    setStaff(petugasLabel.split(',')[0]?.trim() || 'Kasir');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const numericAmt = Math.max(0, Math.round(Number(amount) || 0));
    if (!description.trim() || numericAmt <= 0) {
      onNotify?.('error', 'Isi uraian mutasi dan nominal lebih dari Rp0.');
      return;
    }

    const payload: CashLedgerEntry = {
      id: editingId || makeId('kas'),
      time: time.trim() || getShortTimeStr(),
      description: description.trim(),
      category,
      debit: flowType === 'debit' ? numericAmt : 0,
      credit: flowType === 'credit' ? numericAmt : 0,
      staff: staff.trim() || petugasLabel || 'Kasir',
    };

    const next = editingId
      ? cashEntries.map((item) => (item.id === editingId ? payload : item))
      : [...cashEntries, payload];

    // Keep legacy cash.expense aligned with total manual credit atomically
    const manualCreditTotal = next
      .filter((x) => !x.isAutoCash)
      .reduce((s, x) => s + (Number(x.credit) || 0), 0);
    const nextCash = { ...cash, expense: manualCreditTotal };
    if (onUpdateLedger) {
      onUpdateLedger(nextCash, next);
    } else {
      onChangeEntries(next);
      onChangeCash(nextCash);
    }
    onNotify?.('success', editingId ? 'Baris mutasi kas diperbarui.' : 'Mutasi kas ditambahkan.');
    resetForm();
  };

  const handleEdit = (entry: CashLedgerEntry) => {
    if (readOnly || entry.isAutoCash) return;
    setEditingId(entry.id);
    setTime(entry.time);
    setDescription(entry.description);
    setCategory(entry.category);
    if (entry.debit > 0) {
      setFlowType('debit');
      setAmount(String(entry.debit));
    } else {
      setFlowType('credit');
      setAmount(String(entry.credit));
    }
    setStaff(entry.staff || '');
  };

  const handleDelete = (id: string) => {
    if (readOnly) return;
    const next = cashEntries.filter((x) => x.id !== id);
    const manualCreditTotal = next
      .filter((x) => !x.isAutoCash)
      .reduce((s, x) => s + (Number(x.credit) || 0), 0);
    const nextCash = { ...cash, expense: manualCreditTotal };
    if (onUpdateLedger) {
      onUpdateLedger(nextCash, next);
    } else {
      onChangeEntries(next);
      onChangeCash(nextCash);
    }
    if (editingId === id) resetForm();
    onNotify?.('info', 'Baris mutasi kas dihapus.');
  };

  const statusColor =
    ledger.status === 'BELUM_DIHITUNG'
      ? 'text-slate-700 bg-slate-100 border-slate-300'
      : ledger.status === 'KLOP'
        ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
        : ledger.status === 'LEBIH'
          ? 'text-amber-800 bg-amber-50 border-amber-300'
          : 'text-red-800 bg-red-50 border-red-300';

  const statusLabel = formatCashStatusLabel(ledger.status);

  const showTableDesktop = viewMode === 'auto' ? 'hidden md:block' : viewMode === 'table' ? 'block' : 'hidden';
  const showCardsMobile = viewMode === 'auto' ? 'md:hidden space-y-2.5' : viewMode === 'cards' ? 'space-y-2.5' : 'hidden';

  return (
    <section
      id="cash-ledger-section"
      className="bg-white rounded-xl border border-slate-300 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/90">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">
              Langkah 3 dari 4 · Rekonsiliasi Kas
            </p>
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">
              Data Laporan Uang Kas (Buku Kas Harian)
            </h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium transition ${
                viewMode === 'table' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Tampilan Tabel"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tabel</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium transition ${
                viewMode === 'cards' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Tampilan Kartu"
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kartu</span>
            </button>
          </div>
          {onSaveTxtArchive && !readOnly && (
            <button
              type="button"
              onClick={onSaveTxtArchive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Simpan Arsip .txt
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Saldo Awal Kas */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Saldo Awal Kas (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              disabled={readOnly}
              value={cash.modal}
              onChange={(e) =>
                onChangeCash({
                  ...cash,
                  modal: Math.max(0, Number(e.target.value) || 0),
                  openingBalanceSource: 'manual',
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono font-semibold text-slate-900 bg-white focus:border-slate-900 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div className="md:col-span-6">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Sumber / Catatan Saldo Awal
            </label>
            <input
              type="text"
              disabled={readOnly}
              value={cash.openingBalanceNote || ''}
              onChange={(e) => onChangeCash({ ...cash, openingBalanceNote: e.target.value })}
              placeholder="Contoh: Otomatis dari saldo akhir kemarin / Penyesuaian modal admin"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 bg-white focus:border-slate-900 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          {!readOnly && onPullPreviousBalance && (
            <div className="md:col-span-3">
              <button
                type="button"
                onClick={onPullPreviousBalance}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 transition cursor-pointer whitespace-nowrap"
                title="Sinkronkan saldo awal dengan saldo akhir laporan hari sebelumnya"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Tarik Saldo Kemarin
              </button>
            </div>
          )}
        </div>

        {/* Form Tambah / Edit Mutasi Kas */}
        {!readOnly && (
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                {editingId ? 'Edit Baris Mutasi Kas' : 'Tambah Mutasi Kas Harian'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
                >
                  <X className="w-3.5 h-3.5" /> Batal Edit
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="lg:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-slate-900 focus:outline-none"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Uraian (mis. Beli es batu / Setor owner)"
                className="lg:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CashLedgerCategory)}
                className="lg:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                {MANUAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={flowType}
                onChange={(e) => setFlowType(e.target.value as 'credit' | 'debit')}
                className="lg:col-span-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="credit">Keluar</option>
                <option value="debit">Masuk</option>
              </select>
              <input
                type="number"
                min={0}
                step={1000}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Nominal Rp"
                className="lg:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                className="lg:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 text-white px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-800 transition cursor-pointer"
                title={editingId ? 'Simpan Perubahan' : 'Tambah Baris'}
              >
                {editingId ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span className="lg:hidden">{editingId ? 'Simpan' : 'Tambah'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span>Petugas pencatat:</span>
              <input
                type="text"
                value={staff}
                onChange={(e) => setStaff(e.target.value)}
                placeholder="Nama petugas"
                className="w-40 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </form>
        )}

        {/* Desktop Table View */}
        <div className={`${showTableDesktop} overflow-x-auto rounded-lg border border-slate-200`}>
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
              <tr>
                <th className="px-2.5 py-2 text-center w-9">No</th>
                <th className="px-2.5 py-2 text-center w-20">Jam</th>
                <th className="px-2.5 py-2 min-w-[180px]">Uraian / Keterangan</th>
                <th className="px-2.5 py-2 min-w-[130px]">Kategori</th>
                <th className="px-2.5 py-2 text-right min-w-[100px]">Masuk / Debit</th>
                <th className="px-2.5 py-2 text-right min-w-[100px]">Keluar / Kredit</th>
                <th className="px-2.5 py-2 text-right min-w-[110px]">Saldo Berjalan</th>
                <th className="px-2.5 py-2 min-w-[90px]">Petugas</th>
                {!readOnly && <th className="px-2.5 py-2 text-center w-16">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              <tr className="bg-slate-50 text-slate-600">
                <td className="px-2.5 py-2 text-center font-mono">0</td>
                <td className="px-2.5 py-2 text-center font-mono text-[10px]">AWAL</td>
                <td className="px-2.5 py-2 font-medium" colSpan={2}>
                  {cash.openingBalanceNote || 'Saldo Awal Kas Harian'}
                </td>
                <td className="px-2.5 py-2 text-right font-mono">—</td>
                <td className="px-2.5 py-2 text-right font-mono">—</td>
                <td className="px-2.5 py-2 text-right font-mono font-bold text-slate-900">
                  {rp(ledger.openingBalance)}
                </td>
                <td className="px-2.5 py-2 text-slate-500">{petugasLabel || '-'}</td>
                {!readOnly && (
                  <td className="px-2.5 py-2 text-center">
                    <Lock className="w-3 h-3 text-slate-400 inline" />
                  </td>
                )}
              </tr>
              {ledger.rows.map((row, idx) => (
                <tr
                  key={row.id}
                  className={row.isAutoCash ? 'bg-emerald-50/40' : 'hover:bg-slate-50/80'}
                >
                  <td className="px-2.5 py-2 text-center font-mono text-slate-500">{idx + 1}</td>
                  <td className="px-2.5 py-2 text-center font-mono text-[11px] text-slate-600">
                    {row.time}
                  </td>
                  <td className="px-2.5 py-2 font-medium text-slate-900">{row.description}</td>
                  <td className="px-2.5 py-2 text-slate-600">{row.category}</td>
                  <td className="px-2.5 py-2 text-right font-mono text-emerald-700 font-semibold">
                    {row.debit > 0 ? rp(row.debit) : '—'}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono text-red-700 font-semibold">
                    {row.credit > 0 ? rp(row.credit) : '—'}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono font-bold text-slate-900">
                    {rp(row.runningBalance)}
                  </td>
                  <td className="px-2.5 py-2 text-slate-600">{row.staff || '-'}</td>
                  {!readOnly && (
                    <td className="px-2.5 py-2 text-center">
                      {row.isAutoCash ? (
                        <span title="Sinkron otomatis">
                          <Lock className="w-3.5 h-3.5 text-emerald-600 inline" />
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEdit(row)}
                            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                            title="Edit baris"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(row.id)}
                            className="p-1 text-red-500 hover:text-red-700 cursor-pointer"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View */}
        <div className={showCardsMobile}>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Saldo Awal Kas</span>
            <span className="font-mono font-bold text-slate-900">{rp(ledger.openingBalance)}</span>
          </div>
          {ledger.rows.map((row, idx) => (
            <div
              key={row.id}
              className={`rounded-lg border p-3 space-y-1.5 ${
                row.isAutoCash ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    #{idx + 1} · {row.description}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {row.time} · {row.category} · {row.staff || '-'}
                  </div>
                </div>
                {!readOnly && !row.isAutoCash && (
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEdit(row)}
                      className="p-1.5 rounded border border-slate-200 text-slate-600"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(row.id)}
                      className="p-1.5 rounded border border-red-200 text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {row.isAutoCash && <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />}
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100 text-[11px]">
                <div>
                  <div className="text-slate-400">Masuk</div>
                  <div className="font-mono font-semibold text-emerald-700">
                    {row.debit > 0 ? rp(row.debit) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Keluar</div>
                  <div className="font-mono font-semibold text-red-700">
                    {row.credit > 0 ? rp(row.credit) : '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-400">Saldo</div>
                  <div className="font-mono font-bold text-slate-900">
                    {rp(row.runningBalance)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Summary Totals Strip (Before Physical Count) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-200">
          <div className="rounded-lg border border-slate-200 p-2.5 bg-slate-50/70">
            <div className="text-[11px] font-medium text-slate-500">Total Uang Masuk</div>
            <div className="text-sm font-mono font-bold tabular-nums text-emerald-700 mt-0.5">
              {rp(ledger.totalDebit)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 bg-slate-50/70">
            <div className="text-[11px] font-medium text-slate-500">Total Uang Keluar</div>
            <div className="text-sm font-mono font-bold tabular-nums text-red-700 mt-0.5">
              {rp(ledger.totalCredit)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 bg-slate-50/70">
            <div className="text-[11px] font-medium text-slate-500">Setoran Owner</div>
            <div className="text-sm font-mono font-bold tabular-nums text-slate-800 mt-0.5">
              {rp(ledger.totalOwnerDeposit)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-900 p-2.5 bg-slate-900 text-white">
            <div className="text-[11px] font-medium text-slate-300">Saldo Akhir Sistem</div>
            <div className="text-sm font-mono font-extrabold tabular-nums mt-0.5">
              {rp(ledger.expectedClosing)}
            </div>
          </div>
        </div>

        {/* Physical Count Panel (INPUT FIRST -> RESULT BELOW) */}
        <div className="rounded-xl border border-slate-300 bg-slate-50/80 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Hitung Uang Fisik di Laci (Konfirmasi Akhir Shift)
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Isi jumlah uang tunai nyata di laci setelah toko tutup. Jika dibiarkan kosong, status akan tetap <strong>BELUM DIHITUNG</strong> (bukan minus).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
            <div className="md:col-span-5">
              <label htmlFor="cashPhysicalInput" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Uang Fisik Dihitung di Laci (Rp)
              </label>
              <input
                id="cashPhysicalInput"
                type="number"
                min={0}
                step={1000}
                disabled={readOnly}
                placeholder="Kosong — belum dihitung"
                value={ledger.physicalCounted ? cash.actual : ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    onChangeCash({ ...cash, actual: 0, physicalCounted: false });
                  } else {
                    onChangeCash({
                      ...cash,
                      actual: Math.max(0, Math.round(Number(raw) || 0)),
                      physicalCounted: true,
                    });
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono font-bold tabular-nums text-slate-900 bg-white focus:border-slate-900 focus:outline-none disabled:bg-slate-100 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400"
              />
              {!readOnly && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeCash({
                        ...cash,
                        actual: ledger.expectedClosing,
                        physicalCounted: true,
                      });
                      onNotify?.(
                        'success',
                        `Fisik laci dikonfirmasi sesuai sistem (${rp(ledger.expectedClosing)}).`,
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 transition cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sesuai Sistem ({rp(ledger.expectedClosing)})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeCash({ ...cash, actual: 0, physicalCounted: true });
                      onNotify?.('info', 'Fisik laci dicatat Rp0 (laci kosong).');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition cursor-pointer whitespace-nowrap"
                  >
                    Set Rp0
                  </button>
                  {ledger.physicalCounted && (
                    <button
                      type="button"
                      onClick={() => onChangeCash({ ...cash, actual: 0, physicalCounted: false })}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-slate-500 hover:text-slate-800 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="md:col-span-7">
              <label htmlFor="cashReconNote" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Catatan Rekonsiliasi Kas
              </label>
              <input
                id="cashReconNote"
                type="text"
                disabled={readOnly}
                value={cash.note}
                onChange={(e) => onChangeCash({ ...cash, note: e.target.value })}
                placeholder="Contoh: Uang receh disimpan di laci atas / selisih kembalian"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 bg-white focus:border-slate-900 focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Reconciliation Result Banner */}
          <div className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${statusColor}`}>
            <div className="flex items-center gap-2 text-xs font-bold">
              {ledger.status === 'BELUM_DIHITUNG' ? (
                <Clock className="w-4 h-4 shrink-0" />
              ) : ledger.status === 'KLOP' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>
                Status Kas: {statusLabel}
              </span>
            </div>
            <div className="text-xs font-mono font-extrabold tabular-nums">
              {ledger.status === 'BELUM_DIHITUNG'
                ? `Saldo sistem ${rp(ledger.expectedClosing)} · Menunggu hitung fisik`
                : `Fisik ${rp(ledger.actualPhysical)} − Sistem ${rp(ledger.expectedClosing)} = ${ledger.diff > 0 ? `+${rp(ledger.diff)}` : rp(ledger.diff)}`}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
