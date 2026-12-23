import React, { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calendar,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  LockOpen,
  Save,
  Sparkles,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AppSettings,
  DailyState,
  PrintConfig,
} from '../types';
import {
  computeCashLedger,
  computeRecapPeriod,
  computeSummary,
  formatCashStatusLabel,
  formatIndoDate,
  formatPaymentSummary,
  formatShortDate,
  generateSampleArchiveWeek,
  rp,
  shiftDateISO,
} from '../utils/operations';
import { exportRecapExcel, generateRecapPdfBlob, triggerDownload } from '../utils/exporters';
import {
  parseHybridTxtAll,
  saveHybridTxtFile,
  saveMultiHybridTxtFile,
} from '../utils/txtArchive';
import { OwnerPinModal } from './OwnerPinModal';

interface ArchiveTabProps {
  todayIso: string;
  allStates: DailyState[];
  settings: AppSettings;
  printConfig: PrintConfig;
  onSeedSampleArchive: (states: DailyState[]) => void;
  onImportTxtStates?: (states: DailyState[]) => void;
  onSaveArchivedDay: (updated: DailyState, auditReason: string, newPinHash?: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const PIE_COLORS = ['#991B1B', '#0F172A', '#D97706', '#047857', '#64748B'];

export const ArchiveTab: React.FC<ArchiveTabProps> = ({
  todayIso,
  allStates,
  settings,
  printConfig,
  onSeedSampleArchive,
  onImportTxtStates,
  onSaveArchivedDay,
  onNotify,
}) => {
  const [periodMode, setPeriodMode] = useState<'daily' | '7d' | 'month' | 'year' | 'custom'>('7d');
  const [dailyPick, setDailyPick] = useState(todayIso);
  const [monthPick, setMonthPick] = useState(todayIso.slice(0, 7));
  const [yearPick, setYearPick] = useState(todayIso.slice(0, 4));
  const [customStart, setCustomStart] = useState(shiftDateISO(todayIso, -13));
  const [customEnd, setCustomEnd] = useState(todayIso);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [unlockedDate, setUnlockedDate] = useState<string | null>(null);
  const [pendingReason, setPendingReason] = useState('');
  const [pendingNewPinHash, setPendingNewPinHash] = useState<string | undefined>(undefined);
  const [editDraft, setEditDraft] = useState<DailyState | null>(null);
  const [busyExport, setBusyExport] = useState(false);
  const txtInputRef = useRef<HTMLInputElement>(null);

  const range = useMemo(() => {
    if (periodMode === 'daily') {
      return { start: dailyPick, end: dailyPick };
    }
    if (periodMode === 'month') {
      const [y, m] = monthPick.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      return {
        start: `${monthPick}-01`,
        end: `${monthPick}-${String(lastDay).padStart(2, '0')}`,
      };
    }
    if (periodMode === 'year') {
      return { start: `${yearPick}-01-01`, end: `${yearPick}-12-31` };
    }
    if (periodMode === 'custom') {
      return {
        start: customStart <= customEnd ? customStart : customEnd,
        end: customStart <= customEnd ? customEnd : customStart,
      };
    }
    return { start: shiftDateISO(todayIso, -6), end: todayIso };
  }, [periodMode, todayIso, dailyPick, monthPick, yearPick, customStart, customEnd]);

  const recap = useMemo(
    () => computeRecapPeriod(allStates, range.start, range.end),
    [allStates, range.start, range.end],
  );

  const trendData = useMemo(
    () =>
      recap.dailyRows.map((r) => ({
        dateLabel: formatShortDate(r.date),
        Game: r.game,
        FnB: r.fnb,
        Total: r.total,
      })),
    [recap.dailyRows],
  );

  const payPieData = useMemo(
    () =>
      Object.entries(recap.byPay).map(([name, value]) => ({
        name,
        value,
      })),
    [recap.byPay],
  );

  const sortedPastDates = useMemo(
    () =>
      allStates
        .map((s) => s.date)
        .sort((a, b) => b.localeCompare(a)),
    [allStates],
  );

  const activeDate = selectedDate || sortedPastDates[0] || null;
  const activeReport = useMemo(
    () => allStates.find((s) => s.date === activeDate) || null,
    [allStates, activeDate],
  );
  const isUnlocked = Boolean(activeReport && unlockedDate === activeReport.date && editDraft);
  const displayReport = isUnlocked && editDraft ? editDraft : activeReport;

  const activeSummary = useMemo(
    () => (displayReport ? computeSummary(displayReport.transactions) : null),
    [displayReport],
  );
  const activeCash = useMemo(
    () =>
      displayReport
        ? computeCashLedger(
            displayReport.cash,
            displayReport.transactions,
            displayReport.cashEntries || [],
            displayReport.petugas,
          )
        : null,
    [displayReport],
  );

  const handleLoadSampleWeek = () => {
    const sample = generateSampleArchiveWeek(todayIso);
    onSeedSampleArchive(sample);
    if (sample.length) {
      setSelectedDate(sample[0].date);
    }
    onNotify('success', `Riwayat contoh ${sample.length} hari berhasil dimuat ke Arsip.`);
  };

  const handleImportTxtFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const byDate = new Map<string, DailyState>();
    for (const f of files) {
      try {
        const text = await f.text();
        const extracted = parseHybridTxtAll(text);
        extracted.forEach((st) => byDate.set(st.date, st));
      } catch {
        // ignore unreadable file
      }
    }
    const parsedStates = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
    if (!parsedStates.length) {
      onNotify('error', 'Tidak ditemukan file arsip .txt BIG MAHJONG yang valid.');
      return;
    }
    if (onImportTxtStates) {
      onImportTxtStates(parsedStates);
    } else {
      onSeedSampleArchive(parsedStates);
    }
    setSelectedDate(parsedStates[0].date);
    onNotify(
      'success',
      `${parsedStates.length} hari laporan dari ${files.length} file .txt berhasil digabungkan ke Rekap!`,
    );
  };

  const handleDownloadDayTxt = async (report: DailyState) => {
    try {
      const res = await saveHybridTxtFile(report, settings.branding.outletName, false);
      onNotify('success', `File arsip .txt diunduh: ${res.filename}`);
    } catch (err) {
      onNotify('error', `Gagal mengunduh .txt: ${(err as Error).message}`);
    }
  };

  const handleDownloadPeriodTxt = async () => {
    const inPeriod = allStates
      .filter((s) => s.date >= range.start && s.date <= range.end)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!inPeriod.length) {
      onNotify('info', 'Belum ada arsip pada rentang tanggal ini untuk diunduh.');
      return;
    }
    try {
      const res = await saveMultiHybridTxtFile(
        inPeriod,
        inPeriod[0].date,
        inPeriod[inPeriod.length - 1].date,
        settings.branding.outletName,
        false,
      );
      onNotify(
        'success',
        `Arsip .txt (${res.dayCount} hari) diunduh: ${res.filename} — siap di-import/gabungkan kembali.`,
      );
    } catch (err) {
      onNotify('error', `Gagal mengunduh arsip .txt periode: ${(err as Error).message}`);
    }
  };

  const handleExportRecapPdf = () => {
    if (!recap.dayCount) {
      onNotify('info', 'Belum ada data harian pada rentang tanggal ini.');
      return;
    }
    const { blob, filename } = generateRecapPdfBlob(recap, settings.branding, printConfig);
    triggerDownload(blob, filename);
    onNotify('success', `Rekap PDF diekspor: ${filename}`);
  };

  const handleExportRecapExcel = async () => {
    if (!recap.dayCount) {
      onNotify('info', 'Belum ada data harian pada rentang tanggal ini.');
      return;
    }
    setBusyExport(true);
    try {
      const fn = await exportRecapExcel(recap, settings.branding, printConfig);
      onNotify('success', `Rekap Excel 6 sheet (dengan Rekap_Kas) diekspor: ${fn}`);
    } finally {
      setBusyExport(false);
    }
  };

  const handleUnlockSuccess = (reason: string, newPinHash?: string) => {
    if (!activeReport) return;
    setPinModalOpen(false);
    setUnlockedDate(activeReport.date);
    setPendingReason(reason);
    setPendingNewPinHash(newPinHash);
    setEditDraft(JSON.parse(JSON.stringify(activeReport)));
    onNotify('info', `Arsip ${activeReport.date} dibuka untuk koreksi Owner.`);
  };

  const handleSaveCorrection = () => {
    if (!editDraft) return;
    onSaveArchivedDay(editDraft, pendingReason, pendingNewPinHash);
    setUnlockedDate(null);
    setEditDraft(null);
    setPendingReason('');
    setPendingNewPinHash(undefined);
  };

  const handleLockAgain = () => {
    setUnlockedDate(null);
    setEditDraft(null);
    setPendingReason('');
  };

  return (
    <div className="space-y-5">
      {/* Period Selector & Multi-Day Exports */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 mr-1 text-slate-700 font-bold text-xs">
            <Calendar className="w-4 h-4" style={{ color: 'var(--brand-primary, #991B1B)' }} />
            Rekap &amp; Arsip (.txt):
          </div>
          {(
            [
              { id: 'daily', label: 'Harian' },
              { id: '7d', label: 'Mingguan (7H)' },
              { id: 'month', label: 'Bulanan' },
              { id: 'year', label: 'Tahunan' },
              { id: 'custom', label: 'Kustom' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setPeriodMode(m.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                periodMode === m.id
                  ? 'text-white border-transparent'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              style={periodMode === m.id ? { backgroundColor: 'var(--brand-primary, #991B1B)' } : undefined}
            >
              {m.label}
            </button>
          ))}
          {periodMode === 'daily' && (
            <input
              type="date"
              value={dailyPick}
              onChange={(e) => setDailyPick(e.target.value)}
              aria-label="Pilih tanggal harian"
              className="px-2 py-1 border border-slate-300 rounded-md font-mono text-xs"
            />
          )}
          {periodMode === 'month' && (
            <input
              type="month"
              value={monthPick}
              onChange={(e) => setMonthPick(e.target.value)}
              aria-label="Pilih bulan rekap"
              className="px-2 py-1 border border-slate-300 rounded-md font-mono text-xs"
            />
          )}
          {periodMode === 'year' && (
            <select
              value={yearPick}
              onChange={(e) => setYearPick(e.target.value)}
              aria-label="Pilih tahun rekap"
              className="px-2 py-1 border border-slate-300 rounded-md font-mono text-xs bg-white"
            >
              {[0, 1, 2, 3].map((delta) => {
                const yr = String(Number(todayIso.slice(0, 4)) - delta);
                return (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                );
              })}
            </select>
          )}
          {periodMode === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Tanggal mulai rekap"
                className="px-2 py-1 border border-slate-300 rounded-md font-mono"
              />
              <span className="text-slate-400">s/d</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Tanggal akhir rekap"
                className="px-2 py-1 border border-slate-300 rounded-md font-mono"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={txtInputRef}
            type="file"
            accept=".txt,text/plain"
            multiple
            className="hidden"
            onChange={handleImportTxtFiles}
          />
          <button
            type="button"
            onClick={() => txtInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-900 bg-white text-slate-900 hover:bg-slate-900 hover:text-white transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import / Gabungkan .txt
          </button>
          <button
            type="button"
            onClick={handleDownloadPeriodTxt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 transition cursor-pointer"
            title="Unduh semua laporan periode ini sebagai satu file .txt siap import ulang"
          >
            <Download className="w-3.5 h-3.5" />
            Download .txt Periode
          </button>
          <button
            type="button"
            onClick={handleLoadSampleWeek}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Contoh 7H
          </button>
          <button
            type="button"
            onClick={handleExportRecapPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Rekap PDF
          </button>
          <button
            type="button"
            onClick={handleExportRecapExcel}
            disabled={busyExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: '#047857' }}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {busyExport ? 'Menyiapkan...' : 'Rekap Excel (6 Sheet)'}
          </button>
        </div>
      </div>

      {/* Period KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" /> Total Omzet ({recap.dayCount} hari)
          </p>
          <p className="mt-1.5 text-lg font-extrabold text-slate-900 font-mono tabular-nums">
            {rp(recap.grandTotal)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
            Rata-rata {rp(recap.avgDailyRevenue)}/hari
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> Total Jam Bermain
          </p>
          <p className="mt-1.5 text-lg font-extrabold text-slate-900 font-mono tabular-nums">
            {recap.totalHours.toFixed(1)} jam
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
            Game {rp(recap.totalGame)} · F&amp;B {rp(recap.totalFnb)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" /> Total Pelanggan
          </p>
          <p className="mt-1.5 text-lg font-extrabold text-slate-900 font-mono tabular-nums">
            {recap.totalCust} tamu
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
            Rata-rata {recap.dayCount ? (recap.totalCust / recap.dayCount).toFixed(1) : '0'}/hari
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" /> Akumulasi Selisih Kas
          </p>
          <p
            className={`mt-1.5 text-lg font-extrabold font-mono tabular-nums ${
              recap.countedCashDays === 0
                ? 'text-slate-600'
                : recap.totalCashVariance === 0
                  ? 'text-emerald-700'
                  : 'text-red-700'
            }`}
          >
            {recap.countedCashDays === 0 ? '—' : rp(recap.totalCashVariance)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {recap.countedCashDays === 0
              ? 'Belum ada hari yang dihitung fisik'
              : recap.totalCashVariance === 0
                ? `Klop (${recap.countedCashDays}/${recap.dayCount} hari dihitung)`
                : `Dari ${recap.countedCashDays}/${recap.dayCount} hari dihitung fisik`}
          </p>
        </div>
      </div>

      {/* Period Cash Ledger Summary Strip */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Rekap Laporan Uang Kas Periode
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            {recap.allCashEntries.length} mutasi kas
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Saldo Awal</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {rp(recap.openingBalancePeriod)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Total Debit (Masuk)</div>
            <div className="font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
              {rp(recap.totalCashDebit)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Total Kredit (Keluar)</div>
            <div className="font-mono font-bold text-red-700 tabular-nums mt-0.5">
              {rp(recap.totalCashCredit)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Setoran Owner</div>
            <div className="font-mono font-bold text-slate-800 tabular-nums mt-0.5">
              {rp(recap.totalOwnerDeposit)}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1 rounded-lg bg-slate-900 text-white p-2.5">
            <div className="text-[10px] font-semibold text-slate-300 uppercase">Saldo Akhir Kas</div>
            <div className="font-mono font-bold tabular-nums mt-0.5">
              {rp(recap.closingBalancePeriod)}
            </div>
          </div>
        </div>
      </div>

      {/* Trend Charts */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Tren Omzet Harian (Game vs F&amp;B)</h3>
            <span className="text-[11px] font-mono text-slate-500">
              {range.start} s/d {range.end}
            </span>
          </div>
          {trendData.length === 0 ? (
            <div className="h-[260px] flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <p>Belum ada data historis pada periode ini.</p>
              <button
                type="button"
                onClick={handleLoadSampleWeek}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Muat Riwayat 7 Hari Contoh
              </button>
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 12, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={46}
                  />
                  <Tooltip formatter={(value) => rp(Number(value))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="Game"
                    name="Permainan"
                    stackId="a"
                    fill={settings.branding.primaryHex || '#991B1B'}
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="FnB"
                    name="F&B"
                    stackId="a"
                    fill="#D97706"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Distribusi Metode Bayar</h3>
          {payPieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[240px]">
              Belum ada pembayaran tercatat.
            </div>
          ) : (
            <div className="relative h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={payPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={2}
                    isAnimationActive={false}
                  >
                    {payPieData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => rp(Number(value))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] font-semibold uppercase text-slate-500">Total</span>
                <span className="text-xs font-extrabold text-slate-900 font-mono tabular-nums">
                  {rp(recap.grandTotal)}
                </span>
              </div>
            </div>
          )}
          <div className="mt-2 space-y-1.5 text-xs">
            {payPieData.map((entry, idx) => (
              <div key={entry.name} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-700 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  {entry.name}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {rp(entry.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Read-Only Past Days Archive Inspector */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Daftar Laporan Tersimpan
            </h3>
            <span className="text-[11px] font-mono text-slate-500">{sortedPastDates.length} hari</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[490px] overflow-y-auto">
            {sortedPastDates.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">Belum ada arsip tersimpan di perangkat ini.</p>
            ) : (
              sortedPastDates.map((d) => {
                const st = allStates.find((s) => s.date === d)!;
                const sm = computeSummary(st.transactions);
                const active = d === activeDate;
                return (
                  <div
                    key={d}
                    onClick={() => {
                      setSelectedDate(d);
                      setUnlockedDate(null);
                      setEditDraft(null);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDate(d);
                        setUnlockedDate(null);
                        setEditDraft(null);
                      }
                    }}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition cursor-pointer ${
                      active ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold font-mono">
                        {d}
                        {d === todayIso ? ' · Hari Ini' : ''}
                      </p>
                      <p className={`text-[11px] truncate ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        {sm.totalCust} tamu · {st.petugas || 'Petugas -'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`text-xs font-bold font-mono tabular-nums ${active ? 'text-amber-300' : 'text-slate-900'}`}>
                        {rp(sm.grandTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadDayTxt(st);
                        }}
                        title={`Download arsip ${d}.txt`}
                        aria-label={`Download arsip ${d}.txt`}
                        className={`p-1.5 rounded-md border transition cursor-pointer ${
                          active
                            ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                            : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-white'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden">
          {!displayReport || !activeSummary || !activeCash ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Pilih tanggal arsip di sebelah kiri untuk melihat laporan lengkap secara baca-saja.
            </div>
          ) : (
            <div>
              <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    {isUnlocked ? (
                      <LockOpen className="w-4 h-4 text-amber-600" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-500" />
                    )}
                    {formatIndoDate(displayReport.date)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isUnlocked
                      ? `Mode Koreksi Owner Aktif · Alasan: ${pendingReason}`
                      : 'Mode Baca-Saja (Read-Only) · Edit, hapus & simpan dinonaktifkan'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadDayTxt(displayReport)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .txt
                  </button>
                  {!isUnlocked ? (
                    <button
                      type="button"
                      onClick={() => setPinModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
                    >
                      <LockOpen className="w-3.5 h-3.5" />
                      Buka Kunci (PIN Owner)
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleLockAgain}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Kunci Kembali
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCorrection}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        Simpan Koreksi
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="p-4 space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase">Grand Total</p>
                    <p className="font-mono font-extrabold text-slate-900 tabular-nums mt-0.5">{rp(activeSummary.grandTotal)}</p>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase">Kas Laci Fisik</p>
                    {isUnlocked && editDraft ? (
                      <input
                        type="number"
                        value={editDraft.cash.physicalCounted === false ? '' : editDraft.cash.actual}
                        placeholder="Belum dihitung"
                        onChange={(e) => {
                          const raw = e.target.value;
                          setEditDraft({
                            ...editDraft,
                            cash:
                              raw === ''
                                ? { ...editDraft.cash, actual: 0, physicalCounted: false }
                                : {
                                    ...editDraft.cash,
                                    actual: Math.max(0, Number(raw) || 0),
                                    physicalCounted: true,
                                  },
                          });
                        }}
                        className="mt-0.5 w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono font-bold bg-white"
                      />
                    ) : (
                      <p className="font-mono font-extrabold text-slate-900 tabular-nums mt-0.5">
                        {activeCash.physicalCounted ? rp(activeCash.actualPhysical) : 'Belum dihitung'}
                      </p>
                    )}
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase">Selisih Kas</p>
                    <p
                      className={`font-mono font-extrabold tabular-nums mt-0.5 ${
                        !activeCash.physicalCounted
                          ? 'text-slate-600'
                          : activeCash.diff === 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {activeCash.physicalCounted
                        ? `${rp(activeCash.diff)} (${formatCashStatusLabel(activeCash.status)})`
                        : 'BELUM DIHITUNG'}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase">Petugas</p>
                    <p className="font-semibold text-slate-900 mt-0.5 truncate">{displayReport.petugas || '-'}</p>
                  </div>
                </div>

                {/* Read-only Buku Kas summary */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-[11px] flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
                  <span className="font-sans font-bold text-slate-700">Buku Kas:</span>
                  <span>Awal: <strong>{rp(activeCash.openingBalance)}</strong></span>
                  <span className="text-emerald-700">Masuk: <strong>{rp(activeCash.totalDebit)}</strong></span>
                  <span className="text-red-700">Keluar: <strong>{rp(activeCash.totalCredit)}</strong></span>
                  <span>Setor Owner: <strong>{rp(activeCash.totalOwnerDeposit)}</strong></span>
                  <span>Saldo Sistem: <strong>{rp(activeCash.expectedClosing)}</strong></span>
                </div>

                {isUnlocked && editDraft && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Koreksi Catatan Kas
                    </label>
                    <input
                      type="text"
                      value={editDraft.cash.note}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          cash: { ...editDraft.cash, note: e.target.value },
                        })
                      }
                      className="w-full px-3 py-1.5 border border-amber-300 bg-amber-50/40 rounded-lg text-xs"
                    />
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 text-[11px] text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2">Meja</th>
                        <th className="px-2.5 py-2">Pelanggan</th>
                        <th className="px-2.5 py-2">Paket</th>
                        <th className="px-2.5 py-2 text-right">Subtotal</th>
                        <th className="px-2.5 py-2">Pembayaran</th>
                        <th className="px-2.5 py-2">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayReport.transactions.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                            Tidak ada transaksi pada tanggal ini.
                          </td>
                        </tr>
                      ) : (
                        displayReport.transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="px-2.5 py-2 font-mono">{tx.tableNumber || '-'}</td>
                            <td className="px-2.5 py-2 font-semibold text-slate-900">{tx.customer}</td>
                            <td className="px-2.5 py-2 text-slate-600">{tx.gameLabel}</td>
                            <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums">{rp(tx.subtotal)}</td>
                            <td className="px-2.5 py-2 text-slate-700">{formatPaymentSummary(tx)}</td>
                            <td className="px-2.5 py-2 text-slate-500">{tx.notes || '-'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {displayReport.auditLog && displayReport.auditLog.length > 0 && (
                  <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 space-y-1">
                    <p className="text-[11px] font-bold text-amber-900">Log Koreksi Audit Owner</p>
                    {displayReport.auditLog.map((entry) => (
                      <p key={entry.id} className="text-[11px] text-amber-800">
                        <span className="font-mono">{entry.timestamp}</span> · <strong>{entry.actor}</strong>: {entry.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <OwnerPinModal
        open={pinModalOpen}
        existingPinHash={settings.ownerPinHash}
        targetDate={activeDate || ''}
        onClose={() => setPinModalOpen(false)}
        onUnlock={handleUnlockSuccess}
      />
    </div>
  );
};
