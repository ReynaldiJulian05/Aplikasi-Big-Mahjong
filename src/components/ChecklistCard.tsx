import React, { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';

interface ChecklistCardProps {
  mode: 'Buka' | 'Tutup';
  title: string;
  stepLabel?: string;
  items: string[];
  checkedMap: Record<string, boolean>;
  onToggle: (item: string, checked: boolean) => void;
  onAdd: (item: string) => void;
  onDelete: (item: string) => void;
  onReset: () => void;
}

export const ChecklistCard: React.FC<ChecklistCardProps> = ({
  mode,
  title,
  stepLabel,
  items,
  checkedMap,
  onToggle,
  onAdd,
  onDelete,
  onReset,
}) => {
  const [newItem, setNewItem] = useState('');
  const total = items.length;
  const done = items.filter((t) => !!checkedMap[t]).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItem.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewItem('');
  };

  return (
    <section
      className="bg-white border border-slate-300 rounded-xl overflow-hidden"
      aria-label={title}
    >
      <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          {stepLabel && (
            <p className="text-[11px] font-semibold text-slate-500">{stepLabel}</p>
          )}
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            {done} dari {total} selesai ({pct}%)
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Default
        </button>
      </div>

      <div className="p-5">

      {/* Progress Bar */}
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
        <div
          className="h-full bg-red-800 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Items */}
      <div className="divide-y divide-slate-100">
        {items.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            Belum ada item checklist. Tambahkan di bawah.
          </p>
        ) : (
          items.map((item) => {
            const isChecked = !!checkedMap[item];
            return (
              <div
                key={item}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <label className="flex items-start gap-3 flex-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => onToggle(item, e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-red-800 rounded shrink-0 cursor-pointer"
                  />
                  <span
                    className={`text-sm leading-snug ${
                      isChecked ? 'line-through text-slate-400' : 'text-slate-800'
                    }`}
                  >
                    {item}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => onDelete(item)}
                  aria-label={`Hapus checklist ${item}`}
                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Add Inline */}
      <form onSubmit={handleAdd} className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
        <input
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          placeholder={
            mode === 'Buka'
              ? 'Tambah checklist pagi custom (misal: Cek suhu AC ruang VIP)'
              : 'Tambah checklist tutup custom (misal: Kunci pintu belakang & cek CCTV)'
          }
          className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-800/20 focus:border-red-800"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Checklist {mode}
        </button>
      </form>
      </div>
    </section>
  );
};
