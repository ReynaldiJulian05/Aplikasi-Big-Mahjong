import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AppSettings, FnbCategory, FnbMenuItem, GamePackage } from '../types';
import { makeId, rp } from '../utils/operations';

interface CatalogManagersProps {
  settings: AppSettings;
  fnbSoldMap?: Record<string, number>;
  onUpdatePackages: (pkgs: GamePackage[]) => void;
  onResetPackages: () => void;
  onUpdateFnbMenu: (items: FnbMenuItem[]) => void;
  onResetFnbMenu: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const FNB_CATEGORIES: FnbCategory[] = ['Minuman', 'Snack', 'Makanan', 'Paket', 'Lainnya'];

export const CatalogManagers: React.FC<CatalogManagersProps> = ({
  settings,
  fnbSoldMap = {},
  onUpdatePackages,
  onResetPackages,
  onUpdateFnbMenu,
  onResetFnbMenu,
  onNotify,
}) => {
  const [openSection, setOpenSection] = useState<'none' | 'pkg' | 'fnb'>('none');

  // New Game Package form state
  const [pkgName, setPkgName] = useState('');
  const [pkgMode, setPkgMode] = useState<'flat' | 'hourly'>('flat');
  const [pkgHours, setPkgHours] = useState(2);
  const [pkgPrice, setPkgPrice] = useState(0);

  // New F&B Menu form state
  const [fnbName, setFnbName] = useState('');
  const [fnbCat, setFnbCat] = useState<FnbCategory>('Minuman');
  const [fnbPrice, setFnbPrice] = useState(10000);
  const [fnbStock, setFnbStock] = useState(15);
  const [fnbLowThreshold, setFnbLowThreshold] = useState(5);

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
        stock: Math.max(0, Math.round(Number(fnbStock) || 0)),
        lowStockThreshold: Math.max(0, Math.round(Number(fnbLowThreshold) || 0)),
      },
    ];
    onUpdateFnbMenu(next);
    setFnbName('');
    setFnbPrice(10000);
    setFnbStock(15);
    setFnbLowThreshold(5);
    onNotify('success', `Menu F&B "${trimmed}" ditambahkan ke daftar.`);
  };

  const handleAdjustStock = (id: string, delta: number) => {
    onUpdateFnbMenu(
      settings.fnbMenu.map((m) =>
        m.id === id ? { ...m, stock: Math.max(0, (m.stock ?? 0) + delta) } : m,
      ),
    );
  };

  const lowStockCount = settings.fnbMenu.filter((item) => {
    if (typeof item.stock !== 'number') return false;
    const sold = fnbSoldMap[item.name.toLowerCase()] || 0;
    const rem = item.stock - sold;
    return rem <= (item.lowStockThreshold ?? 5);
  }).length;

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
      className="bg-white border border-slate-300 rounded-xl overflow-hidden divide-y divide-slate-200"
      aria-label="Pengaturan Katalog Paket dan Menu F&B"
    >
      <div className="px-5 py-3 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold text-slate-500">
            Pengaturan Master (Opsional)
          </p>
          <h3 className="text-sm font-bold text-slate-900">
            Katalog Paket Permainan &amp; Menu F&amp;B
          </h3>
        </div>
        <span className="text-[11px] text-slate-500">
          Klik baris di bawah untuk mengubah daftar harga &amp; stok
        </span>
      </div>

      {/* Game Packages Manager */}
      <div>
        <button
          type="button"
          onClick={() => setOpenSection(openSection === 'pkg' ? 'none' : 'pkg')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-900">
              Katalog Paket Permainan
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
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

      {/* F&B Menu Manager */}
      <div>
        <button
          type="button"
          onClick={() => setOpenSection(openSection === 'fnb' ? 'none' : 'fnb')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-amber-50/40 transition-colors cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-900">
              Katalog Menu &amp; Stok F&amp;B
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {settings.fnbMenu.length} menu
            </span>
            {lowStockCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                {lowStockCount} stok menipis
              </span>
            )}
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
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nama Menu F&amp;B
                </label>
                <input
                  value={fnbName}
                  onChange={(e) => setFnbName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddFnb();
                  }}
                  placeholder="Contoh: Teh Botol Sosro"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kategori
                </label>
                <select
                  value={fnbCat}
                  onChange={(e) => setFnbCat(e.target.value as FnbCategory)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                >
                  {FNB_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Harga (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={fnbPrice}
                  onChange={(e) => setFnbPrice(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Stok Awal
                </label>
                <input
                  type="number"
                  min={0}
                  value={fnbStock}
                  onChange={(e) => setFnbStock(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Batas Menipis
                </label>
                <input
                  type="number"
                  min={0}
                  value={fnbLowThreshold}
                  onChange={(e) => setFnbLowThreshold(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 border-t border-slate-100 pt-2">
                {settings.fnbMenu.map((item) => {
                  const sold = fnbSoldMap[item.name.toLowerCase()] || 0;
                  const baseStock = typeof item.stock === 'number' ? item.stock : 0;
                  const remaining = baseStock - sold;
                  const threshold = item.lowStockThreshold ?? 5;
                  const isLow = typeof item.stock === 'number' && remaining <= threshold;
                  const isEmpty = typeof item.stock === 'number' && remaining <= 0;

                  return (
                    <div
                      key={item.id}
                      className={`py-2.5 flex items-center justify-between gap-2 text-xs border-b border-slate-100 ${
                        isEmpty ? 'bg-red-50/50 -mx-2 px-2 rounded' : isLow ? 'bg-amber-50/50 -mx-2 px-2 rounded' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                          <span className="truncate">{item.name}</span>
                          {isLow && (
                            <AlertTriangle
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isEmpty ? 'text-red-600' : 'text-amber-600'
                              }`}
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                          <span>{item.cat}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums text-slate-700">
                            {rp(item.price)}
                          </span>
                          {typeof item.stock === 'number' && (
                            <>
                              <span>·</span>
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  isEmpty
                                    ? 'text-red-700'
                                    : isLow
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                Sisa {remaining}
                                {sold > 0 ? ` (terjual ${sold})` : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAdjustStock(item.id, -1)}
                          aria-label={`Kurangi stok ${item.name}`}
                          className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-7 text-center font-mono text-[11px] tabular-nums font-semibold text-slate-800">
                          {item.stock ?? 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAdjustStock(item.id, 1)}
                          aria-label={`Tambah stok ${item.name}`}
                          className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFnb(item.id, item.name)}
                          aria-label={`Hapus menu F&B ${item.name}`}
                          className="ml-1 p-1 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          title="Hapus menu"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
