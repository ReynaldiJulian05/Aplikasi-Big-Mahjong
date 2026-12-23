import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileJson,
  Filter,
  Upload,
} from 'lucide-react';
import { AppSettings, DailyState } from '../types';
import {
  BackupCategories,
  BackupDateFilterMode,
  BackupRestoreMode,
  buildFilteredBackupPayload,
  countSelectedBackupCategories,
  createAllBackupCategories,
  hasAnySelectedBackupCategory,
  parseAndInspectJsonBackup,
  ParsedBackupSummary,
} from '../utils/jsonBackup';
import { downloadFilteredJsonBackup } from '../utils/exporters';

interface JsonBackupPanelProps {
  currentState: DailyState;
  settings: AppSettings;
  archiveDays: Record<string, DailyState>;
  exportCategories: BackupCategories;
  onChangeExportCategories: (next: BackupCategories) => void;
  exportDateFilter: BackupDateFilterMode;
  onChangeExportDateFilter: (next: BackupDateFilterMode) => void;
  onRestoreBackup: (args: {
    summary: ParsedBackupSummary;
    categories: BackupCategories;
    dateFilterMode: BackupDateFilterMode;
    customDates: string[];
    restoreMode: BackupRestoreMode;
  }) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface CategoryItemMeta {
  key: keyof BackupCategories;
  label: string;
  desc: string;
  group: 'daily' | 'settings';
}

const CATEGORY_META: CategoryItemMeta[] = [
  {
    key: 'transactions',
    label: 'Transaksi & Pembayaran',
    desc: 'Semua baris meja, paket, F&B, split bill & catatan',
    group: 'daily',
  },
  {
    key: 'cashLedger',
    label: 'Buku Kas & Rekonsiliasi',
    desc: 'Saldo awal, mutasi masuk/keluar, setoran & fisik laci',
    group: 'daily',
  },
  {
    key: 'attendanceAndChecklist',
    label: 'Absensi & Checklist SOP',
    desc: 'Petugas, admin, absensi, status centang & audit log',
    group: 'daily',
  },
  {
    key: 'photos',
    label: 'Foto Dokumentasi',
    desc: 'Nonaktifkan agar ukuran file backup jauh lebih kecil',
    group: 'daily',
  },
  {
    key: 'gamePackages',
    label: 'Paket Permainan',
    desc: 'Daftar paket Regular, VIP & harga custom',
    group: 'settings',
  },
  {
    key: 'fnbMenu',
    label: 'Menu & Stok F&B',
    desc: 'Master harga menu & stok harian',
    group: 'settings',
  },
  {
    key: 'customChecklists',
    label: 'Template Checklist Buka & Tutup',
    desc: 'Daftar item SOP yang dapat dikustomisasi',
    group: 'settings',
  },
  {
    key: 'brandingAndPrefs',
    label: 'Branding, Logo & PIN',
    desc: 'Nama outlet, tema warna, PIN Owner & batas kuota',
    group: 'settings',
  },
];

function formatExportTime(iso: string): string {
  if (!iso) return 'Tidak tercatat';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const JsonBackupPanel: React.FC<JsonBackupPanelProps> = ({
  currentState,
  settings,
  archiveDays,
  exportCategories,
  onChangeExportCategories,
  exportDateFilter,
  onChangeExportDateFilter,
  onRestoreBackup,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [modeTab, setModeTab] = useState<'export' | 'import'>('import');
  const [loadedFileName, setLoadedFileName] = useState('');
  const [importError, setImportError] = useState('');
  const [summary, setSummary] = useState<ParsedBackupSummary | null>(null);
  const [importCategories, setImportCategories] = useState<BackupCategories>(
    createAllBackupCategories(true),
  );
  const [importDateMode, setImportDateMode] = useState<BackupDateFilterMode>('all');
  const [importCustomDates, setImportCustomDates] = useState<string[]>([]);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('replace');

  const liveCounts = useMemo(() => {
    const allDays = Object.values(archiveDays);
    const hasCurrent = Boolean(archiveDays[currentState.date]);
    const list = hasCurrent ? allDays : [currentState, ...allDays];
    return {
      dayCount: list.length,
      transactions: list.reduce((s, d) => s + d.transactions.length, 0),
      cashEntries: list.reduce((s, d) => s + (d.cashEntries?.length || 0), 0),
      attendance: list.reduce((s, d) => s + d.attendance.length, 0),
      photos: list.reduce((s, d) => s + d.photos.length, 0),
      gamePackages: settings.gamePackages.length,
      fnbMenu: settings.fnbMenu.length,
      tasks: settings.tasks.Buka.length + settings.tasks.Tutup.length,
    };
  }, [archiveDays, currentState, settings]);

  const handleToggleExportCat = (key: keyof BackupCategories) => {
    onChangeExportCategories({
      ...exportCategories,
      [key]: !exportCategories[key],
    });
  };

  const handleExportPreset = (preset: 'all' | 'lite' | 'settings' | 'none') => {
    if (preset === 'all') {
      onChangeExportCategories(createAllBackupCategories(true));
      onChangeExportDateFilter('all');
    } else if (preset === 'lite') {
      onChangeExportCategories({
        ...createAllBackupCategories(true),
        photos: false,
      });
    } else if (preset === 'settings') {
      onChangeExportCategories({
        transactions: false,
        cashLedger: false,
        attendanceAndChecklist: false,
        photos: false,
        gamePackages: true,
        fnbMenu: true,
        customChecklists: true,
        brandingAndPrefs: true,
      });
    } else {
      onChangeExportCategories(createAllBackupCategories(false));
    }
  };

  const handleDownloadSelectedBackup = () => {
    if (!hasAnySelectedBackupCategory(exportCategories)) {
      onNotify('error', 'Pilih minimal 1 kategori untuk diekspor ke file backup JSON.');
      return;
    }
    const payload = buildFilteredBackupPayload(
      currentState,
      settings,
      archiveDays,
      exportCategories,
      exportDateFilter,
    );
    const selectedCount = countSelectedBackupCategories(exportCategories);
    const suffix =
      selectedCount === 8 && exportDateFilter === 'all'
        ? ''
        : !exportCategories.photos && selectedCount === 7
          ? 'Tanpa-Foto'
          : 'Terpilih';
    const filename = downloadFilteredJsonBackup(
      payload,
      settings.branding.outletName,
      currentState.date,
      suffix,
    );
    onNotify('success', `Backup JSON terpilih berhasil diunduh (${filename}).`);
  };

  const handlePickJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    try {
      const text = await file.text();
      const parsed = parseAndInspectJsonBackup(text);
      setSummary(parsed);
      setLoadedFileName(file.name);
      // Pre-check only categories that actually exist inside this JSON backup
      setImportCategories({ ...parsed.available });
      setImportDateMode('all');
      setImportCustomDates(parsed.archiveDates);
      onNotify('info', `File backup terbaca: ${file.name}`);
    } catch (err) {
      setSummary(null);
      setLoadedFileName('');
      setImportError((err as Error).message);
      onNotify('error', (err as Error).message);
    }
  };

  const handleImportPreset = (preset: 'available' | 'lite' | 'settings' | 'none') => {
    if (!summary) return;
    if (preset === 'available') {
      setImportCategories({ ...summary.available });
    } else if (preset === 'lite') {
      setImportCategories({ ...summary.available, photos: false });
    } else if (preset === 'settings') {
      setImportCategories({
        transactions: false,
        cashLedger: false,
        attendanceAndChecklist: false,
        photos: false,
        gamePackages: summary.available.gamePackages,
        fnbMenu: summary.available.fnbMenu,
        customChecklists: summary.available.customChecklists,
        brandingAndPrefs: summary.available.brandingAndPrefs,
      });
    } else {
      setImportCategories(createAllBackupCategories(false));
    }
  };

  const toggleCustomImportDate = (d: string) => {
    setImportCustomDates((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  };

  const handleConfirmRestore = () => {
    if (!summary) return;
    if (!hasAnySelectedBackupCategory(importCategories)) {
      onNotify('error', 'Pilih minimal 1 kategori untuk dipulihkan dari file JSON.');
      return;
    }
    const dailySelected =
      importCategories.transactions ||
      importCategories.cashLedger ||
      importCategories.attendanceAndChecklist ||
      importCategories.photos;
    if (dailySelected && importDateMode === 'custom' && importCustomDates.length === 0) {
      onNotify('error', 'Pilih minimal 1 tanggal pada filter tanggal.');
      return;
    }
    onRestoreBackup({
      summary,
      categories: importCategories,
      dateFilterMode: importDateMode,
      customDates: importCustomDates,
      restoreMode,
    });
  };

  const getLiveBadge = (key: keyof BackupCategories): string => {
    if (key === 'transactions') return `${liveCounts.transactions} trx`;
    if (key === 'cashLedger') return `${liveCounts.cashEntries} mutasi`;
    if (key === 'attendanceAndChecklist') return `${liveCounts.attendance} absen`;
    if (key === 'photos') return `${liveCounts.photos} foto`;
    if (key === 'gamePackages') return `${liveCounts.gamePackages} paket`;
    if (key === 'fnbMenu') return `${liveCounts.fnbMenu} menu`;
    if (key === 'customChecklists') return `${liveCounts.tasks} item`;
    return settings.branding.outletName;
  };

  const getImportBadge = (key: keyof BackupCategories): string => {
    if (!summary) return '';
    if (key === 'transactions') return `${summary.counts.transactions} trx`;
    if (key === 'cashLedger') {
      return summary.counts.cashEntries > 0
        ? `${summary.counts.cashEntries} mutasi`
        : summary.counts.hasCashState
          ? 'saldo kas'
          : 'kosong';
    }
    if (key === 'attendanceAndChecklist') {
      const total = summary.counts.attendance + summary.counts.checksDone;
      return total > 0 ? `${summary.counts.attendance} absen · ${summary.counts.checksDone} cek` : 'default';
    }
    if (key === 'photos') return `${summary.counts.photos} foto`;
    if (key === 'gamePackages') return `${summary.counts.gamePackages} paket`;
    if (key === 'fnbMenu') return `${summary.counts.fnbMenu} menu`;
    if (key === 'customChecklists') {
      return `${summary.counts.tasksBuka + summary.counts.tasksTutup} item`;
    }
    return summary.counts.hasBranding ? 'branding' : 'kosong';
  };

  const dailyItems = CATEGORY_META.filter((m) => m.group === 'daily');
  const settingItems = CATEGORY_META.filter((m) => m.group === 'settings');

  return (
    <div className="rounded-lg border border-slate-300 bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileJson className="w-4 h-4 text-slate-700" />
          <div>
            <p className="font-bold text-slate-900 text-xs">
              Backup &amp; Restore JSON (Dengan Filter Kategori)
            </p>
            <p className="text-[11px] text-slate-500">
              Pilih kategori yang disimpan sebelum reset, lalu pulihkan kembali dari file .json kapan saja
            </p>
          </div>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setModeTab('import')}
            className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
              modeTab === 'import'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Import / Restore
          </button>
          <button
            type="button"
            onClick={() => setModeTab('export')}
            className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
              modeTab === 'export'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Filter Ekspor
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-3">
        {modeTab === 'export' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                <Filter className="w-3.5 h-3.5" />
                Preset Backup:
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExportPreset('all')}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPreset('lite')}
                  className="px-2 py-1 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[11px] font-semibold text-amber-900 cursor-pointer"
                >
                  Tanpa Foto (Ringan)
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPreset('settings')}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  Hanya Master
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPreset('none')}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-500 cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Data Harian &amp; Arsip ({liveCounts.dayCount} hari)
                </p>
                {dailyItems.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-2 p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={exportCategories[item.key]}
                      onChange={() => handleToggleExportCat(item.key)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-slate-800">{item.label}</span>
                        <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap shrink-0">{getLiveBadge(item.key)}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-snug">{item.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Pengaturan &amp; Master Data
                </p>
                {settingItems.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-2 p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={exportCategories[item.key]}
                      onChange={() => handleToggleExportCat(item.key)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-slate-800">{item.label}</span>
                        <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap shrink-0">{getLiveBadge(item.key)}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-snug">{item.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-600 font-medium">Filter tanggal:</span>
                <select
                  value={exportDateFilter}
                  onChange={(e) => onChangeExportDateFilter(e.target.value as BackupDateFilterMode)}
                  aria-label="Filter tanggal ekspor JSON"
                  className="px-2 py-1 rounded-md border border-slate-300 text-[11px] font-semibold bg-white"
                >
                  <option value="all">Semua tanggal (Hari ini + Arsip)</option>
                  <option value="today">Hari ini saja ({currentState.date})</option>
                  <option value="past">Arsip hari lalu saja</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleDownloadSelectedBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Backup JSON ({countSelectedBackupCategories(exportCategories)}/8)
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Filter ini juga otomatis dipakai saat Anda memilih <strong>Ekspor &amp; Hapus Arsip</strong> maupun backup otomatis di <strong>Kosongkan ke 0%</strong>.
            </p>
          </>
        ) : (
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handlePickJsonFile}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600">
                Muat file <code className="font-mono text-slate-800">BIG-MAHJONG-Backup-*.json</code> untuk memilih kategori &amp; tanggal yang ingin dipulihkan.
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-900 bg-white hover:bg-slate-900 hover:text-white text-slate-900 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {summary ? 'Ganti File .json' : 'Pilih File Backup (.json)'}
              </button>
            </div>

            {importError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800 font-medium">
                {importError}
              </div>
            )}

            {summary && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="text-[11px] space-y-0.5">
                      <p className="font-bold text-emerald-950 truncate">{loadedFileName}</p>
                      <p className="text-emerald-900/90">
                        Outlet: <strong>{summary.outlet}</strong> · Diekspor: {formatExportTime(summary.exportedAt)}
                      </p>
                      <p className="text-emerald-900/80 font-mono text-[10px]">
                        {summary.counts.dayCount} hari · {summary.counts.transactions} trx · {summary.counts.photos} foto · {summary.counts.gamePackages} paket · {summary.counts.fnbMenu} menu F&amp;B · {summary.counts.tasksBuka + summary.counts.tasksTutup} checklist
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Pilih kategori yang ingin dipulihkan:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleImportPreset('available')}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Semua Tersedia
                    </button>
                    <button
                      type="button"
                      onClick={() => handleImportPreset('lite')}
                      className="px-2 py-1 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[10px] font-semibold text-amber-900 cursor-pointer"
                    >
                      Tanpa Foto
                    </button>
                    <button
                      type="button"
                      onClick={() => handleImportPreset('settings')}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Hanya Master
                    </button>
                    <button
                      type="button"
                      onClick={() => handleImportPreset('none')}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-medium text-slate-500 cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-2">
                  {CATEGORY_META.map((item) => {
                    const isAvail = summary.available[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`flex items-start gap-2 p-2 rounded-lg border transition ${
                          isAvail
                            ? 'border-slate-200 hover:bg-slate-50 cursor-pointer'
                            : 'border-slate-100 bg-slate-50/70 opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!isAvail}
                          checked={isAvail && importCategories[item.key]}
                          onChange={() =>
                            setImportCategories((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-slate-800">
                              {item.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                              {getImportBadge(item.key)}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 leading-snug">{item.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {summary.archiveDates.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Filter Tanggal di File ({summary.archiveDates.length} hari)
                      </span>
                      <select
                        value={importDateMode}
                        onChange={(e) => setImportDateMode(e.target.value as BackupDateFilterMode)}
                        aria-label="Filter tanggal restore JSON"
                        className="px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold"
                      >
                        <option value="all">Semua tanggal di file</option>
                        <option value="today">Hari ini saja ({currentState.date})</option>
                        <option value="custom">Pilih tanggal tertentu...</option>
                      </select>
                    </div>
                    {importDateMode === 'custom' && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {summary.archiveDates.map((d) => {
                          const active = importCustomDates.includes(d);
                          return (
                            <label
                              key={d}
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[10px] font-mono cursor-pointer ${
                                active
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-300 bg-white text-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={active}
                                onChange={() => toggleCustomImportDate(d)}
                                className="sr-only"
                              />
                              {d}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-slate-600 font-medium">Mode restore:</span>
                    <select
                      value={restoreMode}
                      onChange={(e) => setRestoreMode(e.target.value as BackupRestoreMode)}
                      aria-label="Mode pemulihan data"
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white font-semibold"
                    >
                      <option value="replace">Timpa bagian terpilih</option>
                      <option value="merge">Gabungkan (tidak duplikat)</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmRestore}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-white text-[11px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Pulihkan Data Terpilih
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
