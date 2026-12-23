export type TabId = 'absen' | 'closing' | 'stats' | 'archive' | 'foto';

export type PaymentMethod =
  | 'Cash'
  | 'QRIS EDC BCA'
  | 'Kartu Debit'
  | 'Transfer Bank'
  | 'Belum Dicatat';

export interface PaymentSplit {
  id: string;
  method: PaymentMethod;
  amount: number;
  note?: string;
}

export interface GamePackage {
  id: string;
  name: string;
  mode: 'flat' | 'hourly';
  defaultHours: number;
  defaultPrice: number;
}

export type FnbCategory = 'Minuman' | 'Snack' | 'Makanan' | 'Paket' | 'Lainnya';

export interface FnbMenuItem {
  id: string;
  name: string;
  price: number;
  cat: FnbCategory;
  stock?: number;
  lowStockThreshold?: number;
}

export interface TransactionFnbLine {
  id: string;
  name: string;
  qty: number;
  price: number;
  total: number;
}

export interface Transaction {
  id: string;
  tableNumber?: string;
  customer: string;
  gameLabel: string;
  gameHours: number;
  gameTotal: number;
  fnbItems: TransactionFnbLine[];
  fnbTotal: number;
  subtotal: number;
  /** Primary method label (synced automatically from payments[] for legacy compatibility) */
  payment: PaymentMethod;
  /** Full split/partial payment breakdown */
  payments: PaymentSplit[];
  notes?: string;
}

export interface AttendanceRecord {
  id: string;
  name: string;
  role: string;
  shift: string;
  status: 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit';
  checkIn: string;
  checkOut: string;
}

export type CashLedgerCategory =
  | 'Omzet Tunai Otomatis'
  | 'Belanja Operasional'
  | 'Petty Cash'
  | 'Kasbon'
  | 'Setoran ke Owner/Bank'
  | 'Lainnya';

export interface CashLedgerEntry {
  id: string;
  time: string;
  description: string;
  category: CashLedgerCategory;
  debit: number;
  credit: number;
  staff: string;
  isAutoCash?: boolean;
}

export interface CashLedgerRowComputed extends CashLedgerEntry {
  runningBalance: number;
}

export type CashStatus = 'KLOP' | 'LEBIH' | 'KURANG' | 'BELUM_DIHITUNG';

export interface CashLedgerStats {
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  totalOwnerDeposit: number;
  expectedClosing: number;
  actualPhysical: number;
  physicalCounted: boolean;
  diff: number;
  status: CashStatus;
  rows: CashLedgerRowComputed[];
}

export interface CashState {
  modal: number;
  expense: number;
  actual: number;
  /** true when staff explicitly counted physical cash (even if Rp0); false/undefined when 0 means uncounted */
  physicalCounted?: boolean;
  openingBalanceSource?: 'auto_prev' | 'manual';
  note: string;
  openingBalanceNote?: string;
}

export interface PhotoRecord {
  id: string;
  data: string;
  time: string;
  cat: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  reason: string;
}

export interface ChecklistSettings {
  Buka: string[];
  Tutup: string[];
}

export type BrandPresetId = 'crimson' | 'emerald' | 'navy' | 'charcoal' | 'amber';

export interface OutletBranding {
  outletName: string;
  tagline: string;
  logoDataUrl: string | null;
  preset: BrandPresetId;
  primaryHex: string;
  darkHex: string;
  softHex: string;
}

export interface AppSettings {
  gamePackages: GamePackage[];
  fnbMenu: FnbMenuItem[];
  tasks: ChecklistSettings;
  branding: OutletBranding;
  ownerPinHash: string | null;
  cloudSyncEnabled: boolean;
  localQuotaMb: number;
}

export interface DailyState {
  date: string;
  createdAt?: string;
  updatedAt?: string;
  petugas: string;
  admin: string;
  geo: string;
  attendance: AttendanceRecord[];
  checks: {
    Buka: Record<string, boolean>;
    Tutup: Record<string, boolean>;
  };
  transactions: Transaction[];
  cash: CashState;
  cashEntries?: CashLedgerEntry[];
  photos: PhotoRecord[];
  auditLog?: AuditLogEntry[];
}

export type PaperSize = 'a4' | 'letter' | 'legal' | 'f4';
export type PageOrientation = 'portrait' | 'landscape';
export type MarginPreset = 'normal' | 'narrow' | 'wide';

export interface PrintConfig {
  paperSize: PaperSize;
  orientation: PageOrientation;
  margins: MarginPreset;
  fitToOnePage: boolean;
  showHeader: boolean;
  showSummary: boolean;
  showTransactions: boolean;
  showFnbDetail: boolean;
  showCashReconciliation: boolean;
  showAttendanceChecklist: boolean;
  showPhotos: boolean;
  showSignatures: boolean;
  footerNote: string;
}

export type MacroId =
  | 'audit_kas'
  | 'sort_omzet_desc'
  | 'sort_name_asc'
  | 'flag_unpaid'
  | 'clean_empty'
  | 'auto_format_names'
  | 'recalc_all'
  | 'load_sample';

export interface MacroLogEntry {
  id: string;
  time: string;
  macroName: string;
  status: 'success' | 'warning' | 'info';
  message: string;
  affectedRows: number;
}

export interface MacroDefinition {
  id: MacroId;
  name: string;
  shortcut: string;
  category: 'Audit' | 'Sortir' | 'Otomasi' | 'Data';
  description: string;
  vbaSubName: string;
}

export interface SummaryStats {
  totalCust: number;
  totalHours: number;
  totalGame: number;
  totalFnb: number;
  grandTotal: number;
  avgPerCust: number;
  byPay: Record<string, number>;
  unpaidCount: number;
  unpaidTotal: number;
  partialCount: number;
}

export interface CashReconciliationStats {
  modal: number;
  cashIn: number;
  expense: number;
  expected: number;
  actual: number;
  physicalCounted: boolean;
  diff: number;
  status: CashStatus;
}

export interface FnbStatItem {
  name: string;
  qty: number;
  revenue: number;
}

export interface StorageStatusInfo {
  source: 'local' | 'indexeddb' | 'cloud';
  usedBytes: number;
  limitBytes: number;
  percent: number;
  level: 'ok' | 'warning' | 'critical';
  recordCount: number;
  photoCount?: number;
  reportBytes?: number;
  photoBytes?: number;
  browserOtherBytes?: number;
  oldestDate: string | null;
}

export interface RecapPeriodSummary {
  startDate: string;
  endDate: string;
  dayCount: number;
  totalCust: number;
  totalHours: number;
  totalGame: number;
  totalFnb: number;
  grandTotal: number;
  avgDailyRevenue: number;
  totalCashVariance: number;
  countedCashDays: number;
  openingBalancePeriod: number;
  totalCashDebit: number;
  totalCashCredit: number;
  totalOwnerDeposit: number;
  closingBalancePeriod: number;
  byPay: Record<string, number>;
  dailyRows: Array<{
    date: string;
    cust: number;
    hours: number;
    game: number;
    fnb: number;
    total: number;
    cashIn: number;
    expense: number;
    ownerDeposit: number;
    cashDiff: number;
    cashCounted: boolean;
    cashStatus: CashStatus;
    openingCash: number;
    closingCash: number;
    petugas: string;
  }>;
  fnbItems: FnbStatItem[];
  allTransactions: Array<Transaction & { date: string }>;
  allAttendance: Array<AttendanceRecord & { date: string }>;
  allCashEntries: Array<CashLedgerRowComputed & { date: string }>;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
