import React, { useRef, useState } from 'react';
import {
  Cloud,
  Download,
  HardDrive,
  ImagePlus,
  KeyRound,
  Palette,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { BRAND_PRESETS, DEFAULT_BRANDING } from '../constants';
import {
  AppSettings,
  BrandPresetId,
  DailyState,
  StorageStatusInfo,
} from '../types';
import { hashPin, shiftDateISO } from '../utils/operations';
import { formatBytes, loadAllDailyStates } from '../utils/storage';
import { downloadJsonBackup } from '../utils/exporters';

interface OutletSettingsModalProps {
  open: boolean;
  settings: AppSettings;
  currentState: DailyState;
  storageStatus: StorageStatusInfo;
  todayIso: string;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => void;
  onPurgeOldData: (cutoffIso: string) => number;
  onOpenSelectiveReset?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const OutletSettingsModal: React.FC<OutletSettingsModalProps> = ({
  open,
  settings,
  currentState,
  storageStatus,
  todayIso,
  onClose,
  onSaveSettings,
  onPurgeOldData,
  onOpenSelectiveReset,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(settings.branding.outletName);
  const [tagline, setTagline] = useState(settings.branding.tagline);
  const [preset, setPreset] = useState<BrandPresetId>(settings.branding.preset);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(settings.branding.logoDataUrl);
  const [cloudSyncEnabled, setCloudSyncEnabled] = useState(settings.cloudSyncEnabled);
  const [localQuotaMb, setLocalQuotaMb] = useState(String(settings.localQuotaMb));
  const [newPin, setNewPin] = useState('');
  const [purgeDays, setPurgeDays] = useState(60);

  if (!open) return null;

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400 * 1024) {
      onNotify('error', 'Ukuran logo maksimal 400 KB agar penyimpanan lokal tetap hemat.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    const chosen = BRAND_PRESETS[preset];
    let ownerPinHash = settings.ownerPinHash;
    if (newPin.trim().length > 0) {
      if (newPin.trim().length < 4) {
        onNotify('error', 'PIN Owner minimal 4 digit/karakter.');
        return;
      }
      ownerPinHash = await hashPin(newPin.trim());
    }

    onSaveSettings({
      ...settings,
      branding: {
        outletName: name.trim() || DEFAULT_BRANDING.outletName,
        tagline: tagline.trim() || DEFAULT_BRANDING.tagline,
        logoDataUrl,
        preset,
        primaryHex: chosen.primaryHex,
        darkHex: chosen.darkHex,
        softHex: chosen.softHex,
      },
      ownerPinHash,
      cloudSyncEnabled,
      localQuotaMb: Math.max(1, Number(localQuotaMb) || 4.5),
    });
    setNewPin('');
    onNotify('success', 'Pengaturan outlet & branding berhasil disimpan.');
    onClose();
  };

  const handleRemovePin = () => {
    onSaveSettings({ ...settings, ownerPinHash: null });
    onNotify('info', 'PIN Owner dihapus. Anda dapat membuat PIN baru kapan saja.');
  };

  const handleExportAndPurge = () => {
    const allDays = loadAllDailyStates();
    const archiveMap: Record<string, DailyState> = {};
    allDays.forEach((d) => {
      archiveMap[d.date] = d;
    });
    const fn = downloadJsonBackup(currentState, settings, archiveMap);
    const cutoff = shiftDateISO(todayIso, -purgeDays);
    const deleted = onPurgeOldData(cutoff);
    onNotify(
      'success',
      `Backup diunduh (${fn}). ${deleted} laporan sebelum ${cutoff} dibersihkan.`,
    );
  };

  const pctBar = Math.min(100, Math.max(2, storageStatus.percent));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="outlet-settings-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden animate-modal-in">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4" style={{ color: 'var(--brand-primary, #991B1B)' }} />
            <div>
              <h3 id="outlet-settings-title" className="text-sm font-bold text-slate-900">
                Pengaturan Outlet, PIN &amp; Penyimpanan
              </h3>
              <p className="text-[11px] text-slate-500">
                Sesuaikan identitas PDF/Excel, keamanan arsip, dan kuota penyimpanan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan outlet"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6 text-xs">
          {/* Branding */}
          <section className="space-y-3">
            <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
              Branding Outlet
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="brand-outlet-name" className="block font-semibold text-slate-700 mb-1">
                  Nama Outlet
                </label>
                <input
                  id="brand-outlet-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <div>
                <label htmlFor="brand-tagline" className="block font-semibold text-slate-700 mb-1">
                  Tagline Header
                </label>
                <input
                  id="brand-tagline"
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
            </div>

            <div>
              <span className="block font-semibold text-slate-700 mb-1.5">Tema Warna Aksen</span>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(BRAND_PRESETS) as BrandPresetId[]).map((pid) => {
                  const item = BRAND_PRESETS[pid];
                  const active = preset === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setPreset(pid)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer transition ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                        style={{ backgroundColor: item.primaryHex }}
                      />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <div className="w-12 h-12 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                {logoDataUrl ? (
                  <img
                    src={logoDataUrl}
                    alt="Preview logo outlet"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src="/icon.svg"
                    alt="Logo default"
                    className="w-8 h-8 opacity-80"
                  />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload Logo
                </button>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Logo
                  </button>
                )}
              </div>
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* Owner PIN */}
          <section className="space-y-2.5">
            <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />
              Keamanan PIN Owner (Koreksi Arsip)
            </h4>
            <p className="text-slate-500">
              Status: <span className="font-semibold text-slate-800">{settings.ownerPinHash ? 'Aktif (ter-hash SHA-256)' : 'Belum diatur'}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder={settings.ownerPinHash ? 'Ganti PIN baru (min 4 digit)' : 'Buat PIN baru (min 4 digit)'}
                className="flex-1 min-w-[190px] px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
              {settings.ownerPinHash && (
                <button
                  type="button"
                  onClick={handleRemovePin}
                  className="px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold cursor-pointer"
                >
                  Hapus PIN
                </button>
              )}
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* Storage & Cloudflare Pages Sync */}
          <section className="space-y-3">
            <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" />
              Penyimpanan &amp; Sinkronisasi Opsional
            </h4>

            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  Pemakaian {storageStatus.source === 'cloud' ? 'Cloud (Cloudflare)' : 'Lokal (Browser)'}
                </span>
                <span className="font-mono tabular-nums text-slate-600">
                  {formatBytes(storageStatus.usedBytes)} / {formatBytes(storageStatus.limitBytes)} ({storageStatus.percent}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    storageStatus.level === 'critical'
                      ? 'bg-red-600'
                      : storageStatus.level === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                  }`}
                  style={{ width: `${pctBar}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500">
                {storageStatus.recordCount} laporan harian tersimpan
                {storageStatus.oldestDate ? ` · tertua sejak ${storageStatus.oldestDate}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-slate-500" />
                <div>
                  <p className="font-semibold text-slate-800">Cloudflare Pages Sync (/api/*)</p>
                  <p className="text-[11px] text-slate-500">
                    Matikan untuk mode 100% offline lokal tanpa request jaringan
                  </p>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={cloudSyncEnabled}
                  onChange={(e) => setCloudSyncEnabled(e.target.checked)}
                  className="sr-only peer"
                  aria-label="Aktifkan sinkronisasi Cloudflare Pages"
                />
                <div className="w-9 h-5 bg-slate-200 rounded-full peer peer-checked:bg-slate-900 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="quota-limit-mb" className="font-semibold text-slate-700">
                Batas Peringatan Lokal (MB)
              </label>
              <input
                id="quota-limit-mb"
                type="number"
                min={1}
                max={20}
                step={0.5}
                value={localQuotaMb}
                onChange={(e) => setLocalQuotaMb(e.target.value)}
                className="w-24 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono text-right"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-slate-600 font-medium">Bersihkan lebih lama dari</span>
                <select
                  value={purgeDays}
                  onChange={(e) => setPurgeDays(Number(e.target.value))}
                  aria-label="Rentang hari pembersihan data lama"
                  className="px-2 py-1 border border-slate-300 rounded-md font-semibold"
                >
                  <option value={30}>30 hari</option>
                  <option value={60}>60 hari</option>
                  <option value={90}>90 hari</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleExportAndPurge}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <Trash2 className="w-3.5 h-3.5" />
                Ekspor &amp; Hapus Data Lama
              </button>
            </div>

            {onOpenSelectiveReset && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-800">Mode Reset Terpilih</p>
                  <p className="text-[11px] text-slate-500">
                    Pilih bagian tertentu yang ingin direset dan mana yang tetap dipertahankan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSelectiveReset();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-900 bg-white text-slate-900 hover:bg-slate-900 hover:text-white font-semibold transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Pilih Bagian Reset...
                </button>
              </div>
            )}
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
            style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
          >
            Simpan Pengaturan
          </button>
        </div>
      </div>
    </div>
  );
};
