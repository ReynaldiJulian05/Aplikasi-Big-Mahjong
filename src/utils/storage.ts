import { createDefaultSettings, DEFAULT_PRINT_CONFIG } from '../constants';
import { AppSettings, DailyState, PrintConfig, StorageStatusInfo } from '../types';
import { computeCashLedger, recalcTransaction } from './operations';

const SETTINGS_KEY = 'bigmahjong_v4_settings';
const PRINT_KEY = 'bigmahjong_v4_print';
const DAILY_PREFIX = 'bigmahjong_v4_daily_';

export function dailyStorageKey(dateIso: string): string {
  return `${DAILY_PREFIX}${dateIso}`;
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return createDefaultSettings();
    const parsed = JSON.parse(raw);
    const fallback = createDefaultSettings();
    return {
      gamePackages: Array.isArray(parsed.gamePackages)
        ? parsed.gamePackages
        : fallback.gamePackages,
      fnbMenu: Array.isArray(parsed.fnbMenu) ? parsed.fnbMenu : fallback.fnbMenu,
      tasks: {
        Buka: Array.isArray(parsed.tasks?.Buka) ? parsed.tasks.Buka : fallback.tasks.Buka,
        Tutup: Array.isArray(parsed.tasks?.Tutup) ? parsed.tasks.Tutup : fallback.tasks.Tutup,
      },
      branding: {
        ...fallback.branding,
        ...(parsed.branding || {}),
      },
      ownerPinHash: typeof parsed.ownerPinHash === 'string' ? parsed.ownerPinHash : null,
      cloudSyncEnabled: Boolean(parsed.cloudSyncEnabled),
      localQuotaMb: Number(parsed.localQuotaMb) > 0 ? Number(parsed.localQuotaMb) : 4.5,
    };
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: AppSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadPrintConfig(): PrintConfig {
  try {
    const raw = localStorage.getItem(PRINT_KEY);
    if (!raw) return { ...DEFAULT_PRINT_CONFIG };
    return { ...DEFAULT_PRINT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PRINT_CONFIG };
  }
}

export function savePrintConfig(cfg: PrintConfig): boolean {
  try {
    localStorage.setItem(PRINT_KEY, JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

export function createEmptyDailyState(dateIso: string): DailyState {
  const nowIso = new Date().toISOString();
  return {
    date: dateIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    petugas: '',
    admin: '',
    geo: '',
    attendance: [],
    checks: { Buka: {}, Tutup: {} },
    transactions: [],
    cash: { modal: 200000, expense: 0, actual: 0, physicalCounted: false, note: '' },
    cashEntries: [],
    photos: [],
    auditLog: [],
  };
}

export function loadDailyState(dateIso: string): DailyState {
  try {
    const raw = localStorage.getItem(dailyStorageKey(dateIso));
    if (!raw) return createEmptyDailyState(dateIso);
    const parsed = JSON.parse(raw);
    const transactions = Array.isArray(parsed.transactions)
      ? parsed.transactions.map((t: Record<string, unknown>) =>
          recalcTransaction(t as never),
        )
      : [];
    return {
      ...createEmptyDailyState(dateIso),
      ...parsed,
      date: dateIso,
      transactions,
      checks: {
        Buka: parsed.checks?.Buka || {},
        Tutup: parsed.checks?.Tutup || {},
      },
      cash: {
        modal: Number(parsed.cash?.modal) || 0,
        expense: Number(parsed.cash?.expense) || 0,
        actual: Number(parsed.cash?.actual) || 0,
        ...(typeof parsed.cash?.physicalCounted === 'boolean'
          ? { physicalCounted: parsed.cash.physicalCounted }
          : {}),
        ...(parsed.cash?.openingBalanceSource === 'auto_prev' ||
        parsed.cash?.openingBalanceSource === 'manual'
          ? { openingBalanceSource: parsed.cash.openingBalanceSource }
          : {}),
        note: String(parsed.cash?.note || ''),
        ...(parsed.cash?.openingBalanceNote
          ? { openingBalanceNote: String(parsed.cash.openingBalanceNote) }
          : {}),
      },
      cashEntries: Array.isArray(parsed.cashEntries) ? parsed.cashEntries : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
    };
  } catch {
    return createEmptyDailyState(dateIso);
  }
}

export function saveDailyState(state: DailyState): { ok: boolean; quotaExceeded: boolean } {
  const key = dailyStorageKey(state.date);
  const stamped: DailyState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(key, JSON.stringify(stamped));
    return { ok: true, quotaExceeded: false };
  } catch {
    try {
      const slim = { ...stamped, photos: [] };
      localStorage.setItem(key, JSON.stringify(slim));
      return { ok: true, quotaExceeded: true };
    } catch {
      return { ok: false, quotaExceeded: true };
    }
  }
}

export function listSavedDailyDates(): string[] {
  const dates: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DAILY_PREFIX)) {
        const d = k.slice(DAILY_PREFIX.length);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dates.push(d);
      }
    }
  } catch {
    return [];
  }
  return dates.sort((a, b) => b.localeCompare(a));
}

export function loadAllDailyStates(): DailyState[] {
  return listSavedDailyDates().map((d) => loadDailyState(d));
}

export function getPreviousClosingCash(
  dateIso: string,
): { date: string; closingBalance: number; basis: 'physical' | 'system' } | null {
  const prevDates = listSavedDailyDates().filter((d) => d < dateIso);
  if (!prevDates.length) return null;
  const prevDate = prevDates[0]; // sorted descending
  const prevState = loadDailyState(prevDate);
  const ledger = computeCashLedger(
    prevState.cash,
    prevState.transactions,
    prevState.cashEntries || [],
    prevState.petugas,
  );
  if (ledger.physicalCounted) {
    return {
      date: prevDate,
      closingBalance: ledger.actualPhysical,
      basis: 'physical',
    };
  }
  return {
    date: prevDate,
    closingBalance: ledger.expectedClosing,
    basis: 'system',
  };
}

export function computeStorageBreakdownBytes(
  reportBytes: number,
  photoBytes: number,
  estimatedUsage?: number,
): {
  reportBytes: number;
  photoBytes: number;
  browserOtherBytes: number;
  usedBytes: number;
} {
  const safeReport = Math.max(0, Math.round(reportBytes));
  const safePhoto = Math.max(0, Math.round(photoBytes));
  const direct = safeReport + safePhoto;
  const est = typeof estimatedUsage === 'number' && Number.isFinite(estimatedUsage)
    ? Math.max(0, Math.round(estimatedUsage))
    : direct;
  const browserOtherBytes = Math.max(0, est - direct);
  return {
    reportBytes: safeReport,
    photoBytes: safePhoto,
    browserOtherBytes,
    usedBytes: direct + browserOtherBytes,
  };
}

export function getLocalStorageStatus(limitMb = 4.5): StorageStatusInfo {
  let usedBytes = 0;
  let reportBytes = 0;
  let photoBytes = 0;
  let photoCount = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      const val = localStorage.getItem(key) || '';
      // UTF-16 strings use ~2 bytes/char in browser storage estimates
      const entryBytes = (key.length + val.length) * 2;
      usedBytes += entryBytes;
      if (key.startsWith(DAILY_PREFIX)) {
        try {
          const parsed = JSON.parse(val) as { photos?: Array<{ data?: string }> };
          if (Array.isArray(parsed.photos) && parsed.photos.length > 0) {
            photoCount += parsed.photos.length;
            const pBytes = parsed.photos.reduce((s, p) => s + ((p?.data || '').length * 2), 0);
            photoBytes += pBytes;
            reportBytes += Math.max(0, entryBytes - pBytes);
          } else {
            reportBytes += entryBytes;
          }
        } catch {
          reportBytes += entryBytes;
        }
      }
    }
  } catch {
    usedBytes = 0;
  }
  const limitBytes = Math.max(1, limitMb) * 1024 * 1024;
  const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 1000) / 10);
  const dates = listSavedDailyDates();
  const level: StorageStatusInfo['level'] =
    percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'ok';

  return {
    source: 'local',
    usedBytes,
    limitBytes,
    percent,
    level,
    recordCount: dates.length,
    photoCount,
    reportBytes,
    photoBytes,
    browserOtherBytes: Math.max(0, usedBytes - reportBytes - photoBytes),
    oldestDate: dates.length ? dates[dates.length - 1] : null,
  };
}

export function stripAllPhotosFromLocalDailyStates(): { updatedDays: number; removedPhotos: number; freedBytes: number } {
  let updatedDays = 0;
  let removedPhotos = 0;
  let freedBytes = 0;
  const dates = listSavedDailyDates();
  for (const d of dates) {
    const key = dailyStorageKey(d);
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as DailyState;
      if (!Array.isArray(parsed.photos) || parsed.photos.length === 0) continue;
      const next = { ...parsed, photos: [] };
      const nextRaw = JSON.stringify(next);
      localStorage.setItem(key, nextRaw);
      updatedDays += 1;
      removedPhotos += parsed.photos.length;
      freedBytes += Math.max(0, (raw.length - nextRaw.length) * 2);
    } catch {
      // ignore individual corrupt/locked entries
    }
  }
  return { updatedDays, removedPhotos, freedBytes };
}

export function purgeOlderThanDate(cutoffIso: string, protectDateIso: string): number {
  let deleted = 0;
  const dates = listSavedDailyDates();
  for (const d of dates) {
    if (d < cutoffIso && d !== protectDateIso) {
      try {
        localStorage.removeItem(dailyStorageKey(d));
        deleted += 1;
      } catch {
        // ignore
      }
    }
  }
  return deleted;
}

export function deleteAllPastDailyStates(protectDateIso: string): number {
  let deleted = 0;
  const dates = listSavedDailyDates();
  for (const d of dates) {
    if (d !== protectDateIso) {
      try {
        localStorage.removeItem(dailyStorageKey(d));
        deleted += 1;
      } catch {
        // ignore
      }
    }
  }
  return deleted;
}

export function clearAllDailyStatesFromLocal(): number {
  let deleted = 0;
  const dates = listSavedDailyDates();
  for (const d of dates) {
    try {
      localStorage.removeItem(dailyStorageKey(d));
      deleted += 1;
    } catch {
      // ignore
    }
  }
  // Also catch any unexpected daily backup keys with same prefix
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DAILY_PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
  return deleted;
}

export function clearAllSettingsFromLocal(): void {
  try {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(PRINT_KEY);
  } catch {
    // ignore
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
