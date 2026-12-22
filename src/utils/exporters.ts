import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import {
  AppSettings,
  DailyState,
  OutletBranding,
  PrintConfig,
  RecapPeriodSummary,
} from '../types';
import {
  cleanAscii,
  computeCashReconciliation,
  computeSummary,
  formatIndoDate,
  formatPaymentSummary,
  generateVbaModuleCode,
  recalcTransaction,
  rp,
} from './operations';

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
  return (name || 'OUTLET')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'OUTLET';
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
  const sum = computeSummary(state.transactions);
  const rekon = computeCashReconciliation(state.cash, state.transactions);

  let y = margin;
  if (printConfig.showHeader) {
    y = drawPdfHeader(
      doc,
      branding,
      formatIndoDate(state.date),
      `Petugas: ${state.petugas || '-'}  |  Admin: ${state.admin || '-'}`,
      'LAPORAN OPERASIONAL, ABSENSI, CHECKLIST & PENUTUPAN OMZET HARIAN',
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

  if (printConfig.showSummary) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.setFontSize(9.5);
    doc.text('1. RINGKASAN OMZET HARIAN', margin, y);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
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
    const paySummary = Object.entries(sum.byPay)
      .map(([k, v]) => `${k}: ${rp(v)}`)
      .join('   |   ') || 'Belum ada transaksi';
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(7.8);
    doc.text(`Rekap Metode Bayar: ${cleanAscii(paySummary)}`, margin, y);
    y += 6;
  }

  if (printConfig.showTransactions) {
    if (y > pageH - 42) {
      doc.addPage();
      y = margin;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.setFontSize(9.5);
    doc.text('2. DETAIL TRANSAKSI PELANGGAN (LEMBAR KERJA)', margin, y);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4 },
      bodyStyles: { fontSize: 7.2, textColor: [30, 41, 59] },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.4 },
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
    y = getLastY() + 6;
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
      if (y > pageH - 40) {
        doc.addPage();
        y = margin;
      }
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.setFontSize(9.5);
      doc.text('3. RINCIAN PENJUALAN MAKANAN & MINUMAN (F&B)', margin, y);

      autoTable(doc, {
        startY: y + 2,
        margin: { left: margin, right: margin },
        theme: 'grid',
        headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 7.6 },
        bodyStyles: { fontSize: 7.5 },
        columnStyles: {
          0: { halign: 'center', cellWidth: 10 },
          3: { halign: 'center', cellWidth: 14 },
          4: { halign: 'right' },
          5: { halign: 'right', fontStyle: 'bold' },
        },
        head: [['No', 'Pelanggan', 'Item F&B', 'Qty', 'Harga Satuan', 'Total']],
        body: fnbRows,
      });
      y = getLastY() + 6;
    }
  }

  if (printConfig.showCashReconciliation) {
    if (y > pageH - 35) {
      doc.addPage();
      y = margin;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.setFontSize(9.5);
    doc.text('4. REKONSILIASI KAS LACI (CLOSING)', margin, y);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 7.8, halign: 'center' },
      bodyStyles: { fontSize: 8.2, halign: 'center' },
      head: [['Modal Awal', 'Cash Masuk', 'Pengeluaran', 'Kas Seharusnya', 'Uang Fisik Laci', 'Selisih / Status']],
      body: [[
        rp(rekon.modal),
        rp(rekon.cashIn),
        rp(rekon.expense),
        rp(rekon.expected),
        rp(rekon.actual),
        `${rp(rekon.diff)} (${rekon.status})`,
      ]],
    });
    y = getLastY() + 3;
    if (state.cash.note) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(7.6);
      doc.text(`Catatan Kas: ${cleanAscii(state.cash.note)}`, margin, y + 1);
      y += 5;
    } else {
      y += 3;
    }
  }

  if (printConfig.showAttendanceChecklist) {
    if (y > pageH - 45) {
      doc.addPage();
      y = margin;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.setFontSize(9.5);
    doc.text('5. ABSENSI KARYAWAN & CHECKLIST SOP', margin, y);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.6 },
      head: [['Nama Karyawan', 'Peran', 'Shift', 'Masuk', 'Pulang', 'Status']],
      body: state.attendance.length
        ? state.attendance.map((a) => [cleanAscii(a.name), cleanAscii(a.role), cleanAscii(a.shift), a.checkIn, a.checkOut, a.status])
        : [['Belum ada data absensi', '-', '-', '-', '-', '-']],
    });
    y = getLastY() + 3;

    const chkRows: string[][] = [];
    (['Buka', 'Tutup'] as const).forEach((mode) => {
      (settings.tasks[mode] || []).forEach((t) => {
        chkRows.push([mode, cleanAscii(t), state.checks[mode]?.[t] ? 'SELESAI' : 'BELUM']);
      });
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.5 },
      head: [['Sesi', 'Item Checklist Operasional', 'Status']],
      body: chkRows.length ? chkRows : [['-', 'Tidak ada checklist', '-']],
    });
    y = getLastY() + 6;
  }

  if (printConfig.showPhotos && state.photos.length) {
    if (y > pageH - 60) {
      doc.addPage();
      y = margin;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.setFontSize(9.5);
    doc.text('6. DOKUMENTASI FOTO', margin, y);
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
      if (y + rowH + 10 > pageH - margin) {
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
    if (y > pageH - 28) {
      doc.addPage();
      y = margin;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text('RIWAYAT KOREKSI AUDIT (OWNER)', margin, y);
    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      theme: 'plain',
      styles: { fontSize: 7.2, textColor: [71, 85, 105] },
      head: [['Waktu', 'Oleh', 'Catatan Koreksi']],
      body: state.auditLog.map((e) => [cleanAscii(e.timestamp), cleanAscii(e.actor), cleanAscii(e.reason)]),
    });
    y = getLastY() + 4;
  }

  if (printConfig.showSignatures) {
    if (y > pageH - 34) {
      doc.addPage();
      y = margin;
    }
    const sigY = Math.max(y + 6, pageH - margin - 26);
    const colW = usableW / 3;
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    ['Disiapkan Oleh (Kasir)', 'Diperiksa Oleh (Admin)', 'Disetujui Oleh (Owner)'].forEach(
      (label, idx) => {
        const cx = margin + colW * idx + colW / 2;
        doc.text(label, cx, sigY, { align: 'center' });
        doc.setDrawColor(148, 163, 184);
        doc.line(cx - 24, sigY + 15, cx + 24, sigY + 15);
        const name =
          idx === 0
            ? cleanAscii(state.petugas || '........................')
            : idx === 1
              ? cleanAscii(state.admin || '........................')
              : '........................';
        doc.setFontSize(7.5);
        doc.text(name, cx, sigY + 19.5, { align: 'center' });
        doc.setFontSize(8);
      },
    );
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(cleanAscii(printConfig.footerNote || ''), margin, pageH - 4.5);
    doc.text(`Halaman ${p} / ${pageCount}`, pageW - margin, pageH - 4.5, { align: 'right' });
  }

  const filename = `${safeSlug(branding.outletName)}-Laporan-${state.date}.pdf`;
  return { blob: doc.output('blob'), filename };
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
  const pageH = doc.internal.pageSize.getHeight();
  const margin = getMarginMm(printConfig.margins);
  const getLastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 32;

  let y = drawPdfHeader(
    doc,
    branding,
    `${recap.startDate} s/d ${recap.endDate}`,
    `Total ${recap.dayCount} hari tercatat  |  Dicetak otomatis`,
    'RINGKASAN EKSEKUTIF REKAP MINGGUAN / BULANAN',
    margin,
    pageW,
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setFontSize(9.5);
  doc.text('1. RINGKASAN KINERJA PERIODE', margin, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: primaryRgb, textColor: 255, fontSize: 8.2, halign: 'center' },
    bodyStyles: { fontSize: 8.6, halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
    head: [['Total Hari', 'Pelanggan', 'Total Jam Main', 'Omzet Game', 'Omzet F&B', 'GRAND TOTAL', 'Rata-rata / Hari', 'Total Selisih Kas']],
    body: [[
      String(recap.dayCount),
      String(recap.totalCust),
      `${recap.totalHours.toFixed(1)} jam`,
      rp(recap.totalGame),
      rp(recap.totalFnb),
      rp(recap.grandTotal),
      rp(recap.avgDailyRevenue),
      rp(recap.totalCashVariance),
    ]],
  });

  y = getLastY() + 6;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setFontSize(9.5);
  doc.text('2. DISTRIBUSI METODE PEMBAYARAN', margin, y);

  const payEntries = Object.entries(recap.byPay);
  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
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
  doc.text('3. RINCIAN HARIAN', margin, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.8, halign: 'center' },
    bodyStyles: { fontSize: 7.6 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
    head: [['Tanggal', 'Tamu', 'Jam', 'Omzet Game', 'Omzet F&B', 'Grand Total', 'Cash Masuk', 'Pengeluaran', 'Selisih Kas', 'Petugas']],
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
          rp(d.cashDiff),
          cleanAscii(d.petugas || '-'),
        ])
      : [['-', '-', '-', '-', '-', '-', '-', '-', '-', '-']],
  });

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(cleanAscii(`${branding.outletName} · Rekap Periode ${recap.startDate} s/d ${recap.endDate}`), margin, pageH - 4.5);
    doc.text(`Halaman ${p} / ${pageCount}`, pageW - margin, pageH - 4.5, { align: 'right' });
  }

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
  wb.creator = `${branding.outletName} Operasional`;
  wb.created = new Date();

  const sum = computeSummary(state.transactions);
  const rekon = computeCashReconciliation(state.cash, state.transactions);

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

  // --- SHEET 1: RINGKASAN HARIAN ---
  const ws1 = wb.addWorksheet('Ringkasan_Harian', {
    pageSetup,
    views: [{ showGridLines: true }],
  });
  ws1.columns = [{ width: 34 }, { width: 28 }, { width: 20 }];

  ws1.mergeCells('A1:C1');
  const titleCell = ws1.getCell('A1');
  titleCell.value = `${branding.outletName.toUpperCase()} — LAPORAN OPERASIONAL & OMZET HARIAN`;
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

  addSectionHeader(7, 'RINGKASAN OMZET', 'NILAI');
  const lastTxRow = Math.max(2, state.transactions.length + 1);
  const kpis: Array<[string, ExcelJS.CellValue, string]> = [
    ['Total Pelanggan', sum.totalCust, '#,##0'],
    [
      'Total Jam Bermain',
      state.transactions.length ? { formula: `SUM(Detail_Transaksi!E2:E${lastTxRow})`, result: sum.totalHours } : 0,
      '0.0',
    ],
    [
      'Total Omzet Permainan (Rp)',
      state.transactions.length ? { formula: `SUM(Detail_Transaksi!F2:F${lastTxRow})`, result: sum.totalGame } : 0,
      '"Rp"#,##0',
    ],
    [
      'Total Penjualan F&B (Rp)',
      state.transactions.length ? { formula: `SUM(Detail_Transaksi!H2:H${lastTxRow})`, result: sum.totalFnb } : 0,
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
  addSectionHeader(rowPtr++, 'REKAP METODE PEMBAYARAN', 'NOMINAL (Rp)');
  const payEntries = Object.entries(sum.byPay);
  if (payEntries.length === 0) {
    ws1.getRow(rowPtr++).values = ['Belum ada transaksi', 0];
  } else {
    payEntries.forEach(([method, amount]) => {
      const r = ws1.getRow(rowPtr++);
      r.getCell(1).value = method;
      r.getCell(2).value = amount;
      r.getCell(2).numFmt = '"Rp"#,##0';
      r.eachCell((c) => (c.border = borderThin));
    });
  }

  rowPtr += 1;
  addSectionHeader(rowPtr++, 'REKONSILIASI KAS LACI', 'NOMINAL (Rp)');
  const modalRow = rowPtr;
  const cashRows: Array<[string, ExcelJS.CellValue, string]> = [
    ['Modal Awal / Petty Cash', rekon.modal, '"Rp"#,##0'],
    ['Pemasukan Tunai (Cash)', rekon.cashIn, '"Rp"#,##0'],
    ['Pengeluaran Kas Operasional', rekon.expense, '"Rp"#,##0'],
    [
      'Kas Seharusnya di Laci',
      { formula: `B${modalRow}+B${modalRow + 1}-B${modalRow + 2}`, result: rekon.expected },
      '"Rp"#,##0',
    ],
    ['Uang Fisik Dihitung', rekon.actual, '"Rp"#,##0'],
    [
      'Selisih Kas (Fisik - Seharusnya)',
      { formula: `B${modalRow + 4}-B${modalRow + 3}`, result: rekon.diff },
      '"Rp"#,##0',
    ],
  ];
  cashRows.forEach(([k, v, fmt], idx) => {
    const r = ws1.getRow(rowPtr++);
    r.getCell(1).value = k;
    r.getCell(2).value = v;
    r.getCell(2).numFmt = fmt;
    if (idx === 5) {
      r.getCell(1).font = { bold: true };
      r.getCell(2).font = { bold: true, color: { argb: rekon.diff === 0 ? 'FF15803D' : 'FFB91C1C' } };
      r.getCell(3).value = rekon.status;
      r.getCell(3).font = { bold: true, color: { argb: rekon.diff === 0 ? 'FF15803D' : 'FFB91C1C' } };
    }
    r.eachCell((c) => (c.border = borderThin));
  });
  ws1.getRow(rowPtr).values = ['Catatan Kas', state.cash.note || '-'];

  // --- SHEET 2: DETAIL TRANSAKSI (A..K matching VBA module) ---
  const ws2 = wb.addWorksheet('Detail_Transaksi', {
    pageSetup,
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws2.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'Meja', key: 'tableNumber', width: 10 },
    { header: 'Nama Pelanggan', key: 'customer', width: 22 },
    { header: 'Paket Permainan', key: 'gameLabel', width: 26 },
    { header: 'Durasi (Jam)', key: 'gameHours', width: 12 },
    { header: 'Omzet Permainan', key: 'gameTotal', width: 18 },
    { header: 'Rincian F&B', key: 'fnbText', width: 32 },
    { header: 'Omzet F&B', key: 'fnbTotal', width: 16 },
    { header: 'Subtotal', key: 'subtotal', width: 18 },
    { header: 'Pembayaran (Split)', key: 'payment', width: 28 },
    { header: 'Catatan', key: 'notes', width: 24 },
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
    const r = ws2.addRow({
      no: i + 1,
      tableNumber: t.tableNumber || '-',
      customer: t.customer,
      gameLabel: t.gameLabel,
      gameHours: t.gameHours,
      gameTotal: t.gameTotal,
      fnbText: t.fnbItems.map((x) => `${x.name} (${x.qty})`).join(', ') || '-',
      fnbTotal: t.fnbTotal,
      subtotal: { formula: `F${rowIdx}+H${rowIdx}`, result: t.subtotal },
      payment: payStr,
      notes: t.notes || '',
    });
    r.height = 22;
    r.getCell(1).alignment = { horizontal: 'center' };
    r.getCell(2).alignment = { horizontal: 'center' };
    r.getCell(5).numFmt = '0.0';
    r.getCell(6).numFmt = '"Rp"#,##0';
    r.getCell(8).numFmt = '"Rp"#,##0';
    r.getCell(9).numFmt = '"Rp"#,##0';
    r.getCell(9).font = { bold: true };
    if (payStr.includes('Belum') || payStr.includes('Sisa')) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      });
    } else if (i % 2 === 1) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      });
    }
    r.eachCell((c) => (c.border = borderThin));
  });

  if (state.transactions.length) {
    const tr = ws2.addRow({
      no: '',
      tableNumber: '',
      customer: 'TOTAL',
      gameLabel: '',
      gameHours: { formula: `SUM(E2:E${lastTxRow})`, result: sum.totalHours },
      gameTotal: { formula: `SUM(F2:F${lastTxRow})`, result: sum.totalGame },
      fnbText: '',
      fnbTotal: { formula: `SUM(H2:H${lastTxRow})`, result: sum.totalFnb },
      subtotal: { formula: `SUM(I2:I${lastTxRow})`, result: sum.grandTotal },
      payment: '',
      notes: '',
    });
    tr.height = 24;
    tr.getCell(5).numFmt = '0.0';
    tr.getCell(6).numFmt = '"Rp"#,##0';
    tr.getCell(8).numFmt = '"Rp"#,##0';
    tr.getCell(9).numFmt = '"Rp"#,##0';
    tr.eachCell((c) => {
      c.font = { bold: true, color: { argb: brandArgb } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      c.border = borderThin;
    });
    ws2.autoFilter = `A1:K${lastTxRow}`;
  }

  // --- SHEET 3: RINCIAN F&B ---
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

  // --- SHEET 4: ABSENSI & CHECKLIST ---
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
  wb.creator = `${branding.outletName} Operasional`;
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

  // --- 1. Ringkasan_Periode ---
  const ws1 = wb.addWorksheet('Ringkasan_Periode', { pageSetup });
  ws1.columns = [{ width: 32 }, { width: 24 }, { width: 16 }];
  ws1.mergeCells('A1:C1');
  const t1 = ws1.getCell('A1');
  t1.value = `${branding.outletName.toUpperCase()} — REKAP PERIODE ${recap.startDate} s/d ${recap.endDate}`;
  t1.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  t1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brandArgb } };
  t1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws1.getRow(1).height = 30;

  const kpiRows: Array<[string, number, string]> = [
    ['Jumlah Hari Tercatat', recap.dayCount, '#,##0'],
    ['Total Pelanggan', recap.totalCust, '#,##0'],
    ['Total Jam Bermain', recap.totalHours, '0.0'],
    ['Total Omzet Permainan', recap.totalGame, '"Rp"#,##0'],
    ['Total Omzet F&B', recap.totalFnb, '"Rp"#,##0'],
    ['GRAND TOTAL OMZET', recap.grandTotal, '"Rp"#,##0'],
    ['Rata-rata Omzet / Hari', recap.avgDailyRevenue, '"Rp"#,##0'],
    ['Akumulasi Selisih Kas', recap.totalCashVariance, '"Rp"#,##0'],
  ];
  kpiRows.forEach(([k, v, fmt], idx) => {
    const r = ws1.getRow(idx + 3);
    r.getCell(1).value = k;
    r.getCell(2).value = v;
    r.getCell(2).numFmt = fmt;
    r.getCell(2).alignment = { horizontal: 'right' };
    if (idx === 5) {
      r.getCell(1).font = { bold: true, color: { argb: brandArgb } };
      r.getCell(2).font = { bold: true, color: { argb: brandArgb } };
      r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
      r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: softArgb } };
    }
    r.eachCell((c) => (c.border = borderThin));
  });

  const payHeaderRow = ws1.getRow(13);
  payHeaderRow.values = ['Metode Pembayaran', 'Total Nominal', 'Porsi (%)'];
  styleHeaderRow(payHeaderRow, 'FF0F172A');
  Object.entries(recap.byPay).forEach(([method, amount], i) => {
    const r = ws1.getRow(14 + i);
    r.getCell(1).value = method;
    r.getCell(2).value = amount;
    r.getCell(2).numFmt = '"Rp"#,##0';
    r.getCell(3).value = recap.grandTotal > 0 ? amount / recap.grandTotal : 0;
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
    { header: 'Pengeluaran', width: 16 },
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
      d.cashDiff,
      d.petugas || '-',
    ]);
    r.getCell(3).numFmt = '0.0';
    [4, 5, 6, 7, 8, 9].forEach((ci) => (r.getCell(ci).numFmt = '"Rp"#,##0'));
    r.getCell(6).font = { bold: true };
    r.eachCell((c) => (c.border = borderThin));
  });
  if (recap.dailyRows.length) {
    const last = recap.dailyRows.length + 1;
    const tr = ws2.addRow([
      'TOTAL',
      { formula: `SUM(B2:B${last})`, result: recap.totalCust },
      { formula: `SUM(C2:C${last})`, result: recap.totalHours },
      { formula: `SUM(D2:D${last})`, result: recap.totalGame },
      { formula: `SUM(E2:E${last})`, result: recap.totalFnb },
      { formula: `SUM(F2:F${last})`, result: recap.grandTotal },
      { formula: `SUM(G2:G${last})`, result: recap.dailyRows.reduce((s, d) => s + d.cashIn, 0) },
      { formula: `SUM(H2:H${last})`, result: recap.dailyRows.reduce((s, d) => s + d.expense, 0) },
      { formula: `SUM(I2:I${last})`, result: recap.totalCashVariance },
      '',
    ]);
    tr.getCell(3).numFmt = '0.0';
    [4, 5, 6, 7, 8, 9].forEach((ci) => (tr.getCell(ci).numFmt = '"Rp"#,##0'));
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
  recap.allTransactions.forEach((raw) => {
    const t = recalcTransaction(raw);
    const r = ws3.addRow([
      raw.date,
      t.tableNumber || '-',
      t.customer,
      t.gameLabel,
      t.gameHours,
      t.gameTotal,
      t.fnbItems.map((x) => `${x.name} x${x.qty}`).join(', ') || '-',
      t.fnbTotal,
      t.subtotal,
      formatPaymentSummary(t),
      t.notes || '',
    ]);
    r.getCell(5).numFmt = '0.0';
    [6, 8, 9].forEach((ci) => (r.getCell(ci).numFmt = '"Rp"#,##0'));
    r.eachCell((c) => (c.border = borderThin));
  });

  // --- 4. Rekap_FnB ---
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

  // --- 5. Rekap_Absensi ---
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

export { triggerDownload };
