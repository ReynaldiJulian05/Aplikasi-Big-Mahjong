import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AppSettings,
  DailyState,
  OutletBranding,
  PrintConfig,
  RecapPeriodSummary,
} from '../types';
import {
  cleanAscii,
  computeCashLedger,
  computeSummary,
  formatCashStatusLabel,
  formatIndoDate,
  formatPaymentSummary,
  generateVbaModuleCode,
  recalcTransaction,
  rp,
} from './operations';

export const MORNING_PROOF_PREFIX = 'BIG-MAHJONG-MORNING-PROOF:';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#7F1D1D').replace('#', '');
  if (clean.length !== 6) return [127, 29, 29];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 127,
    Number.isFinite(g) ? g : 29,
    Number.isFinite(b) ? b : 29,
  ];
}

function hexToArgb(hex: string): string {
  const clean = (hex || '#7F1D1D').replace('#', '').toUpperCase();
  return clean.length === 6 ? `FF${clean}` : 'FF7F1D1D';
}

function safeSlug(name: string): string {
  return (
    (name || 'OUTLET')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24) || 'OUTLET'
  );
}

function getMarginMm(preset: PrintConfig['margins']): number {
  switch (preset) {
    case 'narrow':
      return 8;
    case 'wide':
      return 18;
    default:
      return 12;
  }
}

function getPaperMm(paper: PrintConfig['paperSize']): [number, number] | string {
  switch (paper) {
    case 'letter':
      return 'letter';
    case 'legal':
      return 'legal';
    case 'f4':
      return [215, 330]; // Indonesian Folio / F4
    default:
      return 'a4';
  }
}

function getExcelMargins(preset: PrintConfig['margins']) {
  const m = preset === 'narrow' ? 0.35 : preset === 'wide' ? 0.85 : 0.55;
  return { left: m, right: m, top: m + 0.15, bottom: m + 0.15, header: 0.25, footer: 0.25 };
}

function getExcelPaperSize(paper: PrintConfig['paperSize']): number {
  switch (paper) {
    case 'letter':
      return 1;
    case 'legal':
      return 5;
    case 'f4':
      return 14;
    default:
      return 9;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function drawPdfHeader(
  doc: jsPDF,
  branding: OutletBranding,
  titleRight: string,
  subtitleRight: string,
  subtitleLeft: string,
  margin: number,
  pageW: number,
): number {
  const primaryRgb = hexToRgb(branding.primaryHex);
  doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.rect(0, 0, pageW, 25, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 25, pageW, 1.4, 'F');

  let textX = margin;
  if (branding.logoDataUrl) {
    try {
      const format = branding.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(branding.logoDataUrl, format, margin, 4.5, 16, 16, undefined, 'FAST');
      textX = margin + 20;
    } catch {
      // Fallback to text-only header
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(cleanAscii(branding.outletName || 'BIG MAHJONG').toUpperCase(), textX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(253, 230, 138);
  doc.text(cleanAscii(subtitleLeft), textX, 18.5);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(cleanAscii(titleRight), pageW - margin, 11.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(cleanAscii(subtitleRight), pageW - margin, 18.5, { align: 'right' });

  return 32;
}

/**
 * Stamps clean, non-overlapping footers with an opaque light strip so previous text
 * or table edges never collide with "Halaman X / Y".
 */
function applyCleanJsPdfFooters(doc: jsPDF, leftText: string, margin: number) {
  const pageCount = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFillColor(255, 255, 255);
    doc.rect(0, pageH - 9, pageW, 9, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 8.5, pageW - margin, pageH - 8.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(cleanAscii(leftText), margin, pageH - 4);
    doc.text(`Halaman ${p} / ${pageCount}`, pageW - margin, pageH - 4, { align: 'right' });
  }
}

export function generatePdfBlob(
  state: DailyState,
  settings: AppSettings,
  printConfig: PrintConfig,
): { blob: Blob; filename: string } {
  const branding = settings.branding;
  const primaryRgb = hexToRgb(branding.primaryHex);
  const doc = new jsPDF({
    unit: 'mm',
    format: getPaperMm(printConfig.paperSize),
    orientation: printConfig.orientation,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = getMarginMm(printConfig.margins);
  const usableW = pageW - margin * 2;
  const bottomSafe = 12; // reserve clear space above footer strip
  const sum = computeSummary(state.transactions);
  const ledger = computeCashLedger(state.cash, state.transactions, state.cashEntries || [], state.petugas);

  let y = margin;
  if (printConfig.showHeader) {
    y = drawPdfHeader(
      doc,
      branding,
      formatIndoDate(state.date),
      `Petugas: ${state.petugas || '-'}  |  Admin: ${state.admin || '-'}`,
      'LAPORAN OPERASIONAL, BUKU KAS & PENUTUPAN OMZET HARIAN',
      margin,
      pageW,
    );
  } else {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`${cleanAscii(branding.outletName)} — ${cleanAscii(formatIndoDate(state.date))}`, margin, y + 4);
    y += 10;
  }

  if (state.geo) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(7.6);
    doc.text(`Koordinat GPS Absensi: ${cleanAscii(state.geo)}`, margin, y);
    y += 4.5;
  }

  const getLastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;

  // Dynamic sequential section numbering so hiding sections never skips numbers
  let secNo = 1;
  const ensureHeadingSpace = (minSpaceMm = 48) => {
    if (y > pageH - minSpaceMm) {
      doc.addPage();
      y = margin;
    }
  };
  const drawSectionHeading = (label: string) => {
    ensureHeadingSpace(48);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.setFontSize(9.5);
    doc.text(`${secNo++}. ${cleanAscii(label)}`, margin, y);
  };

  if (printConfig.showSummary) {
    drawSectionHeading('RINGKASAN OMZET HARIAN');

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'grid',
      headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 8.2, halign: 'center' },
      bodyStyles: { fontSize: 8.6, halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
      head: [['Pelanggan', 'Total Jam Main', 'Omzet Permainan', 'Omzet F&B', 'Rata-rata / Tamu', 'GRAND TOTAL']],
      body: [[
        String(sum.totalCust),
        `${sum.totalHours} jam`,
        rp(sum.totalGame),
        rp(sum.totalFnb),
        rp(sum.avgPerCust),
        rp(sum.grandTotal),
      ]],
    });

    y = getLastY() + 3.5;
    const paySummary =
      Object.entries(sum.byPay)
        .map(([k, v]) => `${k}: ${rp(v)}`)
        .join('   |   ') || 'Belum ada transaksi';
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(7.8);
    doc.text(`Rekap Metode Bayar: ${cleanAscii(paySummary)}`, margin, y);
    y += 6.5;
  }

  if (printConfig.showTransactions) {
    drawSectionHeading('DETAIL TRANSAKSI PELANGGAN (LEMBAR KERJA)');

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4 },
      bodyStyles: { fontSize: 7.1, textColor: [30, 41, 59] },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.3 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 7 },
        1: { halign: 'center', cellWidth: 11 },
        4: { halign: 'right', cellWidth: 10 },
        5: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
      head: [['#', 'Meja', 'Pelanggan', 'Paket', 'Jam', 'Main', 'Rincian F&B', 'F&B', 'Subtotal', 'Pembayaran', 'Catatan']],
      body: state.transactions.length
        ? state.transactions.map((raw, idx) => {
            const t = recalcTransaction(raw);
            return [
              idx + 1,
              cleanAscii(t.tableNumber || '-'),
              cleanAscii(t.customer),
              cleanAscii(t.gameLabel),
              t.gameHours,
              rp(t.gameTotal),
              cleanAscii(t.fnbItems.length ? t.fnbItems.map((x) => `${x.name} x${x.qty}`).join(', ') : '-'),
              rp(t.fnbTotal),
              rp(t.subtotal),
              cleanAscii(formatPaymentSummary(t)),
              cleanAscii(t.notes || '-'),
            ];
          })
        : [['-', '-', 'Belum ada transaksi tercatat', '-', '-', '-', '-', '-', '-', '-', '-']],
      foot: state.transactions.length
        ? [['', '', 'TOTAL KESELURUHAN', '', String(sum.totalHours), rp(sum.totalGame), '', rp(sum.totalFnb), rp(sum.grandTotal), '', '']]
        : undefined,
    });
    y = getLastY() + 6.5;
  }

  if (printConfig.showFnbDetail) {
    const fnbRows: Array<Array<string | number>> = [];
    let counter = 1;
    state.transactions.forEach((tx) => {
      tx.fnbItems.forEach((it) => {
        fnbRows.push([counter++, cleanAscii(tx.customer), cleanAscii(it.name), it.qty, rp(it.price), rp(it.total)]);
      });
    });

    if (fnbRows.length) {
      drawSectionHeading('RINCIAN PENJUALAN MAKANAN & MINUMAN (F&B)');

      autoTable(doc, {
        startY: y + 2,
        margin: { left: margin, right: margin, bottom: bottomSafe },
        theme: 'grid',
        headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 7.6 },
        bodyStyles: { fontSize: 7.4 },
        columnStyles: {
          0: { halign: 'center', cellWidth: 10 },
          3: { halign: 'center', cellWidth: 14 },
          4: { halign: 'right' },
          5: { halign: 'right', fontStyle: 'bold' },
        },
        head: [['No', 'Pelanggan', 'Item F&B', 'Qty', 'Harga Satuan', 'Total']],
        body: fnbRows,
      });
      y = getLastY() + 6.5;
    }
  }

  if (printConfig.showCashReconciliation) {
    drawSectionHeading('DATA LAPORAN UANG KAS (BUKU KAS) & REKONSILIASI');

    const statusText = ledger.physicalCounted
      ? `${rp(ledger.diff)} (${formatCashStatusLabel(ledger.status)})`
      : 'BELUM DIHITUNG';

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'grid',
      headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 7.5, halign: 'center' },
      bodyStyles: { fontSize: 7.8, halign: 'center', fontStyle: 'bold' },
      head: [['Saldo Awal', 'Total Masuk', 'Total Keluar', 'Setoran Owner', 'Saldo Akhir Sistem', 'Fisik Laci', 'Selisih / Status']],
      body: [[
        rp(ledger.openingBalance),
        rp(ledger.totalDebit),
        rp(ledger.totalCredit),
        rp(ledger.totalOwnerDeposit),
        rp(ledger.expectedClosing),
        ledger.physicalCounted ? rp(ledger.actualPhysical) : 'Belum dihitung',
        statusText,
      ]],
    });
    y = getLastY() + 3;

    const pdfLedgerBody: Array<Array<string | number>> = [
      [
        0,
        'AWAL',
        cleanAscii(state.cash.openingBalanceNote || 'Saldo Awal Kas Harian'),
        'Saldo Awal',
        '-',
        '-',
        rp(ledger.openingBalance),
        cleanAscii(state.petugas || '-'),
      ],
      ...ledger.rows.map((row, idx) => [
        idx + 1,
        cleanAscii(row.time),
        cleanAscii(row.description),
        cleanAscii(row.category),
        row.debit > 0 ? rp(row.debit) : '-',
        row.credit > 0 ? rp(row.credit) : '-',
        rp(row.runningBalance),
        cleanAscii(row.staff || '-'),
      ]),
    ];

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.3 },
      bodyStyles: { fontSize: 7.1 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { halign: 'center', cellWidth: 16 },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (hook) => {
        if (hook.section === 'body' && hook.row.index === 0) {
          hook.cell.styles.fillColor = [241, 245, 249];
          hook.cell.styles.fontStyle = 'bold';
        }
      },
      head: [['No', 'Jam', 'Uraian / Keterangan', 'Kategori', 'Masuk (Debit)', 'Keluar (Kredit)', 'Saldo Berjalan', 'Petugas']],
      body: pdfLedgerBody,
    });
    y = getLastY() + 3;

    const noteLine = [state.cash.openingBalanceNote, state.cash.note].filter(Boolean).join(' | ');
    if (noteLine) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(7.5);
      doc.text(`Catatan Kas: ${cleanAscii(noteLine)}`, margin, y + 1);
      y += 5;
    } else {
      y += 3.5;
    }
  }

  if (printConfig.showAttendanceChecklist) {
    drawSectionHeading('ABSENSI KARYAWAN & CHECKLIST SOP');

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.5 },
      head: [['Nama Karyawan', 'Peran', 'Shift', 'Masuk', 'Pulang', 'Status']],
      body: state.attendance.length
        ? state.attendance.map((a) => [cleanAscii(a.name), cleanAscii(a.role), cleanAscii(a.shift), a.checkIn, a.checkOut, a.status])
        : [['Belum ada data absensi', '-', '-', '-', '-', '-']],
    });
    y = getLastY() + 3;

    // Separate Buka & Tutup visually with distinct sub-headers inside the checklist table
    type ChkRow = Array<string | { content: string; colSpan: number; styles: Record<string, unknown> }>;
    const chkRows: ChkRow[] = [];
    (['Buka', 'Tutup'] as const).forEach((mode) => {
      const items = settings.tasks[mode] || [];
      if (!items.length) return;
      const doneCount = items.filter((t) => state.checks[mode]?.[t]).length;
      chkRows.push([
        {
          content: mode === 'Buka'
            ? `SESI A — CHECKLIST BUKA TOKO (${doneCount}/${items.length} selesai)`
            : `SESI B — CHECKLIST TUTUP TOKO (${doneCount}/${items.length} selesai)`,
          colSpan: 3,
          styles: {
            fillColor: mode === 'Buka' ? [226, 232, 240] : [254, 243, 199],
            textColor: mode === 'Buka' ? [15, 23, 42] : [120, 53, 15],
            fontStyle: 'bold',
            fontSize: 7.4,
          },
        },
      ]);
      items.forEach((t) => {
        chkRows.push([mode, cleanAscii(t), state.checks[mode]?.[t] ? 'SELESAI' : 'BELUM']);
      });
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'grid',
      headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.3 },
      columnStyles: {
        0: { cellWidth: 16, halign: 'center' },
        2: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      },
      head: [['Sesi', 'Item Checklist Operasional', 'Status']],
      body: (chkRows.length ? chkRows : [['-', 'Tidak ada checklist', '-']]) as never,
    });
    y = getLastY() + 6.5;
  }

  if (printConfig.showPhotos && state.photos.length) {
    drawSectionHeading('DOKUMENTASI FOTO');
    y += 4;

    const cols = printConfig.orientation === 'landscape' ? 3 : 2;
    const gap = 5;
    const colW = (usableW - gap * (cols - 1)) / cols;

    for (let i = 0; i < state.photos.length; i += cols) {
      const chunk = state.photos.slice(i, i + cols);
      const heights = chunk.map((p) => {
        try {
          const props = doc.getImageProperties(p.data);
          return Math.min(55, (colW * props.height) / props.width);
        } catch {
          return 40;
        }
      });
      const rowH = Math.max(...heights);
      if (y + rowH + 12 > pageH - bottomSafe) {
        doc.addPage();
        y = margin;
      }
      chunk.forEach((p, cIdx) => {
        const x = margin + cIdx * (colW + gap);
        const h = heights[cIdx];
        try {
          doc.addImage(p.data, 'JPEG', x, y, colW, h, undefined, 'FAST');
        } catch {
          // ignore corrupted photo frame
        }
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.setFontSize(7.2);
        doc.text(cleanAscii(`${i + cIdx + 1}. ${p.cat} (${p.time})`), x, y + h + 3.5);
      });
      y += rowH + 9;
    }
  }

  if (state.auditLog && state.auditLog.length > 0) {
    ensureHeadingSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text('RIWAYAT KOREKSI AUDIT (OWNER)', margin, y);
    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin, bottom: bottomSafe },
      theme: 'plain',
      styles: { fontSize: 7.2, textColor: [71, 85, 105] },
      head: [['Waktu', 'Oleh', 'Catatan Koreksi']],
      body: state.auditLog.map((e) => [cleanAscii(e.timestamp), cleanAscii(e.actor), cleanAscii(e.reason)]),
    });
    y = getLastY() + 4;
  }

  if (printConfig.showSignatures) {
    if (y > pageH - 36) {
      doc.addPage();
      y = margin;
    }
    // Keep signatures snugly right beneath the final content block (no awkward full-page gap)
    const sigY = Math.min(pageH - bottomSafe - 22, y + 10);
    const colW = usableW / 3;
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    ['Disiapkan Oleh (Kasir)', 'Diperiksa Oleh (Admin)', 'Disetujui Oleh (Owner)'].forEach(
      (label, idx) => {
        const cx = margin + colW * idx + colW / 2;
        doc.text(label, cx, sigY, { align: 'center' });
        doc.setDrawColor(148, 163, 184);
        doc.line(cx - 24, sigY + 14, cx + 24, sigY + 14);
        const name =
          idx === 0
            ? cleanAscii(state.petugas || '........................')
            : idx === 1
              ? cleanAscii(state.admin || '........................')
              : '........................';
        doc.setFontSize(7.5);
        doc.text(name, cx, sigY + 18.5, { align: 'center' });
        doc.setFontSize(8);
      },
    );
  }

  applyCleanJsPdfFooters(doc, printConfig.footerNote || `${branding.outletName} · ${state.date}`, margin);
  const filename = `${safeSlug(branding.outletName)}-Laporan-${state.date}.pdf`;
  return { blob: doc.output('blob'), filename };
}

/**
 * STAGE 1 PDF: Absen Pagi & Bukti Hadir with embedded verification token.
 */
export function generateMorningProofPdfBlob(
  state: DailyState,
  settings: AppSettings,
): { blob: Blob; filename: string; token: string } {
  const branding = settings.branding;
  const primaryRgb = hexToRgb(branding.primaryHex);
  const token = `${MORNING_PROOF_PREFIX}${state.date}`;

  const doc = new jsPDF({
    unit: 'mm',
    format: 'a4',
    orientation: 'portrait',
  });
  doc.setProperties({
    title: `${branding.outletName} - Bukti Absen Pagi ${state.date}`,
    subject: token,
    keywords: `BIG-MAHJONG-MORNING-PROOF ${state.date}`,
    author: state.petugas || branding.outletName,
    creator: `${branding.outletName} Operasional v5`,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const usableW = pageW - margin * 2;
  const bottomSafe = 12;
  const getLastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 34;

  let y = drawPdfHeader(
    doc,
    branding,
    formatIndoDate(state.date),
    `Tahap 1: Bukti Hadir & Buka Toko`,
    'BUKTI ABSEN PAGI & KESIAPAN OPERASIONAL (WAJIB UNTUK PENUTUPAN)',
    margin,
    pageW,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Petugas Bertugas: ${cleanAscii(state.petugas || '-')}   |   Admin: ${cleanAscii(state.admin || '-')}`, margin, y);
  y += 4.5;
  doc.text(`Koordinat GPS   : ${cleanAscii(state.geo || 'Belum direkam')}`, margin, y);
  y += 4.5;
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(`Kode Verifikasi : ${token}`, margin, y);
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.text('1. DAFTAR ABSENSI MASUK KARYAWAN', margin, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin, bottom: bottomSafe },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['No', 'Nama Karyawan', 'Peran', 'Shift', 'Masuk', 'Status']],
    body: state.attendance.length
      ? state.attendance.map((a, idx) => [idx + 1, cleanAscii(a.name), cleanAscii(a.role), cleanAscii(a.shift), a.checkIn, a.status])
      : [['-', 'Belum ada karyawan tercatat', '-', '-', '-', '-']],
  });
  y = getLastY() + 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.text('2. CHECKLIST BUKA TOKO', margin, y);

  const openChecks = (settings.tasks.Buka || []).map((t, i) => [
    i + 1,
    cleanAscii(t),
    state.checks.Buka?.[t] ? 'SELESAI' : 'BELUM',
  ]);
  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin, bottom: bottomSafe },
    theme: 'striped',
    headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['No', 'Item Checklist Buka', 'Status']],
    body: openChecks.length ? openChecks : [['-', 'Tidak ada checklist buka', '-']],
  });
  y = getLastY() + 7;

  const morningPhotos = state.photos.filter(
    (p) => /absen|buka|pagi/i.test(p.cat),
  );
  const shownPhotos = morningPhotos.length > 0 ? morningPhotos : state.photos.slice(0, 4);

  if (shownPhotos.length) {
    if (y > pageH - 65) {
      doc.addPage();
      y = margin;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.text('3. DOKUMENTASI FOTO ABSENSI / BUKA TOKO', margin, y);
    y += 4;

    const cols = 2;
    const gap = 5;
    const colW = (usableW - gap) / cols;
    for (let i = 0; i < shownPhotos.length; i += cols) {
      const chunk = shownPhotos.slice(i, i + cols);
      const heights = chunk.map((p) => {
        try {
          const props = doc.getImageProperties(p.data);
          return Math.min(62, (colW * props.height) / props.width);
        } catch {
          return 45;
        }
      });
      const rowH = Math.max(...heights);
      if (y + rowH + 12 > pageH - bottomSafe) {
        doc.addPage();
        y = margin;
      }
      chunk.forEach((p, cIdx) => {
        const x = margin + cIdx * (colW + gap);
        const h = heights[cIdx];
        try {
          doc.addImage(p.data, 'JPEG', x, y, colW, h, undefined, 'FAST');
        } catch {
          // ignore
        }
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.setFontSize(7.4);
        doc.text(cleanAscii(`${i + cIdx + 1}. ${p.cat} (${p.time})`), x, y + h + 3.5);
      });
      y += rowH + 9;
    }
  }

  applyCleanJsPdfFooters(doc, `Bukti Absen Pagi · ${token}`, margin);
  const filename = `${safeSlug(branding.outletName)}-Absen-Pagi-${state.date}.pdf`;
  return { blob: doc.output('blob'), filename, token };
}

/**
 * STAGE 2 PDF: Inspects uploaded Morning Proof PDF via pdf-lib, verifies token & date,
 * merges Closing Report PDF + Morning Proof pages, and stamps unified footers.
 */
export async function verifyAndMergeTwoStagePdf(
  closingBlob: Blob,
  morningPdfBytes: ArrayBuffer | null,
  expectedDate: string,
  outletName: string,
  allowOverride = false,
): Promise<{
  blob: Blob;
  filename: string;
  verified: boolean;
  pageCount: number;
  message: string;
}> {
  const closingBytes = await closingBlob.arrayBuffer();
  const mergedDoc = await PDFDocument.create();
  const closingDoc = await PDFDocument.load(closingBytes);
  const closingPages = await mergedDoc.copyPages(closingDoc, closingDoc.getPageIndices());
  closingPages.forEach((p) => mergedDoc.addPage(p));

  let verified = false;
  let message = '';

  if (morningPdfBytes) {
    const morningDoc = await PDFDocument.load(morningPdfBytes, { ignoreEncryption: true });
    const subject = morningDoc.getSubject() || '';
    const keywords = (morningDoc.getKeywords() || '').toString();
    const expectedToken = `${MORNING_PROOF_PREFIX}${expectedDate}`;
    const hasPrefix =
      subject.includes(MORNING_PROOF_PREFIX) || keywords.includes('BIG-MAHJONG-MORNING-PROOF');
    const dateMatch = subject.includes(expectedToken) || keywords.includes(expectedDate);

    if (!hasPrefix) {
      if (!allowOverride) {
        throw new Error(
          'File PDF yang diunggah bukan PDF Bukti Absen Pagi yang valid (token tidak ditemukan). Gunakan Override PIN Admin jika darurat.',
        );
      }
      message = 'Digabung dengan Override PIN Admin (token bukti pagi tidak ditemukan).';
    } else if (!dateMatch) {
      if (!allowOverride) {
        throw new Error(
          `Tanggal PDF Bukti Absen Pagi tidak cocok dengan tanggal laporan (${expectedDate}).`,
        );
      }
      message = `Digabung dengan Override PIN Admin (tanggal berbeda dari ${expectedDate}).`;
    } else {
      verified = true;
      message = `Terverifikasi: Bukti Absen Pagi (${expectedDate}) berhasil digabungkan.`;
    }

    const morningPages = await mergedDoc.copyPages(morningDoc, morningDoc.getPageIndices());
    morningPages.forEach((p) => mergedDoc.addPage(p));
  } else if (allowOverride) {
    message = 'Dicetak tanpa file Bukti Absen Pagi (Override PIN Admin tercatat).';
  } else {
    throw new Error('Unggah PDF Bukti Absen Pagi terlebih dahulu atau gunakan Override PIN Admin.');
  }

  // Stamp clean unified page numbers across ALL merged pages on an opaque white strip
  const font = await mergedDoc.embedFont(StandardFonts.Helvetica);
  const pages = mergedDoc.getPages();
  const totalPages = pages.length;
  const labelLeft = cleanAscii(
    verified
      ? `${outletName} · Laporan Lengkap 2-Tahap (${expectedDate}) · Terverifikasi`
      : `${outletName} · Laporan Lengkap (${expectedDate}) · Override Admin`,
  );

  pages.forEach((page, idx) => {
    const { width } = page.getSize();
    page.drawRectangle({
      x: 0,
      y: 0,
      width,
      height: 20,
      color: rgb(1, 1, 1),
    });
    page.drawLine({
      start: { x: 24, y: 20 },
      end: { x: width - 24, y: 20 },
      thickness: 0.5,
      color: rgb(0.88, 0.91, 0.94),
    });
    page.drawText(labelLeft, {
      x: 24,
      y: 7,
      size: 6.8,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
    const rightLabel = `Halaman ${idx + 1} / ${totalPages}`;
    const rightWidth = font.widthOfTextAtSize(rightLabel, 6.8);
    page.drawText(rightLabel, {
      x: width - 24 - rightWidth,
      y: 7,
      size: 6.8,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
  });

  const outBytes = await mergedDoc.save();
  const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
  const filename = `${safeSlug(outletName)}-Laporan-Lengkap-${expectedDate}.pdf`;
  return { blob, filename, verified, pageCount: totalPages, message };
}

export function generateRecapPdfBlob(
  recap: RecapPeriodSummary,
  branding: OutletBranding,
  printConfig: PrintConfig,
): { blob: Blob; filename: string } {
  const primaryRgb = hexToRgb(branding.primaryHex);
  const doc = new jsPDF({
    unit: 'mm',
    format: getPaperMm(printConfig.paperSize),
    orientation: 'landscape',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const margin = getMarginMm(printConfig.margins);
  const bottomSafe = 12;
  const getLastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 32;

  let y = drawPdfHeader(
    doc,
    branding,
    `${recap.startDate} s/d ${recap.endDate}`,
    `Total ${recap.dayCount} hari tercatat  |  Dicetak otomatis`,
    'RINGKASAN EKSEKUTIF REKAP & ARSIP MULTI-PERIODE',
    margin,
    pageW,
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setFontSize(9.5);
  doc.text('1. RINGKASAN KINERJA PERIODE', margin, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin, bottom: bottomSafe },
    theme: 'grid',
    headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 8.1, halign: 'center' },
    bodyStyles: { fontSize: 8.5, halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
    head: [['Total Hari', 'Pelanggan', 'Total Jam Main', 'Omzet Game', 'Omzet F&B', 'GRAND TOTAL', 'Rata-rata / Hari', 'Total Selisih Kas']],
    body: [[
      String(recap.dayCount),
      String(recap.totalCust),
      `${recap.totalHours.toFixed(1)} jam`,
      rp(recap.totalGame),
      rp(recap.totalFnb),
      rp(recap.grandTotal),
      rp(recap.avgDailyRevenue),
      recap.countedCashDays > 0
        ? `${rp(recap.totalCashVariance)} (${recap.countedCashDays}/${recap.dayCount} hr)`
        : 'Belum dihitung',
    ]],
  });

  y = getLastY() + 6;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setFontSize(9.5);
  doc.text('2. REKAP LAPORAN UANG KAS PERIODE', margin, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin, bottom: bottomSafe },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8, halign: 'center' },
    bodyStyles: { fontSize: 8.4, halign: 'center', fontStyle: 'bold' },
    head: [['Saldo Awal Periode', 'Total Uang Masuk (Debit)', 'Total Uang Keluar (Kredit)', 'Total Setoran Owner/Bank', 'Saldo Akhir Periode']],
    body: [[
      rp(recap.openingBalancePeriod),
      rp(recap.totalCashDebit),
      rp(recap.totalCashCredit),
      rp(recap.totalOwnerDeposit),
      rp(recap.closingBalancePeriod),
    ]],
  });

  y = getLastY() + 6;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setFontSize(9.5);
  doc.text('3. DISTRIBUSI METODE PEMBAYARAN', margin, y);

  const payEntries = Object.entries(recap.byPay);
  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin, bottom: bottomSafe },
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' }, 2: { halign: 'center' } },
    head: [['Metode Pembayaran', 'Total Nominal', 'Porsi (%)']],
    body: payEntries.length
      ? payEntries.map(([m, amt]) => [
          cleanAscii(m),
          rp(amt),
          recap.grandTotal > 0 ? `${((amt / recap.grandTotal) * 100).toFixed(1)}%` : '0%',
        ])
      : [['Belum ada pembayaran', rp(0), '0%']],
  });

  y = getLastY() + 6;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setFontSize(9.5);
  doc.text('4. RINCIAN HARIAN & KAS', margin, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin, bottom: bottomSafe },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4, halign: 'center' },
    bodyStyles: { fontSize: 7.3 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
    },
    head: [['Tanggal', 'Tamu', 'Jam', 'Game', 'F&B', 'Grand Total', 'Cash Masuk', 'Keluar', 'Setor Owner', 'Selisih Kas', 'Petugas']],
    body: recap.dailyRows.length
      ? recap.dailyRows.map((d) => [
          d.date,
          String(d.cust),
          d.hours.toFixed(1),
          rp(d.game),
          rp(d.fnb),
          rp(d.total),
          rp(d.cashIn),
          rp(d.expense),
          rp(d.ownerDeposit),
          d.cashCounted ? rp(d.cashDiff) : 'Belum dihitung',
          cleanAscii(d.petugas || '-'),
        ])
      : [['-', '-', '-', '-', '-', '-', '-', '-', '-', '-', '-']],
  });

  applyCleanJsPdfFooters(doc, `${branding.outletName} · Rekap Periode ${recap.startDate} s/d ${recap.endDate}`, margin);
  const filename = `${safeSlug(branding.outletName)}-Rekap-${recap.startDate}_sd_${recap.endDate}.pdf`;
  return { blob: doc.output('blob'), filename };
}

export async function exportStyledExcel(
  state: DailyState,
  settings: AppSettings,
  printConfig: PrintConfig,
): Promise<string> {
  const branding = settings.branding;
  const brandArgb = hexToArgb(branding.primaryHex);
  const softArgb = hexToArgb(branding.softHex);

  const wb = new ExcelJS.Workbook();
  wb.creator = `${branding.outletName} Operasional v5`;
  wb.created = new Date();

  const sum = computeSummary(state.transactions);
  const ledger = computeCashLedger(state.cash, state.transactions, state.cashEntries || [], state.petugas);

  const pageSetup: Partial<ExcelJS.PageSetup> = {
    paperSize: getExcelPaperSize(printConfig.paperSize),
    orientation: printConfig.orientation,
    fitToPage: printConfig.fitToOnePage,
    fitToWidth: 1,
    fitToHeight: printConfig.fitToOnePage ? 1 : 0,
    margins: getExcelMargins(printConfig.margins),
  };

  const borderThin: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  };

  const lastTxRow = Math.max(2, state.transactions.length + 1);
  const lastLedgerRow = Math.max(2, ledger.rows.length + 1);

  // --- SHEET 1: RINGKASAN HARIAN (Dynamic Formulas: COUNTA, SUM, SUMIF, IF) ---
  const ws1 = wb.addWorksheet('Ringkasan_Harian', {
    pageSetup,
    views: [{ showGridLines: true }],
  });
  ws1.columns = [{ width: 36 }, { width: 26 }, { width: 20 }];

  ws1.mergeCells('A1:C1');
  const titleCell = ws1.getCell('A1');
  titleCell.value = `${branding.outletName.toUpperCase()} — LAPORAN OPERASIONAL & BUKU KAS HARIAN`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brandArgb } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws1.getRow(1).height = 30;

  const metaRows: [string, string][] = [
    ['Tanggal Operasional', formatIndoDate(state.date)],
    ['Petugas Bertugas', state.petugas || '-'],
    ['Admin / Supervisor', state.admin || '-'],
    ['Koordinat GPS', state.geo || '-'],
  ];
  metaRows.forEach(([k, v], i) => {
    const r = ws1.getRow(i + 2);
    r.getCell(1).value = k;
    r.getCell(1).font = { bold: true, color: { argb: 'FF334155' } };
    r.getCell(2).value = v;
    r.eachCell((c) => (c.border = borderThin));
  });

  const addSectionHeader = (rowIdx: number, title: string, col2: string) => {
    const r = ws1.getRow(rowIdx);
    r.getCell(1).value = title;
    r.getCell(2).value = col2;
    r.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r.getCell(2).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    r.height = 22;
  };

  addSectionHeader(7, 'RINGKASAN OMZET (RUMUS DINAMIS)', 'NILAI');
  const kpis: Array<[string, ExcelJS.CellValue, string]> = [
    [
      'Total Pelanggan',
      state.transactions.length
        ? { formula: `COUNTA(Detail_Transaksi!C2:C${lastTxRow})`, result: sum.totalCust }
        : 0,
      '#,##0',
    ],
    [
      'Total Jam Bermain',
      state.transactions.length
        ? { formula: `SUM(Detail_Transaksi!E2:E${lastTxRow})`, result: sum.totalHours }
        : 0,
      '0.0',
    ],
    [
      'Total Omzet Permainan (Rp)',
      state.transactions.length
        ? { formula: `SUM(Detail_Transaksi!F2:F${lastTxRow})`, result: sum.totalGame }
        : 0,
      '"Rp"#,##0',
    ],
    [
      'Total Penjualan F&B (Rp)',
      state.transactions.length
        ? { formula: `SUM(Detail_Transaksi!H2:H${lastTxRow})`, result: sum.totalFnb }
        : 0,
      '"Rp"#,##0',
    ],
    [
      'GRAND TOTAL OMZET (Rp)',
      { formula: 'B10+B11', result: sum.grandTotal },
      '"Rp"#,##0',
    ],
  ];
  kpis.forEach(([label, val, fmt], idx) => {
    const r = ws1.getRow(8 + idx);
    r.getCell(1).value = label;
    r.getCell(2).value = val;
    r.getCell(2).numFmt = fmt;
    r.getCell(2).alignment = { horizontal: 'right' };
    if (idx === 4) {
      r.getCell(1).font = { bold: true, color: { argb: brandArgb } };
      r.getCell(2).font = { bold: true, color: { argb: brandArgb } };
      r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
    }
    r.eachCell((c) => (c.border = borderThin));
  });

  let rowPtr = 14;
  addSectionHeader(rowPtr++, 'REKAP METODE PEMBAYARAN (SUMIF)', 'NOMINAL (Rp)');
  const payEntries = Object.entries(sum.byPay);
  if (payEntries.length === 0) {
    ws1.getRow(rowPtr++).values = ['Belum ada transaksi', 0];
  } else {
    payEntries.forEach(([method, amount]) => {
      const r = ws1.getRow(rowPtr);
      r.getCell(1).value = method;
      r.getCell(2).value = {
        formula: `SUMIF(Detail_Transaksi!J2:J${lastTxRow},"*"&A${rowPtr}&"*",Detail_Transaksi!I2:I${lastTxRow})`,
        result: amount,
      };
      r.getCell(2).numFmt = '"Rp"#,##0';
      r.eachCell((c) => (c.border = borderThin));
      rowPtr++;
    });
  }

  rowPtr += 1;
  addSectionHeader(rowPtr++, 'REKONSILIASI BUKU KAS (LIVE FORMULA)', 'NOMINAL (Rp)');
  const modalRow = rowPtr;
  const cashRows: Array<[string, ExcelJS.CellValue, string]> = [
    ['Saldo Awal Kas', ledger.openingBalance, '"Rp"#,##0'],
    [
      'Total Uang Masuk / Debit (Buku Kas)',
      { formula: `SUM(Buku_Kas!E2:E${lastLedgerRow})`, result: ledger.totalDebit },
      '"Rp"#,##0',
    ],
    [
      'Total Uang Keluar / Kredit (Buku Kas)',
      { formula: `SUM(Buku_Kas!F2:F${lastLedgerRow})`, result: ledger.totalCredit },
      '"Rp"#,##0',
    ],
    [
      'Setoran ke Owner / Bank (SUMIF)',
      {
        formula: `SUMIF(Buku_Kas!D2:D${lastLedgerRow},"Setoran ke Owner/Bank",Buku_Kas!F2:F${lastLedgerRow})`,
        result: ledger.totalOwnerDeposit,
      },
      '"Rp"#,##0',
    ],
    [
      'Saldo Akhir Seharusnya',
      { formula: `B${modalRow}+B${modalRow + 1}-B${modalRow + 2}`, result: ledger.expectedClosing },
      '"Rp"#,##0',
    ],
    [
      'Uang Fisik Dihitung di Laci',
      ledger.physicalCounted ? ledger.actualPhysical : '',
      ledger.physicalCounted ? '"Rp"#,##0' : '@',
    ],
    [
      'Selisih Kas (Fisik - Seharusnya)',
      ledger.physicalCounted
        ? { formula: `B${modalRow + 5}-B${modalRow + 4}`, result: ledger.diff }
        : { formula: `IF(ISNUMBER(B${modalRow + 5}),B${modalRow + 5}-B${modalRow + 4},"")`, result: '' },
      '"Rp"#,##0',
    ],
  ];
  cashRows.forEach(([k, v, fmt], idx) => {
    const r = ws1.getRow(rowPtr++);
    r.getCell(1).value = k;
    r.getCell(2).value = v;
    r.getCell(2).numFmt = fmt;
    if (idx === 5 && !ledger.physicalCounted) {
      r.getCell(3).value = 'Belum dihitung';
      r.getCell(3).font = { italic: true, color: { argb: 'FF64748B' } };
    }
    if (idx === 6) {
      const statusArgb =
        !ledger.physicalCounted
          ? 'FF475569'
          : ledger.diff === 0
            ? 'FF15803D'
            : ledger.diff > 0
              ? 'FFB45309'
              : 'FFB91C1C';
      r.getCell(1).font = { bold: true };
      r.getCell(2).font = { bold: true, color: { argb: statusArgb } };
      r.getCell(3).value = {
        formula: `IF(NOT(ISNUMBER(B${modalRow + 5})),"BELUM DIHITUNG",IF(B${modalRow + 6}=0,"KLOP",IF(B${modalRow + 6}>0,"LEBIH","KURANG")))`,
        result: formatCashStatusLabel(ledger.status),
      };
      r.getCell(3).font = { bold: true, color: { argb: statusArgb } };
    }
    r.eachCell((c) => (c.border = borderThin));
  });
  ws1.getRow(rowPtr).values = ['Catatan Kas', [state.cash.openingBalanceNote, state.cash.note].filter(Boolean).join(' | ') || '-'];

  // --- SHEET 2: DETAIL TRANSAKSI ---
  const ws2 = wb.addWorksheet('Detail_Transaksi', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws2.columns = [
    { header: 'No', width: 6 },
    { header: 'Meja', width: 10 },
    { header: 'Nama Pelanggan', width: 22 },
    { header: 'Paket Permainan', width: 26 },
    { header: 'Durasi (Jam)', width: 12 },
    { header: 'Omzet Permainan', width: 18 },
    { header: 'Rincian F&B', width: 32 },
    { header: 'Omzet F&B', width: 16 },
    { header: 'Subtotal', width: 18 },
    { header: 'Pembayaran (Split)', width: 28 },
    { header: 'Catatan', width: 24 },
  ];
  const h2 = ws2.getRow(1);
  h2.height = 26;
  h2.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brandArgb } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = borderThin;
  });

  state.transactions.forEach((raw, i) => {
    const t = recalcTransaction(raw);
    const rowIdx = i + 2;
    const payStr = formatPaymentSummary(t);
    const r = ws2.addRow([
      i + 1,
      t.tableNumber || '-',
      t.customer,
      t.gameLabel,
      t.gameHours,
      t.gameTotal,
      t.fnbItems.map((x) => `${x.name} (${x.qty})`).join(', ') || '-',
      t.fnbTotal,
      { formula: `F${rowIdx}+H${rowIdx}`, result: t.subtotal },
      payStr,
      t.notes || '',
    ]);
    r.height = 22;
    r.getCell(1).alignment = { horizontal: 'center' };
    r.getCell(2).alignment = { horizontal: 'center' };
    r.getCell(5).numFmt = '0.0';
    r.getCell(6).numFmt = '"Rp"#,##0';
    r.getCell(8).numFmt = '"Rp"#,##0';
    r.getCell(9).numFmt = '"Rp"#,##0';
    r.getCell(9).font = { bold: true };
    if (payStr.includes('Belum') || payStr.includes('Sisa')) {
      r.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }));
    } else if (i % 2 === 1) {
      r.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }));
    }
    r.eachCell((c) => (c.border = borderThin));
  });

  if (state.transactions.length) {
    const tr = ws2.addRow([
      '',
      '',
      'TOTAL',
      '',
      { formula: `SUM(E2:E${lastTxRow})`, result: sum.totalHours },
      { formula: `SUM(F2:F${lastTxRow})`, result: sum.totalGame },
      '',
      { formula: `SUM(H2:H${lastTxRow})`, result: sum.totalFnb },
      { formula: `SUM(I2:I${lastTxRow})`, result: sum.grandTotal },
      '',
      '',
    ]);
    tr.height = 24;
    tr.getCell(5).numFmt = '0.0';
    [6, 8, 9].forEach((ci) => (tr.getCell(ci).numFmt = '"Rp"#,##0'));
    tr.eachCell((c) => {
      c.font = { bold: true, color: { argb: brandArgb } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      c.border = borderThin;
    });
    ws2.autoFilter = `A1:K${lastTxRow}`;
  }

  // --- SHEET 3: BUKU KAS HARIAN (Dynamic Running Balance) ---
  const wsKas = wb.addWorksheet('Buku_Kas', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  wsKas.columns = [
    { header: 'No', width: 6 },
    { header: 'Jam', width: 12 },
    { header: 'Uraian / Keterangan', width: 38 },
    { header: 'Kategori', width: 24 },
    { header: 'Uang Masuk / Debit', width: 20 },
    { header: 'Uang Keluar / Kredit', width: 20 },
    { header: 'Saldo Berjalan', width: 20 },
    { header: 'Petugas', width: 18 },
  ];
  const hKas = wsKas.getRow(1);
  hKas.height = 26;
  hKas.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = borderThin;
  });

  // Row 2 = Opening balance baseline
  const rOpen = wsKas.addRow([
    0,
    'AWAL',
    state.cash.openingBalanceNote || 'Saldo Awal Kas Harian',
    'Saldo Awal',
    0,
    0,
    ledger.openingBalance,
    state.petugas || '-',
  ]);
  rOpen.getCell(7).numFmt = '"Rp"#,##0';
  rOpen.getCell(7).font = { bold: true };
  rOpen.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    c.border = borderThin;
  });

  ledger.rows.forEach((entry, idx) => {
    const rowIdx = idx + 3; // row 2 is opening balance
    const r = wsKas.addRow([
      idx + 1,
      entry.time,
      entry.description,
      entry.category,
      entry.debit,
      entry.credit,
      { formula: `G${rowIdx - 1}+E${rowIdx}-F${rowIdx}`, result: entry.runningBalance },
      entry.staff || '-',
    ]);
    [5, 6, 7].forEach((ci) => (r.getCell(ci).numFmt = '"Rp"#,##0'));
    r.getCell(7).font = { bold: true };
    r.eachCell((c) => (c.border = borderThin));
  });

  const endKasRow = ledger.rows.length + 2;
  const rKasTot = wsKas.addRow([
    '',
    '',
    'TOTAL MUTASI KAS HARIAN',
    '',
    { formula: `SUM(E3:E${endKasRow})`, result: ledger.totalDebit },
    { formula: `SUM(F3:F${endKasRow})`, result: ledger.totalCredit },
    { formula: `G2+E${endKasRow + 1}-F${endKasRow + 1}`, result: ledger.expectedClosing },
    '',
  ]);
  [5, 6, 7].forEach((ci) => (rKasTot.getCell(ci).numFmt = '"Rp"#,##0'));
  rKasTot.eachCell((c) => {
    c.font = { bold: true, color: { argb: brandArgb } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
    c.border = borderThin;
  });

  // --- SHEET 4: RINCIAN F&B ---
  const ws3 = wb.addWorksheet('Rincian_FnB', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws3.columns = [
    { header: 'No', width: 6 },
    { header: 'Pelanggan', width: 22 },
    { header: 'Nama Item F&B', width: 32 },
    { header: 'Qty', width: 8 },
    { header: 'Harga Satuan', width: 16 },
    { header: 'Total', width: 16 },
  ];
  ws3.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  let fIdx = 1;
  state.transactions.forEach((tx) => {
    tx.fnbItems.forEach((it) => {
      const rr = fIdx + 1;
      const r = ws3.addRow([
        fIdx,
        tx.customer,
        it.name,
        it.qty,
        it.price,
        { formula: `D${rr}*E${rr}`, result: it.total },
      ]);
      r.getCell(5).numFmt = '"Rp"#,##0';
      r.getCell(6).numFmt = '"Rp"#,##0';
      r.eachCell((c) => (c.border = borderThin));
      fIdx += 1;
    });
  });

  // --- SHEET 5: ABSENSI & CHECKLIST ---
  const ws4 = wb.addWorksheet('Absensi_Checklist', { pageSetup });
  ws4.columns = [{ width: 22 }, { width: 28 }, { width: 24 }, { width: 12 }, { width: 12 }, { width: 14 }];
  const attTitle = ws4.addRow(['ABSENSI KARYAWAN']);
  attTitle.getCell(1).font = { bold: true, size: 12, color: { argb: brandArgb } };
  const attHead = ws4.addRow(['Nama', 'Peran', 'Shift', 'Masuk', 'Pulang', 'Status']);
  attHead.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });
  state.attendance.forEach((a) => {
    const r = ws4.addRow([a.name, a.role, a.shift, a.checkIn, a.checkOut, a.status]);
    r.eachCell((c) => (c.border = borderThin));
  });
  ws4.addRow([]);
  const chkTitle = ws4.addRow(['CHECKLIST BUKA & TUTUP TOKO']);
  chkTitle.getCell(1).font = { bold: true, size: 12, color: { argb: brandArgb } };
  const chkHead = ws4.addRow(['Sesi', 'Item Checklist', 'Status']);
  chkHead.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brandArgb } };
  });
  (['Buka', 'Tutup'] as const).forEach((mode) => {
    (settings.tasks[mode] || []).forEach((t) => {
      const r = ws4.addRow([mode, t, state.checks[mode]?.[t] ? 'SELESAI' : 'BELUM']);
      r.eachCell((c) => (c.border = borderThin));
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `${safeSlug(branding.outletName)}-Laporan-${state.date}.xlsx`;
  triggerDownload(blob, filename);
  return filename;
}

export async function exportRecapExcel(
  recap: RecapPeriodSummary,
  branding: OutletBranding,
  printConfig: PrintConfig,
): Promise<string> {
  const brandArgb = hexToArgb(branding.primaryHex);
  const softArgb = hexToArgb(branding.softHex);

  const wb = new ExcelJS.Workbook();
  wb.creator = `${branding.outletName} Operasional v5`;
  wb.created = new Date();

  const pageSetup: Partial<ExcelJS.PageSetup> = {
    paperSize: getExcelPaperSize(printConfig.paperSize),
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: getExcelMargins(printConfig.margins),
  };

  const borderThin: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  };

  const styleHeaderRow = (row: ExcelJS.Row, colorArgb: string) => {
    row.height = 24;
    row.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorArgb } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
      c.border = borderThin;
    });
  };

  const lastDailyRow = Math.max(2, recap.dailyRows.length + 1);
  const lastKasRow = Math.max(2, recap.allCashEntries.length + 1);

  // --- 1. Ringkasan_Periode ---
  const ws1 = wb.addWorksheet('Ringkasan_Periode', { pageSetup });
  ws1.columns = [{ width: 34 }, { width: 24 }, { width: 16 }];
  ws1.mergeCells('A1:C1');
  const t1 = ws1.getCell('A1');
  t1.value = `${branding.outletName.toUpperCase()} — REKAP PERIODE ${recap.startDate} s/d ${recap.endDate}`;
  t1.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  t1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brandArgb } };
  t1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws1.getRow(1).height = 30;

  const kpiRows: Array<[string, ExcelJS.CellValue, string]> = [
    ['Jumlah Hari Tercatat', recap.dayCount, '#,##0'],
    [
      'Total Pelanggan',
      recap.dailyRows.length ? { formula: `SUM(Rekap_Harian!B2:B${lastDailyRow})`, result: recap.totalCust } : 0,
      '#,##0',
    ],
    [
      'Total Jam Bermain',
      recap.dailyRows.length ? { formula: `SUM(Rekap_Harian!C2:C${lastDailyRow})`, result: recap.totalHours } : 0,
      '0.0',
    ],
    [
      'Total Omzet Permainan',
      recap.dailyRows.length ? { formula: `SUM(Rekap_Harian!D2:D${lastDailyRow})`, result: recap.totalGame } : 0,
      '"Rp"#,##0',
    ],
    [
      'Total Omzet F&B',
      recap.dailyRows.length ? { formula: `SUM(Rekap_Harian!E2:E${lastDailyRow})`, result: recap.totalFnb } : 0,
      '"Rp"#,##0',
    ],
    ['GRAND TOTAL OMZET', { formula: 'B6+B7', result: recap.grandTotal }, '"Rp"#,##0'],
    ['Rata-rata Omzet / Hari', { formula: 'IF(B3>0,B8/B3,0)', result: recap.avgDailyRevenue }, '"Rp"#,##0'],
    [
      'Saldo Awal Kas Periode',
      recap.openingBalancePeriod,
      '"Rp"#,##0',
    ],
    [
      'Total Uang Masuk / Debit Kas',
      recap.allCashEntries.length ? { formula: `SUM(Rekap_Kas!E2:E${lastKasRow})`, result: recap.totalCashDebit } : 0,
      '"Rp"#,##0',
    ],
    [
      'Total Uang Keluar / Kredit Kas',
      recap.allCashEntries.length ? { formula: `SUM(Rekap_Kas!F2:F${lastKasRow})`, result: recap.totalCashCredit } : 0,
      '"Rp"#,##0',
    ],
    [
      'Total Setoran ke Owner / Bank',
      recap.allCashEntries.length
        ? {
            formula: `SUMIF(Rekap_Kas!D2:D${lastKasRow},"Setoran ke Owner/Bank",Rekap_Kas!F2:F${lastKasRow})`,
            result: recap.totalOwnerDeposit,
          }
        : 0,
      '"Rp"#,##0',
    ],
    ['Saldo Akhir Kas Periode', { formula: 'B10+B11-B12', result: recap.closingBalancePeriod }, '"Rp"#,##0'],
  ];
  kpiRows.forEach(([k, v, fmt], idx) => {
    const r = ws1.getRow(idx + 3);
    r.getCell(1).value = k;
    r.getCell(2).value = v;
    r.getCell(2).numFmt = fmt;
    r.getCell(2).alignment = { horizontal: 'right' };
    if (idx === 5 || idx === 11) {
      r.getCell(1).font = { bold: true, color: { argb: brandArgb } };
      r.getCell(2).font = { bold: true, color: { argb: brandArgb } };
      r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
    }
    r.eachCell((c) => (c.border = borderThin));
  });

  const payHeaderRow = ws1.getRow(16);
  payHeaderRow.values = ['Metode Pembayaran', 'Total Nominal', 'Porsi (%)'];
  styleHeaderRow(payHeaderRow, 'FF0F172A');
  Object.entries(recap.byPay).forEach(([method, amount], i) => {
    const r = ws1.getRow(17 + i);
    r.getCell(1).value = method;
    r.getCell(2).value = amount;
    r.getCell(2).numFmt = '"Rp"#,##0';
    r.getCell(3).value = { formula: `IF($B$8>0,B${17 + i}/$B$8,0)`, result: recap.grandTotal > 0 ? amount / recap.grandTotal : 0 };
    r.getCell(3).numFmt = '0.0%';
    r.eachCell((c) => (c.border = borderThin));
  });

  // --- 2. Rekap_Harian ---
  const ws2 = wb.addWorksheet('Rekap_Harian', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws2.columns = [
    { header: 'Tanggal', width: 14 },
    { header: 'Pelanggan', width: 12 },
    { header: 'Jam Main', width: 12 },
    { header: 'Omzet Game', width: 18 },
    { header: 'Omzet F&B', width: 18 },
    { header: 'Grand Total', width: 18 },
    { header: 'Cash Masuk', width: 16 },
    { header: 'Keluar Kas', width: 16 },
    { header: 'Setor Owner', width: 16 },
    { header: 'Selisih Kas', width: 16 },
    { header: 'Petugas', width: 20 },
  ];
  styleHeaderRow(ws2.getRow(1), brandArgb);
  recap.dailyRows.forEach((d, idx) => {
    const rowIdx = idx + 2;
    const r = ws2.addRow([
      d.date,
      d.cust,
      d.hours,
      d.game,
      d.fnb,
      { formula: `D${rowIdx}+E${rowIdx}`, result: d.total },
      d.cashIn,
      d.expense,
      d.ownerDeposit,
      d.cashCounted ? d.cashDiff : 'Belum dihitung',
      d.petugas || '-',
    ]);
    r.getCell(3).numFmt = '0.0';
    [4, 5, 6, 7, 8, 9].forEach((ci) => (r.getCell(ci).numFmt = '"Rp"#,##0'));
    if (d.cashCounted) r.getCell(10).numFmt = '"Rp"#,##0';
    r.getCell(6).font = { bold: true };
    r.eachCell((c) => (c.border = borderThin));
  });
  if (recap.dailyRows.length) {
    const tr = ws2.addRow([
      'TOTAL',
      { formula: `SUM(B2:B${lastDailyRow})`, result: recap.totalCust },
      { formula: `SUM(C2:C${lastDailyRow})`, result: recap.totalHours },
      { formula: `SUM(D2:D${lastDailyRow})`, result: recap.totalGame },
      { formula: `SUM(E2:E${lastDailyRow})`, result: recap.totalFnb },
      { formula: `SUM(F2:F${lastDailyRow})`, result: recap.grandTotal },
      { formula: `SUM(G2:G${lastDailyRow})`, result: recap.dailyRows.reduce((s, d) => s + d.cashIn, 0) },
      { formula: `SUM(H2:H${lastDailyRow})`, result: recap.dailyRows.reduce((s, d) => s + d.expense, 0) },
      { formula: `SUM(I2:I${lastDailyRow})`, result: recap.totalOwnerDeposit },
      { formula: `SUM(J2:J${lastDailyRow})`, result: recap.totalCashVariance },
      '',
    ]);
    tr.getCell(3).numFmt = '0.0';
    [4, 5, 6, 7, 8, 9, 10].forEach((ci) => (tr.getCell(ci).numFmt = '"Rp"#,##0'));
    tr.eachCell((c) => {
      c.font = { bold: true, color: { argb: brandArgb } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      c.border = borderThin;
    });
  }

  // --- 3. Semua_Transaksi ---
  const ws3 = wb.addWorksheet('Semua_Transaksi', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws3.columns = [
    { header: 'Tanggal', width: 13 },
    { header: 'Meja', width: 9 },
    { header: 'Pelanggan', width: 20 },
    { header: 'Paket', width: 24 },
    { header: 'Jam', width: 9 },
    { header: 'Omzet Game', width: 16 },
    { header: 'F&B', width: 28 },
    { header: 'Omzet F&B', width: 15 },
    { header: 'Subtotal', width: 16 },
    { header: 'Pembayaran', width: 28 },
    { header: 'Catatan', width: 22 },
  ];
  styleHeaderRow(ws3.getRow(1), 'FF0F172A');
  recap.allTransactions.forEach((raw, idx) => {
    const t = recalcTransaction(raw);
    const rr = idx + 2;
    const r = ws3.addRow([
      raw.date,
      t.tableNumber || '-',
      t.customer,
      t.gameLabel,
      t.gameHours,
      t.gameTotal,
      t.fnbItems.map((x) => `${x.name} x${x.qty}`).join(', ') || '-',
      t.fnbTotal,
      { formula: `F${rr}+H${rr}`, result: t.subtotal },
      formatPaymentSummary(t),
      t.notes || '',
    ]);
    r.getCell(5).numFmt = '0.0';
    [6, 8, 9].forEach((ci) => (r.getCell(ci).numFmt = '"Rp"#,##0'));
    r.eachCell((c) => (c.border = borderThin));
  });

  // --- 4. Rekap_Kas (6th sheet with all period cash mutations) ---
  const wsKas = wb.addWorksheet('Rekap_Kas', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  wsKas.columns = [
    { header: 'Tanggal', width: 13 },
    { header: 'Jam', width: 11 },
    { header: 'Uraian / Keterangan', width: 38 },
    { header: 'Kategori', width: 24 },
    { header: 'Masuk (Debit)', width: 18 },
    { header: 'Keluar (Kredit)', width: 18 },
    { header: 'Petugas', width: 18 },
  ];
  styleHeaderRow(wsKas.getRow(1), 'FF0F172A');
  recap.allCashEntries.forEach((e) => {
    const r = wsKas.addRow([e.date, e.time, e.description, e.category, e.debit, e.credit, e.staff || '-']);
    [5, 6].forEach((ci) => (r.getCell(ci).numFmt = '"Rp"#,##0'));
    r.eachCell((c) => (c.border = borderThin));
  });
  if (recap.allCashEntries.length) {
    const tr = wsKas.addRow([
      'TOTAL',
      '',
      '',
      '',
      { formula: `SUM(E2:E${lastKasRow})`, result: recap.totalCashDebit },
      { formula: `SUM(F2:F${lastKasRow})`, result: recap.totalCashCredit },
      '',
    ]);
    [5, 6].forEach((ci) => (tr.getCell(ci).numFmt = '"Rp"#,##0'));
    tr.eachCell((c) => {
      c.font = { bold: true, color: { argb: brandArgb } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      c.border = borderThin;
    });
  }

  // --- 5. Rekap_FnB ---
  const ws4 = wb.addWorksheet('Rekap_FnB', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws4.columns = [
    { header: 'No', width: 6 },
    { header: 'Nama Item F&B', width: 32 },
    { header: 'Total Qty Terjual', width: 18 },
    { header: 'Total Pendapatan', width: 20 },
  ];
  styleHeaderRow(ws4.getRow(1), 'FFB45309');
  recap.fnbItems.forEach((it, idx) => {
    const r = ws4.addRow([idx + 1, it.name, it.qty, it.revenue]);
    r.getCell(1).alignment = { horizontal: 'center' };
    r.getCell(3).alignment = { horizontal: 'center' };
    r.getCell(4).numFmt = '"Rp"#,##0';
    r.eachCell((c) => (c.border = borderThin));
  });

  // --- 6. Rekap_Absensi ---
  const ws5 = wb.addWorksheet('Rekap_Absensi', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws5.columns = [
    { header: 'Tanggal', width: 13 },
    { header: 'Nama Karyawan', width: 22 },
    { header: 'Peran', width: 24 },
    { header: 'Shift', width: 22 },
    { header: 'Masuk', width: 10 },
    { header: 'Pulang', width: 10 },
    { header: 'Status', width: 12 },
  ];
  styleHeaderRow(ws5.getRow(1), brandArgb);
  recap.allAttendance.forEach((a) => {
    const r = ws5.addRow([a.date, a.name, a.role, a.shift, a.checkIn, a.checkOut, a.status]);
    r.eachCell((c) => (c.border = borderThin));
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `${safeSlug(branding.outletName)}-Rekap-${recap.startDate}_sd_${recap.endDate}.xlsx`;
  triggerDownload(blob, filename);
  return filename;
}

export function downloadVbaBasFile(reportDate: string, outletName = 'BIG MAHJONG'): string {
  const code = generateVbaModuleCode(reportDate, outletName);
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
  const filename = `${safeSlug(outletName)}-Macros-${reportDate}.bas`;
  triggerDownload(blob, filename);
  return filename;
}

export function downloadJsonBackup(
  state: DailyState,
  settings: AppSettings,
  archiveDays?: Record<string, DailyState>,
): string {
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      outlet: settings.branding.outletName,
      state,
      settings,
      ...(archiveDays ? { archiveDays } : {}),
    },
    null,
    2,
  );
  const blob = new Blob([payload], { type: 'application/json' });
  const filename = `${safeSlug(settings.branding.outletName)}-Backup-${state.date}.json`;
  triggerDownload(blob, filename);
  return filename;
}

export function downloadFilteredJsonBackup(
  payload: unknown,
  outletName: string,
  dateIso: string,
  suffix = '',
): string {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const tail = suffix ? `-${safeSlug(suffix)}` : '';
  const filename = `${safeSlug(outletName)}-Backup-${dateIso}${tail}.json`;
  triggerDownload(blob, filename);
  return filename;
}

export { triggerDownload };
