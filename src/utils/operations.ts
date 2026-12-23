import {
  AttendanceRecord,
  CashLedgerEntry,
  CashLedgerRowComputed,
  CashLedgerStats,
  CashReconciliationStats,
  CashState,
  CashStatus,
  DailyState,
  FnbStatItem,
  GamePackage,
  MacroId,
  MacroLogEntry,
  PaymentMethod,
  PaymentSplit,
  RecapPeriodSummary,
  SummaryStats,
  Transaction,
  TransactionFnbLine,
} from '../types';

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getRealtimeDateISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getRealtimeDateISO(dt);
}

/**
 * Late Closing Grace Rule: between 00:00 and 02:59:59 local time,
 * staff may choose either yesterday's closing shift or today.
 */
export function isInLateClosingGracePeriod(now: Date = new Date()): boolean {
  const h = now.getHours();
  return h >= 0 && h < 3;
}

export function getAllowedOperationalDates(now: Date = new Date()): {
  today: string;
  yesterday: string;
  graceActive: boolean;
  allowed: string[];
} {
  const today = getRealtimeDateISO(now);
  const yesterday = shiftDateISO(today, -1);
  const graceActive = isInLateClosingGracePeriod(now);
  return {
    today,
    yesterday,
    graceActive,
    allowed: graceActive ? [yesterday, today] : [today],
  };
}

export function getRealtimeClockStr(now: Date = new Date()): string {
  return [
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join(':');
}

export function getShortTimeStr(now: Date = new Date()): string {
  return [
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join(':');
}

export function rp(n: number | string | undefined | null): string {
  const val = Number(n) || 0;
  const abs = Math.abs(Math.round(val)).toLocaleString('id-ID');
  return val < 0 ? `-Rp${abs}` : `Rp${abs}`;
}

export function numStr(n: number | string | undefined | null): string {
  return Math.round(Number(n) || 0).toLocaleString('id-ID');
}

export function formatIndoDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][dt.getDay()];
  const bln = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ][m - 1];
  return `${hari}, ${d} ${bln} ${y}`;
}

export function formatShortDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function cleanAscii(str: string): string {
  return String(str || '').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '').trim();
}

export function toTitleCase(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ''))
    .join(' ');
}

/**
 * Fixes root bug where adding a second employee overwrote/dropped existing names in petugasList.
 */
export function mergePetugasNames(existingList: string, newName: string): string {
  const tokens = existingList
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const cleanNew = newName.trim();
  if (cleanNew && !tokens.some((t) => t.toLowerCase() === cleanNew.toLowerCase())) {
    tokens.push(cleanNew);
  }
  return tokens.join(', ');
}

/**
 * Matches an existing transaction's gameLabel back to a GamePackage id so editTransaction()
 * keeps the original dropdown selection and duration synced.
 */
export function matchGamePackageId(gameLabel: string, packages: GamePackage[]): string {
  const label = (gameLabel || '').trim();
  if (!label || label === '-') return '__none__';
  const lower = label.toLowerCase();
  // Exact name match first
  const exact = packages.find((p) => p.name.trim().toLowerCase() === lower);
  if (exact) return exact.id;
  // Prefix match (e.g. "Meja Regular 2 Jam" -> "Meja Regular")
  const prefix = [...packages]
    .sort((a, b) => b.name.length - a.name.length)
    .find((p) => lower.startsWith(p.name.trim().toLowerCase()));
  return prefix ? prefix.id : '__custom__';
}

export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  const enc = new TextEncoder().encode(`bm_pin_v4_${clean}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback simple deterministic hash for non-WebCrypto environments (e.g. legacy HTTP)
  let h = 2166136261;
  for (let i = 0; i < enc.length; i++) {
    h ^= enc[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

// ---------- PAYMENT SPLIT & TRANSACTION NORMALIZATION ----------

export function getPaymentPaidAmount(tx: Transaction): number {
  const splits = tx.payments && tx.payments.length > 0 ? tx.payments : [];
  return splits
    .filter((p) => p.method !== 'Belum Dicatat')
    .reduce((sum, p) => sum + Math.max(0, Math.round(Number(p.amount) || 0)), 0);
}

export function getPaymentRemainingAmount(tx: Transaction): number {
  return Math.max(0, tx.subtotal - getPaymentPaidAmount(tx));
}

export function formatPaymentSummary(tx: Transaction): string {
  const splits = tx.payments || [];
  if (splits.length === 0) return tx.payment;
  if (splits.length === 1) {
    const only = splits[0];
    if (only.amount > 0 && only.amount < tx.subtotal && only.method !== 'Belum Dicatat') {
      return `${only.method} (${rp(only.amount)} / Sisa ${rp(tx.subtotal - only.amount)})`;
    }
    return only.method;
  }
  return splits.map((s) => `${s.method} ${rp(s.amount)}`).join(' + ');
}

export function recalcTransaction(tx: Partial<Transaction> & { id: string; customer: string }): Transaction {
  const fnbItems: TransactionFnbLine[] = (tx.fnbItems || []).map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const price = Math.max(0, Number(item.price) || 0);
    return {
      ...item,
      id: item.id || makeId('l'),
      qty,
      price,
      total: Math.round(qty * price),
    };
  });
  const gameHours = Math.max(0, Number(tx.gameHours) || 0);
  const gameTotal = Math.max(0, Math.round(Number(tx.gameTotal) || 0));
  const fnbTotal = fnbItems.reduce((sum, item) => sum + item.total, 0);
  const subtotal = gameTotal + fnbTotal;

  let payments: PaymentSplit[] = Array.isArray(tx.payments)
    ? tx.payments
        .filter((p) => p && p.method)
        .map((p) => ({
          id: p.id || makeId('pay'),
          method: p.method,
          amount: Math.max(0, Math.round(Number(p.amount) || 0)),
          note: p.note,
        }))
    : [];

  const fallbackMethod: PaymentMethod = tx.payment || 'Cash';
  if (payments.length === 0) {
    payments = [{ id: makeId('pay'), method: fallbackMethod, amount: subtotal }];
  } else if (payments.length === 1) {
    // Keep single payment synchronized unless user deliberately set a partial amount (>0 and <subtotal)
    const only = payments[0];
    if (only.amount === 0 || only.method === 'Belum Dicatat') {
      payments = [{ ...only, amount: subtotal }];
    }
  }

  const primaryPayment: PaymentMethod =
    payments.length === 1
      ? payments[0].method
      : payments.some((p) => p.method === 'Belum Dicatat')
        ? 'Belum Dicatat'
        : payments[0].method;

  return {
    id: tx.id,
    tableNumber: tx.tableNumber ? tx.tableNumber.trim() : '',
    customer: tx.customer,
    gameLabel: tx.gameLabel || '-',
    gameHours,
    gameTotal,
    fnbItems,
    fnbTotal,
    subtotal,
    payment: primaryPayment,
    payments,
    notes: tx.notes || '',
  };
}

export function computeSummary(transactions: Transaction[]): SummaryStats {
  const totalCust = transactions.length;
  let totalHours = 0;
  let totalGame = 0;
  let totalFnb = 0;
  let unpaidCount = 0;
  let unpaidTotal = 0;
  let partialCount = 0;
  const byPay: Record<string, number> = {};

  for (const raw of transactions) {
    const t = recalcTransaction(raw);
    totalHours += t.gameHours;
    totalGame += t.gameTotal;
    totalFnb += t.fnbTotal;

    const paid = getPaymentPaidAmount(t);
    const remaining = Math.max(0, t.subtotal - paid);

    if (t.payments.length > 0) {
      for (const leg of t.payments) {
        if (leg.method === 'Belum Dicatat') {
          continue;
        }
        const amt = leg.amount > 0 ? leg.amount : t.subtotal;
        byPay[leg.method] = (byPay[leg.method] || 0) + amt;
      }
      if (remaining > 0) {
        byPay['Belum Dicatat'] = (byPay['Belum Dicatat'] || 0) + remaining;
        unpaidCount += 1;
        unpaidTotal += remaining;
        if (paid > 0) partialCount += 1;
      }
    } else {
      byPay[t.payment] = (byPay[t.payment] || 0) + t.subtotal;
      if (t.payment === 'Belum Dicatat') {
        unpaidCount += 1;
        unpaidTotal += t.subtotal;
      }
    }
  }

  const grandTotal = totalGame + totalFnb;
  const avgPerCust = totalCust > 0 ? Math.round(grandTotal / totalCust) : 0;

  return {
    totalCust,
    totalHours: Math.round(totalHours * 100) / 100,
    totalGame,
    totalFnb,
    grandTotal,
    avgPerCust,
    byPay,
    unpaidCount,
    unpaidTotal,
    partialCount,
  };
}

export function isCashPhysicallyCounted(cash: CashState): boolean {
  if (typeof cash.physicalCounted === 'boolean') return cash.physicalCounted;
  // Legacy backward compatibility: positive values were explicitly entered; 0 defaults to uncounted.
  return (Number(cash.actual) || 0) > 0;
}

export function formatCashStatusLabel(status: CashStatus): string {
  return status === 'BELUM_DIHITUNG' ? 'BELUM DIHITUNG' : status;
}

export function computeCashLedger(
  cash: CashState,
  transactions: Transaction[],
  manualEntries: CashLedgerEntry[] = [],
  petugasLabel = '-',
): CashLedgerStats {
  const summary = computeSummary(transactions);
  const openingBalance = Math.max(0, Math.round(Number(cash.modal) || 0));
  const cashIn = summary.byPay['Cash'] || 0;
  const actualPhysical = Math.max(0, Math.round(Number(cash.actual) || 0));
  const physicalCounted = isCashPhysicallyCounted(cash);

  const autoCashRow: CashLedgerEntry = {
    id: '__auto_cash__',
    time: 'OTOMATIS',
    description: 'Pemasukan Tunai (Cash) dari Transaksi Pelanggan',
    category: 'Omzet Tunai Otomatis',
    debit: cashIn,
    credit: 0,
    staff: petugasLabel || 'Kasir',
    isAutoCash: true,
  };

  const cleanedManual = manualEntries
    .filter((e) => e && !e.isAutoCash)
    .map((e) => ({
      ...e,
      debit: Math.max(0, Math.round(Number(e.debit) || 0)),
      credit: Math.max(0, Math.round(Number(e.credit) || 0)),
    }));

  // If legacy cash.expense > 0 and no manual credit rows exist yet, reflect it cleanly
  const manualCreditSum = cleanedManual.reduce((s, e) => s + e.credit, 0);
  const legacyExpense = Math.max(0, Math.round(Number(cash.expense) || 0));
  const combinedEntries: CashLedgerEntry[] = [autoCashRow, ...cleanedManual];
  if (cleanedManual.length === 0 && legacyExpense > 0) {
    combinedEntries.push({
      id: '__legacy_exp__',
      time: '-',
      description: cash.note || 'Pengeluaran Operasional Harian',
      category: 'Belanja Operasional',
      debit: 0,
      credit: legacyExpense,
      staff: petugasLabel || 'Kasir',
      isAutoCash: true,
    });
  } else if (manualCreditSum === 0 && legacyExpense > 0) {
    combinedEntries.push({
      id: '__legacy_exp__',
      time: '-',
      description: cash.note || 'Pengeluaran Operasional Harian',
      category: 'Belanja Operasional',
      debit: 0,
      credit: legacyExpense,
      staff: petugasLabel || 'Kasir',
      isAutoCash: true,
    });
  }

  let running = openingBalance;
  let totalDebit = 0;
  let totalCredit = 0;
  let totalOwnerDeposit = 0;

  const rows: CashLedgerRowComputed[] = combinedEntries.map((entry) => {
    totalDebit += entry.debit;
    totalCredit += entry.credit;
    if (entry.category === 'Setoran ke Owner/Bank') {
      totalOwnerDeposit += entry.credit;
    }
    running = running + entry.debit - entry.credit;
    return { ...entry, runningBalance: running };
  });

  const expectedClosing = openingBalance + totalDebit - totalCredit;
  const diff = physicalCounted ? actualPhysical - expectedClosing : 0;
  const status: CashStatus = !physicalCounted
    ? 'BELUM_DIHITUNG'
    : diff === 0
      ? 'KLOP'
      : diff > 0
        ? 'LEBIH'
        : 'KURANG';

  return {
    openingBalance,
    totalDebit,
    totalCredit,
    totalOwnerDeposit,
    expectedClosing,
    actualPhysical,
    physicalCounted,
    diff,
    status,
    rows,
  };
}

export function computeCashReconciliation(
  cash: CashState,
  transactions: Transaction[],
  cashEntries?: CashLedgerEntry[],
): CashReconciliationStats {
  if (cashEntries && cashEntries.length > 0) {
    const ledger = computeCashLedger(cash, transactions, cashEntries);
    const summary = computeSummary(transactions);
    return {
      modal: ledger.openingBalance,
      cashIn: summary.byPay['Cash'] || 0,
      expense: ledger.totalCredit,
      expected: ledger.expectedClosing,
      actual: ledger.actualPhysical,
      physicalCounted: ledger.physicalCounted,
      diff: ledger.diff,
      status: ledger.status,
    };
  }
  const summary = computeSummary(transactions);
  const modal = Math.max(0, Math.round(Number(cash.modal) || 0));
  const expense = Math.max(0, Math.round(Number(cash.expense) || 0));
  const actual = Math.max(0, Math.round(Number(cash.actual) || 0));
  const physicalCounted = isCashPhysicallyCounted(cash);
  const cashIn = summary.byPay['Cash'] || 0;
  const expected = modal + cashIn - expense;
  const diff = physicalCounted ? actual - expected : 0;
  const status: CashStatus = !physicalCounted
    ? 'BELUM_DIHITUNG'
    : diff === 0
      ? 'KLOP'
      : diff > 0
        ? 'LEBIH'
        : 'KURANG';

  return { modal, cashIn, expense, expected, actual, physicalCounted, diff, status };
}

export function computeFnbAnalytics(transactions: Transaction[]): FnbStatItem[] {
  const map = new Map<string, FnbStatItem>();
  for (const tx of transactions) {
    for (const item of tx.fnbItems || []) {
      const key = item.name.trim() || 'Item Custom';
      const existing = map.get(key) || { name: key, qty: 0, revenue: 0 };
      const qty = Math.max(0, Number(item.qty) || 0);
      const rev = Math.round(qty * Math.max(0, Number(item.price) || 0));
      existing.qty += qty;
      existing.revenue += rev;
      map.set(key, existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
}

export function computeRecapPeriod(
  states: DailyState[],
  startDate: string,
  endDate: string,
): RecapPeriodSummary {
  const filtered = states
    .filter((s) => s.date >= startDate && s.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  let totalCust = 0;
  let totalHours = 0;
  let totalGame = 0;
  let totalFnb = 0;
  let totalCashVariance = 0;
  let countedCashDays = 0;
  let totalCashDebit = 0;
  let totalCashCredit = 0;
  let totalOwnerDeposit = 0;
  const byPay: Record<string, number> = {};
  const allTransactions: Array<Transaction & { date: string }> = [];
  const allAttendance: Array<AttendanceRecord & { date: string }> = [];
  const allCashEntries: Array<CashLedgerRowComputed & { date: string }> = [];

  const dailyRows = filtered.map((s) => {
    const sum = computeSummary(s.transactions);
    const ledger = computeCashLedger(s.cash, s.transactions, s.cashEntries || [], s.petugas);
    totalCust += sum.totalCust;
    totalHours += sum.totalHours;
    totalGame += sum.totalGame;
    totalFnb += sum.totalFnb;
    if (ledger.physicalCounted) {
      totalCashVariance += ledger.diff;
      countedCashDays += 1;
    }
    totalCashDebit += ledger.totalDebit;
    totalCashCredit += ledger.totalCredit;
    totalOwnerDeposit += ledger.totalOwnerDeposit;

    Object.entries(sum.byPay).forEach(([k, v]) => {
      byPay[k] = (byPay[k] || 0) + v;
    });
    s.transactions.forEach((tx) => {
      allTransactions.push({ ...recalcTransaction(tx), date: s.date });
    });
    s.attendance.forEach((att) => {
      allAttendance.push({ ...att, date: s.date });
    });
    ledger.rows.forEach((row) => {
      allCashEntries.push({ ...row, date: s.date });
    });

    return {
      date: s.date,
      cust: sum.totalCust,
      hours: sum.totalHours,
      game: sum.totalGame,
      fnb: sum.totalFnb,
      total: sum.grandTotal,
      cashIn: sum.byPay['Cash'] || 0,
      expense: ledger.totalCredit,
      ownerDeposit: ledger.totalOwnerDeposit,
      cashDiff: ledger.diff,
      cashCounted: ledger.physicalCounted,
      cashStatus: ledger.status,
      openingCash: ledger.openingBalance,
      closingCash: ledger.expectedClosing,
      petugas: s.petugas || '-',
    };
  });

  const grandTotal = totalGame + totalFnb;
  const dayCount = filtered.length;
  const avgDailyRevenue = dayCount > 0 ? Math.round(grandTotal / dayCount) : 0;
  const openingBalancePeriod = dailyRows.length ? dailyRows[0].openingCash : 0;
  const closingBalancePeriod = openingBalancePeriod + totalCashDebit - totalCashCredit;

  return {
    startDate,
    endDate,
    dayCount,
    totalCust,
    totalHours: Math.round(totalHours * 100) / 100,
    totalGame,
    totalFnb,
    grandTotal,
    avgDailyRevenue,
    totalCashVariance,
    countedCashDays,
    openingBalancePeriod,
    totalCashDebit,
    totalCashCredit,
    totalOwnerDeposit,
    closingBalancePeriod,
    byPay,
    dailyRows,
    fnbItems: computeFnbAnalytics(allTransactions),
    allTransactions,
    allAttendance,
    allCashEntries,
  };
}

// ---------- ROW OPERATIONS ----------

export function reorderRows<T>(rows: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= rows.length ||
    toIndex >= rows.length ||
    fromIndex === toIndex
  ) {
    return rows;
  }
  const next = [...rows];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveRow<T>(rows: T[], index: number, direction: 'up' | 'down'): T[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  return reorderRows(rows, index, target);
}

export function duplicateTransaction(rows: Transaction[], index: number): Transaction[] {
  if (index < 0 || index >= rows.length) return rows;
  const src = rows[index];
  const copy = recalcTransaction({
    ...src,
    id: makeId('tx'),
    customer: `${src.customer} (Salinan)`,
    fnbItems: src.fnbItems.map((it) => ({ ...it, id: makeId('fnbline') })),
    payments: (src.payments || []).map((p) => ({ ...p, id: makeId('pay') })),
  });
  const next = [...rows];
  next.splice(index + 1, 0, copy);
  return next;
}

export type SortKey = 'table' | 'customer' | 'hours' | 'game' | 'fnb' | 'subtotal' | 'payment';

export function sortTransactions(
  rows: Transaction[],
  key: SortKey,
  direction: 'asc' | 'desc' = 'asc',
): Transaction[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    switch (key) {
      case 'table':
        return (a.tableNumber || '').localeCompare(b.tableNumber || '', 'id', { numeric: true }) * factor;
      case 'customer':
        return a.customer.localeCompare(b.customer, 'id') * factor;
      case 'payment':
        return a.payment.localeCompare(b.payment, 'id') * factor;
      case 'hours':
        return (a.gameHours - b.gameHours) * factor;
      case 'game':
        return (a.gameTotal - b.gameTotal) * factor;
      case 'fnb':
        return (a.fnbTotal - b.fnbTotal) * factor;
      case 'subtotal':
      default:
        return (a.subtotal - b.subtotal) * factor;
    }
  });
}

export function filterTransactions(
  rows: Transaction[],
  query: string,
  paymentFilter: PaymentMethod | 'ALL',
): Transaction[] {
  const q = query.trim().toLowerCase();
  return rows.filter((tx) => {
    if (paymentFilter !== 'ALL') {
      const hasMatch =
        tx.payment === paymentFilter ||
        (tx.payments || []).some((p) => p.method === paymentFilter) ||
        (paymentFilter === 'Belum Dicatat' && getPaymentRemainingAmount(tx) > 0);
      if (!hasMatch) return false;
    }
    if (!q) return true;
    const fnbNames = tx.fnbItems.map((i) => i.name).join(' ').toLowerCase();
    return (
      tx.customer.toLowerCase().includes(q) ||
      (tx.tableNumber || '').toLowerCase().includes(q) ||
      tx.gameLabel.toLowerCase().includes(q) ||
      tx.payment.toLowerCase().includes(q) ||
      fnbNames.includes(q) ||
      (tx.notes || '').toLowerCase().includes(q)
    );
  });
}

export function createSampleDataset(): {
  petugas: string;
  admin: string;
  attendance: AttendanceRecord[];
  transactions: Transaction[];
  cash: CashState;
} {
  const transactions: Transaction[] = [
    recalcTransaction({
      id: makeId('tx'),
      tableNumber: 'M1',
      customer: 'Kak Marissa',
      gameLabel: 'Happy Hour Weekend 2 Jam',
      gameHours: 2,
      gameTotal: 80000,
      fnbItems: [{ id: makeId('l'), name: 'Taro Net', qty: 1, price: 15000, total: 15000 }],
      payments: [{ id: makeId('p'), method: 'Cash', amount: 95000 }],
      notes: 'Tamu reguler weekend',
    }),
    recalcTransaction({
      id: makeId('tx'),
      tableNumber: 'M2',
      customer: 'Kak Noval',
      gameLabel: 'Happy Hour Weekend 2 Jam',
      gameHours: 2,
      gameTotal: 80000,
      fnbItems: [
        { id: makeId('l'), name: 'Le Minerale', qty: 1, price: 5000, total: 5000 },
        { id: makeId('l'), name: 'Coca Cola', qty: 1, price: 8000, total: 8000 },
        { id: makeId('l'), name: 'Bir Guinness Can', qty: 1, price: 35000, total: 35000 },
      ],
      payments: [
        { id: makeId('p'), method: 'Cash', amount: 50000 },
        { id: makeId('p'), method: 'Kartu Debit', amount: 78000 },
      ],
      notes: 'Split bill: 50k cash + 78k debit',
    }),
    recalcTransaction({
      id: makeId('tx'),
      tableNumber: '-',
      customer: 'Tati',
      gameLabel: '-',
      gameHours: 0,
      gameTotal: 0,
      fnbItems: [
        { id: makeId('l'), name: 'Chocolate Cheezy Coin', qty: 1, price: 22000, total: 22000 },
      ],
      payments: [{ id: makeId('p'), method: 'Belum Dicatat', amount: 22000 }],
      notes: 'Titip bayar akhir shift',
    }),
    recalcTransaction({
      id: makeId('tx'),
      tableNumber: 'M3',
      customer: 'Kak Catty',
      gameLabel: 'Meja Regular 2 Jam',
      gameHours: 2,
      gameTotal: 100000,
      fnbItems: [{ id: makeId('l'), name: 'Le Minerale', qty: 1, price: 5000, total: 5000 }],
      payments: [{ id: makeId('p'), method: 'QRIS EDC BCA', amount: 105000 }],
    }),
    recalcTransaction({
      id: makeId('tx'),
      tableNumber: 'VIP 1',
      customer: 'Mr Polo',
      gameLabel: 'Meja Regular 7 Jam',
      gameHours: 7,
      gameTotal: 350000,
      fnbItems: [{ id: makeId('l'), name: 'Le Minerale', qty: 9, price: 5000, total: 45000 }],
      payments: [{ id: makeId('p'), method: 'QRIS EDC BCA', amount: 395000 }],
      notes: 'Ganti tile baru jam 19:00',
    }),
    recalcTransaction({
      id: makeId('tx'),
      tableNumber: '-',
      customer: 'Dila',
      gameLabel: '-',
      gameHours: 0,
      gameTotal: 0,
      fnbItems: [
        { id: makeId('l'), name: 'Chocolate Cheezy Coin', qty: 1, price: 22000, total: 22000 },
        { id: makeId('l'), name: 'Spesial Cheezy Coin', qty: 1, price: 22000, total: 22000 },
      ],
      payments: [{ id: makeId('p'), method: 'Transfer Bank', amount: 20000 }],
      notes: 'Bayar sebagian DP Rp20.000',
    }),
  ];

  return {
    petugas: 'Winda, Tati',
    admin: 'Admin Outlet',
    attendance: [
      {
        id: makeId('att'),
        name: 'Winda',
        role: 'Staff / Kasir',
        shift: 'Custom (12:00 - 23:00)',
        status: 'Hadir',
        checkIn: '12:00',
        checkOut: '23:00',
      },
      {
        id: makeId('att'),
        name: 'Tati',
        role: 'Staff Operasional',
        shift: 'Custom (12:00 - 23:00)',
        status: 'Hadir',
        checkIn: '12:00',
        checkOut: '23:00',
      },
    ],
    transactions,
    cash: {
      modal: 200000,
      expense: 0,
      actual: 345000,
      physicalCounted: true,
      note: 'Modal 200k + Cash Kak Marissa 95k + Cash split Kak Noval 50k',
    },
  };
}

export function generateSampleArchiveWeek(todayIso: string): DailyState[] {
  const days: DailyState[] = [];
  const multipliers = [0.78, 0.92, 1.15, 0.85, 1.32, 1.48, 1.1];
  const staffPool = ['Winda, Tati', 'Rina, Winda', 'Tati, Budi', 'Winda, Rina'];

  for (let i = 7; i >= 1; i--) {
    const dt = shiftDateISO(todayIso, -i);
    const mult = multipliers[7 - i];
    const g1 = Math.round((150000 * mult) / 5000) * 5000;
    const g2 = Math.round((200000 * mult) / 5000) * 5000;
    const f1 = Math.round((35000 * mult) / 1000) * 1000;
    const f2 = Math.round((50000 * mult) / 1000) * 1000;
    const tx1 = recalcTransaction({
      id: makeId('arch_tx'),
      tableNumber: 'M1',
      customer: 'Tamu Meja M1',
      gameLabel: 'Meja Regular 3 Jam',
      gameHours: 3,
      gameTotal: g1,
      fnbItems: [
        { id: makeId('l'), name: 'Le Minerale', qty: 3, price: 5000, total: 15000 },
        { id: makeId('l'), name: 'Taro Net', qty: Math.max(1, Math.round(f1 / 15000)), price: 15000, total: 0 },
      ],
      payments: [{ id: makeId('p'), method: 'Cash', amount: g1 + 15000 + Math.max(1, Math.round(f1 / 15000)) * 15000 }],
    });
    const tx2 = recalcTransaction({
      id: makeId('arch_tx'),
      tableNumber: 'VIP 1',
      customer: 'Tamu VIP',
      gameLabel: 'Meja VIP 4 Jam',
      gameHours: 4,
      gameTotal: g2,
      fnbItems: [
        { id: makeId('l'), name: 'Bir Guinness Can', qty: 1, price: 35000, total: 35000 },
        { id: makeId('l'), name: 'Pop Mie Ayam Bawang / Pedas', qty: Math.max(1, Math.round(f2 / 15000)), price: 15000, total: 0 },
      ],
      payments: [{ id: makeId('p'), method: i % 2 === 0 ? 'QRIS EDC BCA' : 'Kartu Debit', amount: g2 + 35000 + Math.max(1, Math.round(f2 / 15000)) * 15000 }],
    });
    const cashIn = tx1.subtotal;
    const diff = i === 3 ? -5000 : 0;
    days.push({
      date: dt,
      createdAt: `${dt}T23:30:00.000Z`,
      updatedAt: `${dt}T23:45:00.000Z`,
      petugas: staffPool[i % staffPool.length],
      admin: 'Admin Outlet',
      geo: '',
      attendance: [
        {
          id: makeId('att'),
          name: staffPool[i % staffPool.length].split(',')[0].trim(),
          role: 'Staff / Kasir',
          shift: 'Full Shift',
          status: 'Hadir',
          checkIn: '12:00',
          checkOut: '23:00',
        },
      ],
      checks: { Buka: {}, Tutup: {} },
      transactions: [tx1, tx2],
      cash: {
        modal: 200000,
        expense: i % 3 === 0 ? 15000 : 0,
        actual: 200000 + cashIn - (i % 3 === 0 ? 15000 : 0) + diff,
        physicalCounted: true,
        note: diff !== 0 ? 'Selisih kecil uang kembalian' : 'Kas klop',
      },
      photos: [],
    });
  }
  return days;
}

// ---------- INTERACTIVE VBA MACRO EXECUTION ENGINE ----------

export interface MacroRunOutput {
  transactions: Transaction[];
  attendance?: AttendanceRecord[];
  cash?: CashState;
  petugas?: string;
  admin?: string;
  flaggedIds: string[];
  log: MacroLogEntry;
}

export function runMacro(
  macroId: MacroId,
  state: DailyState,
  now: Date = new Date(),
): MacroRunOutput {
  const time = getRealtimeClockStr(now);
  const makeLog = (
    macroName: string,
    status: MacroLogEntry['status'],
    message: string,
    affectedRows: number,
  ): MacroLogEntry => ({
    id: makeId('log'),
    time,
    macroName,
    status,
    message,
    affectedRows,
  });

  switch (macroId) {
    case 'recalc_all': {
      const next = state.transactions.map(recalcTransaction);
      const sum = computeSummary(next);
      return {
        transactions: next,
        flaggedIds: [],
        log: makeLog(
          'Hitung Ulang Semua Rumus',
          'success',
          `Sinkronisasi selesai. Grand Total: ${rp(sum.grandTotal)} (${sum.totalHours} jam, ${sum.totalCust} pelanggan).`,
          next.length,
        ),
      };
    }
    case 'audit_kas': {
      const ledger = computeCashLedger(state.cash, state.transactions, state.cashEntries || [], state.petugas);
      const status: MacroLogEntry['status'] =
        ledger.status === 'KLOP'
          ? 'success'
          : ledger.status === 'BELUM_DIHITUNG'
            ? 'info'
            : 'warning';
      const detail =
        ledger.status === 'BELUM_DIHITUNG'
          ? `Uang fisik laci belum dihitung. Saldo akhir sistem: ${rp(ledger.expectedClosing)}. Silakan isi fisik laci di Langkah 3.`
          : ledger.status === 'KLOP'
            ? `Kas Laci KLOP (${rp(ledger.actualPhysical)} = Seharusnya ${rp(ledger.expectedClosing)}).`
            : `Selisih kas terdeteksi: ${rp(ledger.diff)} (${ledger.status}). Seharusnya ${rp(ledger.expectedClosing)}, Fisik ${rp(ledger.actualPhysical)}.`;
      return {
        transactions: state.transactions,
        flaggedIds: [],
        log: makeLog('Audit Selisih Kas', status, detail, 1),
      };
    }
    case 'sort_omzet_desc': {
      const next = sortTransactions(state.transactions, 'subtotal', 'desc');
      return {
        transactions: next,
        flaggedIds: [],
        log: makeLog(
          'Urutkan Omzet Tertinggi',
          'success',
          next.length
            ? `Berhasil mengurutkan ${next.length} baris. Tertinggi: ${next[0].customer} (${rp(next[0].subtotal)}).`
            : 'Tidak ada baris transaksi untuk diurutkan.',
          next.length,
        ),
      };
    }
    case 'sort_name_asc': {
      const next = sortTransactions(state.transactions, 'customer', 'asc');
      return {
        transactions: next,
        flaggedIds: [],
        log: makeLog(
          'Urutkan Nama A–Z',
          'success',
          `Berhasil mengurutkan ${next.length} baris pelanggan secara alfabetis A–Z.`,
          next.length,
        ),
      };
    }
    case 'flag_unpaid': {
      const flagged = state.transactions.filter(
        (t) => getPaymentRemainingAmount(recalcTransaction(t)) > 0 || t.payment === 'Belum Dicatat',
      );
      const totalRemain = flagged.reduce(
        (s, t) => s + (getPaymentRemainingAmount(recalcTransaction(t)) || t.subtotal),
        0,
      );
      return {
        transactions: state.transactions,
        flaggedIds: flagged.map((t) => t.id),
        log: makeLog(
          'Cek Belum Lunas / Dicatat',
          flagged.length ? 'warning' : 'success',
          flagged.length
            ? `${flagged.length} transaksi belum lunas/dicatat (sisa ${rp(totalRemain)}): ${flagged.map((t) => t.customer).join(', ')}. Baris disorot kuning.`
            : 'Semua transaksi sudah lunas dan tercatat.',
          flagged.length,
        ),
      };
    }
    case 'auto_format_names': {
      let changed = 0;
      const next = state.transactions.map((t) => {
        const formatted = toTitleCase(t.customer);
        if (formatted !== t.customer) changed += 1;
        return { ...t, customer: formatted || t.customer };
      });
      return {
        transactions: next,
        flaggedIds: [],
        log: makeLog(
          'Rapikan Kapitalisasi Nama',
          'success',
          changed
            ? `${changed} nama pelanggan dirapikan ke format Title Case.`
            : 'Seluruh nama pelanggan sudah rapi.',
          changed,
        ),
      };
    }
    case 'clean_empty': {
      const before = state.transactions.length;
      const next = state.transactions.filter(
        (t) => t.gameTotal > 0 || t.fnbTotal > 0 || t.gameHours > 0 || t.fnbItems.length > 0,
      );
      const removed = before - next.length;
      return {
        transactions: next,
        flaggedIds: [],
        log: makeLog(
          'Hapus Baris Kosong',
          removed ? 'info' : 'success',
          removed
            ? `${removed} baris kosong berhasil dihapus dari lembar kerja.`
            : 'Tidak ditemukan baris kosong.',
          removed,
        ),
      };
    }
    case 'load_sample': {
      const sample = createSampleDataset();
      return {
        transactions: sample.transactions,
        attendance: sample.attendance,
        cash: sample.cash,
        petugas: sample.petugas,
        admin: sample.admin,
        flaggedIds: [],
        log: makeLog(
          'Isi Data Simulasi Harian',
          'success',
          `${sample.transactions.length} transaksi (termasuk split bill, nomor meja & catatan) dimuat untuk ${state.date}.`,
          sample.transactions.length,
        ),
      };
    }
  }
}

export function generateVbaModuleCode(reportDate: string, outletName = 'BIG MAHJONG'): string {
  return `Attribute VB_Name = "BigMahjongMacros"
' ====================================================================
' ${outletName} — Modul Macro VBA Otomatisasi Laporan Harian v4
' Tanggal Referensi: ${reportDate}
' Cara Pakai di Excel Desktop:
'   1. Buka file Excel laporan (.xlsx), tekan Alt + F11
'   2. Klik menu File -> Import File... -> pilih file .bas ini
'   3. Simpan sebagai Excel Macro-Enabled Workbook (.xlsm)
'   4. Jalankan macro lewat Alt + F8
' ====================================================================

Option Explicit

Public Sub RecalcAllTotals()
    Dim ws As Worksheet, lastRow As Long, i As Long
    Set ws = ThisWorkbook.Sheets("Detail_Transaksi")
    lastRow = ws.Cells(ws.Rows.Count, "C").End(xlUp).Row
    If lastRow < 2 Then Exit Sub
    For i = 2 To lastRow
        If ws.Cells(i, 1).Value <> "TOTAL" Then
            ws.Cells(i, 9).Formula = "=F" & i & "+H" & i
        End If
    Next i
    Application.CalculateFullRebuild
    MsgBox "Semua rumus subtotal berhasil dihitung ulang!", vbInformation, "${outletName}"
End Sub

Public Sub AuditCashDrawer()
    Dim ws As Worksheet
    Dim expectedVal As Double, actualVal As Double, diffVal As Double
    Set ws = ThisWorkbook.Sheets("Ringkasan_Harian")
    expectedVal = Val(ws.Range("B21").Value)
    actualVal = Val(ws.Range("B22").Value)
    diffVal = actualVal - expectedVal
    If diffVal = 0 Then
        MsgBox "KAS LACI KLOP! Fisik: Rp" & Format(actualVal, "#,##0"), vbInformation, "Audit Kas"
    Else
        MsgBox "SELISIH KAS: Rp" & Format(diffVal, "#,##0"), vbExclamation, "Audit Kas"
    End If
End Sub

Public Sub SortByRevenueDesc()
    Dim ws As Worksheet, lastRow As Long
    Set ws = ThisWorkbook.Sheets("Detail_Transaksi")
    lastRow = ws.Cells(ws.Rows.Count, "C").End(xlUp).Row - 1
    If lastRow <= 2 Then Exit Sub
    ws.Range("A1:K" & lastRow).Sort Key1:=ws.Range("I2"), Order1:=xlDescending, Header:=xlYes
End Sub

Public Sub HighlightUnpaidRows()
    Dim ws As Worksheet, lastRow As Long, i As Long, cnt As Long
    Set ws = ThisWorkbook.Sheets("Detail_Transaksi")
    lastRow = ws.Cells(ws.Rows.Count, "C").End(xlUp).Row
    For i = 2 To lastRow
        If InStr(1, ws.Cells(i, 10).Value, "Belum", vbTextCompare) > 0 Or _
           InStr(1, ws.Cells(i, 10).Value, "Sisa", vbTextCompare) > 0 Then
            ws.Range("A" & i & ":K" & i).Interior.Color = RGB(254, 243, 199)
            cnt = cnt + 1
        End If
    Next i
    MsgBox cnt & " baris belum lunas/dicatat disorot.", vbInformation, "Audit Pembayaran"
End Sub
`;
}

// ---------- WHATSAPP FORMATTER ----------

export function buildWaText(state: DailyState, outletName = 'BIG MAHJONG'): string {
  const sum = computeSummary(state.transactions);
  const ledger = computeCashLedger(state.cash, state.transactions, state.cashEntries || [], state.petugas);
  const lines: string[] = [];

  lines.push(`*LAPORAN OMZET & KAS HARIAN ${outletName.toUpperCase()}*`);
  lines.push(`Hari/Tanggal : ${formatIndoDate(state.date)}`);
  lines.push(`Petugas      : ${state.petugas || '-'}`);
  if (state.admin) lines.push(`Admin        : ${state.admin}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);

  if (!state.transactions.length) {
    lines.push(`Belum ada transaksi tercatat.`);
  } else {
    state.transactions.forEach((raw, idx) => {
      const t = recalcTransaction(raw);
      const tbl = t.tableNumber ? ` [Meja ${t.tableNumber}]` : '';
      lines.push(`\n*${idx + 1}. ${t.customer}${tbl}*`);
      if (t.gameTotal > 0 || t.gameHours > 0) {
        lines.push(`   • ${t.gameLabel} : ${numStr(t.gameTotal)}`);
      }
      if (t.fnbItems.length) {
        t.fnbItems.forEach((it) => {
          lines.push(`   • ${it.name} ${it.qty} pcs : ${numStr(it.total)}`);
        });
      }
      lines.push(`Subtotal : *Rp${numStr(t.subtotal)}*`);
      lines.push(`Pembayaran : ${formatPaymentSummary(t)}`);
      if (t.notes) lines.push(`Catatan : ${t.notes}`);
    });
  }

  lines.push(`\n━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*RINGKASAN HARIAN*`);
  lines.push(`• Total Pelanggan : ${sum.totalCust}`);
  lines.push(`• Total Bermain   : ${sum.totalHours} jam (${rp(sum.totalGame)})`);
  lines.push(`• Total F&B       : ${rp(sum.totalFnb)}`);
  Object.entries(sum.byPay).forEach(([k, v]) => {
    lines.push(`• ${k.padEnd(15, ' ')} : ${rp(v)}`);
  });
  lines.push(`\n*TOTAL KESELURUHAN (${state.date}) : ${rp(sum.grandTotal)}*`);

  lines.push(`\n━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*DATA LAPORAN UANG KAS (BUKU KAS)*`);
  lines.push(`• Saldo Awal      : ${rp(ledger.openingBalance)}`);
  lines.push(`• Total Uang Masuk: ${rp(ledger.totalDebit)}`);
  lines.push(`• Total Uang Keluar: ${rp(ledger.totalCredit)}`);
  if (ledger.totalOwnerDeposit > 0) {
    lines.push(`• Setoran Owner   : ${rp(ledger.totalOwnerDeposit)}`);
  }
  ledger.rows.filter((r) => !r.isAutoCash).forEach((r) => {
    const dir = r.debit > 0 ? `+${rp(r.debit)}` : `-${rp(r.credit)}`;
    lines.push(`  - [${r.time}] ${r.description} (${r.category}): ${dir}`);
  });
  lines.push(`• Saldo Akhir     : ${rp(ledger.expectedClosing)}`);
  if (ledger.physicalCounted) {
    lines.push(`• Uang Fisik Laci : ${rp(ledger.actualPhysical)}`);
    lines.push(`• Selisih Kas     : ${rp(ledger.diff)} (${formatCashStatusLabel(ledger.status)})`);
  } else {
    lines.push(`• Uang Fisik Laci : Belum dihitung`);
    lines.push(`• Status Kas      : BELUM DIHITUNG (isi fisik laci sebelum tutup)`);
  }
  if (state.cash.note) {
    lines.push(`Catatan Kas: ${state.cash.note}`);
  }
  lines.push(`\nDEMIKIAN LAPORAN HARIAN ${outletName.toUpperCase()}.\nTerima kasih.`);
  return lines.join('\n');
}
