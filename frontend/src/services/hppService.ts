import { API_ENDPOINTS } from '../constants';
import type { ApiSuccess, FieldError } from '../types/api';
import apiClient, { isApiError } from './apiClient';
import { describeError, extractFieldErrors, type ExtendedErrorCode } from '../lib/errors';

// Kontrak kanonik §3.7 — server sebagai sumber kebenaran (tidak ada rumus HPP di UI).
export interface HppRecipeItemDTO {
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

export interface HppBreakdownDTO {
  bb: number;
  upah_nyanting: number;
  tkl: number;
  penyusutan_alat: number;
  bop: number;
  total_produksi: number;
  yield_qty: number;
  hpp_unit: number;
  m_target: number;
  harga_saran: number;
  laba_per_unit: number;
  bb_pct: number;
  tkl_pct: number;
  bop_pct: number;
}

export interface HppRecipeDTO {
  id: string;
  product_id: string;
  product_nama: string;
  product_kategori: string;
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
  items: HppRecipeItemDTO[];
  breakdown?: HppBreakdownDTO | null;
  updated_at?: string;
}

export interface HppItemPayload {
  material_id: string;
  pemakaian_qty: number;
  susut_persen: number;
  jumlah_celup: number;
}

export interface HppCalculatePayload {
  items: HppItemPayload[];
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
  yield_qty: number;
  m_target: number;
}

export interface HppRecipePayload extends HppCalculatePayload {
  product_id: string;
  nama_resep: string;
}

export interface HppCalculateResult {
  hpp_unit: number;
  harga_saran: number;
  breakdown: HppBreakdownDTO;
}

export async function listHppRecipes(signal?: AbortSignal): Promise<HppRecipeDTO[]> {
  const response = await apiClient.get<ApiSuccess<{ recipes: HppRecipeDTO[] }>>(
    API_ENDPOINTS.HPP_RECIPES,
    { signal }
  );
  return response.data.data.recipes || [];
}

export async function getHppRecipe(id: string, signal?: AbortSignal): Promise<HppRecipeDTO> {
  const response = await apiClient.get<ApiSuccess<{ recipe: HppRecipeDTO }>>(
    `${API_ENDPOINTS.HPP_RECIPES}/${id}`,
    { signal }
  );
  return response.data.data.recipe;
}

export async function calculateHppPreview(
  payload: HppCalculatePayload,
  signal?: AbortSignal
): Promise<HppCalculateResult> {
  const response = await apiClient.post<ApiSuccess<HppCalculateResult>>(
    API_ENDPOINTS.HPP_CALCULATE,
    payload,
    { signal }
  );
  return response.data.data;
}

export async function createHppRecipe(
  payload: HppRecipePayload,
  signal?: AbortSignal
): Promise<{ recipe: HppRecipeDTO; breakdown: HppBreakdownDTO }> {
  const response = await apiClient.post<ApiSuccess<{ recipe: HppRecipeDTO; breakdown: HppBreakdownDTO }>>(
    API_ENDPOINTS.HPP_RECIPES,
    payload,
    { signal }
  );
  return response.data.data;
}

export async function updateHppRecipe(
  id: string,
  payload: HppRecipePayload,
  signal?: AbortSignal
): Promise<{ recipe: HppRecipeDTO; breakdown: HppBreakdownDTO }> {
  const response = await apiClient.put<ApiSuccess<{ recipe: HppRecipeDTO; breakdown: HppBreakdownDTO }>>(
    `${API_ENDPOINTS.HPP_RECIPES}/${id}`,
    payload,
    { signal }
  );
  return response.data.data;
}

export async function deleteHppRecipe(
  id: string
): Promise<{ deleted_id: string; nama_resep: string; product_nama: string }> {
  const response = await apiClient.delete<
    ApiSuccess<{ deleted_id: string; nama_resep: string; product_nama: string }>
  >(`${API_ENDPOINTS.HPP_RECIPES}/${id}`);
  return response.data.data;
}

export function hppFieldErrors(error: unknown): FieldError[] {
  return extractFieldErrors(error);
}

export function hppErrorCode(error: unknown): string {
  return isApiError(error) ? error.code : 'INTERNAL_ERROR';
}

export function hppErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return describeError(hppErrorCode(error) as ExtendedErrorCode).message;
}

/** `data.recipe_id` pada 409 = resep eksisting yang menempati produk tersebut (UC-H02 A1). */
export function hppConflictRecipeId(error: unknown): string | null {
  if (!isApiError(error)) return null;
  const details = error.details as { recipe_id?: unknown } | null;
  return typeof details?.recipe_id === 'string' ? details.recipe_id : null;
}
