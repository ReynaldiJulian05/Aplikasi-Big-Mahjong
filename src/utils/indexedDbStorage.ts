import { DailyState, PhotoRecord, StorageStatusInfo } from '../types';
import { computeStorageBreakdownBytes } from './storage';
import { serializeDailyToHybridTxt } from './txtArchive';

const DB_NAME = 'bigmahjong_v5_db';
const DB_VERSION = 1;
const STORE_REPORTS = 'reports_txt';
const STORE_PHOTOS = 'photos_blob';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_REPORTS)) {
        db.createObjectStore(STORE_REPORTS, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const photosStore = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        photosStore.createIndex('by_date', 'date', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function idbSaveDailyReport(
  state: DailyState,
  outletName = 'BIG MAHJONG',
): Promise<{ ok: boolean; bytes: number }> {
  try {
    const db = await openDb();
    const txtContent = serializeDailyToHybridTxt(state, outletName);
    const bytes = new TextEncoder().encode(txtContent).byteLength;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_REPORTS, STORE_PHOTOS], 'readwrite');
      const reportsStore = tx.objectStore(STORE_REPORTS);
      reportsStore.put({
        date: state.date,
        txt: txtContent,
        bytes,
        updatedAt: new Date().toISOString(),
      });

      const photosStore = tx.objectStore(STORE_PHOTOS);
      // Sync photos for this date cleanly
      const idx = photosStore.index('by_date');
      const req = idx.getAllKeys(state.date);
      req.onsuccess = () => {
        const existingKeys = new Set(req.result as string[]);
        const currentIds = new Set(state.photos.map((p) => p.id));
        existingKeys.forEach((k) => {
          if (!currentIds.has(k)) photosStore.delete(k);
        });
        state.photos.forEach((p: PhotoRecord) => {
          photosStore.put({
            ...p,
            date: state.date,
            bytes: (p.data || '').length,
          });
        });
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { ok: true, bytes };
  } catch {
    return { ok: false, bytes: 0 };
  }
}

export async function idbGetStorageStatus(limitMb = 50): Promise<StorageStatusInfo | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const reportMeta = await new Promise<Array<{ date: string; bytes: number }>>((resolve, reject) => {
      const tx = db.transaction(STORE_REPORTS, 'readonly');
      const req = tx.objectStore(STORE_REPORTS).getAll();
      req.onsuccess = () => resolve((req.result || []).map((r) => ({ date: r.date, bytes: Number(r.bytes) || 0 })));
      req.onerror = () => reject(req.error);
    });
    const photoMeta = await new Promise<Array<{ bytes: number }>>((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, 'readonly');
      const req = tx.objectStore(STORE_PHOTOS).getAll();
      req.onsuccess = () => resolve((req.result || []).map((p) => ({ bytes: Number(p.bytes) || 0 })));
      req.onerror = () => reject(req.error);
    });
    db.close();

    const rawReportBytes = reportMeta.reduce((s, r) => s + r.bytes, 0);
    const rawPhotoBytes = photoMeta.reduce((s, p) => s + p.bytes, 0);
    let limitBytes = Math.max(5, limitMb) * 1024 * 1024;
    let estimatedOverheadBytes = 0;

    // Check whether any real CacheStorage caches or Service Worker registrations still exist
    const cacheKeys =
      typeof window !== 'undefined' && 'caches' in window
        ? await window.caches.keys().catch(() => [] as string[])
        : [];
    const swRegs =
      typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistrations
        ? await navigator.serviceWorker.getRegistrations().catch(() => [])
        : [];

    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = (await navigator.storage.estimate()) as StorageEstimate & {
          usageDetails?: {
            caches?: number;
            indexedDB?: number;
            serviceWorkerRegistrations?: number;
          };
        };
        if (typeof est.quota === 'number' && est.quota > 0) {
          // Use whichever soft cap is smaller so warning triggers meaningfully
          limitBytes = Math.min(est.quota, Math.max(50, limitMb) * 1024 * 1024);
        }
        if (cacheKeys.length === 0 && swRegs.length === 0) {
          // Avoid reporting stale Chromium background-GC bytes after user cleared caches & SW
          estimatedOverheadBytes = 0;
        } else if (est.usageDetails) {
          const cachesBytes = cacheKeys.length > 0 ? Number(est.usageDetails.caches) || 0 : 0;
          const swBytes =
            swRegs.length > 0 ? Number(est.usageDetails.serviceWorkerRegistrations) || 0 : 0;
          estimatedOverheadBytes = Math.max(0, Math.round(cachesBytes + swBytes));
        } else if (typeof est.usage === 'number') {
          estimatedOverheadBytes = Math.max(0, Math.round(est.usage - (rawReportBytes + rawPhotoBytes)));
        }
      } catch {
        // Ignore estimate errors
      }
    }

    const breakdown = computeStorageBreakdownBytes(
      rawReportBytes,
      rawPhotoBytes,
      rawReportBytes + rawPhotoBytes + estimatedOverheadBytes,
    );
    const dates = reportMeta.map((r) => r.date).sort();
    const percent = Math.min(100, Math.round((breakdown.usedBytes / limitBytes) * 1000) / 10);
    const level: StorageStatusInfo['level'] =
      percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'ok';

    return {
      source: 'indexeddb',
      usedBytes: breakdown.usedBytes,
      limitBytes,
      percent,
      level,
      recordCount: reportMeta.length,
      photoCount: photoMeta.length,
      reportBytes: breakdown.reportBytes,
      photoBytes: breakdown.photoBytes,
      browserOtherBytes: breakdown.browserOtherBytes,
      oldestDate: dates.length ? dates[0] : null,
    };
  } catch {
    return null;
  }
}

export async function idbPurgeOlderThan(cutoffIso: string, protectDateIso: string): Promise<number> {
  if (!hasIndexedDb()) return 0;
  try {
    const db = await openDb();
    let deleted = 0;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_REPORTS, STORE_PHOTOS], 'readwrite');
      const rStore = tx.objectStore(STORE_REPORTS);
      const pStore = tx.objectStore(STORE_PHOTOS);
      const req = rStore.getAllKeys();
      req.onsuccess = () => {
        (req.result as string[]).forEach((d) => {
          if (d < cutoffIso && d !== protectDateIso) {
            rStore.delete(d);
            deleted += 1;
          }
        });
      };
      const pReq = pStore.getAll();
      pReq.onsuccess = () => {
        (pReq.result || []).forEach((p: { id: string; date: string }) => {
          if (p.date < cutoffIso && p.date !== protectDateIso) {
            pStore.delete(p.id);
          }
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return deleted;
  } catch {
    return 0;
  }
}

export async function idbDeleteAllPastReports(protectDateIso: string): Promise<number> {
  if (!hasIndexedDb()) return 0;
  try {
    const db = await openDb();
    let deleted = 0;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_REPORTS, STORE_PHOTOS], 'readwrite');
      const rStore = tx.objectStore(STORE_REPORTS);
      const pStore = tx.objectStore(STORE_PHOTOS);
      const req = rStore.getAllKeys();
      req.onsuccess = () => {
        (req.result as string[]).forEach((d) => {
          if (d !== protectDateIso) {
            rStore.delete(d);
            deleted += 1;
          }
        });
      };
      const pReq = pStore.getAll();
      pReq.onsuccess = () => {
        (pReq.result || []).forEach((p: { id: string; date: string }) => {
          if (p.date !== protectDateIso) {
            pStore.delete(p.id);
          }
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return deleted;
  } catch {
    return 0;
  }
}

export async function idbClearAllPhotos(): Promise<{ deletedPhotos: number; freedBytes: number }> {
  if (!hasIndexedDb()) return { deletedPhotos: 0, freedBytes: 0 };
  try {
    const db = await openDb();
    let deletedPhotos = 0;
    let freedBytes = 0;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const pStore = tx.objectStore(STORE_PHOTOS);
      const req = pStore.getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as Array<{ bytes?: number; data?: string }>;
        deletedPhotos = rows.length;
        freedBytes = rows.reduce(
          (s, p) => s + (Number(p.bytes) || (p.data || '').length),
          0,
        );
        pStore.clear();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { deletedPhotos, freedBytes };
  } catch {
    return { deletedPhotos: 0, freedBytes: 0 };
  }
}

export async function idbClearAllData(): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  try {
    // Clear object stores first so even if deleteDatabase is blocked by another tab, data is gone
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_REPORTS, STORE_PHOTOS], 'readwrite');
      tx.objectStore(STORE_REPORTS).clear();
      tx.objectStore(STORE_PHOTOS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Continue to deleteDatabase attempt
  }
  return new Promise<boolean>((resolve) => {
    try {
      const delReq = indexedDB.deleteDatabase(DB_NAME);
      delReq.onsuccess = () => resolve(true);
      delReq.onerror = () => resolve(false);
      delReq.onblocked = () => resolve(true);
    } catch {
      resolve(false);
    }
  });
}

export async function clearBrowserCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((k) => window.caches.delete(k)));
    return keys.length;
  } catch {
    return 0;
  }
}

export async function unregisterServiceWorkers(): Promise<number> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.getRegistrations) return 0;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    return regs.length;
  } catch {
    return 0;
  }
}
