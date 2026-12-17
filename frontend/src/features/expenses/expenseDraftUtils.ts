import { EXPENSE_CATEGORY_GROUPS } from '../../constants';
import type { ExpenseListFilters, WmaUpdate } from '../../services/expenseService';
import type { FieldError } from '../../types/api';
import type { ScrollspyGroupConfig } from '../../types';

export const DEFAULT_FILTERS: ExpenseListFilters = {
  q: '',
  sumber: '',
  status_verifikasi: '',
  kategori: '',
  start_date: '',
  end_date: '',
  page: 1,
  limit: 50,
  sort: '-created_at',
};

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const LOW_CONFIDENCE_THRESHOLD = 75;

export type ExpenseCategoryKey = 'bahan' | 'alat' | 'operasional';
export type ExpenseSourceValue = 'ocr' | 'manual';

export interface ExpenseDraftItemState {
  nama_bahan: string;
  kategori_bahan: string;
  material_id: string;
  qty: string;
  satuan: string;
  harga_satuan: string;
  confidence: number;
  perlu_verifikasi: boolean;
  checked: boolean;
}

export interface ExpenseDraftState {
  toko: string;
  tanggal: string;
  kategori: string;
  sumber: ExpenseSourceValue;
  confidence: number;
  needs_verification: boolean;
  is_fallback: boolean;
  ocr_log_id: string | null;
  items: ExpenseDraftItemState[];
}

export interface OcrBannerState {
  code: 'OCR_LOW_CONFIDENCE' | 'AI_UNAVAILABLE' | 'AI_TIMEOUT' | 'AI_QUOTA_EXCEEDED';
  title: string;
  message: string;
  isFallback: boolean;
}

export interface SaveSuccessInfo {
  expenseId: string;
  kode: string;
  wma_updates: WmaUpdate[];
  created_materials: Array<{ id: string; nama: string }>;
  proofUploaded: boolean;
}

export type PendingAction = 'manual' | 'ocr' | 'scan' | null;
export type AiStatus = 'checking' | 'online' | 'offline';

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function blankItem(overrides: Partial<ExpenseDraftItemState> = {}): ExpenseDraftItemState {
  return {
    nama_bahan: '',
    kategori_bahan: 'operasional',
    material_id: '',
    qty: '1',
    satuan: 'pcs',
    harga_satuan: '0',
    confidence: 100,
    perlu_verifikasi: false,
    checked: true,
    ...overrides,
  };
}

export function blankDraft(source: ExpenseSourceValue): ExpenseDraftState {
  return {
    toko: '',
    tanggal: todayIso(),
    kategori: 'bahan',
    sumber: source,
    confidence: source === 'manual' ? 100 : 0,
    needs_verification: false,
    is_fallback: false,
    ocr_log_id: null,
    items: source === 'manual' ? [blankItem()] : [],
  };
}

export function normalizeExpenseCategory(kategori: string): ExpenseCategoryKey {
  const raw = String(kategori || '').trim().toLowerCase();
  if (raw.includes('bahan') || raw.includes('kain') || raw.includes('malam') || raw.includes('pewarna')) {
    return 'bahan';
  }
  if (raw.includes('alat') || raw.includes('canting')) return 'alat';
  return 'operasional';
}

export function getExpenseCategoryMeta(
  kategori: string,
): ScrollspyGroupConfig<ExpenseCategoryKey> {
  const key = normalizeExpenseCategory(kategori);
  return EXPENSE_CATEGORY_GROUPS.find((group) => group.key === key) || EXPENSE_CATEGORY_GROUPS[2];
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const random = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${random()}${random()}-${random()}-4${random().slice(1)}-${random()}-${random()}${random()}${random()}`;
}

export function isAllowedImage(file: File): boolean {
  return ALLOWED_IMAGE_TYPES.includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
}

export function validateExpenseDraft(
  draft: ExpenseDraftState,
  totalDraft: number,
  totalZeroConfirmed: boolean,
): FieldError[] {
  const errors: FieldError[] = [];
  if (draft.toko.trim().length < 2) {
    errors.push({ field: 'toko', message: 'Nama toko atau pemasok minimal 2 karakter.' });
  }
  if (draft.kategori.trim().length < 2) {
    errors.push({ field: 'kategori', message: 'Kategori pengeluaran wajib dipilih.' });
  }
  if (draft.items.length === 0) {
    errors.push({ field: 'items', message: 'Tambahkan minimal satu baris barang pada nota.' });
  }
  draft.items.forEach((item, index) => {
    if (!item.nama_bahan.trim()) {
      errors.push({ field: `items.${index}.nama_bahan`, message: 'Nama barang wajib diisi.' });
    }
    if ((Number(item.qty) || 0) <= 0) {
      errors.push({ field: `items.${index}.qty`, message: 'Jumlah harus lebih dari 0.' });
    }
    if (!item.satuan.trim()) {
      errors.push({ field: `items.${index}.satuan`, message: 'Satuan wajib diisi.' });
    }
    if ((Number(item.harga_satuan) || 0) < 0) {
      errors.push({
        field: `items.${index}.harga_satuan`,
        message: 'Harga satuan tidak boleh negatif.',
      });
    }
  });
  if (totalDraft === 0 && !totalZeroConfirmed) {
    errors.push({
      field: 'total',
      message: 'Centang izin simpan untuk pengeluaran dengan total Rp 0.',
    });
  }
  return errors;
}
