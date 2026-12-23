import {
  DEFAULT_BRANDING,
  DEFAULT_FNB_MENU,
  DEFAULT_PACKAGES,
  DEFAULT_TASKS,
} from '../constants';
import { AppSettings, DailyState } from '../types';

export interface SelectiveResetOptions {
  // Data hari operasional aktif
  petugasAdmin: boolean;
  attendanceGeo: boolean;
  transactions: boolean;
  cashMutations: boolean;
  cashOpeningBalance: boolean;
  checksBukaStatus: boolean;
  checksTutupStatus: boolean;
  photos: boolean;
  // Katalog, checklist custom & pengaturan
  gamePackages: boolean;
  fnbMenu: boolean;
  customChecklists: boolean;
  branding: boolean;
  ownerPin: boolean;
  // Arsip hari sebelumnya
  pastArchives: boolean;
}

export const EMPTY_RESET_OPTIONS: SelectiveResetOptions = {
  petugasAdmin: false,
  attendanceGeo: false,
  transactions: false,
  cashMutations: false,
  cashOpeningBalance: false,
  checksBukaStatus: false,
  checksTutupStatus: false,
  photos: false,
  gamePackages: false,
  fnbMenu: false,
  customChecklists: false,
  branding: false,
  ownerPin: false,
  pastArchives: false,
};

export const PRESET_TX_AND_CASH: SelectiveResetOptions = {
  ...EMPTY_RESET_OPTIONS,
  transactions: true,
  cashMutations: true,
};

export const PRESET_TODAY_ALL: SelectiveResetOptions = {
  ...EMPTY_RESET_OPTIONS,
  petugasAdmin: true,
  attendanceGeo: true,
  transactions: true,
  cashMutations: true,
  cashOpeningBalance: true,
  checksBukaStatus: true,
  checksTutupStatus: true,
  photos: true,
};

export const TOTAL_RESET_SECTIONS = Object.keys(EMPTY_RESET_OPTIONS).length;

export function countSelectedResetSections(opts: SelectiveResetOptions): number {
  return (Object.values(opts) as boolean[]).filter(Boolean).length;
}

export function applySelectiveResetToDaily(
  current: DailyState,
  opts: SelectiveResetOptions,
  defaultOpeningBalance = 200000,
): DailyState {
  const nextCash = { ...current.cash };
  let nextCashEntries = current.cashEntries ? [...current.cashEntries] : [];

  if (opts.cashMutations) {
    nextCash.expense = 0;
    nextCash.actual = 0;
    nextCash.physicalCounted = false;
    nextCash.note = '';
    nextCashEntries = [];
  }

  if (opts.cashOpeningBalance) {
    nextCash.modal = defaultOpeningBalance;
    delete nextCash.openingBalanceNote;
    delete nextCash.openingBalanceSource;
  }

  return {
    ...current,
    updatedAt: new Date().toISOString(),
    petugas: opts.petugasAdmin ? '' : current.petugas,
    admin: opts.petugasAdmin ? '' : current.admin,
    geo: opts.attendanceGeo ? '' : current.geo,
    attendance: opts.attendanceGeo ? [] : current.attendance,
    transactions: opts.transactions ? [] : current.transactions,
    cash: nextCash,
    cashEntries: nextCashEntries,
    checks: {
      Buka: opts.checksBukaStatus || opts.customChecklists ? {} : current.checks.Buka,
      Tutup: opts.checksTutupStatus || opts.customChecklists ? {} : current.checks.Tutup,
    },
    photos: opts.photos ? [] : current.photos,
  };
}

export function applySelectiveResetToSettings(
  current: AppSettings,
  opts: SelectiveResetOptions,
): AppSettings {
  return {
    ...current,
    gamePackages: opts.gamePackages
      ? DEFAULT_PACKAGES.map((p) => ({ ...p }))
      : current.gamePackages,
    fnbMenu: opts.fnbMenu
      ? DEFAULT_FNB_MENU.map((m) => ({ ...m }))
      : current.fnbMenu,
    tasks: opts.customChecklists
      ? {
          Buka: [...DEFAULT_TASKS.Buka],
          Tutup: [...DEFAULT_TASKS.Tutup],
        }
      : current.tasks,
    branding: opts.branding ? { ...DEFAULT_BRANDING } : current.branding,
    ownerPinHash: opts.ownerPin ? null : current.ownerPinHash,
  };
}

export function describeResetSummary(opts: SelectiveResetOptions): string[] {
  const labels: Array<[keyof SelectiveResetOptions, string]> = [
    ['petugasAdmin', 'Petugas & Admin'],
    ['attendanceGeo', 'Absensi & GPS'],
    ['transactions', 'Transaksi'],
    ['cashMutations', 'Mutasi & Fisik Kas'],
    ['cashOpeningBalance', 'Saldo Awal Kas'],
    ['checksBukaStatus', 'Centang Pagi'],
    ['checksTutupStatus', 'Centang Tutup'],
    ['photos', 'Foto'],
    ['gamePackages', 'Paket Permainan'],
    ['fnbMenu', 'Menu & Stok F&B'],
    ['customChecklists', 'Checklist Custom'],
    ['branding', 'Branding Outlet'],
    ['ownerPin', 'PIN Owner'],
    ['pastArchives', 'Arsip Hari Lalu'],
  ];
  return labels.filter(([k]) => opts[k]).map(([, label]) => label);
}
