// Tipe hasil openapi-typescript dari backend/openapi.generated.json (dibangkitkan dari Joi).
// Alias DTO manual di bawah dipertahankan agar impor lama tetap kompatibel.
export type * from './api.generated';

export type ApiCode =
  | 'OK'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'ACCOUNT_INACTIVE'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'AI_TIMEOUT'
  | 'AI_QUOTA_EXCEEDED'
  | 'AI_UNAVAILABLE'
  | 'OCR_LOW_CONFIDENCE'
  | 'STORAGE_ERROR'
  | 'INTERNAL_ERROR';

export interface FieldError {
  field: string;
  message: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ApiMeta {
  request_id: string;
  timestamp: string;
  pagination?: Pagination;
}

export interface ApiSuccess<T> {
  status: 'success';
  code: 'OK';
  message: string;
  data: T;
  meta: ApiMeta;
}

export interface ApiError {
  status: 'error';
  code: Exclude<ApiCode, 'OK'>;
  message: string;
  errors?: FieldError[];
  meta: ApiMeta;
}

export type Role = 'owner' | 'cashier';
export type PaymentStatus = 'lunas' | 'dp' | 'belum_bayar';
export type StockStatus = 'Aman' | 'Stok Menipis' | 'Habis';
export type DataOrigin = 'ASLI' | 'SINTETIS';

export interface User {
  id: string;
  nama: string;
  email: string;
  role: Role;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Product {
  id: string;
  kode_produk: string;
  nama: string;
  kategori: string;
  harga_katalog: number;
  satuan: string;
  stok_tersedia: number;
  data_origin: DataOrigin;
  image_url: string | null;
  image_key: string | null;
  hpp_unit_snapshot: number | null;
  harga_saran_snapshot: number | null;
  status_stok?: StockStatus;
  created_at?: string;
  updated_at?: string;
}

export interface TransactionItem {
  id: string;
  product_id: string;
  product_nama: string;
  product_kategori?: string;
  image_url?: string;
  qty: number;
  harga_satuan: number;
  hpp_snapshot: number;
  subtotal: number;
}

export interface Transaction {
  id: string;
  kode_transaksi: string;
  tanggal: string;
  pelanggan_tipe: string;
  nama_pelanggan_anonim: string;
  total: number;
  total_hpp: number;
  laba_kotor: number;
  margin_persen: number;
  metode_bayar: string;
  status_bayar: PaymentStatus;
  nominal_dibayar: number;
  sisa_tagihan: number;
  tanggal_bayar: string | null;
  tanggal_jatuh_tempo: string | null;
  data_origin: DataOrigin;
  created_by: string | null;
  created_at: string;
  items: TransactionItem[];
}

export interface ExpenseItem {
  material_id?: string;
  nama_bahan: string;
  kategori_bahan?: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  subtotal: number;
}

export interface ExpenseOcrSummary {
  confidence: number;
  perlu_verifikasi: boolean;
  model_config: string;
  model_engine?: string;
  is_fallback: boolean;
}

export interface Expense {
  id: string;
  kode_pengeluaran: string;
  tanggal: string;
  toko: string;
  kategori: string;
  total: number;
  sumber: 'manual' | 'ocr';
  status_verifikasi: 'terverifikasi' | 'perlu_verifikasi';
  bukti_url: string | null;
  data_origin: DataOrigin;
  created_by: string | null;
  created_at: string;
  items: ExpenseItem[];
  ocr_summary?: ExpenseOcrSummary | null;
}

export interface RecipeItem {
  id: string;
  recipe_id?: string;
  material_id: string;
  nama: string;
  satuan: string;
  harga_wma: number;
  pemakaian_qty: number;
  susut_persen: number;
  jumlah_celup: number;
}

export interface Recipe {
  id: string;
  product_id: string;
  product_nama?: string;
  product_kategori?: string;
  nama_resep: string;
  yield_qty: number;
  m_target: number;
  m_canting: number;
  u_canting: number;
  u_warna: number;
  u_lorod: number;
  biaya_energi: number;
  biaya_kemasan: number;
  nilai_perolehan: number;
  nilai_sisa: number;
  umur_pakai: number;
  alokasi_alat: number;
  hpp_unit_snapshot: number;
  harga_saran_snapshot: number;
  created_at?: string;
  updated_at?: string;
  items: RecipeItem[];
}

export interface Forecast {
  id: string;
  target: string;
  kategori_produk: string;
  periode: string;
  nilai_prediksi: number;
  stok_pengaman: number;
  rekomendasi_order: number;
  mae: number;
  rmse: number;
  model_version: string;
  data_origin: DataOrigin;
  created_at?: string;
}

export interface InsightContent {
  ringkasan: string;
  sorotan: string[];
  risiko: string[];
  rekomendasi: string[];
}

export interface Insight {
  id: string;
  periode: string;
  prompt_version: string;
  isi_json: InsightContent;
  is_fallback: boolean;
  status: 'success' | 'fallback';
  created_at?: string;
}

export interface StockAlertItem {
  material_id: string;
  kode_bahan: string;
  nama: string;
  kategori_bahan: string;
  satuan: string;
  stok_saat_ini: number;
  stok_minimum: number;
  status_stok: Extract<StockStatus, 'Habis' | 'Stok Menipis'>;
}

export interface StockAlertsResponse {
  total_alerts: number;
  critical_count: number;
  low_count: number;
  items: StockAlertItem[];
}
