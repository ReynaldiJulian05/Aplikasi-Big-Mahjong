import { AppSettings, DailyState } from '../types';
import { recalcTransaction } from './operations';

export interface BackupCategories {
  transactions: boolean;
  cashLedger: boolean;
  attendanceAndChecklist: boolean;
  photos: boolean;
  gamePackages: boolean;
  fnbMenu: boolean;
  customChecklists: boolean;
  brandingAndPrefs: boolean;
}

export type BackupDateFilterMode = 'all' | 'today' | 'past' | 'custom';
export type BackupRestoreMode = 'replace' | 'merge';

export interface JsonBackupPayload {
  version?: number;
  exportedAt: string;
  outlet: string;
  selectedCategories?: Partial<BackupCategories>;
  state?: Partial<DailyState>;
  settings?: Partial<AppSettings>;
  archiveDays?: Record<string, Partial<DailyState>>;
}

export interface ParsedBackupSummary {
  outlet: string;
  exportedAt: string;
  stateDate: string | null;
  archiveDates: string[];
  counts: {
    transactions: number;
    cashEntries: number;
    attendance: number;
    checksDone: number;
    photos: number;
    gamePackages: number;
    fnbMenu: number;
    tasksBuka: number;
    tasksTutup: number;
    hasCashState: boolean;
    hasBranding: boolean;
    hasPin: boolean;
    dayCount: number;
  };
  available: BackupCategories;
  raw: JsonBackupPayload;
}

export function createAllBackupCategories(value = true): BackupCategories {
  return {
    transactions: value,
    cashLedger: value,
    attendanceAndChecklist: value,
    photos: value,
    gamePackages: value,
    fnbMenu: value,
    customChecklists: value,
    brandingAndPrefs: value,
  };
}

export function hasAnySelectedBackupCategory(cats: BackupCategories): boolean {
  return Object.values(cats).some(Boolean);
}

export function countSelectedBackupCategories(cats: BackupCategories): number {
  return Object.values(cats).filter(Boolean).length;
}

function filterDailyStateByCategories(
  src: DailyState | Partial<DailyState>,
  cats: BackupCategories,
): Partial<DailyState> {
  const out: Partial<DailyState> = {
    date: src.date,
    createdAt: src.createdAt,
    updatedAt: src.updatedAt,
  };
  if (cats.transactions) {
    out.transactions = Array.isArray(src.transactions) ? src.transactions : [];
  }
  if (cats.cashLedger) {
    if (src.cash) out.cash = src.cash;
    out.cashEntries = Array.isArray(src.cashEntries) ? src.cashEntries : [];
  }
  if (cats.attendanceAndChecklist) {
    out.petugas = src.petugas ?? '';
    out.admin = src.admin ?? '';
    out.geo = src.geo ?? '';
    out.attendance = Array.isArray(src.attendance) ? src.attendance : [];
    out.checks = {
      Buka: src.checks?.Buka ? { ...src.checks.Buka } : {},
      Tutup: src.checks?.Tutup ? { ...src.checks.Tutup } : {},
    };
    out.auditLog = Array.isArray(src.auditLog) ? src.auditLog : [];
  }
  if (cats.photos) {
    out.photos = Array.isArray(src.photos) ? src.photos : [];
  }
  return out;
}

function filterSettingsByCategories(
  settings: AppSettings,
  cats: BackupCategories,
): Partial<AppSettings> | undefined {
  const out: Partial<AppSettings> = {};
  let hasAny = false;
  if (cats.gamePackages) {
    out.gamePackages = settings.gamePackages;
    hasAny = true;
  }
  if (cats.fnbMenu) {
    out.fnbMenu = settings.fnbMenu;
    hasAny = true;
  }
  if (cats.customChecklists) {
    out.tasks = settings.tasks;
    hasAny = true;
  }
  if (cats.brandingAndPrefs) {
    out.branding = settings.branding;
    out.ownerPinHash = settings.ownerPinHash;
    out.cloudSyncEnabled = settings.cloudSyncEnabled;
    out.localQuotaMb = settings.localQuotaMb;
    hasAny = true;
  }
  return hasAny ? out : undefined;
}

export function buildFilteredBackupPayload(
  currentState: DailyState,
  settings: AppSettings,
  archiveDays: Record<string, DailyState>,
  categories: BackupCategories,
  dateFilterMode: BackupDateFilterMode = 'all',
  customDates: string[] = [],
): JsonBackupPayload {
  const includeDaily =
    categories.transactions ||
    categories.cashLedger ||
    categories.attendanceAndChecklist ||
    categories.photos;

  const filteredSettings = filterSettingsByCategories(settings, categories);

  const payload: JsonBackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    outlet: settings.branding.outletName,
    selectedCategories: { ...categories },
  };

  if (includeDaily) {
    const customSet = new Set(customDates);
    const shouldIncludeDate = (dateIso: string): boolean => {
      if (dateFilterMode === 'today') return dateIso === currentState.date;
      if (dateFilterMode === 'past') return dateIso !== currentState.date;
      if (dateFilterMode === 'custom') return customSet.has(dateIso);
      return true;
    };

    if (shouldIncludeDate(currentState.date)) {
      payload.state = filterDailyStateByCategories(currentState, categories);
    }

    const nextArchive: Record<string, Partial<DailyState>> = {};
    Object.entries(archiveDays).forEach(([d, doc]) => {
      if (shouldIncludeDate(d)) {
        nextArchive[d] = filterDailyStateByCategories(doc, categories);
      }
    });
    // Keep archiveDays key present when exporting daily data for compatibility
    payload.archiveDays = nextArchive;
  }

  if (filteredSettings) {
    payload.settings = filteredSettings;
  }

  return payload;
}

export function parseAndInspectJsonBackup(rawText: string): ParsedBackupSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File JSON tidak valid atau rusak. Pastikan memilih file backup BIG MAHJONG.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Format file backup tidak dikenali.');
  }

  const obj = parsed as Partial<JsonBackupPayload>;
  const hasState = Boolean(obj.state && typeof obj.state === 'object');
  const hasSettings = Boolean(obj.settings && typeof obj.settings === 'object');
  const hasArchiveObj = Boolean(obj.archiveDays && typeof obj.archiveDays === 'object');

  if (!hasState && !hasSettings && !hasArchiveObj) {
    throw new Error(
      'File JSON ini tidak berisi data laporan ("state"/"archiveDays") maupun pengaturan ("settings") BIG MAHJONG.',
    );
  }

  const dailyDocsMap = new Map<string, Partial<DailyState>>();
  if (obj.archiveDays && typeof obj.archiveDays === 'object') {
    Object.entries(obj.archiveDays).forEach(([dateKey, doc]) => {
      if (doc && typeof doc === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        dailyDocsMap.set(dateKey, { ...doc, date: doc.date || dateKey });
      }
    });
  }
  const stateDate =
    hasState && typeof obj.state?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.state.date)
      ? obj.state.date
      : null;
  if (hasState && stateDate && !dailyDocsMap.has(stateDate)) {
    dailyDocsMap.set(stateDate, obj.state!);
  }

  const docs = hasState && !stateDate ? [obj.state!, ...dailyDocsMap.values()] : Array.from(dailyDocsMap.values());
  const archiveDates = Array.from(dailyDocsMap.keys()).sort((a, b) => b.localeCompare(a));

  let transactions = 0;
  let cashEntries = 0;
  let attendance = 0;
  let checksDone = 0;
  let photos = 0;
  let hasCashState = false;

  docs.forEach((doc) => {
    if (Array.isArray(doc.transactions)) transactions += doc.transactions.length;
    if (Array.isArray(doc.cashEntries)) cashEntries += doc.cashEntries.length;
    if (doc.cash && typeof doc.cash === 'object') hasCashState = true;
    if (Array.isArray(doc.attendance)) attendance += doc.attendance.length;
    if (doc.checks?.Buka) {
      checksDone += Object.values(doc.checks.Buka).filter(Boolean).length;
    }
    if (doc.checks?.Tutup) {
      checksDone += Object.values(doc.checks.Tutup).filter(Boolean).length;
    }
    if (Array.isArray(doc.photos)) photos += doc.photos.length;
  });

  const s = obj.settings;
  const gamePackages = Array.isArray(s?.gamePackages) ? s.gamePackages.length : 0;
  const fnbMenu = Array.isArray(s?.fnbMenu) ? s.fnbMenu.length : 0;
  const tasksBuka = Array.isArray(s?.tasks?.Buka) ? s.tasks.Buka.length : 0;
  const tasksTutup = Array.isArray(s?.tasks?.Tutup) ? s.tasks.Tutup.length : 0;
  const hasBranding = Boolean(s?.branding && typeof s.branding === 'object');
  const hasPin = typeof s?.ownerPinHash === 'string' && s.ownerPinHash.length > 0;

  const available: BackupCategories = {
    transactions: hasState || transactions > 0,
    cashLedger: hasCashState || cashEntries > 0,
    attendanceAndChecklist: attendance > 0 || checksDone > 0 || Boolean(obj.state?.petugas || obj.state?.admin),
    photos: photos > 0,
    gamePackages: gamePackages > 0,
    fnbMenu: fnbMenu > 0,
    customChecklists: tasksBuka > 0 || tasksTutup > 0,
    brandingAndPrefs: hasBranding || typeof s?.localQuotaMb === 'number' || hasPin,
  };

  return {
    outlet:
      (typeof obj.outlet === 'string' && obj.outlet.trim()) ||
      s?.branding?.outletName ||
      'BIG MAHJONG',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    stateDate,
    archiveDates,
    counts: {
      transactions,
      cashEntries,
      attendance,
      checksDone,
      photos,
      gamePackages,
      fnbMenu,
      tasksBuka,
      tasksTutup,
      hasCashState,
      hasBranding,
      hasPin,
      dayCount: archiveDates.length || (hasState ? 1 : 0),
    },
    available,
    raw: obj as JsonBackupPayload,
  };
}

function mergeById<T extends { id?: string }>(existing: T[], incoming: T[]): T[] {
  const seen = new Set(existing.map((i) => i.id).filter(Boolean) as string[]);
  const extras = incoming.filter((i) => !i.id || !seen.has(i.id));
  return [...existing, ...extras];
}

export function applyBackupImportToDaily(
  existing: DailyState,
  incoming: Partial<DailyState>,
  cats: BackupCategories,
  mode: BackupRestoreMode = 'replace',
): DailyState {
  const next: DailyState = {
    ...existing,
    updatedAt: new Date().toISOString(),
  };

  if (cats.transactions && Array.isArray(incoming.transactions)) {
    const cleaned = incoming.transactions.map((t) => recalcTransaction(t as never));
    next.transactions =
      mode === 'merge' ? mergeById(existing.transactions, cleaned) : cleaned;
  }

  if (cats.cashLedger) {
    if (incoming.cash && typeof incoming.cash === 'object') {
      next.cash = {
        modal: Number(incoming.cash.modal) || 0,
        expense: Number(incoming.cash.expense) || 0,
        actual: Number(incoming.cash.actual) || 0,
        ...(typeof incoming.cash.physicalCounted === 'boolean'
          ? { physicalCounted: incoming.cash.physicalCounted }
          : {}),
        ...(incoming.cash.openingBalanceSource === 'auto_prev' ||
        incoming.cash.openingBalanceSource === 'manual'
          ? { openingBalanceSource: incoming.cash.openingBalanceSource }
          : {}),
        note: String(incoming.cash.note || ''),
        ...(incoming.cash.openingBalanceNote
          ? { openingBalanceNote: String(incoming.cash.openingBalanceNote) }
          : {}),
      };
    }
    if (Array.isArray(incoming.cashEntries)) {
      next.cashEntries =
        mode === 'merge'
          ? mergeById(existing.cashEntries || [], incoming.cashEntries)
          : incoming.cashEntries;
    }
  }

  if (cats.attendanceAndChecklist) {
    if (typeof incoming.petugas === 'string') {
      next.petugas = mode === 'merge' && existing.petugas ? existing.petugas : incoming.petugas;
    }
    if (typeof incoming.admin === 'string') {
      next.admin = mode === 'merge' && existing.admin ? existing.admin : incoming.admin;
    }
    if (typeof incoming.geo === 'string') {
      next.geo = mode === 'merge' && existing.geo ? existing.geo : incoming.geo;
    }
    if (Array.isArray(incoming.attendance)) {
      next.attendance =
        mode === 'merge'
          ? mergeById(existing.attendance, incoming.attendance)
          : incoming.attendance;
    }
    if (incoming.checks && typeof incoming.checks === 'object') {
      next.checks =
        mode === 'merge'
          ? {
              Buka: { ...(existing.checks?.Buka || {}), ...(incoming.checks.Buka || {}) },
              Tutup: { ...(existing.checks?.Tutup || {}), ...(incoming.checks.Tutup || {}) },
            }
          : {
              Buka: { ...(incoming.checks.Buka || {}) },
              Tutup: { ...(incoming.checks.Tutup || {}) },
            };
    }
    if (Array.isArray(incoming.auditLog)) {
      next.auditLog =
        mode === 'merge'
          ? mergeById(existing.auditLog || [], incoming.auditLog)
          : incoming.auditLog;
    }
  }

  if (cats.photos && Array.isArray(incoming.photos)) {
    next.photos =
      mode === 'merge' ? mergeById(existing.photos, incoming.photos) : incoming.photos;
  }

  return next;
}

export function applyBackupImportToSettings(
  existing: AppSettings,
  incoming: Partial<AppSettings>,
  cats: BackupCategories,
): AppSettings {
  const next: AppSettings = { ...existing };

  if (cats.gamePackages && Array.isArray(incoming.gamePackages)) {
    next.gamePackages = incoming.gamePackages;
  }
  if (cats.fnbMenu && Array.isArray(incoming.fnbMenu)) {
    next.fnbMenu = incoming.fnbMenu;
  }
  if (cats.customChecklists && incoming.tasks && typeof incoming.tasks === 'object') {
    next.tasks = {
      Buka: Array.isArray(incoming.tasks.Buka) ? incoming.tasks.Buka : existing.tasks.Buka,
      Tutup: Array.isArray(incoming.tasks.Tutup) ? incoming.tasks.Tutup : existing.tasks.Tutup,
    };
  }
  if (cats.brandingAndPrefs) {
    if (incoming.branding && typeof incoming.branding === 'object') {
      next.branding = {
        ...existing.branding,
        ...incoming.branding,
      };
    }
    if (incoming.ownerPinHash !== undefined) {
      next.ownerPinHash = typeof incoming.ownerPinHash === 'string' ? incoming.ownerPinHash : null;
    }
    if (typeof incoming.cloudSyncEnabled === 'boolean') {
      next.cloudSyncEnabled = incoming.cloudSyncEnabled;
    }
    if (typeof incoming.localQuotaMb === 'number' && incoming.localQuotaMb > 0) {
      next.localQuotaMb = incoming.localQuotaMb;
    }
  }

  return next;
}
