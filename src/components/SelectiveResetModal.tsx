import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AppSettings, DailyState } from '../types';
import { formatIndoDate, isCashPhysicallyCounted, rp } from '../utils/operations';
import {
  countSelectedResetSections,
  describeResetSummary,
  EMPTY_RESET_OPTIONS,
  PRESET_TODAY_ALL,
  PRESET_TX_AND_CASH,
  SelectiveResetOptions,
  TOTAL_RESET_SECTIONS,
} from '../utils/selectiveReset';

interface SelectiveResetModalProps {
  open: boolean;
  daily: DailyState;
  settings: AppSettings;
  pastArchiveCount: number;
  onClose: () => void;
  onConfirmReset: (options: SelectiveResetOptions) => void;
}

interface ResetItemConfig {
  key: keyof SelectiveResetOptions;
  label: string;
  desc: string;
  meta: string;
  danger?: boolean;
}

export const SelectiveResetModal: React.FC<SelectiveResetModalProps> = ({
  open,
  daily,
  settings,
  pastArchiveCount,
  onClose,
  onConfirmReset,
}) => {
  const [opts, setOpts] = useState<SelectiveResetOptions>({ ...EMPTY_RESET_OPTIONS });
  const [confirming, setConfirming] = useState(false);

  const selectedCount = useMemo(() => countSelectedResetSections(opts), [opts]);
  const keptCount = TOTAL_RESET_SECTIONS - selectedCount;
  const selectedLabels = useMemo(() => describeResetSummary(opts), [opts]);

  const checksBukaDone = Object.values(daily.checks.Buka || {}).filter(Boolean).length;
  const checksTutupDone = Object.values(daily.checks.Tutup || {}).filter(Boolean).length;
  const manualCashCount = (daily.cashEntries || []).filter((e) => !e.isAutoCash).length;

  const dailyItems: ResetItemConfig[] = [
    {
      key: 'transactions',
      label: 'Transaksi Pelanggan (Lembar Kerja)',
      desc: 'Menghapus semua baris transaksi meja, permainan, F&B, dan split bill hari ini.',
      meta: `${daily.transactions.length} baris`,
    },
    {
      key: 'cashMutations',
      label: 'Mutasi Buku Kas & Hitung Fisik Laci',
      desc: 'Mengosongkan mutasi kas manual, catatan rekonsiliasi, dan angka uang fisik laci.',
      meta: isCashPhysicallyCounted(daily.cash)
        ? `${manualCashCount} mutasi · fisik ${rp(daily.cash.actual)}`
        : `${manualCashCount} mutasi · fisik belum dihitung`,
    },
    {
      key: 'cashOpeningBalance',
      label: 'Saldo Awal Kas',
      desc: 'Mengembalikan Saldo Awal Kas hari ini ke nilai default (Rp200.000).',
      meta: `Saat ini ${rp(daily.cash.modal)}`,
    },
    {
      key: 'petugasAdmin',
      label: 'Nama Petugas & Admin / Penanggung Jawab',
      desc: 'Mengosongkan input petugas jaga dan supervisor pada tanggal aktif.',
      meta: daily.petugas || daily.admin ? `${daily.petugas || '-'} / ${daily.admin || '-'}` : 'Kosong',
    },
    {
      key: 'attendanceGeo',
      label: 'Data Absensi Karyawan & Titik GPS',
      desc: 'Menghapus daftar hadir shift dan koordinat lokasi absen hari ini.',
      meta: `${daily.attendance.length} hadir${daily.geo ? ' · GPS ada' : ''}`,
    },
    {
      key: 'checksBukaStatus',
      label: 'Status Centang Checklist Pagi',
      desc: 'Melepas tanda centang pagi saja; daftar item checklist custom tetap utuh.',
      meta: `${checksBukaDone} / ${settings.tasks.Buka.length} tercentang`,
    },
    {
      key: 'checksTutupStatus',
      label: 'Status Centang Checklist Penutupan',
      desc: 'Melepas tanda centang penutupan saja; daftar item checklist custom tetap utuh.',
      meta: `${checksTutupDone} / ${settings.tasks.Tutup.length} tercentang`,
    },
    {
      key: 'photos',
      label: 'Dokumentasi Foto Hari Ini',
      desc: 'Menghapus foto ber-watermark pada tanggal operasional aktif.',
      meta: `${daily.photos.length} foto`,
    },
  ];

  const catalogItems: ResetItemConfig[] = [
    {
      key: 'gamePackages',
      label: 'Daftar Paket Permainan',
      desc: 'Mengembalikan paket meja/jam bermain ke bawaan awal aplikasi.',
      meta: `${settings.gamePackages.length} paket`,
    },
    {
      key: 'fnbMenu',
      label: 'Master Menu & Stok F&B',
      desc: 'Mengembalikan daftar menu, harga, dan stok awal F&B ke bawaan awal.',
      meta: `${settings.fnbMenu.length} menu`,
    },
    {
      key: 'customChecklists',
      label: 'Daftar Item Checklist Custom (Pagi & Tutup)',
      desc: 'Mengembalikan seluruh item SOP pagi & tutup ke daftar default (ikut mengosongkan centang).',
      meta: `${settings.tasks.Buka.length + settings.tasks.Tutup.length} item`,
    },
    {
      key: 'branding',
      label: 'Branding Outlet (Nama, Tagline, Logo, Warna)',
      desc: 'Mengembalikan identitas outlet ke tampilan awal BIG MAHJONG.',
      meta: settings.branding.outletName,
    },
    {
      key: 'ownerPin',
      label: 'Hapus PIN Owner',
      desc: 'Menghapus kunci PIN Owner sehingga arsip dapat dibuatkan PIN baru.',
      meta: settings.ownerPinHash ? 'Aktif' : 'Belum diatur',
      danger: true,
    },
  ];

  const archiveItems: ResetItemConfig[] = [
    {
      key: 'pastArchives',
      label: 'Arsip Laporan Hari-Hari Sebelumnya',
      desc: 'Menghapus seluruh laporan tanggal lain dari localStorage & IndexedDB (hari ini tetap mengikuti pilihan di atas).',
      meta: `${pastArchiveCount} hari tersimpan`,
      danger: true,
    },
  ];

  if (!open) return null;

  const toggle = (key: keyof SelectiveResetOptions) => {
    setConfirming(false);
    setOpts((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (preset: SelectiveResetOptions) => {
    setConfirming(false);
    setOpts({ ...preset });
  };

  const handleClose = () => {
    setConfirming(false);
    setOpts({ ...EMPTY_RESET_OPTIONS });
    onClose();
  };

  const handleExecute = () => {
    if (selectedCount === 0) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    onConfirmReset(opts);
    setConfirming(false);
    setOpts({ ...EMPTY_RESET_OPTIONS });
    onClose();
  };

  const renderGroup = (title: string, subtitle: string, items: ResetItemConfig[]) => (
    <section className="space-y-2">
      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-900">{title}</h4>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
        {items.map((item) => {
          const checked = opts[item.key];
          return (
            <label
              key={item.key}
              className={`flex items-start gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                checked
                  ? item.danger
                    ? 'bg-red-50/70'
                    : 'bg-amber-50/60'
                  : 'hover:bg-slate-50'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(item.key)}
                className="mt-0.5 w-4 h-4 rounded accent-red-700 shrink-0 cursor-pointer"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-slate-900">{item.label}</span>
                  <span
                    className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                      checked
                        ? item.danger
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-900'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {checked ? 'Akan direset' : `Tetap · ${item.meta}`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.desc}</p>
              </div>
            </label>
          );
        })}
      </div>
    </section>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="selective-reset-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="animate-modal-in bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-50 text-red-700 border border-red-200 flex items-center justify-center shrink-0">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 id="selective-reset-title" className="text-sm font-bold text-slate-900">
                Mode Reset Terpilih (Selective Reset)
              </h3>
              <p className="text-[11px] text-slate-500">
                Pilih hanya bagian yang ingin direset pada <span className="font-semibold text-slate-700">{formatIndoDate(daily.date)}</span>. Bagian lain tetap aman.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup dialog reset terpilih"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Presets & live status */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset(PRESET_TX_AND_CASH)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Hanya Transaksi &amp; Kas
            </button>
            <button
              type="button"
              onClick={() => applyPreset(PRESET_TODAY_ALL)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Semua Data Hari Ini
            </button>
            <button
              type="button"
              onClick={() => applyPreset(EMPTY_RESET_OPTIONS)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-600 hover:bg-slate-200/60 cursor-pointer"
            >
              Hapus Pilihan
            </button>
          </div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold">
            <span className={selectedCount > 0 ? 'text-red-700' : 'text-slate-500'}>
              {selectedCount} direset
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              {keptCount} dipertahankan
            </span>
          </div>
        </div>

        {/* Scrollable Checklists */}
        <div className="p-5 overflow-y-auto sheet-scroll space-y-5">
          {renderGroup(
            '1. Data Hari Operasional Aktif',
            'Centang bagian harian yang ingin dikosongkan. Katalog dan arsip hari lain tidak tersentuh.',
            dailyItems,
          )}
          {renderGroup(
            '2. Katalog, Checklist Custom & Pengaturan',
            'Default tidak dicentang. Centang hanya jika ingin mengembalikan ke pengaturan bawaan.',
            catalogItems,
          )}
          {renderGroup(
            '3. Arsip Laporan Tersimpan',
            'Saran: unduh file .txt di tab Arsip sebelum menghapus arsip hari sebelumnya.',
            archiveItems,
          )}

          {confirming && selectedCount > 0 && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 flex items-start gap-2.5 text-xs text-red-900">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Konfirmasi Reset {selectedCount} Bagian Terpilih</p>
                <p className="text-[11px] text-red-800 leading-relaxed">
                  Akan direset: <strong>{selectedLabels.join(', ')}</strong>.{' '}
                  {keptCount} bagian lainnya tetap aman dan tidak berubah.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-slate-500">
            {selectedCount === 0
              ? 'Pilih minimal 1 bagian di atas untuk mengaktifkan reset.'
              : confirming
                ? 'Klik sekali lagi untuk menjalankan reset terpilih.'
                : 'Hanya bagian bertanda centang yang akan direset.'}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            {confirming && (
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Kembali
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleExecute}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                confirming ? 'bg-red-700 hover:bg-red-800' : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {confirming ? <CheckCircle2 className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
              {confirming ? 'Ya, Reset Bagian Terpilih' : `Reset ${selectedCount} Bagian`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
