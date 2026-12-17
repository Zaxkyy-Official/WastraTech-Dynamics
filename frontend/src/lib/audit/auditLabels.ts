import type { AuditBadgeVariant } from './auditTypes.ts';

export const SENSITIVE_KEY_RE =
  /(password|passwd|token|secret|cookie|authorization|csrf|credential|session)/i;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export const ACTION_META: Record<string, { label: string; variant: AuditBadgeVariant }> = {
  'transaction.create': { label: 'Tambah Transaksi', variant: 'sage' },
  'transaction.update': { label: 'Ubah Transaksi', variant: 'info' },
  'transaction.status_change': { label: 'Ubah Status Bayar', variant: 'warning' },
  'transaction.status': { label: 'Ubah Status Bayar', variant: 'warning' },
  'transaction.delete': { label: 'Hapus Transaksi', variant: 'danger' },
  'transaction.return': { label: 'Retur Penjualan', variant: 'warning' },
  'transaction.payment_add': { label: 'Cicilan Piutang', variant: 'sage' },
  'expense.create': { label: 'Tambah Pengeluaran', variant: 'sage' },
  'expense.update': { label: 'Ubah Pengeluaran', variant: 'info' },
  'expense.approve': { label: 'Verifikasi Pengeluaran', variant: 'sage' },
  'expense.delete': { label: 'Hapus Pengeluaran', variant: 'danger' },
  'expense.receipt_upload': { label: 'Unggah Bukti Nota', variant: 'info' },
  'dashboard.import': { label: 'Impor Data Transaksi', variant: 'info' },
  'user.create': { label: 'Tambah Pengguna', variant: 'sage' },
  'user.update': { label: 'Ubah Pengguna', variant: 'info' },
  'user.status_change': { label: 'Ubah Status Akun', variant: 'warning' },
  'user.reset_password': { label: 'Reset Kata Sandi', variant: 'warning' },
  'user.delete': { label: 'Hapus Pengguna', variant: 'danger' },
  'auth.password_change': { label: 'Ganti Kata Sandi', variant: 'warning' },
  'product.create': { label: 'Tambah Produk', variant: 'sage' },
  'product.update': { label: 'Ubah Produk', variant: 'info' },
  'product.delete': { label: 'Hapus Produk', variant: 'danger' },
  'material.create': { label: 'Tambah Bahan Baku', variant: 'sage' },
  'material.update': { label: 'Ubah Bahan Baku', variant: 'info' },
  'material.delete': { label: 'Hapus Bahan Baku', variant: 'danger' },
  'hpp_recipe.create': { label: 'Tambah Resep HPP', variant: 'sage' },
  'hpp_recipe.update': { label: 'Ubah Resep HPP', variant: 'info' },
  'hpp_recipe.delete': { label: 'Hapus Resep HPP', variant: 'danger' },
};

export const ENTITY_LABELS: Record<string, string> = {
  transaction: 'Transaksi POS',
  expense: 'Pengeluaran',
  product: 'Produk',
  material: 'Bahan Baku',
  hpp_recipe: 'Resep HPP',
  user: 'Pengguna',
  users: 'Pengguna',
  dashboard: 'Dashboard',
};


export const FIELD_LABELS: Record<string, string> = {
  kode_transaksi: 'Kode Transaksi',
  kode_pengeluaran: 'Kode Pengeluaran',
  kode_retur: 'Kode Retur',
  kode_produk: 'Kode Produk',
  kode_bahan: 'Kode Bahan',
  satuan: 'Satuan',
  stok_tersedia: 'Stok Tersedia',
  image_key: 'Berkas Foto',
  tanggal: 'Tanggal',
  tanggal_bayar: 'Tanggal Bayar',
  tanggal_jatuh_tempo: 'Jatuh Tempo',
  pelanggan_tipe: 'Segmen Pelanggan',
  nama_pelanggan_anonim: 'Nama Pelanggan',
  metode_bayar: 'Metode Bayar',
  status_bayar: 'Status Bayar',
  status_verifikasi: 'Status Verifikasi',
  total: 'Total',
  total_hpp: 'Total HPP',
  laba_kotor: 'Laba Kotor',
  nominal: 'Nominal Cicilan',
  nominal_dibayar: 'Nominal Dibayar',
  sisa_tagihan: 'Sisa Tagihan',
  total_retur: 'Total Retur',
  total_hpp_retur: 'HPP Retur',
  alasan: 'Alasan',
  catatan: 'Catatan',
  toko: 'Toko / Pemasok',
  kategori: 'Kategori',
  sumber: 'Sumber Input',
  data_origin: 'Asal Data',
  nama: 'Nama',
  email: 'Email',
  role: 'Peran',
  is_active: 'Status Akun',
  inserted_rows: 'Baris Diimpor',
  skipped_rows: 'Baris Dilewati',
  dropped_sensitive_fields: 'Kolom Sensitif Dibuang',
  bukti_key: 'Berkas Nota',
  mime_type: 'Tipe Berkas',
  size_bytes: 'Ukuran Berkas',
  change_type: 'Jenis Perubahan',
  forced_first_change: 'Wajib Ganti Awal',
};

export const CURRENCY_FIELDS = new Set([
  'total',
  'total_hpp',
  'laba_kotor',
  'nominal',
  'nominal_dibayar',
  'sisa_tagihan',
  'total_retur',
  'total_hpp_retur',
  'harga_satuan',
  'harga_katalog',
  'hpp_default',
  'hpp_snapshot',
  'subtotal',
]);

export const SKIP_SUMMARY_KEYS = new Set([
  'id',
  'items',
  'payment_id',
  'return_id',
  'transaction_id',
  'transaction_item_id',
  'created_by',
  'updated_by',
  'bukti_url',
]);

export const PRIORITY_DIFF_KEYS = [
  'status_bayar',
  'nominal_dibayar',
  'sisa_tagihan',
  'total',
  'status_verifikasi',
  'is_active',
  'metode_bayar',
  'pelanggan_tipe',
  'nama_pelanggan_anonim',
  'tanggal_jatuh_tempo',
  'toko',
  'kategori',
  'nama',
  'role',
  'alasan',
];

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  lunas: 'Lunas',
  dp: 'DP',
  belum_bayar: 'Belum Bayar',
};

export const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  terverifikasi: 'Terverifikasi',
  perlu_verifikasi: 'Perlu Verifikasi',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  transfer: 'Transfer',
  tunai: 'Tunai',
  qris: 'QRIS',
};

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Pemilik',
  cashier: 'Kasir',
};

export const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];
