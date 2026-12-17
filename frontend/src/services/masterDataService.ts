import type { ApiError as ApiErrorEnvelope, ApiSuccess, FieldError, Pagination, Product } from '../types/api';
import apiClient, { isApiError } from './apiClient';
import { describeError, extractFieldErrors, type ExtendedErrorCode } from '../lib/errors';

// Endpoint kanonik domain master (API_CONTRACT §3.1). Alias deprecated tidak dipakai di FE.
const PATHS = {
  products: '/products',
  uploadProductImage: '/products/upload-image',
  materials: '/materials',
  materialPrices: (materialId: string) => `/materials/${materialId}/prices`,
  price: (priceId: string) => `/prices/${priceId}`,
  dictionary: '/dictionary',
} as const;

export interface ListParams {
  page?: number;
  limit?: number;
  sort?: string;
  q?: string;
  kategori?: string;
  kategori_bahan?: string;
  stok?: string;
}

export interface Paged<T> {
  items: T[];
  pagination: Pagination;
}

export interface Material {
  id: string;
  kode_bahan: string;
  nama: string;
  kategori_bahan: string;
  satuan: string;
  stok_saat_ini: number;
  stok_minimum: number;
  harga_rata_rata_tertimbang: number;
  data_origin: 'ASLI' | 'SINTETIS';
  status_stok: string;
  created_at?: string;
  updated_at?: string;
}

export interface MaterialPrice {
  id: string;
  material_id: string;
  kode_bahan: string;
  material_nama: string;
  satuan: string;
  expense_id: string | null;
  expense_kode: string | null;
  expense_toko: string | null;
  tanggal: string;
  harga_per_satuan: number;
  qty_beli: number;
  sumber: string;
  data_origin: 'ASLI' | 'SINTETIS';
  created_at: string;
}

export interface UploadedImage {
  image_url: string;
  image_key: string;
  mime_type: string;
  size_bytes: number;
}

export interface ProductInput {
  kode_produk: string;
  nama: string;
  kategori: string;
  harga_katalog: number;
  satuan: string;
  stok_tersedia: number;
  data_origin?: 'ASLI' | 'SINTETIS';
  image_url?: string | null;
}

export interface MaterialInput {
  kode_bahan: string;
  nama: string;
  kategori_bahan: string;
  satuan: string;
  stok_saat_ini: number;
  stok_minimum: number;
  harga_rata_rata_tertimbang: number;
  data_origin?: 'ASLI' | 'SINTETIS';
}

export interface PriceInput {
  harga_per_satuan: number;
  qty_beli: number;
  tanggal?: string;
  sumber?: 'manual' | 'ocr' | 'seed';
  data_origin?: 'ASLI' | 'SINTETIS';
}

export interface PriceMutationResult {
  price?: MaterialPrice;
  material: Material;
  material_id?: string;
  material_nama: string;
  wma_baru: number;
  wma_recalculated?: boolean;
  sisa_riwayat?: number;
}

export interface DictionaryTable {
  nama_tabel: string;
  deskripsi: string;
  provenance: string;
  kolom_utama: string;
  jumlah_baris: number;
}

export interface DictionaryPayload {
  db_client: string;
  db_engine: string;
  kebijakan_privasi: string;
  daftar_label_provenance: string[];
  formula_hpp: string;
  ringkasan_origin_transaksi: Array<{ data_origin: string; jumlah: number }>;
  tables: DictionaryTable[];
}

function toSearchParams(params: ListParams = {}): Record<string, string | number> {
  const query: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query[key] = value;
  }
  return query;
}

function unwrap<T>(envelope: ApiSuccess<T>): T {
  return envelope.data;
}

function paginationOf(envelope: ApiSuccess<unknown>): Pagination {
  return (
    envelope.meta?.pagination || { page: 1, limit: 50, total: 0, total_pages: 0 }
  );
}

export async function listProducts(
  params: ListParams = {},
  signal?: AbortSignal
): Promise<Paged<Product>> {
  const response = await apiClient.get<ApiSuccess<{ products: Product[] }>>(PATHS.products, {
    params: toSearchParams(params),
    signal,
  });
  return { items: unwrap(response.data).products || [], pagination: paginationOf(response.data) };
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const response = await apiClient.post<ApiSuccess<{ product: Product }>>(PATHS.products, input);
  return unwrap(response.data).product;
}

export async function updateProduct(id: string, input: Partial<ProductInput>): Promise<Product> {
  const response = await apiClient.put<ApiSuccess<{ product: Product }>>(
    `${PATHS.products}/${id}`,
    input
  );
  return unwrap(response.data).product;
}

export async function deleteProduct(id: string): Promise<{ deleted_id: string; nama: string }> {
  const response = await apiClient.delete<
    ApiSuccess<{ deleted_id: string; kode_produk: string; nama: string }>
  >(`${PATHS.products}/${id}`);
  return unwrap(response.data);
}

export async function uploadProductImage(file: File): Promise<UploadedImage> {
  const form = new FormData();
  form.append('image', file);
  // apiClient default-nya JSON; tanpa header ini axios menyerialkan FormData jadi `{"image":{}}` (400).
  const response = await apiClient.post<ApiSuccess<UploadedImage>>(PATHS.uploadProductImage, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return unwrap(response.data);
}

export async function listMaterials(
  params: ListParams = {},
  signal?: AbortSignal
): Promise<Paged<Material>> {
  const response = await apiClient.get<ApiSuccess<{ materials: Material[] }>>(PATHS.materials, {
    params: toSearchParams(params),
    signal,
  });
  return { items: unwrap(response.data).materials || [], pagination: paginationOf(response.data) };
}

export async function createMaterial(input: MaterialInput): Promise<Material> {
  const response = await apiClient.post<ApiSuccess<{ material: Material }>>(PATHS.materials, input);
  return unwrap(response.data).material;
}

export async function updateMaterial(
  id: string,
  input: Partial<MaterialInput>
): Promise<Material> {
  const response = await apiClient.put<ApiSuccess<{ material: Material }>>(
    `${PATHS.materials}/${id}`,
    input
  );
  return unwrap(response.data).material;
}

export async function deleteMaterial(id: string): Promise<{ deleted_id: string; nama: string }> {
  const response = await apiClient.delete<ApiSuccess<{ deleted_id: string; nama: string }>>(
    `${PATHS.materials}/${id}`
  );
  return unwrap(response.data);
}

export async function listMaterialPrices(
  materialId: string,
  params: Omit<ListParams, 'kategori' | 'kategori_bahan' | 'stok' | 'q'> = {},
  signal?: AbortSignal
): Promise<Paged<MaterialPrice>> {
  const response = await apiClient.get<ApiSuccess<{ prices: MaterialPrice[] }>>(
    PATHS.materialPrices(materialId),
    { params: toSearchParams(params), signal }
  );
  return { items: unwrap(response.data).prices || [], pagination: paginationOf(response.data) };
}

export async function createMaterialPrice(
  materialId: string,
  input: PriceInput
): Promise<PriceMutationResult> {
  const response = await apiClient.post<ApiSuccess<PriceMutationResult>>(
    PATHS.materialPrices(materialId),
    input
  );
  return unwrap(response.data);
}

export async function updateMaterialPrice(
  priceId: string,
  input: Partial<PriceInput>
): Promise<PriceMutationResult> {
  const response = await apiClient.put<ApiSuccess<PriceMutationResult>>(
    PATHS.price(priceId),
    input
  );
  return unwrap(response.data);
}

export async function deleteMaterialPrice(priceId: string): Promise<PriceMutationResult> {
  const response = await apiClient.delete<ApiSuccess<PriceMutationResult>>(PATHS.price(priceId));
  return unwrap(response.data);
}

export async function getDictionary(signal?: AbortSignal): Promise<DictionaryPayload> {
  const response = await apiClient.get<ApiSuccess<DictionaryPayload>>(PATHS.dictionary, { signal });
  return unwrap(response.data);
}

export function apiFieldErrors(error: unknown): FieldError[] {
  return extractFieldErrors(error);
}

export function apiErrorCode(error: unknown): string {
  return isApiError(error) ? error.code : 'INTERNAL_ERROR';
}

export function describeApiError(error: unknown, options = {}) {
  return describeError(apiErrorCode(error) as ExtendedErrorCode, options);
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return describeApiError(error).message;
}

export interface ConflictInfo {
  message: string;
  recovery: string;
  items: string[];
}

interface ConflictDetails {
  dependency?: string;
  count?: number;
  recipes?: Array<{ nama_resep?: string | null }>;
}

/** Ringkasan 409 dependensi (E-CONFLICT-DEP) dari `data.dependency/count/recipes`. */
export function describeConflict(error: unknown): ConflictInfo {
  const descriptor = describeError('CONFLICT');
  const details = (isApiError(error) ? error.details : null) as ConflictDetails | null;
  const items: string[] = [];
  if (typeof details?.count === 'number' && details.count > 0) {
    items.push(`${details.count} item transaksi terkait`);
  }
  if (Array.isArray(details?.recipes)) {
    for (const recipe of details.recipes) {
      if (recipe?.nama_resep) items.push(`Resep: ${recipe.nama_resep}`);
    }
  }
  return {
    message: error instanceof Error && error.message ? error.message : descriptor.message,
    recovery: descriptor.recovery,
    items,
  };
}

export type { ApiErrorEnvelope, FieldError, Pagination };

