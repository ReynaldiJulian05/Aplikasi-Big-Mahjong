import { DailyState, PhotoRecord, StorageStatusInfo } from '../types';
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

    const reportBytes = reportMeta.reduce((s, r) => s + r.bytes, 0);
    const photoBytes = photoMeta.reduce((s, p) => s + p.bytes, 0);
    let usedBytes = reportBytes + photoBytes;
    let limitBytes = Math.max(5, limitMb) * 1024 * 1024;

    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number' && est.usage > usedBytes) {
          usedBytes = est.usage;
        }
        if (typeof est.quota === 'number' && est.quota > 0) {
          // Use whichever soft cap is smaller so warning triggers meaningfully
          limitBytes = Math.min(est.quota, Math.max(50, limitMb) * 1024 * 1024);
        }
      } catch {
        // Ignore estimate errors
      }
    }

    const dates = reportMeta.map((r) => r.date).sort();
    const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 1000) / 10);
    const level: StorageStatusInfo['level'] =
      percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'ok';

    return {
      source: 'indexeddb',
      usedBytes,
      limitBytes,
      percent,
      level,
      recordCount: reportMeta.length,
      photoCount: photoMeta.length,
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
