import React, { useEffect, useState } from 'react';
import { Plus, RotateCcw, Save, Split, Trash2 } from 'lucide-react';
import { PAYMENT_METHODS } from '../constants';
import {
  AppSettings,
  PaymentMethod,
  PaymentSplit,
  Transaction,
  TransactionFnbLine,
} from '../types';
import { makeId, matchGamePackageId, recalcTransaction, rp } from '../utils/operations';

interface TransactionFormProps {
  settings: AppSettings;
  editingTx: Transaction | null;
  onSave: (tx: Transaction, isEdit: boolean) => void;
  onCancelEdit: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const TransactionForm: React.FC<TransactionFormProps> = ({
  settings,
  editingTx,
  onSave,
  onCancelEdit,
  onNotify,
}) => {
  const [tableNumber, setTableNumber] = useState('');
  const [customer, setCustomer] = useState('');
  const [notes, setNotes] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('Cash');
  const [splitMode, setSplitMode] = useState(false);
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [preset, setPreset] = useState<string>('__none__');
  const [customGameName, setCustomGameName] = useState('');
  const [gameHours, setGameHours] = useState<number>(0);
  const [gameTotal, setGameTotal] = useState<number>(0);
  const [fnbLines, setFnbLines] = useState<Array<TransactionFnbLine & { selectKey: string }>>([]);

  useEffect(() => {
    if (editingTx) {
      setTableNumber(editingTx.tableNumber || '');
      setCustomer(editingTx.customer);
      setNotes(editingTx.notes || '');
      setPayment(editingTx.payment);
      const hasMultiOrPartial =
        (editingTx.payments && editingTx.payments.length > 1) ||
        (editingTx.payments &&
          editingTx.payments.length === 1 &&
          editingTx.payments[0].amount > 0 &&
          editingTx.payments[0].amount < editingTx.subtotal);
      if (hasMultiOrPartial) {
        setSplitMode(true);
        setSplits(editingTx.payments.map((p) => ({ ...p })));
      } else {
        setSplitMode(false);
        setSplits([]);
      }
      const matchedPkgId = matchGamePackageId(editingTx.gameLabel, settings.gamePackages);
      setPreset(matchedPkgId);
      setCustomGameName(
        matchedPkgId === '__custom__' && editingTx.gameLabel !== '-'
          ? editingTx.gameLabel
          : '',
      );
      setGameHours(editingTx.gameHours);
      setGameTotal(editingTx.gameTotal);
      setFnbLines(
        editingTx.fnbItems.map((it) => {
          const match = settings.fnbMenu.find(
            (m) => m.name.toLowerCase() === it.name.toLowerCase(),
          );
          return { ...it, selectKey: match ? match.id : '__custom__' };
        }),
      );
    }
  }, [editingTx, settings.fnbMenu, settings.gamePackages]);

  const liveFnbTotal = fnbLines.reduce((s, l) => s + l.qty * l.price, 0);
  const liveGrand = (Number(gameTotal) || 0) + liveFnbTotal;
  const splitPaid = splits
    .filter((s) => s.method !== 'Belum Dicatat')
    .reduce((sum, s) => sum + Math.max(0, Math.round(Number(s.amount) || 0)), 0);
  const splitRemaining = Math.max(0, liveGrand - splitPaid);

  const resetForm = () => {
    setTableNumber('');
    setCustomer('');
    setNotes('');
    setPayment('Cash');
    setSplitMode(false);
    setSplits([]);
    setPreset('__none__');
    setCustomGameName('');
    setGameHours(0);
    setGameTotal(0);
    setFnbLines([]);
    onCancelEdit();
  };

  const handleToggleSplitMode = () => {
    if (!splitMode) {
      setSplitMode(true);
      if (splits.length === 0) {
        const half = Math.round(liveGrand / 2);
        setSplits([
          { id: makeId('pay'), method: payment === 'Belum Dicatat' ? 'Cash' : payment, amount: half || 0 },
          { id: makeId('pay'), method: 'QRIS EDC BCA', amount: Math.max(0, liveGrand - half) },
        ]);
      }
    } else {
      setSplitMode(false);
      if (splits.length > 0) {
        setPayment(splits[0].method);
      }
    }
  };

  const addSplitLeg = () => {
    setSplits((prev) => [
      ...prev,
      { id: makeId('pay'), method: 'QRIS EDC BCA', amount: splitRemaining },
    ]);
  };

  const updateSplitLeg = (id: string, patch: Partial<PaymentSplit>) => {
    setSplits((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSplitLeg = (id: string) => {
    setSplits((prev) => prev.filter((s) => s.id !== id));
  };

  const handlePresetChange = (val: string) => {
    setPreset(val);
    if (val === '__none__') {
      setGameHours(0);
      setGameTotal(0);
      return;
    }
    if (val === '__custom__') {
      setGameHours(1);
      setGameTotal(0);
      return;
    }
    const pkg = settings.gamePackages.find((p) => p.id === val);
    if (pkg) {
      setGameHours(pkg.defaultHours);
      setGameTotal(
        pkg.defaultPrice > 0
          ? pkg.mode === 'hourly'
            ? Math.round(pkg.defaultHours * pkg.defaultPrice)
            : pkg.defaultPrice
          : 0,
      );
    }
  };

  const handleHoursChange = (hrs: number) => {
    setGameHours(hrs);
    const pkg = settings.gamePackages.find((p) => p.id === preset);
    if (pkg && pkg.mode === 'hourly' && pkg.defaultPrice > 0) {
      setGameTotal(Math.round(hrs * pkg.defaultPrice));
    }
  };

  const addFnbLine = () => {
    const first = settings.fnbMenu[0];
    setFnbLines((prev) => [
      ...prev,
      {
        id: makeId('l'),
        selectKey: first ? first.id : '__custom__',
        name: first ? first.name : '',
        qty: 1,
        price: first ? first.price : 0,
        total: first ? first.price : 0,
      },
    ]);
  };

  const updateFnbLine = (idx: number, patch: Partial<TransactionFnbLine & { selectKey: string }>) => {
    setFnbLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        next.total = Math.round((Number(next.qty) || 0) * (Number(next.price) || 0));
        return next;
      }),
    );
  };

  const removeFnbLine = (idx: number) => {
    setFnbLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCust = customer.trim();
    if (!trimmedCust) {
      onNotify('error', 'Nama pelanggan wajib diisi.');
      return;
    }

    let gameLabel = '-';
    if (gameTotal > 0 || gameHours > 0) {
      if (preset === '__custom__' || preset === '__none__') {
        const label = customGameName.trim();
        gameLabel = label ? `${label}` : `Permainan ${gameHours} Jam`;
      } else {
        const pkg = settings.gamePackages.find((p) => p.id === preset);
        if (pkg) {
          gameLabel = pkg.name.toLowerCase().includes('jam')
            ? pkg.name
            : `${pkg.name} ${gameHours} Jam`;
        } else {
          gameLabel = `Permainan ${gameHours} Jam`;
        }
      }
    }

    const cleanedFnb: TransactionFnbLine[] = fnbLines
      .filter((l) => l.qty > 0)
      .map((l) => ({
        id: l.id,
        name: l.name.trim() || 'Item F&B Custom',
        qty: Math.max(1, Number(l.qty) || 1),
        price: Math.max(0, Number(l.price) || 0),
        total: Math.round((Number(l.qty) || 1) * (Number(l.price) || 0)),
      }));

    const fnbSum = cleanedFnb.reduce((s, it) => s + it.total, 0);
    const subtotal = gameTotal + fnbSum;
    if (subtotal <= 0) {
      onNotify('error', 'Masukkan minimal 1 omzet permainan atau item F&B.');
      return;
    }

    const finalPayments: PaymentSplit[] =
      splitMode && splits.length > 0
        ? splits.map((s) => ({
            id: s.id || makeId('pay'),
            method: s.method,
            amount: Math.max(0, Math.round(Number(s.amount) || 0)),
          }))
        : [{ id: makeId('pay'), method: payment, amount: subtotal }];

    const tx = recalcTransaction({
      id: editingTx ? editingTx.id : makeId('tx'),
      tableNumber: tableNumber.trim(),
      customer: trimmedCust,
      gameLabel,
      gameHours,
      gameTotal,
      fnbItems: cleanedFnb,
      fnbTotal: fnbSum,
      subtotal,
      payment: finalPayments[0].method,
      payments: finalPayments,
      notes: notes.trim(),
    });

    onSave(tx, !!editingTx);
    resetForm();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5"
      aria-label="Formulir Input Transaksi Pelanggan"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {editingTx ? `Edit Transaksi — ${editingTx.customer}` : 'Input Transaksi Pelanggan'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Dukung nomor meja, catatan, split bill / pembayaran sebagian, dan item F&amp;B dinamis.
          </p>
        </div>
        <div className="text-left sm:text-right font-mono tabular-nums">
          <span className="block text-[11px] text-slate-500">Perkiraan Subtotal</span>
          <span
            className="text-lg font-bold"
            style={{ color: 'var(--brand-dark, #7F1D1D)' }}
          >
            {rp(liveGrand)}
          </span>
        </div>
      </div>

      {/* Customer, Table & Payment */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mb-4">
        <div className="md:col-span-2">
          <label htmlFor="txTable" className="block text-xs font-semibold text-slate-700 mb-1">
            Meja
          </label>
          <input
            id="txTable"
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
            placeholder="01 / VIP-1"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        <div className="md:col-span-4">
          <label htmlFor="txCustomer" className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Pelanggan *
          </label>
          <input
            id="txCustomer"
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            placeholder="Contoh: Kak Marissa / Mr Polo"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        <div className="md:col-span-3">
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="txPayment" className="text-xs font-semibold text-slate-700">
              Pembayaran *
            </label>
            <button
              type="button"
              onClick={handleToggleSplitMode}
              className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                splitMode ? 'text-amber-700 underline' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Split className="w-3 h-3" />
              {splitMode ? 'Mode Tunggal' : 'Split Bill'}
            </button>
          </div>
          <select
            id="txPayment"
            disabled={splitMode}
            value={payment}
            onChange={(e) => setPayment(e.target.value as PaymentMethod)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <label htmlFor="txNotes" className="block text-xs font-semibold text-slate-700 mb-1">
            Catatan Baris
          </label>
          <input
            id="txNotes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Mis: DP dulu, titip kartu..."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
      </div>

      {/* Split Bill / Partial Payment Builder */}
      {splitMode && (
        <div className="mb-4 p-3.5 rounded-lg border border-amber-200 bg-amber-50/40 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-900">
              Rincian Split Bill / Pembayaran Sebagian
            </span>
            <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
              <span className="text-slate-700">
                Dibayar: <strong>{rp(splitPaid)}</strong>
              </span>
              <span
                className={`font-bold ${
                  splitRemaining === 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {splitRemaining === 0 ? 'LUNAS' : `Sisa: ${rp(splitRemaining)}`}
              </span>
            </div>
          </div>
          {splits.map((leg) => (
            <div key={leg.id} className="grid grid-cols-12 gap-2 items-center">
              <select
                value={leg.method}
                aria-label="Metode split bill"
                onChange={(e) =>
                  updateSplitLeg(leg.id, { method: e.target.value as PaymentMethod })
                }
                className="col-span-6 sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                step={1000}
                value={leg.amount}
                aria-label="Nominal split bill"
                onChange={(e) =>
                  updateSplitLeg(leg.id, { amount: Number(e.target.value) || 0 })
                }
                className="col-span-5 sm:col-span-6 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums text-right"
              />
              <button
                type="button"
                disabled={splits.length <= 1}
                onClick={() => removeSplitLeg(leg.id)}
                aria-label="Hapus metode split"
                className="col-span-1 p-1.5 text-slate-400 hover:text-red-700 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={addSplitLeg}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-50 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Tambah Metode Split
          </button>
        </div>
      )}

      {/* A. Game Section */}
      <div className="pt-4 border-t border-slate-100">
        <h4 className="text-xs font-bold text-slate-800 mb-2.5">A. Omzet Permainan</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="txGamePreset" className="block text-[11px] font-medium text-slate-600 mb-1">
              Paket Permainan
            </label>
            <select
              id="txGamePreset"
              value={preset}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
            >
              <option value="__none__">— Tidak Main (F&amp;B Saja) —</option>
              {settings.gamePackages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.defaultPrice > 0 ? rp(p.defaultPrice) : 'Custom'})
                </option>
              ))}
              <option value="__custom__">Paket Custom (Ketik Sendiri)</option>
            </select>
          </div>
          <div>
            <label htmlFor="txGameHours" className="block text-[11px] font-medium text-slate-600 mb-1">
              Durasi (Jam)
            </label>
            <input
              id="txGameHours"
              type="number"
              min={0}
              step={0.5}
              value={gameHours}
              onChange={(e) => handleHoursChange(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="txGameTotal" className="block text-[11px] font-medium text-slate-600 mb-1">
              Total Harga Permainan (Rp)
            </label>
            <input
              id="txGameTotal"
              type="number"
              min={0}
              step={1000}
              value={gameTotal}
              onChange={(e) => setGameTotal(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </div>
        </div>
        {preset === '__custom__' && (
          <div className="mt-2.5">
            <label htmlFor="txCustomGame" className="block text-[11px] font-medium text-slate-600 mb-1">
              Nama Paket Custom
            </label>
            <input
              id="txCustomGame"
              value={customGameName}
              onChange={(e) => setCustomGameName(e.target.value)}
              placeholder="Contoh: Promo Malam / Turnamen Meja 2"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
        )}
      </div>

      {/* B. F&B Section */}
      <div className="pt-4 mt-4 border-t border-slate-100">
        <div className="flex items-center justify-between mb-2.5">
          <h4 className="text-xs font-bold text-slate-800">
            B. Penjualan Makanan &amp; Minuman (F&amp;B)
          </h4>
          <button
            type="button"
            onClick={addFnbLine}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Item F&amp;B
          </button>
        </div>

        {fnbLines.length === 0 ? (
          <p className="text-xs text-slate-400">
            Klik &ldquo;Tambah Item F&amp;B&rdquo; jika pelanggan memesan makanan atau minuman.
          </p>
        ) : (
          <div className="space-y-2">
            {fnbLines.map((row, idx) => (
              <div
                key={row.id}
                className="animate-row-in grid grid-cols-1 sm:grid-cols-12 gap-2 items-start sm:items-center"
              >
                <div className="sm:col-span-5">
                  <select
                    value={row.selectKey}
                    aria-label={`Menu F&B baris ${idx + 1}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        updateFnbLine(idx, { selectKey: val, name: '', price: 0 });
                      } else {
                        const found = settings.fnbMenu.find((m) => m.id === val);
                        updateFnbLine(idx, {
                          selectKey: val,
                          name: found?.name || '',
                          price: found?.price || 0,
                        });
                      }
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {settings.fnbMenu.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({rp(m.price)})
                      </option>
                    ))}
                    <option value="__custom__">Item Lainnya (Ketik Sendiri)</option>
                  </select>
                  {row.selectKey === '__custom__' && (
                    <input
                      value={row.name}
                      onChange={(e) => updateFnbLine(idx, { name: e.target.value })}
                      placeholder="Nama menu custom..."
                      className="mt-1.5 w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  )}
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min={1}
                    value={row.qty}
                    aria-label={`Jumlah F&B baris ${idx + 1}`}
                    onChange={(e) => updateFnbLine(idx, { qty: Number(e.target.value) || 1 })}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums text-right"
                  />
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={row.price}
                    aria-label={`Harga F&B baris ${idx + 1}`}
                    onChange={(e) => updateFnbLine(idx, { price: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums text-right"
                  />
                </div>
                <div className="sm:col-span-2 text-left sm:text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                  {rp(row.qty * row.price)}
                </div>
                <div className="sm:col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => removeFnbLine(idx)}
                    aria-label={`Hapus item F&B baris ${idx + 1}`}
                    className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Submit Actions */}
      <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white transition-opacity hover:opacity-90 cursor-pointer"
          style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
        >
          <Save className="w-4 h-4" />
          {editingTx ? 'Perbarui Transaksi' : 'Simpan ke Lembar Kerja'}
        </button>
        <button
          type="button"
          onClick={resetForm}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Form
        </button>
      </div>
    </form>
  );
};
