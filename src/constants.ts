import {
  AppSettings,
  BrandPresetId,
  FnbMenuItem,
  GamePackage,
  MacroDefinition,
  OutletBranding,
  PaymentMethod,
  PrintConfig,
} from './types';

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'QRIS EDC BCA',
  'Kartu Debit',
  'Transfer Bank',
  'Belum Dicatat',
];

export const BRAND_PRESETS: Record<
  BrandPresetId,
  { label: string; primaryHex: string; darkHex: string; softHex: string }
> = {
  crimson: {
    label: 'Crimson Mahjong',
    primaryHex: '#991B1B',
    darkHex: '#7F1D1D',
    softHex: '#FEF2F2',
  },
  emerald: {
    label: 'Emerald Jade',
    primaryHex: '#047857',
    darkHex: '#065F46',
    softHex: '#ECFDF5',
  },
  navy: {
    label: 'Royal Navy',
    primaryHex: '#1D4ED8',
    darkHex: '#1E3A8A',
    softHex: '#EFF6FF',
  },
  charcoal: {
    label: 'Slate Charcoal',
    primaryHex: '#334155',
    darkHex: '#0F172A',
    softHex: '#F1F5F9',
  },
  amber: {
    label: 'Gold Amber',
    primaryHex: '#B45309',
    darkHex: '#78350F',
    softHex: '#FFFBEB',
  },
};

export const DEFAULT_BRANDING: OutletBranding = {
  outletName: 'BIG MAHJONG',
  tagline: 'Bersih = Hoki Lancar',
  logoDataUrl: null,
  preset: 'crimson',
  primaryHex: BRAND_PRESETS.crimson.primaryHex,
  darkHex: BRAND_PRESETS.crimson.darkHex,
  softHex: BRAND_PRESETS.crimson.softHex,
};

export const DEFAULT_PACKAGES: GamePackage[] = [
  { id: 'pkg_hh', name: 'Happy Hour Weekend 2 Jam', mode: 'flat', defaultHours: 2, defaultPrice: 80000 },
  { id: 'pkg_reg', name: 'Meja Regular', mode: 'hourly', defaultHours: 1, defaultPrice: 50000 },
  { id: 'pkg_vip', name: 'Meja VIP', mode: 'hourly', defaultHours: 1, defaultPrice: 75000 },
];

export const DEFAULT_FNB_MENU: FnbMenuItem[] = [
  { id: 'fnb_mineral', name: 'Le Minerale', price: 5000, cat: 'Minuman', stock: 24, lowStockThreshold: 8 },
  { id: 'fnb_cola', name: 'Coca Cola', price: 8000, cat: 'Minuman', stock: 18, lowStockThreshold: 6 },
  { id: 'fnb_taro', name: 'Taro Net', price: 15000, cat: 'Snack', stock: 15, lowStockThreshold: 5 },
  { id: 'fnb_choco_coin', name: 'Chocolate Cheezy Coin', price: 22000, cat: 'Snack', stock: 12, lowStockThreshold: 4 },
  { id: 'fnb_spec_coin', name: 'Spesial Cheezy Coin', price: 22000, cat: 'Snack', stock: 12, lowStockThreshold: 4 },
  { id: 'fnb_guinness', name: 'Bir Guinness Can', price: 35000, cat: 'Minuman', stock: 12, lowStockThreshold: 4 },
  { id: 'fnb_popmie', name: 'Pop Mie Ayam Bawang / Pedas', price: 15000, cat: 'Makanan', stock: 20, lowStockThreshold: 6 },
  { id: 'fnb_begadang', name: 'Paket Begadang (Pop Mie+Mineral+Kacang)', price: 30000, cat: 'Paket', stock: 10, lowStockThreshold: 3 },
];

export const DEFAULT_TASKS = {
  Buka: [
    'Meja & 144 tile per set bersih dan kering',
    'Toilet bersih & plastik sampah sudah diganti',
    'Air panas penuh & peralatan siap',
    'Stok Mineral, Snack, Pop Mie lengkap',
    'Modal awal (Petty Cash) & mesin EDC siap',
  ],
  Tutup: [
    'Sampah dibuang & lantai dipel bersih',
    'Set tile lengkap (144 per set) & meja rapi',
    'AC, lampu, dan perangkat listrik mati',
    'Rekap omzet & hitung uang fisik laci selesai',
    'Foto ruangan & laporan terkirim ke grup WA',
  ],
};

export function createDefaultSettings(): AppSettings {
  return {
    gamePackages: DEFAULT_PACKAGES.map((p) => ({ ...p })),
    fnbMenu: DEFAULT_FNB_MENU.map((m) => ({ ...m })),
    tasks: {
      Buka: [...DEFAULT_TASKS.Buka],
      Tutup: [...DEFAULT_TASKS.Tutup],
    },
    branding: { ...DEFAULT_BRANDING },
    ownerPinHash: null,
    cloudSyncEnabled: false,
    localQuotaMb: 4.5,
  };
}

export const DEFAULT_PRINT_CONFIG: PrintConfig = {
  paperSize: 'a4',
  orientation: 'landscape',
  margins: 'normal',
  fitToOnePage: true,
  showHeader: true,
  showSummary: true,
  showTransactions: true,
  showFnbDetail: true,
  showCashReconciliation: true,
  showAttendanceChecklist: true,
  showPhotos: true,
  showSignatures: true,
  footerNote: 'Dokumen operasional harian — Bersih = Hoki Lancar.',
};

export const MACRO_DEFINITIONS: MacroDefinition[] = [
  {
    id: 'recalc_all',
    name: 'Hitung Ulang Semua Rumus',
    shortcut: 'Ctrl+Alt+R',
    category: 'Otomasi',
    description: 'Menyinkronkan ulang subtotal F&B, split bill, dan seluruh KPI omzet.',
    vbaSubName: 'Sub RecalcAllTotals()',
  },
  {
    id: 'audit_kas',
    name: 'Audit Selisih Kas',
    shortcut: 'Ctrl+Alt+K',
    category: 'Audit',
    description: 'Memeriksa kesesuaian uang fisik laci terhadap modal awal, Cash masuk (termasuk split), dan pengeluaran.',
    vbaSubName: 'Sub AuditCashDrawer()',
  },
  {
    id: 'sort_omzet_desc',
    name: 'Urutkan Omzet Tertinggi',
    shortcut: 'Ctrl+Alt+S',
    category: 'Sortir',
    description: 'Menyusun baris transaksi dari nilai subtotal terbesar ke terkecil.',
    vbaSubName: 'Sub SortByRevenueDesc()',
  },
  {
    id: 'sort_name_asc',
    name: 'Urutkan Nama A–Z',
    shortcut: 'Ctrl+Alt+N',
    category: 'Sortir',
    description: 'Mengurutkan daftar pelanggan secara alfabetis A sampai Z.',
    vbaSubName: 'Sub SortByCustomerAZ()',
  },
  {
    id: 'flag_unpaid',
    name: 'Cek Belum Lunas / Dicatat',
    shortcut: 'Ctrl+Alt+U',
    category: 'Audit',
    description: 'Menyorot baris dengan metode "Belum Dicatat" atau pembayaran split yang masih kurang bayar.',
    vbaSubName: 'Sub HighlightUnpaidRows()',
  },
  {
    id: 'auto_format_names',
    name: 'Rapikan Kapitalisasi Nama',
    shortcut: 'Ctrl+Alt+F',
    category: 'Otomasi',
    description: 'Merapikan spasi berlebih dan mengubah nama pelanggan menjadi Title Case.',
    vbaSubName: 'Sub NormalizeCustomerNames()',
  },
  {
    id: 'clean_empty',
    name: 'Hapus Baris Kosong',
    shortcut: 'Ctrl+Alt+D',
    category: 'Data',
    description: 'Membersihkan baris transaksi bernilai Rp0 yang tidak memiliki durasi atau item F&B.',
    vbaSubName: 'Sub RemoveEmptyRows()',
  },
  {
    id: 'load_sample',
    name: 'Isi Data Simulasi Harian',
    shortcut: 'Ctrl+Alt+L',
    category: 'Data',
    description: 'Memuat contoh transaksi (termasuk split bill, nomor meja & catatan) untuk hari ini.',
    vbaSubName: 'Sub LoadSampleTransactions()',
  },
];

export const SOP_SECTIONS = [
  {
    id: 'sop-buka',
    title: '1. Kebersihan — Sebelum Buka',
    items: [
      'Lap meja sampai kering.',
      'Susun 144 tile per set.',
      'Cek toilet & ganti plastik sampah.',
      'Isi air panas penuh & cek stok Mineral, Snack, Pop Mie.',
    ],
  },
  {
    id: 'sop-main',
    title: '2. Kebersihan — Saat Main',
    items: [
      'Setiap pergantian player, langsung bersihkan meja.',
      'Buang bungkus makanan/minuman dan cup Pop Mie.',
      'Pel tumpahan langsung agar lantai aman.',
    ],
  },
  {
    id: 'sop-tutup',
    title: '3. Kebersihan — Setelah Tutup',
    items: [
      'Buang semua sampah & pel lantai.',
      'Pastikan set tile lengkap (144 per set).',
      'Matikan AC & lampu serta perangkat listrik.',
      'Rekap omzet, cek kas fisik, lalu kirim foto & laporan ke grup WhatsApp.',
    ],
  },
  {
    id: 'sop-larangan',
    title: '4. Larangan Operasional',
    items: [
      'Dilarang makan langsung di atas meja mahjong.',
      'Dilarang mengelap tile menggunakan air.',
      'Jangan membiarkan sampah menumpuk di area bermain.',
    ],
  },
  {
    id: 'sop-3s',
    title: '5. Pelayanan — 3S (Senyum, Sapa, Antar)',
    items: [
      'Datang: "Selamat datang, Ko/Ci. Mau main berapa orang?" Lalu antarkan ke meja.',
      'Komplain: Jangan debat. Langsung ganti set tile baru: "Maaf ya Ko, saya ganti."',
      'Pulang: Hitung di depan customer. "Makasih ya Ko, ditunggu lagi mainnya. Hati-hati di jalan."',
    ],
  },
  {
    id: 'sop-upsell',
    title: '6. Penawaran — Wajib Nawarin F&B',
    items: [
      'Saat datang: Tawarkan snack atau minuman dingin.',
      'Pukul 21.00–22.00: Tawarkan Pop Mie Ayam Bawang / Pedas Dower.',
      'Paket begadang Rp30.000: Pop Mie + mineral + kacang.',
      'Tawarkan maksimal 2 kali tanpa memaksa. Mie dimakan di meja makan.',
    ],
  },
];

export interface GuideStep {
  id: string;
  title: string;
  summary: string;
  actionLabel: string;
  targetTab: 'absen' | 'closing' | 'stats' | 'archive' | 'foto' | 'export' | 'settings';
  tips: string[];
}

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'step-date',
    title: '1. Tanggal Terkunci & Grace Rule 00:00–03:00',
    summary:
      'Tanggal operasional otomatis terkunci ke hari ini. Khusus pukul 00:00 hingga 03:00 dini hari, staf dapat memilih shift penutupan kemarin atau hari ini dengan penanda khusus.',
    actionLabel: 'Lihat Header Tanggal',
    targetTab: 'closing',
    tips: [
      'Di luar pukul 00:00–03:00, input tidak bisa dipindahkan ke tanggal lain.',
      'Laporan hari-hari sebelumnya tersimpan aman di tab Arsip (Read-Only).',
    ],
  },
  {
    id: 'step-split',
    title: '2. Split Bill & Pembayaran Sebagian',
    summary:
      'Satu pelanggan kini dapat membayar dengan kombinasi beberapa metode (misal Cash Rp50.000 + QRIS EDC BCA Rp45.000) atau mencatat pembayaran sebagian dengan indikator sisa tagihan.',
    actionLabel: 'Coba di Form Transaksi',
    targetTab: 'closing',
    tips: [
      'Rekonsiliasi Kas Laci otomatis hanya menjumlahkan nominal porsi Cash.',
      'Macro "Cek Belum Lunas" ikut menyorot baris split yang masih kurang bayar.',
    ],
  },
  {
    id: 'step-excel',
    title: '3. Lembar Kerja Keyboard & Kartu Mobile',
    summary:
      'Gunakan tombol Panah / Enter / Tab untuk berpindah sel seperti Excel di desktop. Di layar HP, aplikasi otomatis beralih ke tampilan Kartu yang nyaman dioperasikan satu tangan.',
    actionLabel: 'Buka Lembar Kerja',
    targetTab: 'closing',
    tips: [
      'Kolom baru: No Meja dan Catatan Baris dapat diedit langsung.',
      'Drag-and-drop baris tetap aktif di tampilan tabel desktop.',
    ],
  },
  {
    id: 'step-archive',
    title: '4. Arsip Read-Only, PIN Owner & Rekap Mingguan/Bulanan',
    summary:
      'Buka tab Arsip untuk melihat riwayat hari sebelumnya secara read-only, grafik tren 7/30 hari, atau buka kunci sementara menggunakan PIN Owner dengan catatan audit.',
    actionLabel: 'Buka Tab Arsip',
    targetTab: 'archive',
    tips: [
      'Export Rekap PDF dan Excel 5 sheet (Ringkasan, Harian, Semua Transaksi, F&B, Absensi) tersedia langsung.',
      'Gunakan tombol "Muat Riwayat 7 Hari Contoh" untuk mencoba grafik tren seketika.',
    ],
  },
  {
    id: 'step-branding',
    title: '5. Branding Outlet Custom & Penyimpanan Offline',
    summary:
      'Sesuaikan nama outlet, unggah logo sendiri, pilih warna tema, atur PIN Owner, dan pantau kapasitas ruang penyimpanan lengkap dengan peringatan otomatis >=80% / >=95%.',
    actionLabel: 'Atur Branding & PIN',
    targetTab: 'settings',
    tips: [
      'Aplikasi berjalan 100% offline dengan cadangan JSON.',
      'Tersedia fitur "Export & Hapus Data Lama" untuk menjaga memori tetap lega.',
    ],
  },
  {
    id: 'step-pwa',
    title: '6. Install ke Android & iPhone',
    summary:
      'Pasang aplikasi langsung ke layar utama HP agar terbuka layar penuh, ringan, dan tetap cepat tanpa internet.',
    actionLabel: 'Buka Foto & SOP',
    targetTab: 'foto',
    tips: [
      'Android / Chrome: ketuk "Install App" atau menu browser "Tambahkan ke layar utama".',
      'iPhone / Safari: ketuk Bagikan (Share) lalu pilih "Add to Home Screen".',
    ],
  },
];
