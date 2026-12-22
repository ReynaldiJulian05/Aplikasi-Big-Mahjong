import { DailyState } from '../types';
import {
  computeCashLedger,
  computeSummary,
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
  lines.push(`  Uang Fisik Laci   : ${rp(ledger.actualPhysical)}`);
  lines.push(`  Selisih Kas       : ${rp(ledger.diff)} (${ledger.status})`);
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

export function parseHybridTxt(content: string): DailyState | null {
  if (!content) return null;
  const startIdx = content.indexOf(TXT_JSON_START);
  const endIdx = content.indexOf(TXT_JSON_END);
  if (startIdx < 0 || endIdx <= startIdx) return null;
  const jsonStr = content.slice(startIdx + TXT_JSON_START.length, endIdx).trim();
  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || !/^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || ''))) {
      return null;
    }
    const transactions = Array.isArray(parsed.transactions)
      ? parsed.transactions.map((t: Record<string, unknown>) => recalcTransaction(t as never))
      : [];
    return {
      date: String(parsed.date),
      createdAt: parsed.createdAt || new Date().toISOString(),
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      petugas: String(parsed.petugas || ''),
      admin: String(parsed.admin || ''),
      geo: String(parsed.geo || ''),
      attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
      checks: {
        Buka: parsed.checks?.Buka || {},
        Tutup: parsed.checks?.Tutup || {},
      },
      transactions,
      cash: {
        modal: Number(parsed.cash?.modal) || 0,
        expense: Number(parsed.cash?.expense) || 0,
        actual: Number(parsed.cash?.actual) || 0,
        note: String(parsed.cash?.note || ''),
        openingBalanceNote: parsed.cash?.openingBalanceNote,
      },
      cashEntries: Array.isArray(parsed.cashEntries) ? parsed.cashEntries : [],
      photos: [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
    };
  } catch {
    return null;
  }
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
