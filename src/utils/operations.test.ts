import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWaText,
  computeCashLedger,
  computeCashReconciliation,
  computeFnbAnalytics,
  computeRecapPeriod,
  computeSummary,
  duplicateTransaction,
  filterTransactions,
  formatIndoDate,
  formatPaymentSummary,
  generateVbaModuleCode,
  getAllowedOperationalDates,
  getPaymentPaidAmount,
  getPaymentRemainingAmount,
  getRealtimeDateISO,
  isInLateClosingGracePeriod,
  matchGamePackageId,
  mergePetugasNames,
  moveRow,
  recalcTransaction,
  reorderRows,
  rp,
  runMacro,
  sortTransactions,
} from './operations';
import { parseHybridTxt, serializeDailyToHybridTxt } from './txtArchive';
import { DailyState, GamePackage, Transaction } from '../types';

const sampleTx = (overrides: Partial<Transaction> = {}): Transaction =>
  recalcTransaction({
    id: 'tx_1',
    tableNumber: 'M1',
    customer: 'kak marissa',
    gameLabel: 'Happy Hour 2 Jam',
    gameHours: 2,
    gameTotal: 80000,
    fnbItems: [{ id: 'l_1', name: 'Taro Net', qty: 2, price: 15000, total: 0 }],
    fnbTotal: 0,
    subtotal: 0,
    payment: 'Cash',
    ...overrides,
  });

const makeState = (txs: Transaction[], date = '2026-12-22'): DailyState => ({
  date,
  petugas: 'Winda',
  admin: 'Supervisor',
  geo: '',
  attendance: [],
  checks: { Buka: {}, Tutup: {} },
  transactions: txs,
  cash: { modal: 200000, expense: 10000, actual: 300000, note: '' },
  photos: [],
});

test('getRealtimeDateISO returns YYYY-MM-DD for exact local date', () => {
  const dt = new Date(2026, 11, 22, 14, 5, 9);
  assert.equal(getRealtimeDateISO(dt), '2026-12-22');
});

test('Late Closing Grace Rule allows yesterday only between 00:00 and 02:59', () => {
  const graceTime = new Date(2026, 11, 22, 1, 30, 0);
  assert.equal(isInLateClosingGracePeriod(graceTime), true);
  assert.deepEqual(getAllowedOperationalDates(graceTime).allowed, ['2026-12-21', '2026-12-22']);

  const daytime = new Date(2026, 11, 22, 14, 0, 0);
  assert.equal(isInLateClosingGracePeriod(daytime), false);
  assert.deepEqual(getAllowedOperationalDates(daytime).allowed, ['2026-12-22']);
});

test('rp and formatIndoDate format Indonesian currency and date', () => {
  assert.equal(rp(95000), 'Rp95.000');
  assert.equal(rp(-15000), '-Rp15.000');
  assert.equal(formatIndoDate('2026-12-22'), 'Selasa, 22 Desember 2026');
});

test('split bill and partial payments compute cash reconciliation and remaining balance accurately', () => {
  const splitTx = sampleTx({
    id: 'split1',
    gameTotal: 100000,
    fnbItems: [{ id: 'f1', name: 'Coca Cola', qty: 2, price: 10000, total: 20000 }],
    payments: [
      { id: 'p1', method: 'Cash', amount: 50000 },
      { id: 'p2', method: 'QRIS EDC BCA', amount: 40000 },
    ],
  }); // subtotal 120k, paid 90k, remaining 30k

  assert.equal(splitTx.subtotal, 120000);
  assert.equal(getPaymentPaidAmount(splitTx), 90000);
  assert.equal(getPaymentRemainingAmount(splitTx), 30000);
  assert.match(formatPaymentSummary(splitTx), /Cash Rp50\.000/);

  const sum = computeSummary([splitTx]);
  assert.equal(sum.byPay['Cash'], 50000);
  assert.equal(sum.byPay['QRIS EDC BCA'], 40000);
  assert.equal(sum.byPay['Belum Dicatat'], 30000);
  assert.equal(sum.partialCount, 1);

  const rekon = computeCashReconciliation(
    { modal: 200000, expense: 0, actual: 250000, note: '' },
    [splitTx],
  );
  assert.equal(rekon.cashIn, 50000);
  assert.equal(rekon.expected, 250000);
  assert.equal(rekon.status, 'KLOP');
});

test('computeRecapPeriod aggregates multiple days cleanly', () => {
  const d1 = makeState([sampleTx({ id: 'a', gameTotal: 80000 })], '2026-12-20'); // 110k
  const d2 = makeState([sampleTx({ id: 'b', gameTotal: 170000 })], '2026-12-21'); // 200k
  const recap = computeRecapPeriod([d1, d2], '2026-12-20', '2026-12-21');
  assert.equal(recap.dayCount, 2);
  assert.equal(recap.grandTotal, 310000);
  assert.equal(recap.avgDailyRevenue, 155000);
  assert.equal(recap.dailyRows.length, 2);
  assert.equal(recap.allTransactions.length, 2);
  assert.equal(recap.fnbItems[0].qty, 4);
});

test('computeFnbAnalytics aggregates quantities and revenue descending', () => {
  const t1 = sampleTx({
    fnbItems: [
      { id: '1', name: 'Le Minerale', qty: 5, price: 5000, total: 25000 },
      { id: '2', name: 'Bir Guinness Can', qty: 1, price: 35000, total: 35000 },
    ],
  });
  const t2 = sampleTx({
    id: 't2',
    fnbItems: [{ id: '3', name: 'Le Minerale', qty: 4, price: 5000, total: 20000 }],
  });
  const stats = computeFnbAnalytics([t1, t2]);
  assert.equal(stats[0].name, 'Le Minerale');
  assert.equal(stats[0].qty, 9);
  assert.equal(stats[0].revenue, 45000);
});

test('row reorder, move, duplicate, sort (table/subtotal), and filter work cleanly', () => {
  const a = sampleTx({ id: 'a', tableNumber: 'M2', customer: 'Budi', gameTotal: 50000 });
  const b = sampleTx({ id: 'b', tableNumber: 'M1', customer: 'Andi', gameTotal: 150000 });
  const c = sampleTx({ id: 'c', tableNumber: 'VIP 1', customer: 'Citra', gameTotal: 90000, payment: 'QRIS EDC BCA' });

  assert.deepEqual(reorderRows([a, b, c], 0, 2).map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(moveRow([a, b, c], 1, 'up').map((x) => x.id), ['b', 'a', 'c']);
  assert.equal(duplicateTransaction([a, b], 0).length, 3);
  assert.equal(sortTransactions([a, b, c], 'table', 'asc')[0].id, 'b');
  assert.equal(filterTransactions([a, b, c], 'vip', 'QRIS EDC BCA').length, 1);
});

test('macros handle split partial unpaid rows, normalize names, clean empty rows, and VBA script', () => {
  const partial = sampleTx({
    id: 'u',
    customer: '  dila  putri ',
    gameTotal: 80000,
    fnbItems: [],
    payments: [{ id: 'p1', method: 'Cash', amount: 30000 }],
  });
  const empty = sampleTx({ id: 'e', gameHours: 0, gameTotal: 0, fnbItems: [] });
  const state = makeState([partial, empty]);

  assert.equal(runMacro('auto_format_names', state).transactions[0].customer, 'Dila Putri');
  assert.deepEqual(runMacro('flag_unpaid', state).flaggedIds, ['u']);
  assert.equal(runMacro('clean_empty', state).transactions.length, 1);
  assert.match(generateVbaModuleCode('2026-12-22'), /Sub HighlightUnpaidRows\(\)/);
});

test('buildWaText includes table number, date, split summary, and totals', () => {
  const txt = buildWaText(makeState([sampleTx()]));
  assert.match(txt, /\[Meja M1\]/);
  assert.match(txt, /22 Desember 2026/);
  assert.match(txt, /Rp110\.000/);
  assert.match(txt, /BUKU KAS/);
});

test('mergePetugasNames appends new staff without overwriting existing names', () => {
  assert.equal(mergePetugasNames('', 'Winda'), 'Winda');
  assert.equal(mergePetugasNames('Winda', 'Tati'), 'Winda, Tati');
  assert.equal(mergePetugasNames('Winda, Tati', 'winda'), 'Winda, Tati');
  assert.equal(mergePetugasNames('Winda, Tati', 'Rina'), 'Winda, Tati, Rina');
});

test('matchGamePackageId preserves exact or prefix package selection on edit', () => {
  const pkgs: GamePackage[] = [
    { id: 'pkg_hh', name: 'Happy Hour Weekend 2 Jam', mode: 'flat', defaultHours: 2, defaultPrice: 80000 },
    { id: 'pkg_reg', name: 'Meja Regular', mode: 'hourly', defaultHours: 1, defaultPrice: 50000 },
    { id: 'pkg_vip', name: 'Meja VIP', mode: 'hourly', defaultHours: 1, defaultPrice: 75000 },
  ];
  assert.equal(matchGamePackageId('Happy Hour Weekend 2 Jam', pkgs), 'pkg_hh');
  assert.equal(matchGamePackageId('Meja Regular 3 Jam', pkgs), 'pkg_reg');
  assert.equal(matchGamePackageId('Meja VIP 2 Jam', pkgs), 'pkg_vip');
  assert.equal(matchGamePackageId('-', pkgs), '__none__');
  assert.equal(matchGamePackageId('Paket Khusus Event', pkgs), '__custom__');
});

test('computeCashLedger syncs cash sales, running balance, owner deposit, and reconciliation', () => {
  const tx = sampleTx({ id: 'c1', gameTotal: 80000, fnbItems: [{ id: 'f1', name: 'Taro', qty: 1, price: 20000, total: 20000 }], payment: 'Cash' });
  const ledger = computeCashLedger(
    { modal: 200000, expense: 0, actual: 225000, note: '' },
    [tx],
    [
      { id: 'm1', time: '15:00', description: 'Beli es batu', category: 'Belanja Operasional', debit: 0, credit: 25000, staff: 'Winda' },
      { id: 'm2', time: '22:00', description: 'Setor owner', category: 'Setoran ke Owner/Bank', debit: 0, credit: 50000, staff: 'Winda' },
    ],
    'Winda',
  );
  assert.equal(ledger.openingBalance, 200000);
  assert.equal(ledger.totalDebit, 100000);
  assert.equal(ledger.totalCredit, 75000);
  assert.equal(ledger.totalOwnerDeposit, 50000);
  assert.equal(ledger.expectedClosing, 225000);
  assert.equal(ledger.status, 'KLOP');
  assert.equal(ledger.rows[0].isAutoCash, true);
  assert.equal(ledger.rows[0].runningBalance, 300000);
  assert.equal(ledger.rows[1].runningBalance, 275000);
  assert.equal(ledger.rows[2].runningBalance, 225000);
});

test('computeRecapPeriod aggregates cash ledger rollups across days', () => {
  const d1 = makeState([sampleTx({ id: 'a', gameTotal: 100000, fnbItems: [] })], '2026-12-20');
  d1.cash = { modal: 200000, expense: 0, actual: 250000, note: '' };
  d1.cashEntries = [
    { id: 'e1', time: '22:00', description: 'Setor', category: 'Setoran ke Owner/Bank', debit: 0, credit: 50000, staff: 'Winda' },
  ];
  const d2 = makeState([sampleTx({ id: 'b', gameTotal: 150000, fnbItems: [] })], '2026-12-21');
  d2.cash = { modal: 250000, expense: 0, actual: 400000, note: '' };

  const recap = computeRecapPeriod([d1, d2], '2026-12-20', '2026-12-21');
  assert.equal(recap.openingBalancePeriod, 200000);
  assert.equal(recap.totalCashDebit, 250000);
  assert.equal(recap.totalCashCredit, 50000);
  assert.equal(recap.totalOwnerDeposit, 50000);
  assert.equal(recap.closingBalancePeriod, 400000);
  assert.equal(recap.allCashEntries.length, 3);
});

test('hybrid .txt archive serializes cleanly without base64 photos and parses back accurately', () => {
  const state = makeState([sampleTx()], '2026-12-22');
  state.cashEntries = [
    { id: 'ce1', time: '18:00', description: 'Beli galon', category: 'Belanja Operasional', debit: 0, credit: 20000, staff: 'Winda' },
  ];
  state.photos = [{ id: 'p1', data: 'data:image/jpeg;base64,AAAAVERYHEAVY', time: '12:00', cat: 'Absen' }];

  const txt = serializeDailyToHybridTxt(state, 'BIG MAHJONG');
  assert.doesNotMatch(txt, /AAAAVERYHEAVY/);
  assert.match(txt, /DATA LAPORAN UANG KAS/);

  const parsed = parseHybridTxt(txt);
  assert.ok(parsed);
  assert.equal(parsed.date, '2026-12-22');
  assert.equal(parsed.photos.length, 0);
  assert.equal(parsed.cashEntries?.length, 1);
  assert.equal(parsed.transactions.length, 1);
  assert.equal(parsed.transactions[0].subtotal, 110000);
});
