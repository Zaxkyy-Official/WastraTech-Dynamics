// Tipe dan helper khusus fitur Dashboard AI (T-F6-03). Diletakkan di fitur agar
// tidak mengubah tipe global; persistensi filter hanya menyimpan nilai non-sensitif (UX-R11).
import {
  DEFAULT_PERIOD_STATE,
  sanitizePeriodState,
  serializePeriodState,
  type PeriodFilterState,
} from '../../lib/periodFilter';

export type DashboardTab = 'summary' | 'ai' | 'audit';

export type DataOrigin = 'ASLI' | 'SINTETIS';

export interface DashboardFilters {
  dataOrigin: DataOrigin;
  period: PeriodFilterState;
  kategori: string;
  segmen: string;
}

export const FILTER_STORAGE_KEY = 'azrya_dashboard_filters';

export const DEFAULT_FILTERS: DashboardFilters = {
  dataOrigin: 'ASLI',
  period: { ...DEFAULT_PERIOD_STATE },
  kategori: 'ALL',
  segmen: 'ALL',
};

export const KATEGORI_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'ALL', label: 'Semua Kategori' },
  { value: 'kain batik tulis', label: 'Kain Batik Tulis' },
  { value: 'seragam', label: 'Seragam Instansi' },
  { value: 'selendang', label: 'Selendang' },
  { value: 'tas', label: 'Tas Etnik' },
];

export const SEGMEN_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'ALL', label: 'Semua Segmen' },
  { value: 'B2G', label: 'B2G (Instansi)' },
  { value: 'B2B', label: 'B2B (Korporat)' },
  { value: 'B2C', label: 'B2C (Kolektor)' },
];

function sanitizeFilters(input: Partial<DashboardFilters> | null | undefined): DashboardFilters {
  const merged = { ...DEFAULT_FILTERS, ...(input || {}) };
  return {
    dataOrigin: 'ASLI',
    period: sanitizePeriodState((input as Record<string, unknown> | null | undefined)?.period),
    kategori: String(merged.kategori || DEFAULT_FILTERS.kategori),
    segmen: String(merged.segmen || DEFAULT_FILTERS.segmen),
  };
}

/** Baca preferensi filter terakhir. Hanya parameter non-sensitif yang dipersist. */
export function loadFilters(): DashboardFilters {
  if (typeof window === 'undefined') return { ...DEFAULT_FILTERS, period: { ...DEFAULT_PERIOD_STATE } };
  try {
    const raw = window.localStorage.getItem(FILTER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FILTERS, period: { ...DEFAULT_PERIOD_STATE } };
    return sanitizeFilters(JSON.parse(raw) as Partial<DashboardFilters>);
  } catch {
    return { ...DEFAULT_FILTERS, period: { ...DEFAULT_PERIOD_STATE } };
  }
}

export function saveFilters(filters: DashboardFilters): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = sanitizeFilters(filters);
    const payload: DashboardFilters = {
      ...clean,
      period: serializePeriodState(clean.period),
    };
    window.localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // localStorage dapat diblokir; abaikan tanpa mengganggu halaman.
  }
}

export interface DashboardForecast {
  id: string;
  target: string;
  label: string;
  satuan: string;
  periode: string;
  nilai_prediksi: number;
  stok_pengaman: number;
  rekomendasi_order: number;
  stok_saat_ini: number;
  mae: number;
  rmse: number;
  model_version: string;
  data_origin: string;
  /** `sales` = target omzet (tanpa status stok); `material` = target bahan baku. */
  target_type?: 'sales' | 'material';
  /** Satuan tampilan hasil server (`Rp` untuk sales, `meter`/`kg` untuk bahan). */
  unit?: string;
  /** Status dari server (`estimasi_penjualan` | `Habis` | `Perlu Restock` | `Aman`). */
  status?: string;
}

export const FORECAST_TARGET_META: Record<string, { label: string; satuan: string }> = {
  kain_mori_meter: { label: 'Kain Mori Primissima', satuan: 'meter' },
  lilin_malam_kg: { label: 'Lilin Malam Klowong', satuan: 'kg' },
  penjualan_mingguan: { label: 'Penjualan Mingguan', satuan: 'Rp' },
};

export interface ImportResult {
  inserted_rows: number;
  skipped_rows: number;
  dropped_sensitive_fields: number;
  data_origin?: string;
}

export interface AuditResolvedRefs {
  products?: Record<string, string>;
  materials?: Record<string, string>;
}

export interface AuditActorOption {
  id: string;
  nama: string;
  email: string;
  role: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_code?: string | null;
  resolved_refs?: AuditResolvedRefs | null;
  before_json: unknown;
  after_json: unknown;
  ip: string | null;
  created_at: string;
}

export interface AuditPagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ChatLog {
  id: string;
  pertanyaan: string;
  intent_terdeteksi: string;
  jawaban: string;
  sumber_rag: string;
  ditolak_luar_konteks: boolean;
  created_at: string;
}

export interface AiInsightRecord {
  id: string;
  periode: string;
  prompt_version: string;
  is_fallback: boolean;
  status: 'success' | 'fallback';
  created_at?: string;
  isi_json: {
    ringkasan: string;
    sorotan: string[];
    risiko: string[];
    rekomendasi: string[];
  };
}

export interface ImportPreview {
  headers: string[];
  rows: string[][];
  totalRows: number;
  missingRequired: string[];
}

export const IMPORT_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxRows: 10_000,
  maxColumns: 30,
  allowedExtensions: ['.xlsx', '.xls', '.csv'] as const,
  requiredColumns: ['tanggal', 'total'] as const,
};

export function fileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export function formatWibDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}
