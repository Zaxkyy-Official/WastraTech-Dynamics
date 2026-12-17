import { API_ENDPOINTS } from '../constants';
import type { Material } from '../types';
import type { ApiSuccess, Expense as ExpenseApi, Pagination } from '../types/api';
import apiClient from './apiClient';

export interface ExpenseListFilters {
  q?: string;
  sumber?: '' | 'ocr' | 'manual';
  status_verifikasi?: '' | 'terverifikasi' | 'perlu_verifikasi';
  kategori?: string;
  start_date?: string;
  end_date?: string;
  page?: number;
  limit?: number;
  sort?: string;
}

export interface ExpenseSummary {
  total_count: number;
  total_nominal: number;
  perlu_verifikasi_count: number;
  terverifikasi_count: number;
}

export interface ExpenseListResult {
  expenses: ExpenseApi[];
  summary: ExpenseSummary;
  available_categories: string[];
  pagination: Pagination;
  message: string;
}

export interface OcrScanItem {
  nama_bahan?: string;
  nama_item?: string;
  kategori_bahan?: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  subtotal?: number;
  confidence?: number;
  perlu_verifikasi?: boolean;
}

export interface OcrScanData {
  ocr_log_id?: string | null;
  code?: string | null;
  message?: string;
  toko?: string;
  tanggal?: string;
  kategori?: string;
  total?: number;
  items?: OcrScanItem[];
  confidence?: number;
  perlu_verifikasi?: boolean;
  is_fallback?: boolean;
  fallback_reason?: string | null;
  model_config_used?: string;
}

export interface CreateExpenseItem {
  material_id?: string;
  nama_bahan: string;
  kategori_bahan?: string;
  qty: number;
  satuan: string;
  harga_satuan: number;
  auto_register_material?: boolean;
}

export interface CreateExpensePayload {
  tanggal: string;
  toko: string;
  kategori: string;
  total: number;
  sumber: 'ocr' | 'manual';
  status_verifikasi?: 'terverifikasi' | 'perlu_verifikasi';
  bukti_url?: string | null;
  konfirmasi_total_nol?: boolean;
  ocr_log_id?: string | null;
  koreksi_pengguna?: unknown;
  items: CreateExpenseItem[];
}

export interface WmaUpdate {
  material_id: string;
  nama: string;
  wma_lama?: number;
  wma_baru: number;
  stok_baru: number;
  satuan?: string;
}

export interface ExpenseMutationResult {
  expense: ExpenseApi;
  wma_updates: WmaUpdate[];
  created_materials: Array<{ id: string; nama: string }>;
}

export interface ReceiptUploadResult {
  bukti_key: string;
  mime_type: string;
  size_bytes: number;
  expires_in_seconds: number;
}

// URL presigned hanya hidup di memori; `object_url` dipakai fallback streaming lokal.
export interface ReceiptAccess {
  receipt_url?: string;
  object_url?: string;
  expires_in_seconds: number | null;
}

interface MaterialApiRow {
  id: string;
  nama: string;
  kategori_bahan?: string;
  satuan: string;
  stok_saat_ini: number | string;
  stok_minimum: number | string;
  harga_rata_rata_tertimbang: number | string;
}

export async function getMaterials(signal?: AbortSignal): Promise<Material[]> {
  const response = await apiClient.get<ApiSuccess<{ materials: MaterialApiRow[] }>>(
    API_ENDPOINTS.MATERIALS,
    { params: { limit: 200 }, signal }
  );
  return (response.data.data.materials || []).map((row) => ({
    id: row.id,
    nama: row.nama,
    kategori_bahan: row.kategori_bahan,
    satuan: row.satuan,
    stok_saat_ini: Number(row.stok_saat_ini || 0),
    stok_minimum: Number(row.stok_minimum || 0),
    harga_per_satuan: Number(row.harga_rata_rata_tertimbang || 0),
  }));
}

export async function getExpensesPage(
  filters: ExpenseListFilters,
  signal?: AbortSignal
): Promise<ExpenseListResult> {
  const params: Record<string, string | number> = {
    page: filters.page || 1,
    limit: filters.limit || 50,
    sort: filters.sort || '-created_at',
  };
  if (filters.q?.trim()) params.q = filters.q.trim();
  if (filters.sumber) params.sumber = filters.sumber;
  if (filters.status_verifikasi) params.status_verifikasi = filters.status_verifikasi;
  if (filters.kategori) params.kategori = filters.kategori;
  if (filters.start_date) params.start_date = filters.start_date;
  if (filters.end_date) params.end_date = filters.end_date;

  const response = await apiClient.get<
    ApiSuccess<Omit<ExpenseListResult, 'pagination' | 'message'>>
  >(API_ENDPOINTS.EXPENSES, { params, signal });

  const pagination = response.data.meta?.pagination || {
    page: 1,
    limit: Number(params.limit),
    total: response.data.data.expenses?.length || 0,
    total_pages: 1,
  };

  return {
    expenses: response.data.data.expenses || [],
    summary:
      response.data.data.summary || {
        total_count: 0,
        total_nominal: 0,
        perlu_verifikasi_count: 0,
        terverifikasi_count: 0,
      },
    available_categories: response.data.data.available_categories || [],
    pagination,
    message: response.data.message,
  };
}

export async function scanReceiptOcr(
  file: File,
  signal?: AbortSignal
): Promise<OcrScanData> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiClient.post<ApiSuccess<OcrScanData>>(
    API_ENDPOINTS.EXPENSES_SCAN,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 15000,
      signal,
    }
  );
  return response.data.data;
}

export async function createExpense(
  payload: CreateExpensePayload,
  idempotencyKey: string,
  signal?: AbortSignal
): Promise<{ result: ExpenseMutationResult; message: string }> {
  const response = await apiClient.post<ApiSuccess<ExpenseMutationResult>>(
    API_ENDPOINTS.EXPENSES,
    payload,
    { headers: { 'Idempotency-Key': idempotencyKey }, signal }
  );
  return { result: response.data.data, message: response.data.message };
}

export async function updateExpense(
  id: string,
  payload: Partial<CreateExpensePayload>,
  signal?: AbortSignal
): Promise<{ result: Partial<ExpenseMutationResult>; message: string }> {
  const response = await apiClient.put<ApiSuccess<Partial<ExpenseMutationResult>>>(
    `${API_ENDPOINTS.EXPENSES}/${id}`,
    payload,
    { signal }
  );
  return { result: response.data.data, message: response.data.message };
}

export async function approveExpense(
  id: string,
  signal?: AbortSignal
): Promise<{ expense: ExpenseApi | null; message: string }> {
  const response = await apiClient.put<
    ApiSuccess<{ expense: ExpenseApi; approved: boolean }>
  >(`${API_ENDPOINTS.EXPENSES}/${id}`, { status_verifikasi: 'terverifikasi' }, { signal });
  return { expense: response.data.data.expense, message: response.data.message };
}

export async function deleteExpense(
  id: string,
  signal?: AbortSignal
): Promise<{ message: string }> {
  const response = await apiClient.delete<ApiSuccess<unknown>>(
    `${API_ENDPOINTS.EXPENSES}/${id}`,
    { signal }
  );
  return { message: response.data.message };
}

export async function uploadExpenseReceipt(
  id: string,
  file: File,
  signal?: AbortSignal
): Promise<{ receipt: ReceiptUploadResult; message: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiClient.post<ApiSuccess<ReceiptUploadResult>>(
    `${API_ENDPOINTS.EXPENSES}/${id}/receipt`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 15000,
      signal,
    }
  );
  return { receipt: response.data.data, message: response.data.message };
}

/**
 * URL presigned hanya diterbitkan per permintaan; fallback streaming lokal
 * dikembalikan sebagai object URL agar tidak pernah disimpan ke localStorage.
 */
export async function getExpenseReceipt(
  id: string,
  signal?: AbortSignal
): Promise<ReceiptAccess> {
  try {
    const response = await apiClient.get(`${API_ENDPOINTS.EXPENSES}/${id}/receipt`, {
      responseType: 'blob',
      signal,
    });
    const blob = response.data as Blob;

    if (blob && blob.type.includes('application/json')) {
      const parsed = JSON.parse(await blob.text()) as ApiSuccess<{
        receipt_url: string;
        expires_in_seconds: number;
      }>;
      return {
        receipt_url: parsed.data.receipt_url,
        expires_in_seconds: parsed.data.expires_in_seconds,
      };
    }

    return {
      object_url: URL.createObjectURL(blob),
      expires_in_seconds: null,
    };
  } catch (err) {
    // responseType blob membuat envelope error JSON tidak terbaca interceptor; petakan statusnya.
    const status = (err as { status?: number }).status;
    if (status === 403 || status === 404) {
      const mapped = new Error('bukti-nota') as Error & { code?: string };
      mapped.code = status === 403 ? 'FORBIDDEN' : 'NOT_FOUND';
      throw mapped;
    }
    throw err;
  }
}

export async function getOcrServiceStatus(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await apiClient.get<{ data?: { reachable?: boolean } }>('/health/ai', {
      timeout: 4000,
      signal,
    });
    return Boolean(response.data?.data?.reachable);
  } catch {
    return false;
  }
}
