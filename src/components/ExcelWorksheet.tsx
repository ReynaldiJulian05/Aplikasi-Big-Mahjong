import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  GripVertical,
  LayoutGrid,
  Plus,
  Redo2,
  Search,
  Split,
  Table2,
  Trash2,
  Undo2,
  Utensils,
} from 'lucide-react';
import { PAYMENT_METHODS } from '../constants';
import { FnbMenuItem, PaymentMethod, PaymentSplit, Transaction } from '../types';
import {
  computeSummary,
  filterTransactions,
  formatPaymentSummary,
  getPaymentPaidAmount,
  getPaymentRemainingAmount,
  makeId,
  recalcTransaction,
  rp,
  SortKey,
} from '../utils/operations';

interface ExcelWorksheetProps {
  transactions: Transaction[];
  fnbMenu: FnbMenuItem[];
  flaggedIds: string[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReorder: (fromIdx: number, toIdx: number) => void;
  onMove: (idx: number, dir: 'up' | 'down') => void;
  onDuplicate: (idx: number) => void;
  onDelete: (idx: number) => void;
  onAddQuickRow: () => void;
  onUpdateRow: (idx: number, updated: Transaction) => void;
  onSort: (key: SortKey, dir: 'asc' | 'desc') => void;
  onEditFull: (idx: number) => void;
}

type CellCoord = { row: number; col: string } | null;

const COLUMNS = [
  { letter: 'A', label: 'No' },
  { letter: 'B', label: 'Meja' },
  { letter: 'C', label: 'Pelanggan' },
  { letter: 'D', label: 'Paket Permainan' },
  { letter: 'E', label: 'Jam' },
  { letter: 'F', label: 'Omzet Main' },
  { letter: 'G', label: 'Rincian F&B' },
  { letter: 'H', label: 'Omzet F&B' },
  { letter: 'I', label: 'Subtotal' },
  { letter: 'J', label: 'Pembayaran' },
  { letter: 'K', label: 'Catatan' },
];

const NAV_COLS = ['B', 'C', 'D', 'E', 'F', 'K'];

export const ExcelWorksheet: React.FC<ExcelWorksheetProps> = ({
  transactions,
  fnbMenu,
  flaggedIds,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onReorder,
  onMove,
  onDuplicate,
  onDelete,
  onAddQuickRow,
  onUpdateRow,
  onSort,
  onEditFull,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<CellCoord>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [payFilter, setPayFilter] = useState<PaymentMethod | 'ALL'>('ALL');
  const [sortState, setSortState] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'subtotal',
    dir: 'desc',
  });
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [quickFnbRowId, setQuickFnbRowId] = useState<string | null>(null);
  const [quickPayRowId, setQuickPayRowId] = useState<string | null>(null);
  const [quickFnbSelect, setQuickFnbSelect] = useState<string>(fnbMenu[0]?.id || '__custom__');
  const [quickFnbCustomName, setQuickFnbCustomName] = useState('');
  const [quickFnbQty, setQuickFnbQty] = useState(1);
  const [quickFnbPrice, setQuickFnbPrice] = useState(fnbMenu[0]?.price || 0);
  const [viewMode, setViewMode] = useState<'auto' | 'table' | 'cards'>('auto');
  const tableRef = useRef<HTMLTableElement>(null);

  const visibleRows = useMemo(
    () => filterTransactions(transactions, searchQuery, payFilter),
    [transactions, searchQuery, payFilter],
  );
  const summary = useMemo(() => computeSummary(transactions), [transactions]);
  const isFiltered = searchQuery.trim() !== '' || payFilter !== 'ALL';

  const selectedOriginalIdx = useMemo(() => {
    if (!selectedId) return -1;
    return transactions.findIndex((t) => t.id === selectedId);
  }, [selectedId, transactions]);

  const formulaBarText = useMemo(() => {
    if (!activeCell) {
      const lastRow = Math.max(2, transactions.length + 1);
      return {
        addr: transactions.length ? `I${lastRow + 1}` : 'I2',
        formula: transactions.length ? `=SUM(I2:I${lastRow})` : '=SUM(I2:I2)',
        value: rp(summary.grandTotal),
      };
    }
    const rowIdx = activeCell.row;
    const tx = visibleRows[rowIdx];
    const excelRow = rowIdx + 2;
    if (!tx) return { addr: 'A1', formula: '', value: '' };
    switch (activeCell.col) {
      case 'B':
        return { addr: `B${excelRow}`, formula: tx.tableNumber || '-', value: tx.tableNumber || '-' };
      case 'C':
        return { addr: `C${excelRow}`, formula: tx.customer, value: tx.customer };
      case 'D':
        return { addr: `D${excelRow}`, formula: tx.gameLabel, value: tx.gameLabel };
      case 'E':
        return { addr: `E${excelRow}`, formula: String(tx.gameHours), value: `${tx.gameHours} jam` };
      case 'F':
        return { addr: `F${excelRow}`, formula: String(tx.gameTotal), value: rp(tx.gameTotal) };
      case 'G':
        return {
          addr: `G${excelRow}`,
          formula: tx.fnbItems.map((i) => `${i.name} x${i.qty}`).join('; ') || '-',
          value: `${tx.fnbItems.reduce((s, i) => s + i.qty, 0)} item`,
        };
      case 'H':
        return {
          addr: `H${excelRow}`,
          formula: tx.fnbItems.length
            ? `=${tx.fnbItems.map((i) => `(${i.qty}*${i.price})`).join('+')}`
            : '0',
          value: rp(tx.fnbTotal),
        };
      case 'I':
        return {
          addr: `I${excelRow}`,
          formula: `=F${excelRow}+H${excelRow}`,
          value: rp(tx.subtotal),
        };
      case 'J':
        return {
          addr: `J${excelRow}`,
          formula: formatPaymentSummary(tx),
          value: getPaymentRemainingAmount(tx) > 0 ? `Sisa ${rp(getPaymentRemainingAmount(tx))}` : 'LUNAS',
        };
      case 'K':
        return { addr: `K${excelRow}`, formula: tx.notes || '-', value: tx.notes || '-' };
      default:
        return { addr: `A${excelRow}`, formula: String(rowIdx + 1), value: `Baris ${rowIdx + 1}` };
    }
  }, [activeCell, transactions.length, visibleRows, summary.grandTotal]);

  const focusCell = (row: number, col: string) => {
    const clampedRow = Math.max(0, Math.min(visibleRows.length - 1, row));
    setActiveCell({ row: clampedRow, col });
    if (visibleRows[clampedRow]) setSelectedId(visibleRows[clampedRow].id);
    const el = tableRef.current?.querySelector<HTMLElement>(
      `[data-cell="${clampedRow}-${col}"]`,
    );
    el?.focus();
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    row: number,
    col: string,
  ) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        if (canRedo) onRedo();
      } else if (canUndo) {
        onUndo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      if (canRedo) onRedo();
      return;
    }
    if (e.key === 'Escape') {
      setQuickFnbRowId(null);
      setQuickPayRowId(null);
      return;
    }
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(row + 1, col);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell(row - 1, col);
      return;
    }
    const cIdx = NAV_COLS.indexOf(col);
    if (e.key === 'ArrowRight' && cIdx >= 0 && e.currentTarget.selectionStart === e.currentTarget.value.length) {
      if (cIdx < NAV_COLS.length - 1) {
        e.preventDefault();
        focusCell(row, NAV_COLS[cIdx + 1]);
      }
    }
    if (e.key === 'ArrowLeft' && cIdx > 0 && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      focusCell(row, NAV_COLS[cIdx - 1]);
    }
  };

  const handleSortClick = (key: SortKey) => {
    const nextDir = sortState.key === key && sortState.dir === 'desc' ? 'asc' : 'desc';
    setSortState({ key, dir: nextDir });
    onSort(key, nextDir);
  };

  const handleDragStart = (e: React.DragEvent<HTMLTableRowElement>, origIdx: number) => {
    if (isFiltered) {
      e.preventDefault();
      return;
    }
    setDragIdx(origIdx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(origIdx));
  };

  const handleDragOver = (e: React.DragEvent<HTMLTableRowElement>, origIdx: number) => {
    if (isFiltered || dragIdx === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropTargetIdx !== origIdx) setDropTargetIdx(origIdx);
  };

  const handleDrop = (e: React.DragEvent<HTMLTableRowElement>, targetOrigIdx: number) => {
    e.preventDefault();
    if (isFiltered || dragIdx === null) return;
    if (dragIdx !== targetOrigIdx) {
      onReorder(dragIdx, targetOrigIdx);
    }
    setDragIdx(null);
    setDropTargetIdx(null);
  };

  const openQuickFnb = (tx: Transaction) => {
    setQuickPayRowId(null);
    if (quickFnbRowId === tx.id) {
      setQuickFnbRowId(null);
      return;
    }
    setQuickFnbRowId(tx.id);
    const first = fnbMenu[0];
    setQuickFnbSelect(first ? first.id : '__custom__');
    setQuickFnbPrice(first ? first.price : 0);
    setQuickFnbQty(1);
    setQuickFnbCustomName('');
  };

  const openQuickPay = (tx: Transaction) => {
    setQuickFnbRowId(null);
    setQuickPayRowId((prev) => (prev === tx.id ? null : tx.id));
  };

  const addQuickFnbToRow = (origIdx: number, tx: Transaction) => {
    const chosen = fnbMenu.find((m) => m.id === quickFnbSelect);
    const name =
      quickFnbSelect === '__custom__'
        ? quickFnbCustomName.trim() || 'Item F&B Custom'
        : chosen?.name || 'Item F&B';
    const qty = Math.max(1, Number(quickFnbQty) || 1);
    const price = Math.max(0, Number(quickFnbPrice) || 0);
    const nextFnb = [
      ...tx.fnbItems,
      { id: makeId('l'), name, qty, price, total: Math.round(qty * price) },
    ];
    onUpdateRow(origIdx, recalcTransaction({ ...tx, fnbItems: nextFnb }));
    setQuickFnbQty(1);
    setQuickFnbCustomName('');
  };

  const removeFnbLineFromRow = (origIdx: number, tx: Transaction, lineId: string) => {
    const nextFnb = tx.fnbItems.filter((it) => it.id !== lineId);
    onUpdateRow(origIdx, recalcTransaction({ ...tx, fnbItems: nextFnb }));
  };

  const updateRowSplits = (origIdx: number, tx: Transaction, nextSplits: PaymentSplit[]) => {
    onUpdateRow(origIdx, recalcTransaction({ ...tx, payments: nextSplits }));
  };

  const showTableClasses =
    viewMode === 'table' ? 'block' : viewMode === 'cards' ? 'hidden' : 'hidden md:block';
  const showCardsClasses =
    viewMode === 'cards' ? 'block' : viewMode === 'table' ? 'hidden' : 'block md:hidden';

  return (
    <section
      id="excel-worksheet-section"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      aria-label="Lembar Kerja Excel Transaksi"
    >
      {/* Top Action Ribbon */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onAddQuickRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Baris
          </button>
          <button
            type="button"
            disabled={selectedOriginalIdx < 0}
            onClick={() => onDuplicate(selectedOriginalIdx)}
            title="Duplikat baris terpilih"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Duplikat
          </button>
          <button
            type="button"
            disabled={selectedOriginalIdx <= 0 || isFiltered}
            onClick={() => onMove(selectedOriginalIdx, 'up')}
            aria-label="Geser baris terpilih ke atas"
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={selectedOriginalIdx < 0 || selectedOriginalIdx >= transactions.length - 1 || isFiltered}
            onClick={() => onMove(selectedOriginalIdx, 'down')}
            aria-label="Geser baris terpilih ke bawah"
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={selectedOriginalIdx < 0}
            onClick={() => {
              onDelete(selectedOriginalIdx);
              setSelectedId(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Hapus
          </button>

          <span className="h-5 w-px bg-slate-200 mx-1 hidden sm:inline-block" aria-hidden="true" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Batalkan perubahan (Undo)"
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Ulangi perubahan (Redo)"
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto sm:flex-initial min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari meja, nama, F&B..."
              aria-label="Cari transaksi"
              className="w-full sm:w-48 pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <select
            value={payFilter}
            onChange={(e) => setPayFilter(e.target.value as PaymentMethod | 'ALL')}
            aria-label="Filter metode pembayaran"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">Semua Metode</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Tampilan Tabel Excel"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                viewMode === 'table' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Table2 className="w-3 h-3" />
              Tabel
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="Tampilan Kartu"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                viewMode === 'cards' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              Kartu
            </button>
          </div>
        </div>
      </div>

      {/* Excel Formula Bar */}
      <div className="px-3 py-1.5 border-b border-slate-200 bg-white flex items-center gap-2 text-xs">
        <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 min-w-[46px] text-center tabular-nums">
          {formulaBarText.addr}
        </span>
        <span
          className="font-mono italic font-semibold px-1 select-none"
          style={{ color: 'var(--brand-primary, #991B1B)' }}
        >
          fx
        </span>
        <span className="font-mono text-slate-700 truncate flex-1">{formulaBarText.formula}</span>
        <span className="hidden sm:inline font-mono text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
          Hasil: <strong className="text-slate-900">{formulaBarText.value}</strong>
        </span>
      </div>

      {/* Hint Line */}
      <div className="px-4 py-1.5 border-b border-slate-100 bg-slate-50/40 flex items-center justify-between text-[11px] text-slate-500">
        <span>
          {isFiltered
            ? 'Filter aktif — hapus pencarian untuk menyeret urutan baris.'
            : 'Panah/Enter navigasi sel · Ctrl+Z/Y Undo-Redo · Esc tutup panel.'}
        </span>
        <span className="font-mono tabular-nums whitespace-nowrap ml-3">
          {visibleRows.length} / {transactions.length} baris
        </span>
      </div>

      {/* MOBILE CARD VIEW */}
      <div className={showCardsClasses}>
        {visibleRows.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500">
            Lembar kerja kosong atau tidak cocok dengan pencarian.
          </div>
        ) : (
          <div className="p-3 space-y-2.5 bg-slate-50/60">
            {visibleRows.map((tx, visIdx) => {
              const origIdx = transactions.findIndex((t) => t.id === tx.id);
              const remaining = getPaymentRemainingAmount(tx);
              const isFlagged = flaggedIds.includes(tx.id) || tx.payment === 'Belum Dicatat' || remaining > 0;
              return (
                <div
                  key={tx.id}
                  onClick={() => setSelectedId(tx.id)}
                  className={`rounded-xl border p-3.5 bg-white space-y-2.5 ${
                    isFlagged ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-bold text-slate-500">#{visIdx + 1}</span>
                        {tx.tableNumber && (
                          <span className="font-mono font-bold text-slate-800">
                            · Meja {tx.tableNumber}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 truncate">{tx.customer}</h4>
                      <p className="text-[11px] text-slate-500">
                        {tx.gameLabel} · {tx.gameHours} jam
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <p className="text-sm font-extrabold text-slate-900">{rp(tx.subtotal)}</p>
                      <p
                        className={`text-[10px] font-bold ${
                          tx.payment === 'Belum Dicatat' || remaining > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {tx.payment === 'Belum Dicatat'
                          ? 'BELUM DICATAT'
                          : remaining > 0
                            ? `SISA ${rp(remaining)}`
                            : 'LUNAS'}
                      </p>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 space-y-0.5 pt-2 border-t border-slate-100">
                    <p>
                      <span className="font-semibold text-slate-700">Bayar:</span>{' '}
                      {formatPaymentSummary(tx)}
                    </p>
                    {tx.fnbItems.length > 0 && (
                      <p>
                        <span className="font-semibold text-slate-700">F&amp;B:</span>{' '}
                        {tx.fnbItems.map((x) => `${x.name} (${x.qty})`).join(', ')} ({rp(tx.fnbTotal)})
                      </p>
                    )}
                    {tx.notes && (
                      <p className="text-amber-800">
                        <span className="font-semibold">Catatan:</span> {tx.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={origIdx <= 0 || isFiltered}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(origIdx, 'up');
                        }}
                        aria-label={`Geser atas ${tx.customer}`}
                        className="p-1.5 rounded border border-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={origIdx >= transactions.length - 1 || isFiltered}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(origIdx, 'down');
                        }}
                        aria-label={`Geser bawah ${tx.customer}`}
                        className="p-1.5 rounded border border-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicate(origIdx);
                        }}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 text-slate-700 cursor-pointer"
                      >
                        Duplikat
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditFull(origIdx);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-300 text-slate-800 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(origIdx);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded border border-red-200 text-red-700 cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* DESKTOP EXCEL SPREADSHEET GRID */}
      <div className={`overflow-x-auto sheet-scroll ${showTableClasses}`}>
        <table ref={tableRef} className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-500 font-mono text-[10px] border-b border-slate-200">
              <th className="w-8 py-1 border-r border-slate-200 font-normal" aria-label="Pegangan geser" />
              {COLUMNS.map((c) => (
                <th
                  key={c.letter}
                  className="py-1 px-2 border-r border-slate-200 font-medium text-center last:border-r-0"
                >
                  {c.letter}
                </th>
              ))}
              <th className="w-24 py-1 px-2 font-normal text-center">Aksi</th>
            </tr>
            <tr className="bg-slate-50 text-slate-700 border-b border-slate-300">
              <th className="py-2 px-1 border-r border-slate-200 w-8" />
              <th className="py-2 px-2 border-r border-slate-200 text-center font-semibold whitespace-nowrap w-10">No</th>
              <th className="py-2 px-2 border-r border-slate-200 text-center font-semibold whitespace-nowrap min-w-[68px]">
                <button
                  type="button"
                  onClick={() => handleSortClick('table')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Meja
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-left font-semibold whitespace-nowrap min-w-[130px]">
                <button
                  type="button"
                  onClick={() => handleSortClick('customer')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Pelanggan
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-left font-semibold whitespace-nowrap min-w-[162px]">Paket Permainan</th>
              <th className="py-2 px-2 border-r border-slate-200 text-right font-semibold whitespace-nowrap w-14">
                <button
                  type="button"
                  onClick={() => handleSortClick('hours')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Jam
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-right font-semibold whitespace-nowrap min-w-[100px]">
                <button
                  type="button"
                  onClick={() => handleSortClick('game')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Omzet Main
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-left font-semibold whitespace-nowrap min-w-[178px]">
                Makanan &amp; Minuman
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-right font-semibold whitespace-nowrap min-w-[96px]">
                <button
                  type="button"
                  onClick={() => handleSortClick('fnb')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Omzet F&amp;B
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-right font-semibold whitespace-nowrap min-w-[104px]">
                <button
                  type="button"
                  onClick={() => handleSortClick('subtotal')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Subtotal
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-left font-semibold whitespace-nowrap min-w-[168px]">
                <button
                  type="button"
                  onClick={() => handleSortClick('payment')}
                  className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Pembayaran / Split
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </button>
              </th>
              <th className="py-2 px-2 border-r border-slate-200 text-left font-semibold whitespace-nowrap min-w-[135px]">
                Catatan
              </th>
              <th className="py-2 px-2 text-center font-semibold whitespace-nowrap w-24">Kelola</th>
            </tr>
          </thead>

          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-12 text-center text-slate-500">
                  <p className="font-medium text-slate-700">
                    {transactions.length === 0
                      ? 'Lembar kerja masih kosong.'
                      : 'Tidak ada transaksi yang cocok dengan filter.'}
                  </p>
                  <p className="mt-1 text-xs">
                    Tambahkan lewat formulir di atas, klik &ldquo;Tambah Baris&rdquo;, atau jalankan macro simulasi.
                  </p>
                </td>
              </tr>
            ) : (
              visibleRows.map((tx, visIdx) => {
                const origIdx = transactions.findIndex((t) => t.id === tx.id);
                const isSelected = selectedId === tx.id;
                const remaining = getPaymentRemainingAmount(tx);
                const paid = getPaymentPaidAmount(tx);
                const isFlagged =
                  flaggedIds.includes(tx.id) || tx.payment === 'Belum Dicatat' || remaining > 0;
                const isDropHere = dropTargetIdx === origIdx && dragIdx !== origIdx;
                const isBeingDragged = dragIdx === origIdx;
                const isFnbOpen = quickFnbRowId === tx.id;
                const isPayOpen = quickPayRowId === tx.id;

                return (
                  <React.Fragment key={tx.id}>
                    <tr
                      draggable={!isFiltered}
                      onDragStart={(e) => handleDragStart(e, origIdx)}
                      onDragOver={(e) => handleDragOver(e, origIdx)}
                      onDrop={(e) => handleDrop(e, origIdx)}
                      onDragEnd={() => {
                        setDragIdx(null);
                        setDropTargetIdx(null);
                      }}
                      onClick={() => setSelectedId(tx.id)}
                      className={[
                        'animate-row-in border-b border-slate-200 transition-all duration-150',
                        isBeingDragged ? 'opacity-40 scale-[0.99]' : 'opacity-100',
                        isDropHere ? 'border-t-2 border-t-slate-900' : '',
                        isSelected
                          ? 'bg-red-50/60'
                          : isFlagged
                            ? 'bg-amber-50/70 hover:bg-amber-50'
                            : 'bg-white hover:bg-slate-50',
                      ].join(' ')}
                    >
                      <td className="border-r border-slate-200 text-center px-1 text-slate-400 cursor-grab active:cursor-grabbing select-none">
                        <GripVertical className="w-3.5 h-3.5 mx-auto" />
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'A' })}
                        className="border-r border-slate-200 text-center font-mono text-slate-500 bg-slate-50/70 tabular-nums"
                      >
                        {visIdx + 1}
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'B' })}
                        className="border-r border-slate-200 p-0"
                      >
                        <input
                          type="text"
                          data-cell={`${visIdx}-B`}
                          value={tx.tableNumber || ''}
                          aria-label={`Meja baris ${visIdx + 1}`}
                          placeholder="-"
                          onFocus={() => setActiveCell({ row: visIdx, col: 'B' })}
                          onKeyDown={(e) => handleCellKeyDown(e, visIdx, 'B')}
                          onChange={(e) =>
                            onUpdateRow(origIdx, { ...tx, tableNumber: e.target.value })
                          }
                          className="w-full h-9 px-2 bg-transparent text-center font-mono text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-slate-400"
                        />
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'C' })}
                        className="border-r border-slate-200 p-0"
                      >
                        <input
                          type="text"
                          data-cell={`${visIdx}-C`}
                          value={tx.customer}
                          aria-label={`Nama pelanggan baris ${visIdx + 1}`}
                          onFocus={() => setActiveCell({ row: visIdx, col: 'C' })}
                          onKeyDown={(e) => handleCellKeyDown(e, visIdx, 'C')}
                          onChange={(e) =>
                            onUpdateRow(origIdx, { ...tx, customer: e.target.value })
                          }
                          className="w-full h-9 px-2 bg-transparent font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-slate-400"
                        />
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'D' })}
                        className="border-r border-slate-200 p-0"
                      >
                        <input
                          type="text"
                          data-cell={`${visIdx}-D`}
                          value={tx.gameLabel}
                          aria-label={`Paket permainan baris ${visIdx + 1}`}
                          onFocus={() => setActiveCell({ row: visIdx, col: 'D' })}
                          onKeyDown={(e) => handleCellKeyDown(e, visIdx, 'D')}
                          onChange={(e) =>
                            onUpdateRow(origIdx, { ...tx, gameLabel: e.target.value })
                          }
                          className="w-full h-9 px-2 bg-transparent text-slate-700 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-slate-400"
                        />
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'E' })}
                        className="border-r border-slate-200 p-0"
                      >
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          data-cell={`${visIdx}-E`}
                          value={tx.gameHours}
                          aria-label={`Durasi jam baris ${visIdx + 1}`}
                          onFocus={() => setActiveCell({ row: visIdx, col: 'E' })}
                          onKeyDown={(e) => handleCellKeyDown(e, visIdx, 'E')}
                          onChange={(e) =>
                            onUpdateRow(
                              origIdx,
                              recalcTransaction({ ...tx, gameHours: Number(e.target.value) || 0 }),
                            )
                          }
                          className="w-full h-9 px-2 bg-transparent text-right font-mono tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-slate-400"
                        />
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'F' })}
                        className="border-r border-slate-200 p-0"
                      >
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          data-cell={`${visIdx}-F`}
                          value={tx.gameTotal}
                          aria-label={`Omzet permainan baris ${visIdx + 1}`}
                          onFocus={() => setActiveCell({ row: visIdx, col: 'F' })}
                          onKeyDown={(e) => handleCellKeyDown(e, visIdx, 'F')}
                          onChange={(e) =>
                            onUpdateRow(
                              origIdx,
                              recalcTransaction({ ...tx, gameTotal: Number(e.target.value) || 0 }),
                            )
                          }
                          className="w-full h-9 px-2 bg-transparent text-right font-mono tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-slate-400"
                        />
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'G' })}
                        className="border-r border-slate-200 px-2 py-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-700 truncate max-w-[145px]">
                            {tx.fnbItems.length
                              ? tx.fnbItems.map((x) => `${x.name} (${x.qty})`).join(', ')
                              : 'Tidak ada F&B'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openQuickFnb(tx);
                            }}
                            aria-label={`Kelola F&B untuk ${tx.customer}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded border border-amber-200 shrink-0 cursor-pointer"
                          >
                            <Utensils className="w-3 h-3" />
                            {isFnbOpen ? 'Tutup' : '+/-'}
                          </button>
                        </div>
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'H' })}
                        className="border-r border-slate-200 px-2 text-right font-mono tabular-nums text-slate-700 bg-slate-50/40"
                      >
                        {rp(tx.fnbTotal)}
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'I' })}
                        className="border-r border-slate-200 px-2 text-right font-mono font-bold tabular-nums text-slate-900 bg-slate-50/70"
                      >
                        {rp(tx.subtotal)}
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'J' })}
                        className="border-r border-slate-200 px-2 py-1"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="min-w-0">
                            <span
                              className={`block truncate font-medium ${
                                tx.payment === 'Belum Dicatat' || remaining > 0
                                  ? 'text-amber-800'
                                  : 'text-slate-800'
                              }`}
                              title={formatPaymentSummary(tx)}
                            >
                              {tx.payments.length > 1
                                ? `Split (${tx.payments.length} metode)`
                                : tx.payment}
                            </span>
                            {remaining > 0 && tx.payment !== 'Belum Dicatat' && (
                              <span className="block text-[10px] font-mono text-red-700 font-bold">
                                Sisa {rp(remaining)}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openQuickPay(tx);
                            }}
                            aria-label={`Atur pembayaran split untuk ${tx.customer}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold border border-slate-200 rounded text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
                          >
                            <Split className="w-3 h-3" />
                            {isPayOpen ? 'Tutup' : 'Split'}
                          </button>
                        </div>
                      </td>
                      <td
                        onClick={() => setActiveCell({ row: visIdx, col: 'K' })}
                        className="border-r border-slate-200 p-0"
                      >
                        <input
                          type="text"
                          data-cell={`${visIdx}-K`}
                          value={tx.notes || ''}
                          placeholder="-"
                          aria-label={`Catatan baris ${visIdx + 1}`}
                          onFocus={() => setActiveCell({ row: visIdx, col: 'K' })}
                          onKeyDown={(e) => handleCellKeyDown(e, visIdx, 'K')}
                          onChange={(e) =>
                            onUpdateRow(origIdx, { ...tx, notes: e.target.value })
                          }
                          className="w-full h-9 px-2 bg-transparent text-slate-600 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-slate-400"
                        />
                      </td>
                      <td className="px-2 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditFull(origIdx);
                            }}
                            className="px-1.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicate(origIdx);
                            }}
                            aria-label={`Duplikat ${tx.customer}`}
                            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(origIdx);
                            }}
                            aria-label={`Hapus ${tx.customer}`}
                            className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Inline F&B Editor Drawer */}
                    {isFnbOpen && (
                      <tr className="bg-amber-50/40 border-b border-slate-200 animate-row-in">
                        <td colSpan={13} className="p-3">
                          <div className="flex flex-col md:flex-row gap-4">
                            <div className="flex-1">
                              <p className="text-[11px] font-semibold text-slate-700 mb-2">
                                Item F&amp;B untuk {tx.customer}
                              </p>
                              {tx.fnbItems.length === 0 ? (
                                <p className="text-xs text-slate-500">Belum ada item F&amp;B.</p>
                              ) : (
                                <div className="space-y-1.5">
                                  {tx.fnbItems.map((it) => (
                                    <div
                                      key={it.id}
                                      className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                                    >
                                      <span className="font-medium text-slate-800">{it.name}</span>
                                      <div className="flex items-center gap-3 font-mono tabular-nums text-slate-600">
                                        <span>{it.qty} × {rp(it.price)}</span>
                                        <strong className="text-slate-900">{rp(it.total)}</strong>
                                        <button
                                          type="button"
                                          onClick={() => removeFnbLineFromRow(origIdx, tx, it.id)}
                                          className="text-red-700 hover:text-red-900 px-1 cursor-pointer"
                                        >
                                          Hapus
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="md:w-[440px] shrink-0">
                              <p className="text-[11px] font-semibold text-slate-700 mb-2">
                                Tambah F&amp;B Cepat
                              </p>
                              <div className="grid grid-cols-12 gap-2">
                                <select
                                  value={quickFnbSelect}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setQuickFnbSelect(val);
                                    if (val === '__custom__') {
                                      setQuickFnbPrice(0);
                                    } else {
                                      const found = fnbMenu.find((m) => m.id === val);
                                      setQuickFnbPrice(found ? found.price : 0);
                                    }
                                  }}
                                  className="col-span-6 px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                                >
                                  {fnbMenu.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name} ({rp(m.price)})
                                    </option>
                                  ))}
                                  <option value="__custom__">Item Lainnya</option>
                                </select>
                                <input
                                  type="number"
                                  min={1}
                                  value={quickFnbQty}
                                  onChange={(e) => setQuickFnbQty(Number(e.target.value) || 1)}
                                  className="col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono text-right"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  step={500}
                                  value={quickFnbPrice}
                                  onChange={(e) => setQuickFnbPrice(Number(e.target.value) || 0)}
                                  className="col-span-4 px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono text-right"
                                />
                              </div>
                              {quickFnbSelect === '__custom__' && (
                                <input
                                  type="text"
                                  value={quickFnbCustomName}
                                  onChange={(e) => setQuickFnbCustomName(e.target.value)}
                                  placeholder="Nama makanan/minuman custom..."
                                  className="mt-2 w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                                />
                              )}
                              <div className="mt-2 flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setQuickFnbRowId(null)}
                                  className="px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
                                >
                                  Selesai
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addQuickFnbToRow(origIdx, tx)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Tambahkan F&amp;B
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}

                    {/* Inline Split Bill Editor Drawer */}
                    {isPayOpen && (
                      <tr className="bg-slate-50 border-b border-slate-200 animate-row-in">
                        <td colSpan={13} className="p-3">
                          <div className="max-w-xl space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-slate-800">
                                Pembayaran Split / Sebagian — {tx.customer}
                              </span>
                              <span className="font-mono tabular-nums text-[11px]">
                                Dibayar: <strong>{rp(paid)}</strong> / {rp(tx.subtotal)} ·{' '}
                                <span className={remaining === 0 ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
                                  {remaining === 0 ? 'LUNAS' : `Sisa ${rp(remaining)}`}
                                </span>
                              </span>
                            </div>
                            {tx.payments.map((leg) => (
                              <div key={leg.id} className="flex items-center gap-2">
                                <select
                                  value={leg.method}
                                  onChange={(e) => {
                                    const next = tx.payments.map((p) =>
                                      p.id === leg.id
                                        ? { ...p, method: e.target.value as PaymentMethod }
                                        : p,
                                    );
                                    updateRowSplits(origIdx, tx, next);
                                  }}
                                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                                >
                                  {PAYMENT_METHODS.map((m) => (
                                    <option key={m} value={m}>
                                      {m}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  value={leg.amount}
                                  onChange={(e) => {
                                    const next = tx.payments.map((p) =>
                                      p.id === leg.id
                                        ? { ...p, amount: Number(e.target.value) || 0 }
                                        : p,
                                    );
                                    updateRowSplits(origIdx, tx, next);
                                  }}
                                  className="w-36 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono text-right"
                                />
                                {tx.payments.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRowSplits(
                                        origIdx,
                                        tx,
                                        tx.payments.filter((p) => p.id !== leg.id),
                                      )
                                    }
                                    className="text-red-700 text-xs px-2 cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            ))}
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowSplits(origIdx, tx, [
                                    ...tx.payments,
                                    { id: makeId('pay'), method: 'QRIS EDC BCA', amount: remaining },
                                  ])
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                Tambah Metode
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuickPayRowId(null)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 cursor-pointer"
                              >
                                Selesai
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>

          {transactions.length > 0 && (
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 font-semibold text-slate-900">
                <td className="border-r border-slate-200" />
                <td className="py-2.5 px-2 border-r border-slate-200 text-center font-mono text-[10px] text-slate-500">
                  ∑
                </td>
                <td colSpan={3} className="py-2.5 px-2 border-r border-slate-200">
                  TOTAL ({summary.totalCust} pelanggan)
                </td>
                <td className="py-2.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                  {summary.totalHours}
                </td>
                <td className="py-2.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                  {rp(summary.totalGame)}
                </td>
                <td className="py-2.5 px-2 border-r border-slate-200 text-slate-500 font-normal">
                  Rata-rata: <span className="font-mono text-slate-800">{rp(summary.avgPerCust)}</span>
                </td>
                <td className="py-2.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                  {rp(summary.totalFnb)}
                </td>
                <td
                  className="py-2.5 px-2 border-r border-slate-200 text-right font-mono font-bold tabular-nums"
                  style={{
                    color: 'var(--brand-dark, #7F1D1D)',
                    backgroundColor: 'var(--brand-soft, #FEF2F2)',
                  }}
                >
                  {rp(summary.grandTotal)}
                </td>
                <td colSpan={3} className="py-2.5 px-2 text-xs font-normal text-slate-600">
                  {summary.unpaidCount > 0 || summary.partialCount > 0
                    ? `${summary.unpaidCount} belum dicatat · ${summary.partialCount} kurang bayar`
                    : 'Semua lunas tercatat'}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
};
