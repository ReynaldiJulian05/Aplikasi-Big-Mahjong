import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Archive,
  Download,
  FileSpreadsheet,
  FileText,
  LockOpen,
  Mail,
  Printer,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import { AppSettings, DailyState, MarginPreset, PageOrientation, PaperSize, PrintConfig } from '../types';
import {
  downloadJsonBackup,
  downloadVbaBasFile,
  exportStyledExcel,
  generatePdfBlob,
  triggerDownload,
  verifyAndMergeTwoStagePdf,
} from '../utils/exporters';
import { saveHybridTxtFile } from '../utils/txtArchive';
import { OwnerPinModal } from './OwnerPinModal';

interface PrintExportModalProps {
  open: boolean;
  onClose: () => void;
  state: DailyState;
  settings: AppSettings;
  printConfig: PrintConfig;
  onChangePrintConfig: (cfg: PrintConfig) => void;
  onImportBackup: (payload: { state?: Partial<DailyState>; settings?: AppSettings }) => void;
  onOpenArchive?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const PrintExportModal: React.FC<PrintExportModalProps> = ({
  open,
  onClose,
  state,
  settings,
  printConfig,
  onChangePrintConfig,
  onImportBackup,
  onOpenArchive,
  onNotify,
}) => {
  const [exportingExcel, setExportingExcel] = useState(false);
  const [mergingPdf, setMergingPdf] = useState(false);
  const [morningPdfFile, setMorningPdfFile] = useState<File | null>(null);
  const [morningPdfBytes, setMorningPdfBytes] = useState<ArrayBuffer | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideGranted, setOverrideGranted] = useState(false);
  const [lastPdf, setLastPdf] = useState<{ blob: Blob; filename: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const morningPdfInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const outletName = settings.branding.outletName;

  const handleMorningFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    setMorningPdfFile(file);
    setMorningPdfBytes(buf);
    onNotify('info', `PDF Absen Pagi dipilih: ${file.name}`);
  };

  const handleExportTwoStagePdf = async (allowOverride = overrideGranted) => {
    setMergingPdf(true);
    try {
      const closing = generatePdfBlob(state, settings, printConfig);
      const merged = await verifyAndMergeTwoStagePdf(
        closing.blob,
        morningPdfBytes,
        state.date,
        outletName,
        allowOverride,
      );
      setLastPdf({ blob: merged.blob, filename: merged.filename });
      triggerDownload(merged.blob, merged.filename);
      onNotify('success', `${merged.message} (${merged.pageCount} halaman)`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setMergingPdf(false);
    }
  };

  const handleSaveTxt = async () => {
    try {
      const res = await saveHybridTxtFile(state, outletName, true);
      onNotify(
        'success',
        `Arsip ringan .txt tersimpan (${res.filename}).`,
      );
    } catch (err) {
      onNotify('error', `Gagal menyimpan .txt: ${(err as Error).message}`);
    }
  };

  const handleExportPdf = () => {
    try {
      const result = generatePdfBlob(state, settings, printConfig);
      setLastPdf(result);
      triggerDownload(result.blob, result.filename);
      onNotify('success', `PDF berhasil dibuat & diunduh: ${result.filename}`);
    } catch (err) {
      onNotify('error', `Gagal membuat PDF: ${(err as Error).message}`);
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const filename = await exportStyledExcel(state, settings, printConfig);
      onNotify('success', `Excel (.xlsx) dengan rumus & tata letak cetak diunduh: ${filename}`);
    } catch (err) {
      onNotify('error', `Gagal membuat Excel: ${(err as Error).message}`);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleSharePdf = async () => {
    const target = lastPdf || generatePdfBlob(state, settings, printConfig);
    setLastPdf(target);
    const file = new File([target.blob], target.filename, { type: 'application/pdf' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Laporan ${outletName} ${state.date}`,
          text: `Laporan operasional harian ${outletName} tanggal ${state.date}.`,
        });
        return;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
    triggerDownload(target.blob, target.filename);
    onNotify('info', `File PDF diunduh (${target.filename}), siap dilampirkan.`);
  };

  const handleEmailPdf = () => {
    const subject = encodeURIComponent(`Laporan Harian ${outletName} ${state.date}`);
    const body = encodeURIComponent(
      `Terlampir laporan operasional harian ${outletName} tanggal ${state.date}. Mohon lampirkan file PDF dari folder Unduhan.`,
    );
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const handleBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.state || parsed.settings) {
        onImportBackup(parsed);
        onNotify('success', 'Cadangan JSON berhasil dipulihkan (tanggal tetap real-time).');
      } else {
        onNotify('error', 'Format file cadangan JSON tidak valid.');
      }
    } catch {
      onNotify('error', 'Gagal membaca file cadangan JSON.');
    }
  };

  const toggle = (key: keyof PrintConfig) => {
    onChangePrintConfig({ ...printConfig, [key]: !printConfig[key] });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-6 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Export dan Tata Letak Cetak"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Export Laporan &amp; Tata Letak Halaman Cetak
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              100% offline — branding <span className="font-semibold text-slate-700">{outletName}</span> diterapkan otomatis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog export"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto sheet-scroll space-y-5">
          {/* One-Click Export Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={handleExportPdf}
              className="flex items-center justify-center gap-2 px-3 py-3 text-xs sm:text-sm font-semibold rounded-xl text-white transition-opacity hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
            >
              <FileText className="w-4 h-4 shrink-0" />
              Export PDF Harian
            </button>
            <button
              type="button"
              disabled={exportingExcel}
              onClick={handleExportExcel}
              className="flex items-center justify-center gap-2 px-3 py-3 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              {exportingExcel ? 'Memproses...' : 'Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={handleSaveTxt}
              className="flex items-center justify-center gap-2 px-3 py-3 text-xs sm:text-sm font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              Arsip .txt Ringan
            </button>
          </div>

          {/* 2-Stage PDF Verification & Merge Panel */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Alur PDF 2-Tahap (Gabung Bukti Absen Pagi)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Unggah PDF Tahap 1 (<code className="font-mono">Absen-Pagi-{state.date}.pdf</code>) untuk diverifikasi dan digabung menjadi Laporan Lengkap.
                </p>
              </div>
              {overrideGranted && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Override Admin Aktif
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={morningPdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={handleMorningFilePick}
              />
              <button
                type="button"
                onClick={() => morningPdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {morningPdfFile ? morningPdfFile.name : 'Pilih PDF Absen Pagi'}
              </button>
              <button
                type="button"
                disabled={mergingPdf}
                onClick={() => handleExportTwoStagePdf(overrideGranted)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {mergingPdf ? 'Menggabungkan...' : 'Gabung & Cetak Laporan Lengkap'}
              </button>
              <button
                type="button"
                onClick={() => setOverrideOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                <LockOpen className="w-3.5 h-3.5" />
                Override PIN Admin
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSharePdf}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              Bagikan PDF
            </button>
            <button
              type="button"
              onClick={handleEmailPdf}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              Email
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                setTimeout(() => window.print(), 150);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              Cetak
            </button>
            <button
              type="button"
              onClick={() => {
                const fn = downloadVbaBasFile(state.date, outletName);
                onNotify('success', `Modul VBA diunduh: ${fn}`);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              VBA (.bas)
            </button>
            {onOpenArchive && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenArchive();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-900 text-slate-900 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Archive className="w-3.5 h-3.5 shrink-0" />
                Rekap Multi-Periode
              </button>
            )}
          </div>

          {/* Page Setup Options */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-xs font-bold text-slate-900">Pengaturan Halaman Cetak</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="paperSize" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ukuran Kertas
                </label>
                <select
                  id="paperSize"
                  value={printConfig.paperSize}
                  onChange={(e) =>
                    onChangePrintConfig({
                      ...printConfig,
                      paperSize: e.target.value as PaperSize,
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="f4">F4 / Folio (215 × 330 mm)</option>
                  <option value="letter">Letter (216 × 279 mm)</option>
                  <option value="legal">Legal (216 × 356 mm)</option>
                </select>
              </div>
              <div>
                <label htmlFor="orientation" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Orientasi
                </label>
                <select
                  id="orientation"
                  value={printConfig.orientation}
                  onChange={(e) =>
                    onChangePrintConfig({
                      ...printConfig,
                      orientation: e.target.value as PageOrientation,
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="landscape">Landscape (Mendatar)</option>
                  <option value="portrait">Portrait (Tegak)</option>
                </select>
              </div>
              <div>
                <label htmlFor="margins" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Margin Halaman
                </label>
                <select
                  id="margins"
                  value={printConfig.margins}
                  onChange={(e) =>
                    onChangePrintConfig({
                      ...printConfig,
                      margins: e.target.value as MarginPreset,
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="narrow">Sempit (8 mm)</option>
                  <option value="normal">Normal (12 mm)</option>
                  <option value="wide">Lebar (18 mm)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={printConfig.fitToOnePage}
                onChange={() => toggle('fitToOnePage')}
                className="w-4 h-4 rounded"
              />
              Sesuaikan skala lembar Excel otomatis ke 1 halaman lebar (Fit to Page)
            </label>

            <div>
              <span className="block text-[11px] font-semibold text-slate-600 mb-2">
                Bagian Laporan yang Disertakan
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                {(
                  [
                    ['showHeader', `Header Brand ${outletName}`],
                    ['showSummary', 'Ringkasan Omzet & Metode Bayar'],
                    ['showTransactions', 'Detail Transaksi (Meja, Split & Catatan)'],
                    ['showFnbDetail', 'Rincian Item F&B'],
                    ['showCashReconciliation', 'Rekonsiliasi Kas Laci'],
                    ['showAttendanceChecklist', 'Absensi & Checklist SOP'],
                    ['showPhotos', 'Lampiran Dokumentasi Foto'],
                    ['showSignatures', 'Kolom Tanda Tangan (3 Pihak)'],
                  ] as Array<[keyof PrintConfig, string]>
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(printConfig[key])}
                      onChange={() => toggle(key)}
                      className="w-4 h-4 rounded"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="footerNote" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Catatan Kaki (Footer PDF)
              </label>
              <input
                id="footerNote"
                value={printConfig.footerNote}
                onChange={(e) =>
                  onChangePrintConfig({ ...printConfig, footerNote: e.target.value })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Offline JSON Backup */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-xs font-bold text-slate-900 mb-1">Cadangan Offline (JSON)</h3>
            <p className="text-[11px] text-slate-500 mb-2.5">
              Simpan seluruh data &amp; katalog custom ke file lokal, atau pulihkan di perangkat lain.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const fn = downloadJsonBackup(state, settings);
                  onNotify('success', `Cadangan JSON diunduh: ${fn}`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Cadangan JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleBackupImport}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Pulihkan dari JSON
              </button>
            </div>
          </div>
        </div>
      </div>
      <OwnerPinModal
        open={overrideOpen}
        existingPinHash={settings.ownerPinHash}
        targetDate={state.date}
        onClose={() => setOverrideOpen(false)}
        onUnlock={(_reason) => {
          setOverrideOpen(false);
          setOverrideGranted(true);
          onNotify('info', 'Override PIN Admin disetujui. Anda dapat mencetak Laporan Lengkap sekarang.');
        }}
      />
    </div>
  );
};
