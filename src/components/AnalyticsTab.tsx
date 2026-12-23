import React, { useMemo } from 'react';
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
import { AppSettings, DailyState } from '../types';
import {
  computeCashReconciliation,
  computeFnbAnalytics,
  computeSummary,
  rp,
} from '../utils/operations';

interface AnalyticsTabProps {
  state: DailyState;
  settings: AppSettings;
  onLoadSample: () => void;
}

const CHART_COLORS = ['#991B1B', '#D97706', '#0F172A', '#15803D', '#64748B'];

export const AnalyticsTab: React.FC<AnalyticsTabProps> = ({
  state,
  settings,
  onLoadSample,
}) => {
  const sum = useMemo(() => computeSummary(state.transactions), [state.transactions]);
  const rekon = useMemo(
    () => computeCashReconciliation(state.cash, state.transactions),
    [state.cash, state.transactions],
  );
  const fnbStats = useMemo(
    () => computeFnbAnalytics(state.transactions),
    [state.transactions],
  );

  const revenueSplit = useMemo(() => {
    const arr = [
      { name: 'Omzet Permainan', value: sum.totalGame },
      { name: 'Penjualan F&B', value: sum.totalFnb },
    ];
    return arr.filter((x) => x.value > 0);
  }, [sum.totalGame, sum.totalFnb]);

  const paymentData = useMemo(
    () =>
      Object.entries(sum.byPay)
        .map(([name, total]) => ({ name, total }))
        .sort((a, b) => b.total - a.total),
    [sum.byPay],
  );

  const customerData = useMemo(
    () =>
      [...state.transactions]
        .sort((a, b) => b.subtotal - a.subtotal)
        .slice(0, 8)
        .map((t) => ({
          name: t.customer.length > 14 ? t.customer.slice(0, 14) + '…' : t.customer,
          Permainan: t.gameTotal,
          FnB: t.fnbTotal,
        })),
    [state.transactions],
  );

  const bukaTotal = settings.tasks.Buka.length;
  const bukaDone = settings.tasks.Buka.filter((t) => state.checks.Buka?.[t]).length;
  const tutupTotal = settings.tasks.Tutup.length;
  const tutupDone = settings.tasks.Tutup.filter((t) => state.checks.Tutup?.[t]).length;

  const formatShortRp = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}jt`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}rb`;
    return String(val);
  };

  if (state.transactions.length === 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900">Statistik Belum Tersedia</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Tambahkan transaksi pada tab Penutupan agar grafik komposisi omzet, metode pembayaran, dan ranking F&B tampil secara interaktif.
        </p>
        <button
          type="button"
          onClick={onLoadSample}
          className="mt-5 inline-flex items-center px-4 py-2 text-xs font-semibold rounded-lg bg-red-800 text-white hover:bg-red-900 cursor-pointer"
        >
          Muat Data Simulasi Harian
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Ringkasan Statistik Utama">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Grand Total Omzet</div>
          <div className="text-xl font-bold font-mono tabular-nums text-red-900 mt-1">
            {rp(sum.grandTotal)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {sum.totalCust} tamu · {sum.totalHours} jam
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Rata-rata per Pelanggan</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {rp(sum.avgPerCust)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Permainan {sum.grandTotal ? Math.round((sum.totalGame / sum.grandTotal) * 100) : 0}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Status Kas Laci</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              rekon.status === 'BELUM_DIHITUNG'
                ? 'text-slate-600'
                : rekon.status === 'KLOP'
                  ? 'text-emerald-700'
                  : rekon.status === 'LEBIH'
                    ? 'text-amber-700'
                    : 'text-red-700'
            }`}
          >
            {rekon.status === 'BELUM_DIHITUNG' ? 'BELUM DIHITUNG' : rekon.status}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {rekon.physicalCounted ? `Selisih: ${rp(rekon.diff)}` : 'Menunggu hitung fisik'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Progres Checklist SOP</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {bukaDone + tutupDone} / {bukaTotal + tutupTotal}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Buka {bukaDone}/{bukaTotal} · Tutup {tutupDone}/{tutupTotal}
          </div>
        </div>
      </section>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900">Komposisi Sumber Omzet</h3>
          <p className="text-xs text-slate-500 mb-3">
            Perbandingan kontribusi meja permainan vs penjualan F&B.
          </p>
          <div className="h-[260px] w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={revenueSplit}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="47%"
                  innerRadius={62}
                  outerRadius={94}
                  paddingAngle={3}
                  isAnimationActive={false}
                >
                  {revenueSplit.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => rp(Number(value))}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
              <span className="text-[10px] font-medium text-slate-500">Total Omzet</span>
              <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                {formatShortRp(sum.grandTotal)}
              </span>
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900">Omzet per Metode Pembayaran</h3>
          <p className="text-xs text-slate-500 mb-3">
            Distribusi transaksi Cash, QRIS EDC BCA, Debit, Transfer, dan Belum Dicatat.
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tickFormatter={formatShortRp} tick={{ fontSize: 11, fill: '#475569' }} width={48} />
                <Tooltip
                  formatter={(value) => rp(Number(value))}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="total" name="Total Omzet" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {paymentData.map((entry, idx) => (
                    <Cell
                      key={entry.name}
                      fill={
                        entry.name === 'Belum Dicatat'
                          ? '#D97706'
                          : CHART_COLORS[idx % CHART_COLORS.length]
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900">Kontribusi Omzet per Pelanggan</h3>
          <p className="text-xs text-slate-500 mb-3">
            Tumpukan omzet permainan dan F&B dari 8 pelanggan teratas hari ini.
          </p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={customerData} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#475569' }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis tickFormatter={formatShortRp} tick={{ fontSize: 11, fill: '#475569' }} width={48} />
                <Tooltip
                  formatter={(value) => rp(Number(value))}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar dataKey="Permainan" stackId="a" fill="#991B1B" isAnimationActive={false} />
                <Bar dataKey="FnB" name="F&B" stackId="a" fill="#D97706" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900">Ranking Penjualan Item F&B</h3>
          <p className="text-xs text-slate-500 mb-3">
            Pendapatan tertinggi dari menu makanan & minuman hari ini.
          </p>
          {fnbStats.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-xs text-slate-400">
              Belum ada penjualan item F&B hari ini.
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={fnbStats.slice(0, 7)}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={formatShortRp}
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    tickFormatter={(v: string) => (v.length > 22 ? v.slice(0, 22) + '…' : v)}
                  />
                  <Tooltip
                    formatter={(value, _name, props) => [
                      `${rp(Number(value))} (${props?.payload?.qty ?? 0} pcs)`,
                      'Omzet F&B',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" fill="#B45309" radius={[0, 6, 6, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
