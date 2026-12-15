import { API_ENDPOINTS } from '../constants';
import type { ApiSuccess, FieldError, Pagination } from '../types/api';
import apiClient, { isApiError } from './apiClient';
import {
  describeError,
  extractFieldErrors,
  isExtendedErrorCode,
  type ExtendedErrorCode,
} from '../lib/errors';

// Kontrak kanonik §3.2 / §3.9 — server sumber kebenaran angka (total/HPP/margin).
export type PosPaymentStatus = 'lunas' | 'dp' | 'belum_bayar';

export interface PosProduct {
  id: string;
  kode_produk: string;
  nama: string;
  kategori: string;
  harga_katalog: number;
  satuan: string;
  stok_tersedia: number;
  image_url: string | null;
  hpp_unit_snapshot: number | null;
  harga_saran_snapshot: number | null;
}

export interface PosTransactionItem {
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

export interface PosTransaction {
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
  status_bayar: PosPaymentStatus;
  nominal_dibayar: number;
  sisa_tagihan: number;
  tanggal_bayar: string | null;
  tanggal_jatuh_tempo: string | null;
  data_origin: 'ASLI' | 'SINTETIS';
  created_by: string | null;
  created_at: string;
  /** UC-F03: penanda retur derivatif (histori transaksi tetap utuh). */
  has_return?: boolean;
  total_retur?: number;
  returns?: SalesReturn[];
  payments?: TransactionPayment[];
  items: PosTransactionItem[];
}

export interface PosPaged<T> {
  items: T[];
  pagination: Pagination;
}

export interface PosListParams {
  page?: number;
  limit?: number;
  sort?: string;
  status_bayar?: string;
  data_origin?: string;
  pelanggan_tipe?: string;
  start_date?: string;
  end_date?: string;
  q?: string;
}

export interface PosCreateItemPayload {
  product_id: string;
  qty: number;
  harga_satuan: number;
}

export interface PosCreatePayload {
  tanggal?: string;
  pelanggan_tipe: string;
  nama_pelanggan_anonim: string;
  metode_bayar: string;
  status_bayar: PosPaymentStatus;
  nominal_dibayar?: number;
  tanggal_jatuh_tempo?: string;
  data_origin?: 'ASLI' | 'SINTETIS';
  confirm_below_hpp?: boolean;
  items: PosCreateItemPayload[];
}

export interface PosBelowHppItem {
  product_id: string;
  nama: string;
  harga_satuan: number;
  hpp_snapshot: number;
  selisih_unit: number;
  estimasi_rugi: number;
}

export interface PosCreateResult {
  transaction: PosTransaction;
  warning?: { below_hpp: boolean; items: PosBelowHppItem[] };
  below_hpp_warning?: boolean;
  below_hpp_items?: PosBelowHppItem[];
  hpp_estimasi_items?: Array<{ product_id: string; nama: string; hpp_snapshot: number; dasar: string }>;
}

export interface PosStatusPayload {
  status_bayar: PosPaymentStatus;
  nominal_dibayar?: number;
  tanggal_bayar?: string;
  tanggal_jatuh_tempo?: string;
}

const EMPTY_PAGINATION: Pagination = { page: 1, limit: 50, total: 0, total_pages: 0 };

function paginationOf(envelope: ApiSuccess<unknown>): Pagination {
  if (envelope.meta?.pagination) return envelope.meta.pagination;
  return EMPTY_PAGINATION;
}

function compactParams(params: PosListParams = {}): Record<string, string | number> {
  const query: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query[key] = value;
  }
  return query;
}

export async function listPosProducts(
  params: { q?: string; kategori?: string; limit?: number; page?: number; sort?: string } = {},
  signal?: AbortSignal,
): Promise<PosPaged<PosProduct>> {
  const response = await apiClient.get<ApiSuccess<{ products: PosProduct[] }>>(API_ENDPOINTS.PRODUCTS, {
    params: compactParams(params),
    signal,
  });
  return { items: response.data.data.products || [], pagination: paginationOf(response.data) };
}

export async function listPosTransactions(
  params: PosListParams = {},
  signal?: AbortSignal,
): Promise<PosPaged<PosTransaction>> {
  const response = await apiClient.get<
    ApiSuccess<{ transactions: PosTransaction[]; available_segments?: string[]; available_payment_methods?: string[] }>
  >(API_ENDPOINTS.TRANSACTIONS, { params: compactParams(params), signal });
  return { items: response.data.data.transactions || [], pagination: paginationOf(response.data) };
}

export async function createPosTransaction(
  payload: PosCreatePayload,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<PosCreateResult> {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined;
  const response = await apiClient.post<ApiSuccess<PosCreateResult>>(
    API_ENDPOINTS.TRANSACTIONS,
    payload,
    { signal, headers },
  );
  return response.data.data;
}

export async function updatePosTransaction(
  id: string,
  payload: Partial<PosCreatePayload>,
): Promise<PosTransaction> {
  const response = await apiClient.put<ApiSuccess<{ transaction: PosTransaction }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}`,
    payload,
  );
  return response.data.data.transaction;
}

export async function updatePosTransactionStatus(
  id: string,
  payload: PosStatusPayload,
): Promise<PosTransaction> {
  const response = await apiClient.patch<ApiSuccess<{ transaction: PosTransaction }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}/status`,
    payload,
  );
  return response.data.data.transaction;
}

export interface PosDeleteResult {
  deleted_id: string;
  kode_transaksi: string;
  restored_items: Array<{ product_id: string; qty: number }>;
}

export async function deletePosTransaction(id: string): Promise<PosDeleteResult> {
  const response = await apiClient.delete<ApiSuccess<PosDeleteResult>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}`,
  );
  return response.data.data;
}

export function posFieldErrors(error: unknown): FieldError[] {
  return extractFieldErrors(error);
}

// UC-F03: dokumen retur & payload.
export interface SalesReturnItem {
  id: string;
  transaction_item_id: string;
  product_id: string;
  product_nama: string;
  qty_retur: number;
  harga_satuan_snapshot: number;
  hpp_snapshot: number;
  subtotal_retur: number;
}

export interface SalesReturn {
  id: string;
  kode_retur: string;
  transaction_id: string;
  tanggal: string;
  alasan: string;
  total_retur: number;
  total_hpp_retur: number;
  created_by: string | null;
  created_at: string;
  items: SalesReturnItem[];
}

export interface CreateReturnPayload {
  alasan: string;
  items: Array<{ transaction_item_id: string; qty_retur: number }>;
}

/** UC-F02/UC-F03: detail lengkap transaksi (termasuk `returns[]` untuk riwayat retur). */
export async function getPosTransactionDetail(id: string, signal?: AbortSignal): Promise<PosTransaction> {
  const response = await apiClient.get<ApiSuccess<{ transaction: PosTransaction }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}`,
    { signal },
  );
  return response.data.data.transaction;
}

export async function listTransactionReturns(id: string): Promise<SalesReturn[]> {
  const response = await apiClient.get<ApiSuccess<{ returns: SalesReturn[] }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}/returns`,
  );
  return response.data.data.returns || [];
}

export async function createTransactionReturn(
  id: string,
  payload: CreateReturnPayload,
): Promise<{ kode_retur: string; transaction_id: string }> {
  const response = await apiClient.post<ApiSuccess<{ kode_retur: string; transaction_id: string }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}/returns`,
    payload,
  );
  return response.data.data;
}

// UC-F04: pembayaran cicilan piutang.
/** Tanggal (YYYY-MM-DD) WIB hari ini untuk default tanggal bayar cicilan. */
export function todayWibIso(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface TransactionPayment {
  id: string;
  transaction_id: string;
  tanggal_bayar: string;
  nominal: number;
  metode_bayar: string;
  catatan: string | null;
  created_by: string | null;
  actor_nama: string | null;
  created_at: string;
}

export interface CreatePaymentPayload {
  nominal: number;
  metode_bayar: string;
  tanggal_bayar?: string;
  catatan?: string;
}

export async function listTransactionPayments(id: string): Promise<TransactionPayment[]> {
  const response = await apiClient.get<ApiSuccess<{ payments: TransactionPayment[] }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}/payments`,
  );
  return response.data.data.payments || [];
}

export async function createTransactionPayment(
  id: string,
  payload: CreatePaymentPayload,
  idempotencyKey: string,
): Promise<{ payment: TransactionPayment; transaction: PosTransaction }> {
  const response = await apiClient.post<ApiSuccess<{ payment: TransactionPayment; transaction: PosTransaction }>>(
    `${API_ENDPOINTS.TRANSACTIONS}/${id}/payments`,
    payload,
    { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined },
  );
  return response.data.data;
}

export function posErrorCode(error: unknown): ExtendedErrorCode {
  if (!isApiError(error)) return 'INTERNAL_ERROR';
  if (error.isNetworkError || error.code === 'NETWORK_OFFLINE') return 'NETWORK_ERROR';
  if (error.code === 'ECONNABORTED' || error.code === 'TIMEOUT_ERROR') return 'TIMEOUT_ERROR';
  if (isExtendedErrorCode(error.code)) return error.code;
  return 'INTERNAL_ERROR';
}

export function resolveProductImageUrl(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  const trimmed = String(imageUrl).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/uploads/')) {
    const base = String(apiClient.defaults.baseURL || '');
    if (/^https?:\/\//i.test(base)) {
      try {
        return `${new URL(base).origin}${trimmed}`;
      } catch {
        return trimmed;
      }
    }
  }
  return trimmed;
}

export function posErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return describeError(posErrorCode(error) as ExtendedErrorCode).message;
}

export function posStockShortage(
  error: unknown,
): Array<{ nama: string; tersedia: number; diminta: number }> {
  if (!isApiError(error)) return [];
  const details = error.details as { stock_shortage?: unknown } | null;
  const list = details?.stock_shortage;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { nama?: unknown; tersedia?: unknown; diminta?: unknown };
    return [
      {
        nama: String(row.nama || 'Produk'),
        tersedia: Number(row.tersedia || 0),
        diminta: Number(row.diminta || 0),
      },
    ];
  });
}

/** UUID v4 untuk header `Idempotency-Key` (fallback bila crypto.randomUUID tidak tersedia). */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

