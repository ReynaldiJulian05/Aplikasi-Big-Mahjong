import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
import {
  parseHybridTxt,
  parseHybridTxtAll,
  serializeDailyToHybridTxt,
  serializeMultiDaysToHybridTxt,
} from './txtArchive';
import { computeStorageBreakdownBytes } from './storage';
import {
  applyBackupImportToDaily,
  applyBackupImportToSettings,
  buildFilteredBackupPayload,
  createAllBackupCategories,
  parseAndInspectJsonBackup,
} from './jsonBackup';
import {
  applySelectiveResetToDaily,
  applySelectiveResetToSettings,
  countSelectedResetSections,
  EMPTY_RESET_OPTIONS,
} from './selectiveReset';
import { createDefaultSettings } from '../constants';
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

test('multi-day hybrid .txt bundles multiple dates and parses all back cleanly', () => {
  const d1 = makeState([sampleTx({ id: 't1', gameTotal: 80000 })], '2026-12-20');
  const d2 = makeState([sampleTx({ id: 't2', gameTotal: 120000 })], '2026-12-21');
  const d3 = makeState([sampleTx({ id: 't3', gameTotal: 150000 })], '2026-12-22');
  const bundle = serializeMultiDaysToHybridTxt([d1, d2, d3], 'BIG MAHJONG', '2026-12-20 s/d 2026-12-22');
  assert.match(bundle, /BUNDEL ARSIP MULTI-HARI/);

  const parsedAll = parseHybridTxtAll(bundle);
  assert.equal(parsedAll.length, 3);
  assert.deepEqual(parsedAll.map((s) => s.date), ['2026-12-22', '2026-12-21', '2026-12-20']);
  assert.equal(parsedAll[0].transactions[0].gameTotal, 150000);
});

test('selective reset clears only chosen sections while keeping untouched data intact', () => {
  const state = makeState([sampleTx({ id: 'tx1' })], '2026-12-22');
  state.petugas = 'Winda, Tati';
  state.admin = 'Owner';
  state.geo = '-6.2, 106.8';
  state.attendance = [
    { id: 'a1', name: 'Winda', role: 'Kasir', shift: 'Pagi', status: 'Hadir', checkIn: '10:00', checkOut: '' },
  ];
  state.checks = { Buka: { 'Item Pagi': true }, Tutup: { 'Item Tutup': true } };
  state.cash = { modal: 350000, expense: 25000, actual: 425000, note: 'Catatan', openingBalanceNote: 'Sisa kemarin' };
  state.cashEntries = [
    { id: 'c1', time: '14:00', description: 'Es batu', category: 'Belanja Operasional', debit: 0, credit: 25000, staff: 'Winda' },
  ];
  state.photos = [{ id: 'ph1', data: 'data:image/png;base64,abc', time: '10:05', cat: 'Absen' }];

  const opts = {
    ...EMPTY_RESET_OPTIONS,
    transactions: true,
    cashMutations: true,
  };
  assert.equal(countSelectedResetSections(opts), 2);

  const nextDaily = applySelectiveResetToDaily(state, opts);
  assert.equal(nextDaily.transactions.length, 0);
  assert.equal(nextDaily.cashEntries?.length, 0);
  assert.equal(nextDaily.cash.actual, 0);
  assert.equal(nextDaily.cash.physicalCounted, false);
  assert.equal(nextDaily.cash.expense, 0);
  // Untouched fields MUST stay intact
  assert.equal(nextDaily.cash.modal, 350000);
  assert.equal(nextDaily.cash.openingBalanceNote, 'Sisa kemarin');
  assert.equal(nextDaily.petugas, 'Winda, Tati');
  assert.equal(nextDaily.attendance.length, 1);
  assert.equal(nextDaily.checks.Buka['Item Pagi'], true);
  assert.equal(nextDaily.photos.length, 1);

  const settings = {
    ...createDefaultSettings(),
    ownerPinHash: 'hashed_pin_123',
  };
  settings.branding.outletName = 'OUTLET CUSTOM';
  const nextSettings = applySelectiveResetToSettings(settings, opts);
  assert.equal(nextSettings.branding.outletName, 'OUTLET CUSTOM');
  assert.equal(nextSettings.ownerPinHash, 'hashed_pin_123');
});

test('uncounted drawer (legacy actual=0 / physicalCounted=false) reports BELUM_DIHITUNG instead of fake minus KURANG', () => {
  const qrisTx = sampleTx({
    id: 'q1',
    gameTotal: 275000,
    fnbItems: [{ id: 'f1', name: 'Le Minerale', qty: 9, price: 5000, total: 45000 }],
    payment: 'QRIS EDC BCA',
  });
  const uncountedState = makeState([qrisTx], '2026-12-22');
  uncountedState.cash = { modal: 92000, expense: 0, actual: 0, note: '' };

  const ledger = computeCashLedger(uncountedState.cash, uncountedState.transactions, [], 'winda tati');
  assert.equal(ledger.expectedClosing, 92000);
  assert.equal(ledger.physicalCounted, false);
  assert.equal(ledger.diff, 0);
  assert.equal(ledger.status, 'BELUM_DIHITUNG');

  // WA summary should NOT claim -Rp92.000 (KURANG)
  const wa = buildWaText(uncountedState);
  assert.match(wa, /BELUM DIHITUNG/);
  assert.doesNotMatch(wa, /KURANG/);

  // Explicit count of Rp0 (drawer genuinely empty) MUST report KURANG -Rp92.000
  const explicitZero = computeCashLedger(
    { modal: 92000, expense: 0, actual: 0, physicalCounted: true, note: 'Laci kosong' },
    [qrisTx],
  );
  assert.equal(explicitZero.physicalCounted, true);
  assert.equal(explicitZero.diff, -92000);
  assert.equal(explicitZero.status, 'KURANG');

  // Explicit match of Rp92.000 MUST report KLOP
  const matched = computeCashLedger(
    { modal: 92000, expense: 0, actual: 92000, physicalCounted: true, note: '' },
    [qrisTx],
  );
  assert.equal(matched.status, 'KLOP');
  assert.equal(matched.diff, 0);

  // macro audit_kas respects BELUM_DIHITUNG and does not flag warning minus
  const auditOut = runMacro('audit_kas', uncountedState);
  assert.equal(auditOut.log.status, 'info');
  assert.match(auditOut.log.message, /belum dihitung/i);
});

test('computeRecapPeriod excludes uncounted days from totalCashVariance while preserving counted days', () => {
  const uncountedDay = makeState([sampleTx({ id: 'q1', payment: 'QRIS EDC BCA' })], '2026-12-22');
  uncountedDay.cash = { modal: 92000, expense: 0, actual: 0, note: '' };

  const countedDay = makeState([sampleTx({ id: 'c1', gameTotal: 100000, fnbItems: [] })], '2026-12-23');
  countedDay.cash = { modal: 92000, expense: 0, actual: 187000, physicalCounted: true, note: 'Kurang 5k' };

  const recap = computeRecapPeriod([uncountedDay, countedDay], '2026-12-22', '2026-12-23');
  assert.equal(recap.dayCount, 2);
  assert.equal(recap.countedCashDays, 1);
  // Only -5000 counted variance, NOT -97000!
  assert.equal(recap.totalCashVariance, -5000);
  assert.equal(recap.dailyRows[0].cashCounted, false);
  assert.equal(recap.dailyRows[0].cashStatus, 'BELUM_DIHITUNG');
  assert.equal(recap.dailyRows[1].cashCounted, true);
  assert.equal(recap.dailyRows[1].cashDiff, -5000);
});

test('computeStorageBreakdownBytes accurately splits reports, photos, and browser cache overhead', () => {
  const full = computeStorageBreakdownBytes(120_000, 9_500_000, 10_485_760);
  assert.equal(full.reportBytes, 120_000);
  assert.equal(full.photoBytes, 9_500_000);
  assert.equal(full.browserOtherBytes, 10_485_760 - 9_620_000);
  assert.equal(full.usedBytes, 10_485_760);

  // After clearing everything to zero
  const empty = computeStorageBreakdownBytes(0, 0, 0);
  assert.equal(empty.usedBytes, 0);
  assert.equal(empty.browserOtherBytes, 0);

  // Estimate smaller than direct bytes clamps overhead to 0 without losing direct total
  const clamped = computeStorageBreakdownBytes(5000, 15000, 2000);
  assert.equal(clamped.browserOtherBytes, 0);
  assert.equal(clamped.usedBytes, 20000);
});

test('parseAndInspectJsonBackup reads the attached BIG-MAHJONG backup JSON accurately', () => {
  const backupPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/BIG-MAHJONG-Backup-2026-12-23_37763f29.json',
  );
  const raw = fs.readFileSync(backupPath, 'utf-8');
  const summary = parseAndInspectJsonBackup(raw);
  assert.equal(summary.outlet, 'BIG MAHJONG');
  assert.equal(summary.stateDate, '2026-12-23');
  assert.equal(summary.counts.gamePackages, 3);
  assert.equal(summary.counts.fnbMenu, 8);
  assert.equal(summary.counts.tasksBuka, 5);
  assert.equal(summary.counts.tasksTutup, 5);
  assert.equal(summary.available.gamePackages, true);
  assert.equal(summary.available.fnbMenu, true);
  assert.equal(summary.available.customChecklists, true);
  assert.equal(summary.available.brandingAndPrefs, true);
  assert.equal(summary.available.photos, false);
});

test('buildFilteredBackupPayload and selective restore honor categories, date filters, and merge/replace', () => {
  const today = makeState([sampleTx({ id: 't1', gameTotal: 50000, fnbItems: [] })], '2026-12-23');
  today.photos = [{ id: 'p1', cat: 'Tutup Toko', time: '22:00', data: 'data:image/jpeg;base64,abc' }];
  const past = makeState([sampleTx({ id: 'p_tx', gameTotal: 75000, fnbItems: [] })], '2026-12-22');
  const settings = createDefaultSettings();
  settings.branding.outletName = 'TEST OUTLET';

  // Export without photos & all dates
  const catsNoPhoto = { ...createAllBackupCategories(true), photos: false };
  const payload = buildFilteredBackupPayload(
    today,
    settings,
    { '2026-12-22': past, '2026-12-23': today },
    catsNoPhoto,
    'all',
  );
  assert.equal(payload.state?.photos, undefined);
  assert.equal(payload.archiveDays?.['2026-12-22']?.photos, undefined);
  assert.equal(payload.archiveDays?.['2026-12-22']?.transactions?.length, 1);
  assert.equal(payload.settings?.gamePackages?.length, settings.gamePackages.length);

  // Restore into a fresh empty day (merge keeps existing tx without duplicating)
  const fresh = makeState([sampleTx({ id: 't1', gameTotal: 50000, fnbItems: [] })], '2026-12-23');
  const incoming = {
    ...today,
    transactions: [
      sampleTx({ id: 't1', gameTotal: 50000, fnbItems: [] }),
      sampleTx({ id: 't2', gameTotal: 90000, fnbItems: [] }),
    ],
  };
  const merged = applyBackupImportToDaily(fresh, incoming, catsNoPhoto, 'merge');
  assert.equal(merged.transactions.length, 2);

  // Restore settings with ONLY brandingAndPrefs checked leaves menu untouched
  const altSettings = createDefaultSettings();
  altSettings.fnbMenu = [];
  altSettings.branding.outletName = 'ORIGINAL';
  const nextSettings = applyBackupImportToSettings(
    altSettings,
    settings,
    { ...createAllBackupCategories(false), brandingAndPrefs: true },
  );
  assert.equal(nextSettings.branding.outletName, 'TEST OUTLET');
  assert.equal(nextSettings.fnbMenu.length, 0);
});


