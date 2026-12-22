import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AppSettings, FnbCategory, FnbMenuItem, GamePackage } from '../types';
import { makeId, rp } from '../utils/operations';

interface CatalogManagersProps {
  settings: AppSettings;
  onUpdatePackages: (pkgs: GamePackage[]) => void;
  onResetPackages: () => void;
  onUpdateFnbMenu: (items: FnbMenuItem[]) => void;
  onResetFnbMenu: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const FNB_CATEGORIES: FnbCategory[] = ['Minuman', 'Snack', 'Makanan', 'Paket', 'Lainnya'];

export const CatalogManagers: React.FC<CatalogManagersProps> = ({
  settings,
  onUpdatePackages,
  onResetPackages,
  onUpdateFnbMenu,
  onResetFnbMenu,
  onNotify,
}) => {
  const [openSection, setOpenSection] = useState<'none' | 'pkg' | 'fnb'>('fnb');

  // New Game Package form state
  const [pkgName, setPkgName] = useState('');
  const [pkgMode, setPkgMode] = useState<'flat' | 'hourly'>('flat');
  const [pkgHours, setPkgHours] = useState(2);
  const [pkgPrice, setPkgPrice] = useState(0);

  // New F&B Menu form state
  const [fnbName, setFnbName] = useState('');
  const [fnbCat, setFnbCat] = useState<FnbCategory>('Minuman');
  const [fnbPrice, setFnbPrice] = useState(10000);

  const handleAddPackage = () => {
    const trimmed = pkgName.trim();
    if (!trimmed) {
      onNotify('error', 'Isi nama paket permainan terlebih dahulu.');
      return;
    }
    const next: GamePackage[] = [
      ...settings.gamePackages,
      {
        id: makeId('pkg'),
        name: trimmed,
        mode: pkgMode,
        defaultHours: Math.max(0, Number(pkgHours) || 0),
        defaultPrice: Math.max(0, Number(pkgPrice) || 0),
      },
    ];
    onUpdatePackages(next);
    setPkgName('');
    setPkgPrice(0);
    onNotify('success', `Paket "${trimmed}" tersimpan ke katalog.`);
  };

  const handleAddFnb = () => {
    const trimmed = fnbName.trim();
    if (!trimmed) {
      onNotify('error', 'Isi nama menu makanan/minuman terlebih dahulu.');
      return;
    }
    const next: FnbMenuItem[] = [
      ...settings.fnbMenu,
      {
        id: makeId('fnb'),
        name: trimmed,
        cat: fnbCat,
        price: Math.max(0, Number(fnbPrice) || 0),
      },
    ];
    onUpdateFnbMenu(next);
    setFnbName('');
    setFnbPrice(10000);
    onNotify('success', `Menu F&B "${trimmed}" ditambahkan ke daftar.`);
  };

  const handleDeleteFnb = (id: string, name: string) => {
    onUpdateFnbMenu(settings.fnbMenu.filter((m) => m.id !== id));
    onNotify('info', `Menu F&B "${name}" dihapus.`);
  };

  const handleDeletePackage = (id: string, name: string) => {
    onUpdatePackages(settings.gamePackages.filter((p) => p.id !== id));
    onNotify('info', `Paket "${name}" dihapus.`);
  };

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
      aria-label="Kelola Katalog Permainan dan F&B"
    >
      {/* A. Game Packages Manager */}
      <div>
        <button
          type="button"
          onClick={() => setOpenSection(openSection === 'pkg' ? 'none' : 'pkg')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div>
            <span className="text-sm font-bold text-slate-900">
              A. Kelola Daftar Paket Permainan
            </span>
            <span className="ml-2 text-xs text-slate-500 font-mono tabular-nums">
              {settings.gamePackages.length} paket
            </span>
          </div>
          {openSection === 'pkg' ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {openSection === 'pkg' && (
          <div className="px-5 pb-5 pt-1 space-y-4">
            <p className="text-xs text-slate-500">
              Tambahkan atau hapus paket permainan. Isi Harga Default <strong>0</strong> jika kasir ingin mengisi harga manual saat transaksi.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nama Paket
                </label>
                <input
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  placeholder="Contoh: Paket Turnamen"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-800/20 focus:border-red-800"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tipe Hitungan
                </label>
                <select
                  value={pkgMode}
                  onChange={(e) => setPkgMode(e.target.value as 'flat' | 'hourly')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-800/20"
                >
                  <option value="flat">Harga Paket Tetap</option>
                  <option value="hourly">Harga Per Jam</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Durasi (Jam)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={pkgHours}
                  onChange={(e) => setPkgHours(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Harga Default (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={pkgPrice}
                  onChange={(e) => setPkgPrice(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddPackage}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-red-800 text-white hover:bg-red-900 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Simpan Paket
              </button>
              <button
                type="button"
                onClick={onResetPackages}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
            </div>
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {settings.gamePackages.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.mode === 'hourly' ? 'Per Jam' : 'Paket Tetap'} · {p.defaultHours} jam ·{' '}
                      <span className="font-mono tabular-nums">
                        {p.defaultPrice > 0 ? rp(p.defaultPrice) : 'Harga Custom'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeletePackage(p.id, p.name)}
                    aria-label={`Hapus paket ${p.name}`}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* B. F&B Menu Manager (Explicitly Requested!) */}
      <div>
        <button
          type="button"
          onClick={() => setOpenSection(openSection === 'fnb' ? 'none' : 'fnb')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div>
            <span className="text-sm font-bold text-slate-900">
              B. Kelola Daftar Makanan & Minuman (F&B)
            </span>
            <span className="ml-2 text-xs text-slate-500 font-mono tabular-nums">
              {settings.fnbMenu.length} menu
            </span>
          </div>
          {openSection === 'fnb' ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {openSection === 'fnb' && (
          <div className="px-5 pb-5 pt-1 space-y-4">
            <p className="text-xs text-slate-500">
              Tambahkan atau hapus menu F&B sendiri sesuai ketersediaan stok outlet. Perubahan otomatis tersimpan dan langsung muncul di form transaksi maupun lembar kerja Excel.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nama Menu F&B
                </label>
                <input
                  value={fnbName}
                  onChange={(e) => setFnbName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddFnb();
                  }}
                  placeholder="Contoh: Teh Botol Sosro / Kacang Garuda"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kategori
                </label>
                <select
                  value={fnbCat}
                  onChange={(e) => setFnbCat(e.target.value as FnbCategory)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                >
                  {FNB_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Harga Satuan (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={fnbPrice}
                  onChange={(e) => setFnbPrice(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddFnb}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Menu F&B
              </button>
              <button
                type="button"
                onClick={onResetFnbMenu}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
            </div>

            {settings.fnbMenu.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Belum ada menu F&B tersimpan. Tambahkan menu baru di atas.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 divide-y md:divide-y-0 border-t border-slate-100 pt-2">
                {settings.fnbMenu.map((item) => (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs border-b border-slate-100"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 truncate">{item.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.cat} ·{' '}
                        <span className="font-mono tabular-nums text-slate-700">
                          {rp(item.price)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFnb(item.id, item.name)}
                      aria-label={`Hapus menu F&B ${item.name}`}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 rounded shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
