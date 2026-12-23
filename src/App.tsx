import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BarChart3,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FileSpreadsheet,
  Info,
  RotateCcw,
  Settings2,
} from 'lucide-react';
import { createDefaultSettings, DEFAULT_TASKS } from './constants';
import {
  AppSettings,
  AttendanceRecord,
  CashState,
  DailyState,
  FnbMenuItem,
  GamePackage,
  MacroId,
  MacroLogEntry,
  PhotoRecord,
  PrintConfig,
  StorageStatusInfo,
  TabId,
  ToastMessage,
  Transaction,
} from './types';
import {
  computeFnbAnalytics,
  computeSummary,
  duplicateTransaction,
  formatIndoDate,
  getAllowedOperationalDates,
  getShortTimeStr,
  makeId,
  mergePetugasNames,
  moveRow,
  recalcTransaction,
  reorderRows,
  rp,
  runMacro,
  SortKey,
  sortTransactions,
} from './utils/operations';
import {
  clearAllDailyStatesFromLocal,
  clearAllSettingsFromLocal,
  createEmptyDailyState,
  dailyStorageKey,
  deleteAllPastDailyStates,
  formatBytes,
  getLocalStorageStatus,
  getPreviousClosingCash,
  loadAllDailyStates,
  loadDailyState,
  loadPrintConfig,
  loadSettings,
  purgeOlderThanDate,
  saveDailyState,
  savePrintConfig,
  saveSettings,
  stripAllPhotosFromLocalDailyStates,
} from './utils/storage';
import {
  clearBrowserCaches,
  idbClearAllData,
  idbClearAllPhotos,
  idbDeleteAllPastReports,
  idbGetStorageStatus,
  idbPurgeOlderThan,
  idbSaveDailyReport,
  unregisterServiceWorkers,
} from './utils/indexedDbStorage';
import {
  applySelectiveResetToDaily,
  applySelectiveResetToSettings,
  describeResetSummary,
  SelectiveResetOptions,
} from './utils/selectiveReset';
import {
  applyBackupImportToDaily,
  applyBackupImportToSettings,
  BackupCategories,
  BackupDateFilterMode,
  BackupRestoreMode,
  ParsedBackupSummary,
} from './utils/jsonBackup';
import { saveHybridTxtFile, serializeDailyToHybridTxt } from './utils/txtArchive';
import { useRealtimeClock } from './hooks/useRealtimeClock';
import { LockedDateBanner } from './components/LockedDateBanner';
import { AttendanceTab } from './components/AttendanceTab';
import { TransactionForm } from './components/TransactionForm';
import { CatalogManagers } from './components/CatalogManagers';
import { ExcelWorksheet } from './components/ExcelWorksheet';
import { MacroPanel } from './components/MacroPanel';
import { CashLedgerSection } from './components/CashLedgerSection';
import { ChecklistCard } from './components/ChecklistCard';
import { AnalyticsTab } from './components/AnalyticsTab';
import { ArchiveTab } from './components/ArchiveTab';
import { PhotosSopTab } from './components/PhotosSopTab';
import { PrintExportModal } from './components/PrintExportModal';
import { InteractiveGuideModal } from './components/InteractiveGuideModal';
import { OutletSettingsModal } from './components/OutletSettingsModal';
import { SelectiveResetModal } from './components/SelectiveResetModal';
import { StorageBanner } from './components/StorageBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'absen', label: 'Absensi', shortLabel: 'Absensi', icon: ClipboardCheck },
  { id: 'closing', label: 'Penutupan', shortLabel: 'Penutupan', icon: FileSpreadsheet },
  { id: 'stats', label: 'Statistik', shortLabel: 'Statistik', icon: BarChart3 },
  { id: 'archive', label: 'Arsip', shortLabel: 'Arsip', icon: Archive },
  { id: 'foto', label: 'Foto & SOP', shortLabel: 'Foto/SOP', icon: Camera },
];

export default function App() {
  const { dateISO, clockStr } = useRealtimeClock();

  const graceInfo = useMemo(() => getAllowedOperationalDates(new Date()), [dateISO, clockStr.slice(0, 2)]);
  const [selectedOpDate, setSelectedOpDate] = useState<string>(dateISO);

  // Enforce strict operational date lock (allow yesterday only during 00:00-02:59 grace period)
  const activeOpDate = graceInfo.allowed.includes(selectedOpDate) ? selectedOpDate : dateISO;

  const [activeTab, setActiveTab] = useState<TabId>('closing');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [printConfig, setPrintConfig] = useState<PrintConfig>(() => loadPrintConfig());
  const [daily, setDaily] = useState<DailyState>(() => {
    const hasSaved = typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(dailyStorageKey(activeOpDate)));
    const loaded = loadDailyState(activeOpDate);
    const isFreshForOpening =
      !hasSaved ||
      (!loaded.cash.openingBalanceSource &&
        loaded.transactions.length === 0 &&
        (loaded.cashEntries || []).length === 0 &&
        loaded.cash.modal === 200000 &&
        !loaded.cash.physicalCounted);
    if (isFreshForOpening) {
      const prev = getPreviousClosingCash(activeOpDate);
      if (prev) {
        const basisLabel = prev.basis === 'physical' ? 'fisik laci' : 'saldo akhir sistem';
        return {
          ...loaded,
          cash: {
            ...loaded.cash,
            modal: prev.closingBalance,
            openingBalanceSource: 'auto_prev',
            openingBalanceNote: `Otomatis dari ${basisLabel} ${prev.date}`,
          },
        };
      }
    }
    return loaded;
  });
  const [archiveVersion, setArchiveVersion] = useState(0);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string>('');

  // Storage monitoring (IndexedDB + localStorage by default; optional Cloudflare Pages API when cloudSyncEnabled === true)
  const [cloudStorageStatus, setCloudStorageStatus] = useState<StorageStatusInfo | null>(null);
  const [idbStorageStatus, setIdbStorageStatus] = useState<StorageStatusInfo | null>(null);
  const skipNextIdbRefreshRef = useRef(false);
  const [storageWarningDismissed, setStorageWarningDismissed] = useState(false);
  const [quotaErrorTriggered, setQuotaErrorTriggered] = useState(false);

  // Undo / Redo stacks for Excel Worksheet transactions
  const [pastTxs, setPastTxs] = useState<Transaction[][]>([]);
  const [futureTxs, setFutureTxs] = useState<Transaction[][]>([]);

  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [macroLogs, setMacroLogs] = useState<MacroLogEntry[]>([]);

  const [showExportModal, setShowExportModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const prevOpDateRef = useRef<string>(activeOpDate);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  // Reload daily state when active operational date changes (midnight rollover or grace shift switch)
  useEffect(() => {
    if (prevOpDateRef.current !== activeOpDate) {
      prevOpDateRef.current = activeOpDate;
      const hasSaved = Boolean(localStorage.getItem(dailyStorageKey(activeOpDate)));
      const loaded = loadDailyState(activeOpDate);
      const isFreshForOpening =
        !hasSaved ||
        (!loaded.cash.openingBalanceSource &&
          loaded.transactions.length === 0 &&
          (loaded.cashEntries || []).length === 0 &&
          loaded.cash.modal === 200000 &&
          !loaded.cash.physicalCounted);
      if (isFreshForOpening) {
        const prev = getPreviousClosingCash(activeOpDate);
        if (prev) {
          const basisLabel = prev.basis === 'physical' ? 'fisik laci' : 'saldo akhir sistem';
          loaded.cash = {
            ...loaded.cash,
            modal: prev.closingBalance,
            openingBalanceSource: 'auto_prev',
            openingBalanceNote: `Otomatis dari ${basisLabel} ${prev.date}`,
          };
        }
      }
      setDaily(loaded);
      setPastTxs([]);
      setFutureTxs([]);
      setEditingTxId(null);
      setFlaggedIds([]);
      notify('info', `Tanggal operasional aktif: ${formatIndoDate(activeOpDate)}.`);
    }
  }, [activeOpDate, notify]);

  // Local storage status computed live
  const localStorageStatus = useMemo(
    () => getLocalStorageStatus(settings.localQuotaMb),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.localQuotaMb, daily, settings, archiveVersion],
  );

  // IndexedDB storage status check
  useEffect(() => {
    if (skipNextIdbRefreshRef.current) {
      skipNextIdbRefreshRef.current = false;
      return;
    }
    let cancelled = false;
    idbGetStorageStatus(Math.max(50, settings.localQuotaMb)).then((st) => {
      if (!cancelled && st) setIdbStorageStatus(st);
    });
    return () => {
      cancelled = true;
    };
  }, [settings.localQuotaMb, archiveVersion]);

  // Optional Cloudflare Pages storage status check (ONLY when explicitly enabled)
  useEffect(() => {
    if (!settings.cloudSyncEnabled) {
      setCloudStorageStatus(null);
      return;
    }
    let cancelled = false;
    fetch('/api/storage-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.usedBytes === 'number') {
          setCloudStorageStatus({
            source: 'cloud',
            usedBytes: data.usedBytes,
            limitBytes: data.limitBytes,
            percent: data.percent,
            level: data.level,
            recordCount: data.recordCount || 0,
            oldestDate: data.oldestDate || null,
          });
        }
      })
      .catch(() => {
        // Silent offline fallback to local storage meter
      });
    return () => {
      cancelled = true;
    };
  }, [settings.cloudSyncEnabled, archiveVersion]);

  const effectiveStorageStatus = useMemo<StorageStatusInfo>(() => {
    if (cloudStorageStatus) return cloudStorageStatus;
    if (!idbStorageStatus) return localStorageStatus;
    const reportBytes = Math.max(
      localStorageStatus.reportBytes ?? 0,
      idbStorageStatus.reportBytes ?? 0,
    );
    const photoBytes = Math.max(
      localStorageStatus.photoBytes ?? 0,
      idbStorageStatus.photoBytes ?? 0,
    );
    const browserOtherBytes = idbStorageStatus.browserOtherBytes ?? 0;
    const usedBytes = reportBytes + photoBytes + browserOtherBytes;
    const limitBytes = idbStorageStatus.limitBytes;
    const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 1000) / 10);
    const level: StorageStatusInfo['level'] =
      percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'ok';
    return {
      source: 'indexeddb',
      usedBytes,
      limitBytes,
      percent,
      level,
      recordCount: Math.max(localStorageStatus.recordCount, idbStorageStatus.recordCount),
      photoCount: Math.max(localStorageStatus.photoCount ?? 0, idbStorageStatus.photoCount ?? 0),
      reportBytes,
      photoBytes,
      browserOtherBytes,
      oldestDate: idbStorageStatus.oldestDate || localStorageStatus.oldestDate,
    };
  }, [cloudStorageStatus, idbStorageStatus, localStorageStatus]);

  const allArchiveStates = useMemo(() => {
    const saved = loadAllDailyStates();
    const byDate = new Map<string, DailyState>();
    saved.forEach((s) => byDate.set(s.date, s));
    byDate.set(daily.date, daily);
    return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daily, archiveVersion]);

  // Persist daily state safely to localStorage + IndexedDB (.txt + photos) + optional Cloud Sync
  const persistDaily = useCallback(
    (next: DailyState) => {
      const enforced = { ...next, date: activeOpDate };
      setDaily(enforced);
      const res = saveDailyState(enforced);
      idbSaveDailyReport(enforced, settings.branding.outletName).then((idbRes) => {
        if (idbRes.ok) {
          setLastAutoSavedAt(getShortTimeStr());
        }
      });
      setArchiveVersion((v) => v + 1);
      if (res.quotaExceeded) {
        setQuotaErrorTriggered(true);
        notify('error', 'Memori perangkat penuh. Segera Ekspor & Hapus Data Lama di Pengaturan Outlet.');
      }
      // Best-effort sync to Cloudflare Pages when explicitly enabled
      if (settings.cloudSyncEnabled) {
        const txtContent = serializeDailyToHybridTxt(enforced, settings.branding.outletName);
        fetch('/api/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...enforced, txtContent }),
        })
          .then((r) => {
            if (r.status === 507 || r.status === 413) {
              setQuotaErrorTriggered(true);
              notify('error', 'Penyimpanan cloud sementara penuh (507/413). Ekspor & hapus data lama.');
            }
          })
          .catch(() => {
            // Offline: remain safely stored in localStorage / IndexedDB
          });
      }
    },
    [activeOpDate, notify, settings.branding.outletName, settings.cloudSyncEnabled],
  );

  // Persist settings
  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  // Persist print config
  const updatePrintConfig = useCallback((next: PrintConfig) => {
    setPrintConfig(next);
    savePrintConfig(next);
  }, []);

  // Push transaction state with Undo/Redo support
  const commitTransactions = useCallback(
    (nextTxs: Transaction[], recordHistory = true) => {
      if (recordHistory) {
        setPastTxs((prev) => [...prev.slice(-24), daily.transactions]);
        setFutureTxs([]);
      }
      persistDaily({ ...daily, transactions: nextTxs });
    },
    [daily, persistDaily],
  );

  const handleUndo = () => {
    if (!pastTxs.length) return;
    const previous = pastTxs[pastTxs.length - 1];
    setPastTxs((prev) => prev.slice(0, -1));
    setFutureTxs((prev) => [daily.transactions, ...prev]);
    persistDaily({ ...daily, transactions: previous });
    notify('info', 'Perubahan terakhir dibatalkan (Undo).');
  };

  const handleRedo = () => {
    if (!futureTxs.length) return;
    const next = futureTxs[0];
    setFutureTxs((prev) => prev.slice(1));
    setPastTxs((prev) => [...prev, daily.transactions]);
    persistDaily({ ...daily, transactions: next });
    notify('info', 'Perubahan dikembalikan (Redo).');
  };

  // Summary KPIs & sold F&B stock map
  const summary = useMemo(() => computeSummary(daily.transactions), [daily.transactions]);
  const fnbSoldMap = useMemo(() => {
    const stats = computeFnbAnalytics(daily.transactions);
    const map: Record<string, number> = {};
    stats.forEach((s) => {
      map[s.name.toLowerCase()] = s.qty;
    });
    return map;
  }, [daily.transactions]);

  // ---------- ATTENDANCE HANDLERS ----------
  const handleCaptureGeo = () => {
    if (!navigator.geolocation) {
      notify('error', 'Browser tidak mendukung lokasi GPS.');
      return;
    }
    notify('info', 'Mengambil koordinat GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const geoStr = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`;
        persistDaily({ ...daily, geo: geoStr });
        notify('success', 'Lokasi GPS absensi berhasil dicatat.');
      },
      (err) => {
        notify('error', `Gagal mengambil GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleAddAttendance = (record: AttendanceRecord) => {
    const nextAtt = [...daily.attendance, record];
    // Root-cause bug fix: always append new checked-in staff without overwriting prior names
    const autoPetugas = mergePetugasNames(daily.petugas, record.name);
    persistDaily({ ...daily, attendance: nextAtt, petugas: autoPetugas });
  };

  const handleCheckoutAttendance = (id: string) => {
    const nextAtt = daily.attendance.map((a) =>
      a.id === id ? { ...a, checkOut: getShortTimeStr() } : a,
    );
    persistDaily({ ...daily, attendance: nextAtt });
    notify('success', 'Jam pulang karyawan tercatat.');
  };

  const handleDeleteAttendance = (id: string) => {
    persistDaily({ ...daily, attendance: daily.attendance.filter((a) => a.id !== id) });
    notify('info', 'Data absensi dihapus.');
  };

  // ---------- CHECKLIST HANDLERS ----------
  const handleToggleCheck = (mode: 'Buka' | 'Tutup', item: string, checked: boolean) => {
    persistDaily({
      ...daily,
      checks: {
        ...daily.checks,
        [mode]: { ...daily.checks[mode], [item]: checked },
      },
    });
  };

  const handleAddCheck = (mode: 'Buka' | 'Tutup', item: string) => {
    if (settings.tasks[mode].includes(item)) {
      notify('error', 'Item checklist tersebut sudah ada.');
      return;
    }
    updateSettings({
      ...settings,
      tasks: { ...settings.tasks, [mode]: [...settings.tasks[mode], item] },
    });
    notify('success', `Checklist ${mode} ditambahkan.`);
  };

  const handleDeleteCheck = (mode: 'Buka' | 'Tutup', item: string) => {
    const nextMap = { ...daily.checks[mode] };
    delete nextMap[item];
    updateSettings({
      ...settings,
      tasks: {
        ...settings.tasks,
        [mode]: settings.tasks[mode].filter((t) => t !== item),
      },
    });
    persistDaily({ ...daily, checks: { ...daily.checks, [mode]: nextMap } });
  };

  const handleResetChecks = (mode: 'Buka' | 'Tutup') => {
    updateSettings({
      ...settings,
      tasks: { ...settings.tasks, [mode]: [...DEFAULT_TASKS[mode]] },
    });
    notify('info', `Checklist ${mode} dikembalikan ke default.`);
  };

  // ---------- CATALOG HANDLERS ----------
  const handleUpdatePackages = (gamePackages: GamePackage[]) => {
    updateSettings({ ...settings, gamePackages });
  };
  const handleResetPackages = () => {
    updateSettings({ ...settings, gamePackages: createDefaultSettings().gamePackages });
    notify('info', 'Daftar paket permainan dikembalikan ke default.');
  };

  const handleUpdateFnbMenu = (fnbMenu: FnbMenuItem[]) => {
    updateSettings({ ...settings, fnbMenu });
  };
  const handleResetFnbMenu = () => {
    updateSettings({ ...settings, fnbMenu: createDefaultSettings().fnbMenu });
    notify('info', 'Daftar menu F&B dikembalikan ke default.');
  };

  // ---------- TRANSACTION & EXCEL WORKSHEET HANDLERS ----------
  const handleSaveTx = (tx: Transaction, isEdit: boolean) => {
    if (isEdit) {
      commitTransactions(daily.transactions.map((t) => (t.id === tx.id ? tx : t)));
      notify('success', `Transaksi "${tx.customer}" diperbarui.`);
    } else {
      commitTransactions([...daily.transactions, tx]);
      notify('success', `Transaksi "${tx.customer}" ditambahkan ke lembar kerja.`);
    }
    setEditingTxId(null);
  };

  const handleAddQuickRow = () => {
    const newTx = recalcTransaction({
      id: makeId('tx'),
      tableNumber: String(daily.transactions.length + 1).padStart(2, '0'),
      customer: `Tamu ${daily.transactions.length + 1}`,
      gameLabel: 'Meja Regular 1 Jam',
      gameHours: 1,
      gameTotal: 50000,
      fnbItems: [],
      fnbTotal: 0,
      subtotal: 50000,
      payment: 'Cash',
      payments: [{ id: makeId('pay'), method: 'Cash', amount: 50000 }],
      notes: '',
    });
    commitTransactions([...daily.transactions, newTx]);
    notify('success', 'Baris baru ditambahkan ke lembar kerja.');
  };

  const handleUpdateRow = (idx: number, updated: Transaction) => {
    if (idx < 0 || idx >= daily.transactions.length) return;
    const next = [...daily.transactions];
    next[idx] = recalcTransaction(updated);
    persistDaily({ ...daily, transactions: next });
  };

  const handleReorder = (fromIdx: number, toIdx: number) => {
    commitTransactions(reorderRows(daily.transactions, fromIdx, toIdx));
  };

  const handleMove = (idx: number, dir: 'up' | 'down') => {
    commitTransactions(moveRow(daily.transactions, idx, dir));
  };

  const handleDuplicate = (idx: number) => {
    commitTransactions(duplicateTransaction(daily.transactions, idx));
    notify('success', 'Baris berhasil diduplikat.');
  };

  const handleDeleteTx = (idx: number) => {
    const target = daily.transactions[idx];
    commitTransactions(daily.transactions.filter((_, i) => i !== idx));
    if (target) notify('info', `Baris "${target.customer}" dihapus.`);
  };

  const handleSort = (key: SortKey, dir: 'asc' | 'desc') => {
    commitTransactions(sortTransactions(daily.transactions, key, dir));
  };

  // ---------- MACRO RUNNER ----------
  const handleRunMacro = (macroId: MacroId) => {
    const output = runMacro(macroId, daily);
    setMacroLogs((prev) => [output.log, ...prev].slice(0, 30));
    setFlaggedIds(output.flaggedIds);

    if (macroId !== 'audit_kas' && macroId !== 'flag_unpaid') {
      setPastTxs((prev) => [...prev.slice(-24), daily.transactions]);
      setFutureTxs([]);
    }

    persistDaily({
      ...daily,
      transactions: output.transactions,
      attendance: output.attendance ?? daily.attendance,
      cash: output.cash ?? daily.cash,
      petugas: output.petugas ?? daily.petugas,
      admin: output.admin ?? daily.admin,
    });

    notify(
      output.log.status === 'warning' ? 'error' : output.log.status === 'info' ? 'info' : 'success',
      `${output.log.macroName}: ${output.log.message}`,
    );
  };

  // ---------- ARCHIVE HANDLERS ----------
  const handleSeedSampleArchive = (states: DailyState[]) => {
    states.forEach((st) => {
      saveDailyState(st);
      idbSaveDailyReport(st, settings.branding.outletName);
      if (st.date === activeOpDate) {
        setDaily(st);
      }
    });
    setArchiveVersion((v) => v + 1);
  };

  const handleImportTxtStates = (states: DailyState[]) => {
    states.forEach((st) => {
      saveDailyState(st);
      idbSaveDailyReport(st, settings.branding.outletName);
      if (st.date === activeOpDate) {
        setDaily(st);
      }
    });
    setArchiveVersion((v) => v + 1);
  };

  const handleSaveTxtArchive = async () => {
    try {
      const res = await saveHybridTxtFile(daily, settings.branding.outletName, true);
      setLastAutoSavedAt(getShortTimeStr());
      notify('success', `Arsip ringan .txt tersimpan (${res.filename}).`);
    } catch (err) {
      notify('error', `Gagal menyimpan arsip .txt: ${(err as Error).message}`);
    }
  };

  const handleSaveArchivedDay = (
    updated: DailyState,
    auditReason: string,
    newPinHash?: string,
  ) => {
    if (newPinHash) {
      updateSettings({ ...settings, ownerPinHash: newPinHash });
    }
    const nextAudit = [
      ...(updated.auditLog || []),
      {
        id: makeId('aud'),
        timestamp: `${dateISO} ${getShortTimeStr()}`,
        actor: 'Owner',
        reason: auditReason,
      },
    ];
    const finalDoc: DailyState = { ...updated, auditLog: nextAudit };
    saveDailyState(finalDoc);
    idbSaveDailyReport(finalDoc, settings.branding.outletName);
    if (finalDoc.date === activeOpDate) {
      setDaily(finalDoc);
    }
    setArchiveVersion((v) => v + 1);
    notify('success', `Koreksi arsip ${finalDoc.date} disimpan & tercatat di audit log.`);
  };

  const handlePurgeOldData = (cutoffIso: string): number => {
    const deleted =
      cutoffIso === 'ALL_PAST'
        ? deleteAllPastDailyStates(activeOpDate)
        : purgeOlderThanDate(cutoffIso, activeOpDate);
    if (cutoffIso === 'ALL_PAST') {
      idbDeleteAllPastReports(activeOpDate);
    } else {
      idbPurgeOlderThan(cutoffIso, activeOpDate);
    }
    setQuotaErrorTriggered(false);
    setArchiveVersion((v) => v + 1);
    return deleted;
  };

  const handleClearAllPhotos = async (): Promise<{ removedPhotos: number; freedBytes: number }> => {
    const localRes = stripAllPhotosFromLocalDailyStates();
    const idbRes = await idbClearAllPhotos();
    setDaily((prev) => ({ ...prev, photos: [] }));
    setQuotaErrorTriggered(false);
    setArchiveVersion((v) => v + 1);
    const updatedStatus = await idbGetStorageStatus(Math.max(50, settings.localQuotaMb));
    if (updatedStatus) setIdbStorageStatus(updatedStatus);
    return {
      removedPhotos: Math.max(localRes.removedPhotos, idbRes.deletedPhotos),
      freedBytes: Math.max(localRes.freedBytes, idbRes.freedBytes),
    };
  };

  const handleClearOfflineCaches = async (): Promise<{ deletedCaches: number; unregisteredSw: number }> => {
    const deletedCaches = await clearBrowserCaches();
    const unregisteredSw = await unregisterServiceWorkers();
    setIdbStorageStatus((prev) => {
      if (!prev) return prev;
      const reportBytes = prev.reportBytes ?? 0;
      const photoBytes = prev.photoBytes ?? 0;
      const usedBytes = reportBytes + photoBytes;
      const percent = Math.min(100, Math.round((usedBytes / prev.limitBytes) * 1000) / 10);
      return {
        ...prev,
        browserOtherBytes: 0,
        usedBytes,
        percent,
        level: percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'ok',
      };
    });
    return { deletedCaches, unregisteredSw };
  };

  const handleClearAllLocalStorage = async (opts: {
    resetSettings: boolean;
  }): Promise<{ deletedDays: number; deletedCaches: number }> => {
    const deletedDays = clearAllDailyStatesFromLocal();
    if (opts.resetSettings) {
      clearAllSettingsFromLocal();
      const freshSettings = createDefaultSettings();
      setSettings(freshSettings);
      setPrintConfig(loadPrintConfig());
    }
    await idbClearAllData();
    const deletedCaches = await clearBrowserCaches();
    await unregisterServiceWorkers();
    // Reset in-memory state cleanly WITHOUT calling persistDaily() or reopening IndexedDB
    skipNextIdbRefreshRef.current = true;
    setDaily(createEmptyDailyState(activeOpDate));
    setPastTxs([]);
    setFutureTxs([]);
    setEditingTxId(null);
    setFlaggedIds([]);
    setQuotaErrorTriggered(false);
    setLastAutoSavedAt('');
    setIdbStorageStatus({
      source: 'indexeddb',
      usedBytes: 0,
      limitBytes: Math.max(50, settings.localQuotaMb) * 1024 * 1024,
      percent: 0,
      level: 'ok',
      recordCount: 0,
      photoCount: 0,
      reportBytes: 0,
      photoBytes: 0,
      browserOtherBytes: 0,
      oldestDate: null,
    });
    setArchiveVersion((v) => v + 1);
    return { deletedDays, deletedCaches };
  };

  const handleSelectiveReset = (opts: SelectiveResetOptions) => {
    const summaryLabels = describeResetSummary(opts);
    if (!summaryLabels.length) return;

    const settingsTouched =
      opts.gamePackages ||
      opts.fnbMenu ||
      opts.customChecklists ||
      opts.branding ||
      opts.ownerPin;

    const nextSettings = settingsTouched
      ? applySelectiveResetToSettings(settings, opts)
      : settings;

    if (settingsTouched) {
      updateSettings(nextSettings);
    }

    const dailyTouched =
      opts.petugasAdmin ||
      opts.attendanceGeo ||
      opts.transactions ||
      opts.cashMutations ||
      opts.cashOpeningBalance ||
      opts.checksBukaStatus ||
      opts.checksTutupStatus ||
      opts.customChecklists ||
      opts.photos;

    if (dailyTouched) {
      const resetDaily = applySelectiveResetToDaily(daily, opts);
      persistDaily(resetDaily);
      if (opts.transactions) {
        setPastTxs([]);
        setFutureTxs([]);
        setEditingTxId(null);
        setFlaggedIds([]);
      }
    }

    let deletedArchives = 0;
    if (opts.pastArchives) {
      deletedArchives = deleteAllPastDailyStates(activeOpDate);
      idbDeleteAllPastReports(activeOpDate);
      setQuotaErrorTriggered(false);
    }

    setArchiveVersion((v) => v + 1);
    const extra = opts.pastArchives ? ` (${deletedArchives} arsip hari lalu dihapus)` : '';
    notify(
      'success',
      `Reset terpilih selesai: ${summaryLabels.join(', ')}${extra}. Bagian lain tetap aman.`,
    );
  };

  // ---------- PHOTOS ----------
  const handleAddPhotos = (photos: PhotoRecord[]) => {
    persistDaily({ ...daily, photos: [...daily.photos, ...photos] });
  };
  const handleDeletePhoto = (id: string) => {
    persistDaily({ ...daily, photos: daily.photos.filter((p) => p.id !== id) });
    notify('info', 'Foto dihapus.');
  };

  // ---------- JSON BACKUP RESTORE ----------
  const handleImportBackup = (payload: {
    state?: Partial<DailyState>;
    settings?: AppSettings;
    archiveDays?: Record<string, Partial<DailyState>>;
  }) => {
    if (payload.settings) {
      updateSettings(payload.settings);
    }
    if (payload.archiveDays && typeof payload.archiveDays === 'object') {
      Object.entries(payload.archiveDays).forEach(([dateKey, doc]) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey === activeOpDate || !doc) return;
        const merged: DailyState = {
          ...loadDailyState(dateKey),
          ...doc,
          date: dateKey,
        };
        saveDailyState(merged);
        idbSaveDailyReport(merged, payload.settings?.branding?.outletName || settings.branding.outletName);
      });
    }
    if (payload.state) {
      persistDaily({
        ...daily,
        ...payload.state,
        date: activeOpDate,
      });
    }
    setArchiveVersion((v) => v + 1);
  };

  const handleRestoreJsonBackup = ({
    summary,
    categories,
    dateFilterMode,
    customDates,
    restoreMode,
  }: {
    summary: ParsedBackupSummary;
    categories: BackupCategories;
    dateFilterMode: BackupDateFilterMode;
    customDates: string[];
    restoreMode: BackupRestoreMode;
  }) => {
    const restoredLabels: string[] = [];
    const customSet = new Set(customDates);

    let nextOutletName = settings.branding.outletName;
    const settingsWanted =
      categories.gamePackages ||
      categories.fnbMenu ||
      categories.customChecklists ||
      categories.brandingAndPrefs;

    if (settingsWanted && summary.raw.settings) {
      const nextSettings = applyBackupImportToSettings(
        settings,
        summary.raw.settings,
        categories,
      );
      updateSettings(nextSettings);
      nextOutletName = nextSettings.branding.outletName;
      restoredLabels.push('Pengaturan & Master');
    }

    const dailyWanted =
      categories.transactions ||
      categories.cashLedger ||
      categories.attendanceAndChecklist ||
      categories.photos;

    let restoredDayCount = 0;
    if (dailyWanted) {
      const shouldInclude = (d: string): boolean => {
        if (dateFilterMode === 'today') return d === activeOpDate;
        if (dateFilterMode === 'past') return d !== activeOpDate;
        if (dateFilterMode === 'custom') return customSet.has(d);
        return true;
      };

      const rawArchive = summary.raw.archiveDays || {};
      const allIncomingDates = new Set<string>(Object.keys(rawArchive));
      if (summary.raw.state) {
        allIncomingDates.add(summary.raw.state.date || activeOpDate);
      }

      let restoredTodayDoc: DailyState | null = null;
      allIncomingDates.forEach((dateKey) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !shouldInclude(dateKey)) return;
        const incomingDoc =
          rawArchive[dateKey] ||
          (summary.raw.state && (summary.raw.state.date === dateKey || (!summary.raw.state.date && dateKey === activeOpDate))
            ? summary.raw.state
            : null);
        if (!incomingDoc) return;
        const base = dateKey === activeOpDate ? daily : loadDailyState(dateKey);
        const merged = applyBackupImportToDaily(base, incomingDoc, categories, restoreMode);
        merged.date = dateKey;
        if (dateKey === activeOpDate) {
          restoredTodayDoc = merged;
        } else {
          saveDailyState(merged);
          idbSaveDailyReport(merged, nextOutletName);
        }
        restoredDayCount += 1;
      });

      if (restoredTodayDoc) {
        persistDaily(restoredTodayDoc);
      }
      if (restoredDayCount > 0) {
        restoredLabels.push(`${restoredDayCount} hari laporan`);
      }
    }

    setQuotaErrorTriggered(false);
    setArchiveVersion((v) => v + 1);
    notify(
      restoredLabels.length > 0 ? 'success' : 'info',
      restoredLabels.length > 0
        ? `Backup dipulihkan: ${restoredLabels.join(' + ')} (mode ${restoreMode === 'merge' ? 'gabung' : 'timpa'}).`
        : 'Tidak ada data yang cocok dengan filter kategori/tanggal yang dipilih.',
    );
  };

  const editingTx = useMemo(
    () => (editingTxId ? daily.transactions.find((t) => t.id === editingTxId) || null : null),
    [editingTxId, daily.transactions],
  );

  const handleGuideJump = (
    target: 'absen' | 'closing' | 'stats' | 'archive' | 'foto' | 'export' | 'settings',
  ) => {
    if (target === 'export') {
      setShowExportModal(true);
    } else if (target === 'settings') {
      setShowSettingsModal(true);
    } else {
      setActiveTab(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const brandVars = {
    '--brand-primary': settings.branding.primaryHex,
    '--brand-dark': settings.branding.darkHex,
    '--brand-soft': settings.branding.softHex,
  } as React.CSSProperties;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col" style={brandVars}>
      {/* Storage-Full Warning / Critical Banner */}
      <StorageBanner
        status={effectiveStorageStatus}
        dismissed={storageWarningDismissed}
        onDismiss={() => setStorageWarningDismissed(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        quotaErrorTriggered={quotaErrorTriggered}
      />

      {/* Clean 1-row, 3-zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Custom Brand Logo + Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('closing')}
            className="flex items-center gap-2 text-base sm:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
            style={{ color: 'var(--brand-dark, #7F1D1D)' }}
          >
            {settings.branding.logoDataUrl && (
              <img
                src={settings.branding.logoDataUrl}
                alt={`Logo ${settings.branding.outletName}`}
                referrerPolicy="no-referrer"
                className="w-7 h-7 object-contain rounded"
              />
            )}
            <span>{settings.branding.outletName}</span>
          </button>

          {/* Zone 2: Single-line Nav Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-5 text-sm font-medium" aria-label="Navigasi utama">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    isActive
                      ? 'font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                  style={
                    isActive
                      ? { color: 'var(--brand-dark, #7F1D1D)', borderColor: 'var(--brand-primary, #991B1B)' }
                      : undefined
                  }
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="py-1 text-slate-600 hover:text-slate-900 border-b-2 border-transparent whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Panduan
            </button>
          </nav>

          {/* Zone 3: Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {lastAutoSavedAt && (
              <span className="hidden xl:inline text-[11px] font-medium text-slate-500 whitespace-nowrap mr-1">
                Tersimpan otomatis {lastAutoSavedAt}
              </span>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              aria-label="Mode Reset Terpilih"
              title="Mode Reset Terpilih (Pilih bagian yang direset)"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              aria-label="Pengaturan Outlet & Branding"
              title="Pengaturan Outlet, PIN & Penyimpanan"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export &amp; Cetak</span>
              <span className="sm:hidden">Export</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-12 space-y-5">
        {/* Mobile quick guide strip */}
        <div className="flex md:hidden items-center justify-between gap-2 no-print">
          <span className="text-[11px] font-medium text-slate-500">
            {lastAutoSavedAt
              ? `Tersimpan ${lastAutoSavedAt}`
              : effectiveStorageStatus.source === 'cloud'
                ? 'Cloud Sync'
                : 'Mode Lokal'}{' '}
            · {effectiveStorageStatus.percent}% terpakai
          </span>
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
            style={{ color: 'var(--brand-primary, #991B1B)' }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Panduan
          </button>
        </div>

        {/* Print-only Header */}
        <div className="hidden print-only border-b-2 pb-3 mb-4" style={{ borderColor: 'var(--brand-dark, #7F1D1D)' }}>
          <h1 className="text-xl font-extrabold" style={{ color: 'var(--brand-dark, #7F1D1D)' }}>
            {settings.branding.outletName} — Laporan Operasional Harian
          </h1>
          <p className="text-xs text-slate-700">
            {formatIndoDate(daily.date)} · Petugas: {daily.petugas || '-'} · Admin: {daily.admin || '-'}
          </p>
        </div>

        {/* Locked Real-Time Operational Date + Late Closing Grace Rule (hide on Archive tab) */}
        {activeTab !== 'archive' && (
          <LockedDateBanner
            dateISO={activeOpDate}
            todayISO={graceInfo.today}
            yesterdayISO={graceInfo.yesterday}
            graceActive={graceInfo.graceActive}
            clockStr={clockStr}
            petugas={daily.petugas}
            admin={daily.admin}
            onSelectGraceDate={setSelectedOpDate}
            onChangePetugas={(val) => persistDaily({ ...daily, petugas: val })}
            onChangeAdmin={(val) => persistDaily({ ...daily, admin: val })}
          />
        )}

        {/* Quick Live KPI Ribbon (hidden on Statistik & Arsip tabs) */}
        {activeTab !== 'stats' && activeTab !== 'archive' && (
          <section
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
            aria-label="Ringkasan Omzet Real-Time"
          >
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Total Pelanggan</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {summary.totalCust}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {summary.totalHours} jam bermain
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Omzet Permainan</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {rp(summary.totalGame)}
              </div>
              <div className="text-[11px] text-slate-500">Meja Regular &amp; VIP</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Omzet F&amp;B</div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-800 mt-0.5">
                {rp(summary.totalFnb)}
              </div>
              <div className="text-[11px] text-slate-500">{settings.fnbMenu.length} menu aktif</div>
            </div>
            <div
              className="bg-white rounded-xl px-4 py-3 border"
              style={{ borderColor: 'var(--brand-primary, #991B1B)' }}
            >
              <div
                className="text-[11px] font-semibold"
                style={{ color: 'var(--brand-primary, #991B1B)' }}
              >
                Grand Total Hari Ini
              </div>
              <div
                className="text-xl font-extrabold font-mono tabular-nums mt-0.5"
                style={{ color: 'var(--brand-dark, #7F1D1D)' }}
              >
                {rp(summary.grandTotal)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {summary.unpaidCount > 0 || summary.partialCount > 0
                  ? `${summary.unpaidCount} belum · ${summary.partialCount} kurang`
                  : 'Semua terverifikasi'}
              </div>
            </div>
          </section>
        )}

        {/* Active Tab Viewport */}
        {activeTab === 'absen' && (
          <AttendanceTab
            geo={daily.geo}
            attendance={daily.attendance}
            settings={settings}
            checksBuka={daily.checks.Buka}
            dailyState={daily}
            onCaptureGeo={handleCaptureGeo}
            onAddAttendance={handleAddAttendance}
            onCheckout={handleCheckoutAttendance}
            onDeleteAttendance={handleDeleteAttendance}
            onToggleCheck={(item, checked) => handleToggleCheck('Buka', item, checked)}
            onAddCheck={(item) => handleAddCheck('Buka', item)}
            onDeleteCheck={(item) => handleDeleteCheck('Buka', item)}
            onResetChecks={() => handleResetChecks('Buka')}
            onNotify={notify}
          />
        )}

        {activeTab === 'closing' && (
          <div className="space-y-6">
            {/* Langkah 1: Input Transaksi Harian (A Permainan · B F&B) */}
            <TransactionForm
              settings={settings}
              editingTx={editingTx}
              onSave={handleSaveTx}
              onCancelEdit={() => setEditingTxId(null)}
              onNotify={notify}
            />

            {/* Langkah 2: Lembar Kerja & Aksi Cepat Macro */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Langkah 2 dari 4 · Rekap &amp; Aksi Cepat
                  </p>
                  <h2 className="text-sm font-bold text-slate-900">
                    Lembar Kerja Transaksi &amp; Macro Otomatis
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">
                  Seret baris untuk ubah urutan atau klik dua kali sel untuk edit cepat
                </span>
              </div>

              <ExcelWorksheet
                transactions={daily.transactions}
                fnbMenu={settings.fnbMenu}
                flaggedIds={flaggedIds}
                canUndo={pastTxs.length > 0}
                canRedo={futureTxs.length > 0}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onReorder={handleReorder}
                onMove={handleMove}
                onDuplicate={handleDuplicate}
                onDelete={handleDeleteTx}
                onAddQuickRow={handleAddQuickRow}
                onUpdateRow={handleUpdateRow}
                onSort={handleSort}
                onEditFull={(idx) => {
                  const tx = daily.transactions[idx];
                  if (tx) {
                    setEditingTxId(tx.id);
                    window.scrollTo({ top: 120, behavior: 'smooth' });
                  }
                }}
              />

              <MacroPanel
                reportDate={daily.date}
                logs={macroLogs}
                onRunMacro={handleRunMacro}
                onNotify={notify}
              />
            </div>

            {/* Langkah 3: Buku Kas & Rekonsiliasi Fisik Laci */}
            <CashLedgerSection
              cash={daily.cash}
              transactions={daily.transactions}
              cashEntries={daily.cashEntries || []}
              petugasLabel={daily.petugas}
              onChangeCash={(next: CashState) => persistDaily({ ...daily, cash: next })}
              onChangeEntries={(nextEntries) => persistDaily({ ...daily, cashEntries: nextEntries })}
              onUpdateLedger={(nextCash, nextEntries) =>
                persistDaily({ ...daily, cash: nextCash, cashEntries: nextEntries })
              }
              onPullPreviousBalance={() => {
                const prev = getPreviousClosingCash(daily.date);
                if (!prev) {
                  notify('info', 'Belum ada laporan hari sebelumnya untuk ditarik.');
                  return;
                }
                const basisLabel = prev.basis === 'physical' ? 'fisik laci' : 'saldo akhir sistem';
                persistDaily({
                  ...daily,
                  cash: {
                    ...daily.cash,
                    modal: prev.closingBalance,
                    openingBalanceSource: 'auto_prev',
                    openingBalanceNote: `Ditarik dari ${basisLabel} ${prev.date}`,
                  },
                });
                notify(
                  'success',
                  `Saldo awal diperbarui ke ${rp(prev.closingBalance)} (dari ${basisLabel} ${prev.date}).`,
                );
              }}
              onSaveTxtArchive={handleSaveTxtArchive}
              onNotify={notify}
            />

            {/* Langkah 4: Checklist Tutup Toko */}
            <ChecklistCard
              mode="Tutup"
              stepLabel="Langkah 4 dari 4 · Penyelesaian"
              title="Checklist Penutupan / Tutup Toko"
              items={settings.tasks.Tutup}
              checkedMap={daily.checks.Tutup}
              onToggle={(item, checked) => handleToggleCheck('Tutup', item, checked)}
              onAdd={(item) => handleAddCheck('Tutup', item)}
              onDelete={(item) => handleDeleteCheck('Tutup', item)}
              onReset={() => handleResetChecks('Tutup')}
            />

            {/* Pengaturan Master Katalog (terpisah dari alur harian & terlipat default) */}
            <div className="pt-2 border-t border-slate-200">
              <CatalogManagers
                settings={settings}
                fnbSoldMap={fnbSoldMap}
                onUpdatePackages={handleUpdatePackages}
                onResetPackages={handleResetPackages}
                onUpdateFnbMenu={handleUpdateFnbMenu}
                onResetFnbMenu={handleResetFnbMenu}
                onNotify={notify}
              />
            </div>
          </div>
        )}

        {activeTab === 'stats' && (
          <AnalyticsTab
            state={daily}
            settings={settings}
            onLoadSample={() => handleRunMacro('load_sample')}
          />
        )}

        {activeTab === 'archive' && (
          <ArchiveTab
            todayIso={dateISO}
            allStates={allArchiveStates}
            settings={settings}
            printConfig={printConfig}
            onSeedSampleArchive={handleSeedSampleArchive}
            onImportTxtStates={handleImportTxtStates}
            onSaveArchivedDay={handleSaveArchivedDay}
            onNotify={notify}
          />
        )}

        {activeTab === 'foto' && (
          <PhotosSopTab
            state={daily}
            outletName={settings.branding.outletName}
            onAddPhotos={handleAddPhotos}
            onDeletePhoto={handleDeletePhoto}
            onNotify={notify}
          />
        )}
      </main>

      {/* Clean Minimal Footer with Quiet Storage Status */}
      <footer className="hidden md:block border-t border-slate-200 bg-white py-3.5 px-6 text-center text-xs text-slate-500 no-print">
        {settings.branding.outletName} · {settings.branding.tagline} ·{' '}
        {effectiveStorageStatus.source === 'cloud'
          ? 'Cloud Sync Aktif'
          : effectiveStorageStatus.source === 'indexeddb'
            ? 'Penyimpanan IndexedDB Lokal'
            : 'Mode Lokal'}{' '}
        · {formatBytes(effectiveStorageStatus.usedBytes)} / {formatBytes(effectiveStorageStatus.limitBytes)} ({effectiveStorageStatus.percent}%)
      </footer>

      {/* Mobile Bottom Thumb Navigation Bar (5 compact items) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 pb-safe no-print"
        aria-label="Navigasi bawah mobile"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="min-h-[56px] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
              style={{ color: isActive ? 'var(--brand-primary, #991B1B)' : '#64748B' }}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold tracking-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <PrintExportModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        state={daily}
        settings={settings}
        printConfig={printConfig}
        onChangePrintConfig={updatePrintConfig}
        onImportBackup={handleImportBackup}
        onOpenArchive={() => setActiveTab('archive')}
        onNotify={notify}
      />

      <OutletSettingsModal
        open={showSettingsModal}
        settings={settings}
        currentState={daily}
        storageStatus={effectiveStorageStatus}
        todayIso={dateISO}
        onClose={() => setShowSettingsModal(false)}
        onSaveSettings={updateSettings}
        onPurgeOldData={handlePurgeOldData}
        onClearAllPhotos={handleClearAllPhotos}
        onClearOfflineCaches={handleClearOfflineCaches}
        onClearAllLocalStorage={handleClearAllLocalStorage}
        onRestoreJsonBackup={handleRestoreJsonBackup}
        onOpenSelectiveReset={() => setShowResetModal(true)}
        onNotify={notify}
      />

      <SelectiveResetModal
        open={showResetModal}
        daily={daily}
        settings={settings}
        pastArchiveCount={allArchiveStates.filter((s) => s.date !== activeOpDate).length}
        onClose={() => setShowResetModal(false)}
        onConfirmReset={handleSelectiveReset}
      />

      <InteractiveGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        onJump={handleGuideJump}
      />

      {/* Offline Mode Indicator */}
      <OfflineIndicator />

      {/* Toast Notifications */}
      <div className="fixed top-16 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`animate-row-in pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-medium bg-white ${
              t.type === 'success'
                ? 'border-emerald-200 text-emerald-900'
                : t.type === 'error'
                  ? 'border-red-200 text-red-900'
                  : 'border-slate-200 text-slate-800'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
