import { API_ENDPOINTS, BUSINESS_CONSTANTS } from '../constants';
import type {
  AiInsightRecord,
  AuditActorOption,
  AuditLog,
  AuditPagination,
  AuditResolvedRefs,
  ChatLog,
  DashboardForecast,
  DataOrigin,
  ImportResult,
} from '../features/dashboard/dashboardTypes';
import {
  DEFAULT_FILTERS,
  FORECAST_TARGET_META,
} from '../features/dashboard/dashboardTypes';
import type {
  ApiError,
  ApiResponse,
  DashboardData,
  TrendPoint,
  WeeklyInsight,
} from '../types';
import apiClient, { isApiError } from './apiClient';
import { dedupeForecasts } from '../lib/forecastFormat';
import { dummyDashboardData } from './mockData';

/** Endpoint tambahan T-F6-03 (kontrak backend §3.6/§3.8). */
const EXTRA_ENDPOINTS = {
  IMPORT_UPLOAD: '/dashboard/upload-data',
  FORECASTS: '/forecasts',
  FORECAST_RUN: '/forecasts/run',
  AUDIT_LOGS: '/audit-logs',
  AI_INSIGHTS: '/ai/insights',
  AI_CHAT_HISTORY: '/ai/chat/history',
  HEALTH_AI: '/health/ai',
  HEALTH_STREAMLIT: '/health/streamlit',
} as const;

export interface DashboardFilters {
  periode?: string;
  start_date?: string;
  end_date?: string;
  kategori?: string;
  segmen?: string;
  data_origin?: string;
}

interface BackendDashboardKpi {
  omzet?: number;
  total_hpp?: number;
  laba_kotor?: number;
  laba_bersih?: number;
  margin_kotor_persen?: number;
  margin_bersih_persen?: number;
  jumlah_transaksi?: number;
  rasio_pelunasan_persen?: number;
  biaya_operasional?: number;
}

interface BackendMonthlyTrendRow {
  key?: string;
  label?: string;
  omzet?: number;
  hpp?: number;
  laba_kotor?: number;
}

interface BackendCatalogProductRow {
  id?: string;
  nama?: string;
  kategori?: string;
  qty_terjual?: number;
  omzet_produk?: number;
}

interface SummaryApiResponse {
  data?: {
    filter?: {
      data_origin?: string;
      periode?: string;
      segmen?: string;
    };
    kpi?: BackendDashboardKpi;
    monthly_trend?: BackendMonthlyTrendRow[];
    catalog_products?: BackendCatalogProductRow[];
    // Fallback jika adapter lama mengembalikan bentuk datar.
    omzet?: number;
    hpp?: number;
    laba_kotor?: number;
    laba_bersih?: number;
    margin_kotor_persen?: number;
    arus_kas_status?: string;
    pertumbuhan_omzet?: string;
    data_label?: string;
  };
}

const KATEGORI_PARAM_MAP: Record<string, string> = {
  ALL: 'Semua Kategori',
  'kain batik tulis': 'Kain Batik Tulis',
  seragam: 'Seragam Instansi / ASN',
  selendang: 'Selendang',
  tas: 'Tas Etnik',
};

function buildSummaryQueryParams(filters: DashboardFilters): Record<string, string> {
  const params: Record<string, string> = {
    data_origin: filters.data_origin || 'ASLI',
    kategori: KATEGORI_PARAM_MAP[filters.kategori || 'ALL'] || filters.kategori || 'Semua Kategori',
    segmen:
      !filters.segmen || filters.segmen === 'ALL' ? 'Semua Segmen' : filters.segmen,
  };

  const startDate = String(filters.start_date || '').trim();
  const endDate = String(filters.end_date || '').trim();
  if (startDate || endDate) {
    if (startDate) params.start_date = startDate;
    if (endDate) params.end_date = endDate;
    return params;
  }

  const rawPeriode = String(filters.periode || '').trim();
  if (rawPeriode && rawPeriode !== 'all' && rawPeriode !== 'Semua Periode') {
    params.periode = rawPeriode;
  }
  return params;
}

function mapSummaryPayload(
  raw: SummaryApiResponse['data'],
  filters: DashboardFilters
): DashboardData {
  const kpi = raw?.kpi;
  const rawTrend = Array.isArray(raw?.monthly_trend) ? raw.monthly_trend : [];

  const trend: TrendPoint[] = rawTrend.map((row) => ({
    key: row.key ? String(row.key) : undefined,
    periode: String(row.label || row.key || '-'),
    pendapatan: Number(row.omzet || 0),
    hpp: Number(row.hpp || 0),
    pengeluaran_op: 0,
  }));

  let pertumbuhanOmzet = '0 transaksi tercatat';
  if (rawTrend.length >= 2) {
    const prevOmzet = Number(rawTrend[rawTrend.length - 2]?.omzet || 0);
    const currOmzet = Number(rawTrend[rawTrend.length - 1]?.omzet || 0);
    if (prevOmzet > 0) {
      const pct = Math.round(((currOmzet - prevOmzet) / prevOmzet) * 1000) / 10;
      pertumbuhanOmzet = `${pct >= 0 ? '+' : ''}${pct}% vs periode sebelumnya`;
    } else if (kpi) {
      pertumbuhanOmzet = `${Number(kpi.jumlah_transaksi || 0)} transaksi tercatat`;
    }
  } else if (kpi) {
    pertumbuhanOmzet = `${Number(kpi.jumlah_transaksi || 0)} transaksi tercatat`;
  }

  const summary = kpi
    ? {
        omzet: Number(kpi.omzet || 0),
        hpp: Number(kpi.total_hpp || 0),
        laba_kotor: Number(kpi.laba_kotor || 0),
        laba_bersih: Number(kpi.laba_bersih || 0),
        margin_kotor_persen: Number(kpi.margin_kotor_persen || 0),
        arus_kas_status:
          Number(kpi.jumlah_transaksi || 0) > 0
            ? `Kas masuk ${Number(kpi.rasio_pelunasan_persen || 0)}% • Margin bersih ${Number(
                kpi.margin_bersih_persen || 0
              )}%`
            : 'Belum ada transaksi pada filter ini',
        pertumbuhan_omzet: pertumbuhanOmzet,
      }
    : {
        omzet: Number(raw?.omzet || 0),
        hpp: Number(raw?.hpp || 0),
        laba_kotor: Number(raw?.laba_kotor || 0),
        laba_bersih: Number(raw?.laba_bersih || 0),
        margin_kotor_persen: Number(raw?.margin_kotor_persen || 0),
        arus_kas_status: String(raw?.arus_kas_status || '-'),
        pertumbuhan_omzet: String(raw?.pertumbuhan_omzet || '0 transaksi'),
      };

  const segmenLabel =
    filters.segmen && filters.segmen !== 'ALL' && filters.segmen !== 'Semua Segmen'
      ? filters.segmen
      : 'Semua';
  const catalogProducts = Array.isArray(raw?.catalog_products) ? raw.catalog_products : [];
  // Kandidat lengkap (bukan Top 5) agar UI bisa mengurutkan per unit maupun per omzet.
  const produkTerlaris = catalogProducts
    .filter((item) => Number(item.qty_terjual || 0) > 0)
    .map((item) => ({
      nama: String(item.nama || '-'),
      kategori: String(item.kategori || '-'),
      terjual: Number(item.qty_terjual || 0),
      omzet: Number(item.omzet_produk || 0),
      segmen: segmenLabel,
    }));

  return {
    data_label: String(raw?.filter?.data_origin || raw?.data_label || filters.data_origin || 'ASLI'),
    summary,
    trend,
    produk_terlaris: produkTerlaris,
  };
}

export async function checkApiHealth(signal?: AbortSignal): Promise<{
  online: boolean;
  mode?: string;
  data?: unknown;
}> {
  try {
    const response = await apiClient.get(API_ENDPOINTS.HEALTH, {
      timeout: BUSINESS_CONSTANTS.HEALTH_TIMEOUT_MS,
      signal,
    });
    return { online: true, data: response.data };
  } catch {
    return { online: false, mode: 'demo-local' };
  }
}

export interface ServiceStatus {
  backendOnline: boolean;
  aiOnline: boolean;
  aiConfigured: boolean;
  checkedAt: string;
}

/** Badge status layanan DB/backend & AI (UC-S01). Tidak pernah melempar. */
export async function getServiceStatus(signal?: AbortSignal): Promise<ServiceStatus> {
  const checkedAt = new Date().toISOString();
  try {
    const [healthRes, aiRes] = await Promise.all([
      apiClient.get(API_ENDPOINTS.HEALTH, {
        timeout: BUSINESS_CONSTANTS.HEALTH_TIMEOUT_MS,
        signal,
      }),
      apiClient.get(EXTRA_ENDPOINTS.HEALTH_AI, {
        timeout: BUSINESS_CONSTANTS.HEALTH_TIMEOUT_MS,
        signal,
      }),
    ]);
    const aiData = (aiRes.data as { data?: { reachable?: boolean; gemini_configured?: boolean } })
      ?.data;
    return {
      backendOnline: (healthRes.data as { status?: string })?.status === 'ok',
      aiOnline: Boolean(aiData?.reachable),
      aiConfigured: Boolean(aiData?.gemini_configured),
      checkedAt,
    };
  } catch {
    return { backendOnline: false, aiOnline: false, aiConfigured: false, checkedAt };
  }
}

/** Cek Streamlit ≤1,5 dtk sebelum membuka tab baru (UC-D07). Tidak pernah melempar. */
export async function checkStreamlitHealth(): Promise<{ reachable: boolean; url: string }> {
  try {
    const res = await apiClient.get(EXTRA_ENDPOINTS.HEALTH_STREAMLIT, { timeout: 1500 });
    const data = (res.data as { data?: { reachable?: boolean; url?: string } })?.data;
    return { reachable: Boolean(data?.reachable), url: String(data?.url || '') };
  } catch {
    return { reachable: false, url: '' };
  }
}

export async function getDashboardSummary(
  filters: DashboardFilters = {},
  signal?: AbortSignal
): Promise<ApiResponse<DashboardData>> {
  try {
    // Endpoint kanonik backend (§3.1) hanya `GET /dashboard/summary` yang sudah memuat KPI,
    // `monthly_trend`, dan `catalog_products` sekaligus (tidak ada `/dashboard/trend`).
    const summaryRes = await apiClient.get<SummaryApiResponse>(API_ENDPOINTS.DASHBOARD_SUMMARY, {
      params: buildSummaryQueryParams(filters),
      signal,
    });
    return {
      status: 'success',
      data: mapSummaryPayload(summaryRes.data?.data, filters),
    };
  } catch (error) {
    if (isApiError(error) && error.isNetworkError) {
      await new Promise((r) => setTimeout(r, 350));
      const { segmen = 'ALL', kategori = 'ALL' } = filters;

      const segmentFactor =
        segmen === 'B2G' ? 0.62 : segmen === 'B2B' ? 0.24 : segmen === 'B2C' ? 0.14 : 1;
      const factor = segmentFactor;

      const filteredProducts = dummyDashboardData.produk_terlaris.filter((item) => {
        const matchCat = kategori === 'ALL' || item.kategori === kategori;
        const matchSeg = segmen === 'ALL' || item.segmen === segmen;
        return matchCat && matchSeg;
      });

      const base = dummyDashboardData.summary;
      return {
        status: 'success',
        data: {
          data_label: dummyDashboardData.data_label,
          summary: {
            ...base,
            omzet: Math.round(base.omzet * factor),
            hpp: Math.round(base.hpp * factor),
            laba_kotor: Math.round(base.laba_kotor * factor),
            laba_bersih: Math.round(base.laba_bersih * factor),
          },
          trend: dummyDashboardData.trend.map((t) => ({
            ...t,
            pendapatan: Math.round(t.pendapatan * factor),
            hpp: Math.round(t.hpp * factor),
            pengeluaran_op: Math.round(t.pengeluaran_op * factor),
          })),
          produk_terlaris:
            filteredProducts.length > 0 ? filteredProducts : dummyDashboardData.produk_terlaris,
        },
      };
    }
    throw error;
  }
}

type RawForecast = Record<string, unknown>;

function mapForecast(raw: RawForecast): DashboardForecast {
  const target = String(raw.target || '');
  const meta = FORECAST_TARGET_META[target] || { label: target || 'Target forecast', satuan: '' };
  const unit = String(raw.unit || meta.satuan);
  return {
    id: String(raw.id || target),
    target,
    label: meta.label,
    satuan: unit || meta.satuan,
    periode: String(raw.periode || ''),
    nilai_prediksi: Number(raw.nilai_prediksi || 0),
    stok_pengaman: Number(raw.stok_pengaman || 0),
    rekomendasi_order: Number(raw.rekomendasi_order || 0),
    stok_saat_ini: Number(raw.stok_saat_ini || 0),
    mae: Number(raw.mae || 0),
    rmse: Number(raw.rmse || 0),
    model_version: String(raw.model_version || 'ridge-v1'),
    data_origin: String(raw.data_origin || 'ASLI'),
    target_type:
      raw.target_type === 'sales' || raw.target_type === 'material'
        ? raw.target_type
        : target === 'penjualan_mingguan'
          ? 'sales'
          : 'material',
    unit,
    status: raw.status ? String(raw.status) : undefined,
  };
}

function mapDummyForecasts(): DashboardForecast[] {
  return dummyDashboardData.forecasts.map((row) => ({
    id: row.id,
    target: row.target,
    label: row.nama_bahan,
    satuan: row.satuan,
    periode: row.periode,
    nilai_prediksi: row.nilai_prediksi,
    stok_pengaman: row.stok_minimum,
    rekomendasi_order: row.rekomendasi_stok,
    stok_saat_ini: row.stok_saat_ini,
    mae: 0,
    rmse: 0,
    model_version: row.model_version,
    data_origin: row.data_label,
  }));
}

/** Forecast Ridge per target; fallback ke data simulasi saat jaringan putus. */
export async function getForecasts(
  signal?: AbortSignal
): Promise<ApiResponse<DashboardForecast[]>> {
  try {
    const res = await apiClient.get<{ data?: { forecasts?: RawForecast[] } }>(
      EXTRA_ENDPOINTS.FORECASTS,
      { signal }
    );
    const rows = res.data?.data?.forecasts;
    if (Array.isArray(rows) && rows.length > 0) {
      return { status: 'success', data: dedupeForecasts(rows.map(mapForecast)) };
    }
    return { status: 'success', data: [] };
  } catch (error) {
    if (isApiError(error) && error.isNetworkError) {
      return { status: 'success', data: mapDummyForecasts() };
    }
    throw error;
  }
}

/** Jalankan ulang model forecast (owner). */
export async function runForecast(params: {
  periode: string;
  dataOrigin: DataOrigin;
  leadTimeHari?: number;
  signal?: AbortSignal;
}): Promise<ApiResponse<DashboardForecast[]>> {
  const res = await apiClient.post<{ data?: { forecasts?: RawForecast[] } }>(
    EXTRA_ENDPOINTS.FORECAST_RUN,
    {
      periode: params.periode,
      data_origin: params.dataOrigin,
      lead_time_hari: params.leadTimeHari ?? 3,
    },
    { signal: params.signal }
  );
  const rows = res.data?.data?.forecasts;
  return {
    status: 'success',
    data: Array.isArray(rows) ? dedupeForecasts(rows.map(mapForecast)) : [],
  };
}

/** Impor tabular owner-only (multipart `file` + `data_origin`). */
export async function importTransactions(
  file: File,
  dataOrigin: DataOrigin
): Promise<ApiResponse<ImportResult>> {
  const form = new FormData();
  form.append('file', file);
  form.append('data_origin', dataOrigin);
  const res = await apiClient.post<ApiResponse<ImportResult>>(
    EXTRA_ENDPOINTS.IMPORT_UPLOAD,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
  return res.data;
}

type RawInsight = {
  id?: unknown;
  periode?: unknown;
  prompt_version?: unknown;
  is_fallback?: unknown;
  status?: unknown;
  isi_json?: unknown;
};

function mapWeeklyInsight(raw: RawInsight, fallback: WeeklyInsight): WeeklyInsight {
  const isFallback = Boolean(raw.is_fallback) || raw.status === 'fallback';
  const content =
    raw.isi_json && typeof raw.isi_json === 'object'
      ? (raw.isi_json as Record<string, unknown>)
      : null;
  const asList = (value: unknown, fb: string[]): string[] =>
    Array.isArray(value) ? value.map((item) => String(item)) : fb;
  return {
    id: String(raw.id || fallback.id),
    periode: String(raw.periode || fallback.periode),
    segmen_highlight: fallback.segmen_highlight,
    status: isFallback ? 'fallback_template' : 'ai',
    prompt_version: String(raw.prompt_version || fallback.prompt_version),
    isi_json: content
      ? {
          ringkasan: String(content.ringkasan || fallback.isi_json.ringkasan),
          sorotan: asList(content.sorotan, fallback.isi_json.sorotan),
          risiko: asList(content.risiko, fallback.isi_json.risiko),
          rekomendasi: asList(content.rekomendasi, fallback.isi_json.rekomendasi),
        }
      : fallback.isi_json,
  };
}

export async function getWeeklyInsight(
  params: {
    periode?: string;
    dataOrigin?: DataOrigin;
    simulateFallback?: boolean;
  } = {},
  signal?: AbortSignal
): Promise<ApiResponse<WeeklyInsight>> {
  const {
    simulateFallback = false,
    periode = 'Semua Periode',
    dataOrigin = DEFAULT_FILTERS.dataOrigin,
  } = params;
  try {
    if (simulateFallback) {
      const quotaErr = new Error(
        'Kuota API AI tercapai. Menampilkan ringkasan cadangan.'
      ) as ApiError;
      quotaErr.code = 'AI_QUOTA_EXCEEDED';
      quotaErr.status = 429;
      quotaErr.isNetworkError = false;
      throw quotaErr;
    }
    const response = await apiClient.post<{ data?: { insight?: RawInsight } }>(
      API_ENDPOINTS.AI_INSIGHTS_GENERATE,
      { periode, data_origin: dataOrigin },
      { signal }
    );
    const raw = response.data?.data?.insight;
    if (raw) {
      return {
        status: 'success',
        data: mapWeeklyInsight(raw, dummyDashboardData.weekly_insight_ai),
      };
    }
    return { status: 'success', data: dummyDashboardData.weekly_insight_ai };
  } catch (error) {
    if (
      isApiError(error) ||
      (error instanceof Error && (error as ApiError).code === 'AI_QUOTA_EXCEEDED')
    ) {
      const apiErr = error as ApiError;
      if (
        apiErr.isNetworkError ||
        apiErr.code === 'AI_QUOTA_EXCEEDED' ||
        apiErr.code === 'AI_TIMEOUT'
      ) {
        if (simulateFallback || apiErr.code === 'AI_QUOTA_EXCEEDED' || apiErr.code === 'AI_TIMEOUT') {
          return {
            status: 'success',
            code: apiErr.code || 'AI_QUOTA_EXCEEDED',
            message:
              'Layanan AI sedang sibuk/kuota habis. Ringkasan otomatis tanpa AI ditampilkan.',
            data: dummyDashboardData.weekly_insight_fallback,
          };
        }
        return { status: 'success', data: dummyDashboardData.weekly_insight_ai };
      }
    }
    throw error;
  }
}

export interface RagAssistantResponse {
  intent: string;
  answer: string;
  sources: string[];
  rejected: boolean;
}

type RawChatLog = {
  intent_terdeteksi?: unknown;
  jawaban?: unknown;
  sumber_rag?: unknown;
  ditolak_luar_konteks?: unknown;
};

export async function askRagAssistant(
  { question }: { question: string; periode?: string },
  signal?: AbortSignal
): Promise<ApiResponse<RagAssistantResponse>> {
  try {
    const response = await apiClient.post<{ data?: { chat_log?: RawChatLog } }>(
      API_ENDPOINTS.AI_CHAT,
      { pertanyaan: question },
      { signal }
    );
    const log = response.data?.data?.chat_log;
    if (!log) throw new Error('AI_EMPTY_CHAT');
    return {
      status: 'success',
      data: {
        intent: String(log.intent_terdeteksi || 'panduan_aplikasi'),
        answer: String(log.jawaban || ''),
        sources: log.sumber_rag ? [String(log.sumber_rag)] : [],
        rejected: Boolean(log.ditolak_luar_konteks),
      },
    };
  } catch (error) {
    if (isApiError(error) && error.isNetworkError) {
      await new Promise((r) => setTimeout(r, 600));
      const q = String(question || '').toLowerCase();

      if (q.includes('lilin') || q.includes('malam') || q.includes('stok') || q.includes('mori')) {
        return {
          status: 'success',
          data: {
            intent: 'stok',
            answer:
              'Stok Kain Mori Primissima saat ini 18 meter (di bawah batas aman 25 meter) dan disarankan beli 50 meter. Stok Lilin Malam Klowong 14,5 kg cukup aman untuk 20 kain seragam B2G yang membutuhkan sekitar 9 kg lilin malam, dengan cadangan aman tersisa 5,5 kg.',
            sources: ['Master Bahan (MAT-01, MAT-02)', 'Forecast Stok Mingguan'],
            rejected: false,
          },
        };
      }

      if (q.includes('hpp') || q.includes('modal') || q.includes('harga')) {
        return {
          status: 'success',
          data: {
            intent: 'hpp',
            answer:
              'HPP pokok Batik Tulis Motif Daun Mangga (2,5 m) saat ini Rp221.500 per lembar (Bahan 56%, Tenaga Kerja 34%, Overhead 10%). Dengan target margin 35%, harga jual saran adalah Rp340.769 per lembar.',
            sources: ['Resep HPP (RCP-01)', 'Harga Bahan Rata-rata Terbobot'],
            rejected: false,
          },
        };
      }

      if (q.includes('laba') || q.includes('omzet') || q.includes('laporan') || q.includes('untung')) {
        return {
          status: 'success',
          data: {
            intent: 'laporan',
            answer:
              'Rekap periode Mei 2026 menunjukkan Omzet Penjualan Rp48.750.000, Total HPP Rp28.320.000, Laba Kotor Rp20.430.000 (margin 41,9%), dan Laba Bersih Operasional Rp14.850.000.',
            sources: ['Dashboard Ringkasan Mei 2026'],
            rejected: false,
          },
        };
      }

      if (q.includes('nota') || q.includes('ocr') || q.includes('cara') || q.includes('pakai')) {
        return {
          status: 'success',
          data: {
            intent: 'aplikasi',
            answer:
              'Untuk mencatat nota belanja: buka menu Pengeluaran & OCR, ambil foto nota di tempat terang dan datar, lalu periksa kolom kuning apabila muncul penanda "Perlu Verifikasi" sebelum menekan tombol simpan.',
            sources: ['Panduan Operasional Aplikasi Azrya Batik'],
            rejected: false,
          },
        };
      }

      return {
        status: 'success',
        data: {
          intent: 'out_of_context',
          answer:
            'Maaf, asisten ini hanya menjawab pertanyaan terkait data keuangan, perhitungan HPP, stok bahan batik, dan panduan penggunaan aplikasi Azrya Batik.',
          sources: ['Batasan Konteks RAG Azrya Batik'],
          rejected: true,
        },
      };
    }
    throw error;
  }
}

/** Audit Trail owner-only dengan paginasi `meta.pagination` (UC-F06). */
export async function getAuditLogs(
  params: {
    page?: number;
    limit?: number;
    entity_type?: string;
    action?: string;
    actor_id?: string;
  },
  signal?: AbortSignal
): Promise<{
  logs: AuditLog[];
  pagination: AuditPagination;
  resolvedRefs: AuditResolvedRefs;
  actors: AuditActorOption[];
}> {
  const res = await apiClient.get<{
    data?: {
      audit_logs?: AuditLog[];
      resolved_refs?: AuditResolvedRefs;
      actors?: AuditActorOption[];
    };
    meta?: { pagination?: AuditPagination };
  }>(EXTRA_ENDPOINTS.AUDIT_LOGS, { params, signal });
  const logs = Array.isArray(res.data?.data?.audit_logs) ? res.data?.data?.audit_logs : [];
  const resolvedRefs: AuditResolvedRefs = res.data?.data?.resolved_refs || {
    products: {},
    materials: {},
  };
  const actors = Array.isArray(res.data?.data?.actors) ? res.data.data.actors : [];
  const pagination = res.data?.meta?.pagination || {
    page: params.page ?? 1,
    limit: params.limit ?? 50,
    total: logs?.length ?? 0,
    total_pages: 1,
  };
  return { logs: logs ?? [], pagination, resolvedRefs, actors };
}

export async function getAiInsights(signal?: AbortSignal): Promise<AiInsightRecord[]> {
  const res = await apiClient.get<{ data?: { insights?: AiInsightRecord[] } }>(
    EXTRA_ENDPOINTS.AI_INSIGHTS,
    { signal }
  );
  const rows = res.data?.data?.insights;
  return Array.isArray(rows) ? rows : [];
}

export async function getChatHistory(signal?: AbortSignal): Promise<ChatLog[]> {
  const res = await apiClient.get<{ data?: { chat_logs?: ChatLog[] } }>(
    EXTRA_ENDPOINTS.AI_CHAT_HISTORY,
    { signal }
  );
  const rows = res.data?.data?.chat_logs;
  return Array.isArray(rows) ? rows : [];
}





