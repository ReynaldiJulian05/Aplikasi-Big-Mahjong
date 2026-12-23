import { DailyState } from '../types';
import {
  computeCashLedger,
  computeSummary,
  formatCashStatusLabel,
  formatIndoDate,
  formatPaymentSummary,
  recalcTransaction,
  rp,
} from './operations';

export const TXT_JSON_START = '---BIGMAHJONG_JSON_START---';
export const TXT_JSON_END = '---BIGMAHJONG_JSON_END---';

export function buildHybridTxtFilename(dateIso: string, outletName = 'BIG MAHJONG'): string {
  const slug =
    outletName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 20) || 'BIG-MAHJONG';
  return `${slug}-DATA-${dateIso}.txt`;
}

/**
 * Generates a lightweight (~2-5 KB) hybrid .txt archive:
 *  - Top: human-readable daily operational summary (Notepad / WhatsApp friendly)
 *  - Bottom: structured JSON block WITHOUT Base64 photos for instant multi-period recap merging
 */
export function serializeDailyToHybridTxt(
  state: DailyState,
  outletName = 'BIG MAHJONG',
): string {
  const sum = computeSummary(state.transactions);
  const ledger = computeCashLedger(state.cash, state.transactions, state.cashEntries || [], state.petugas);

  const lines: string[] = [];
  lines.push(`========================================================`);
  lines.push(`  ${outletName.toUpperCase()} — ARSIP DATA HARIAN (.TXT)`);
  lines.push(`========================================================`);
  lines.push(`Tanggal Operasional : ${formatIndoDate(state.date)} (${state.date})`);
  lines.push(`Petugas             : ${state.petugas || '-'}`);
  lines.push(`Admin / Supervisor  : ${state.admin || '-'}`);
  lines.push(`Koordinat GPS       : ${state.geo || '-'}`);
  lines.push(`Diperbarui          : ${new Date().toISOString()}`);
  lines.push('');
  lines.push(`[1] RINGKASAN OMZET`);
  lines.push(`  Pelanggan         : ${sum.totalCust} tamu`);
  lines.push(`  Total Jam Main    : ${sum.totalHours} jam`);
  lines.push(`  Omzet Permainan   : ${rp(sum.totalGame)}`);
  lines.push(`  Omzet F&B         : ${rp(sum.totalFnb)}`);
  lines.push(`  GRAND TOTAL       : ${rp(sum.grandTotal)}`);
  Object.entries(sum.byPay).forEach(([method, amount]) => {
    lines.push(`  - ${method.padEnd(16, ' ')}: ${rp(amount)}`);
  });
  lines.push('');
  lines.push(`[2] DATA LAPORAN UANG KAS (BUKU KAS)`);
  lines.push(`  Saldo Awal        : ${rp(ledger.openingBalance)}`);
  lines.push(`  Total Uang Masuk  : ${rp(ledger.totalDebit)}`);
  lines.push(`  Total Uang Keluar : ${rp(ledger.totalCredit)}`);
  lines.push(`  Setoran Owner/Bank: ${rp(ledger.totalOwnerDeposit)}`);
  lines.push(`  Saldo Akhir Sistem: ${rp(ledger.expectedClosing)}`);
  if (ledger.physicalCounted) {
    lines.push(`  Uang Fisik Laci   : ${rp(ledger.actualPhysical)}`);
    lines.push(`  Selisih Kas       : ${rp(ledger.diff)} (${formatCashStatusLabel(ledger.status)})`);
  } else {
    lines.push(`  Uang Fisik Laci   : Belum dihitung`);
    lines.push(`  Selisih Kas       : - (BELUM DIHITUNG)`);
  }
  ledger.rows.forEach((row, i) => {
    lines.push(
      `  ${i + 1}. [${row.time}] ${row.description} | ${row.category} | +${rp(row.debit)} | -${rp(row.credit)} | Saldo ${rp(row.runningBalance)}`,
    );
  });
  lines.push('');
  lines.push(`[3] TRANSAKSI PELANGGAN (${state.transactions.length})`);
  state.transactions.forEach((raw, i) => {
    const t = recalcTransaction(raw);
    const fnbStr = t.fnbItems.map((it) => `${it.name} x${it.qty}`).join(', ') || '-';
    lines.push(
      `  ${i + 1}. ${t.customer} [Meja ${t.tableNumber || '-'}] | ${t.gameLabel} (${t.gameHours}j) | F&B: ${fnbStr} | Subtotal ${rp(t.subtotal)} | ${formatPaymentSummary(t)}${t.notes ? ` | Catatan: ${t.notes}` : ''}`,
    );
  });
  lines.push('');
  lines.push(`[4] ABSENSI KARYAWAN (${state.attendance.length})`);
  state.attendance.forEach((a, i) => {
    lines.push(`  ${i + 1}. ${a.name} (${a.role}) | ${a.shift} | ${a.checkIn}-${a.checkOut} | ${a.status}`);
  });
  lines.push('');
  lines.push(TXT_JSON_START);

  // Strip heavy Base64 photos so archive stays ~2-5 KB
  const lightweightPayload: DailyState = {
    ...state,
    photos: [],
  };
  lines.push(JSON.stringify(lightweightPayload));
  lines.push(TXT_JSON_END);
  return lines.join('\n');
}

export function buildMultiHybridTxtFilename(
  startDate: string,
  endDate: string,
  outletName = 'BIG MAHJONG',
): string {
  const slug =
    outletName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 20) || 'BIG-MAHJONG';
  if (startDate === endDate) return `${slug}-DATA-${startDate}.txt`;
  return `${slug}-ARSIP-${startDate}_sd_${endDate}.txt`;
}

/**
 * Generates a single combined hybrid .txt containing multiple daily reports.
 * Re-importing via parseHybridTxtAll() merges every embedded day back instantly.
 */
export function serializeMultiDaysToHybridTxt(
  states: DailyState[],
  outletName = 'BIG MAHJONG',
  rangeLabel?: string,
): string {
  const sorted = [...states].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 1) {
    return serializeDailyToHybridTxt(sorted[0], outletName);
  }
  const header: string[] = [
    `========================================================`,
    `  ${outletName.toUpperCase()} — BUNDEL ARSIP MULTI-HARI (.TXT)`,
    `========================================================`,
    `Jumlah Hari         : ${sorted.length} laporan harian`,
    `Rentang Tanggal     : ${rangeLabel || (sorted.length ? `${sorted[0].date} s/d ${sorted[sorted.length - 1].date}` : '-')}`,
    `Diekspor Pada       : ${new Date().toISOString()}`,
    `Catatan             : File ini dapat langsung di-import/digabungkan kembali`,
    `                      melalui menu Arsip -> Import / Gabungkan .txt.`,
    '',
  ];
  const body = sorted.map((st) => serializeDailyToHybridTxt(st, outletName)).join('\n\n\n');
  return `${header.join('\n')}\n${body}\n`;
}

function normalizeParsedDaily(parsed: Record<string, unknown>): DailyState | null {
  if (!parsed || !/^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || ''))) {
    return null;
  }
  const transactions = Array.isArray(parsed.transactions)
    ? parsed.transactions.map((t: Record<string, unknown>) => recalcTransaction(t as never))
    : [];
  const checksRaw = (parsed.checks || {}) as Record<string, Record<string, boolean>>;
  const cashRaw = (parsed.cash || {}) as Record<string, unknown>;
  return {
    date: String(parsed.date),
    createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    petugas: String(parsed.petugas || ''),
    admin: String(parsed.admin || ''),
    geo: String(parsed.geo || ''),
    attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
    checks: {
      Buka: checksRaw.Buka || {},
      Tutup: checksRaw.Tutup || {},
    },
    transactions,
    cash: {
      modal: Number(cashRaw.modal) || 0,
      expense: Number(cashRaw.expense) || 0,
      actual: Number(cashRaw.actual) || 0,
      note: String(cashRaw.note || ''),
      ...(typeof cashRaw.openingBalanceNote === 'string'
        ? { openingBalanceNote: cashRaw.openingBalanceNote }
        : {}),
    },
    cashEntries: Array.isArray(parsed.cashEntries) ? parsed.cashEntries : [],
    photos: [],
    auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
  };
}

/**
 * Extracts all embedded daily JSON blocks from either a single-day or multi-day hybrid .txt.
 */
export function parseHybridTxtAll(content: string): DailyState[] {
  if (!content) return [];
  const byDate = new Map<string, DailyState>();
  let cursor = 0;

  while (cursor < content.length) {
    const startIdx = content.indexOf(TXT_JSON_START, cursor);
    if (startIdx < 0) break;
    const endIdx = content.indexOf(TXT_JSON_END, startIdx + TXT_JSON_START.length);
    if (endIdx < 0) break;
    const jsonStr = content.slice(startIdx + TXT_JSON_START.length, endIdx).trim();
    cursor = endIdx + TXT_JSON_END.length;
    try {
      const parsed = JSON.parse(jsonStr);
      const normalized = normalizeParsedDaily(parsed);
      if (normalized) {
        byDate.set(normalized.date, normalized);
      }
    } catch {
      // Skip malformed block and continue scanning remaining days
    }
  }

  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function parseHybridTxt(content: string): DailyState | null {
  const all = parseHybridTxtAll(content);
  return all.length > 0 ? all[0] : null;
}

/**
 * Saves the .txt file via File System Access API on supporting desktop browsers,
 * with automatic Blob download fallback on mobile / unsupported browsers.
 */
export async function saveHybridTxtFile(
  state: DailyState,
  outletName = 'BIG MAHJONG',
  preferPicker = false,
): Promise<{ filename: string; method: 'picker' | 'download' }> {
  const txt = serializeDailyToHybridTxt(state, outletName);
  const filename = buildHybridTxtFilename(state.date, outletName);
  return writeTxtBlob(txt, filename, preferPicker);
}

export async function saveMultiHybridTxtFile(
  states: DailyState[],
  startDate: string,
  endDate: string,
  outletName = 'BIG MAHJONG',
  preferPicker = false,
): Promise<{ filename: string; method: 'picker' | 'download'; dayCount: number }> {
  const sorted = [...states].sort((a, b) => a.date.localeCompare(b.date));
  const txt = serializeMultiDaysToHybridTxt(
    sorted,
    outletName,
    startDate === endDate ? startDate : `${startDate} s/d ${endDate}`,
  );
  const filename = buildMultiHybridTxtFilename(startDate, endDate, outletName);
  const res = await writeTxtBlob(txt, filename, preferPicker);
  return { ...res, dayCount: sorted.length };
}

async function writeTxtBlob(
  txt: string,
  filename: string,
  preferPicker = false,
): Promise<{ filename: string; method: 'picker' | 'download' }> {
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });

  const w = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<{
      createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>;
    }>;
  };

  if (preferPicker && typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'BIG MAHJONG Archive (.txt)', accept: { 'text/plain': ['.txt'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { filename, method: 'picker' };
    } catch {
      // User cancelled or picker blocked inside iframe -> fall back to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { filename, method: 'download' };
}
