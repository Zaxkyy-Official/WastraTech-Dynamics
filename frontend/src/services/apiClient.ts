import axios, { type AxiosError } from 'axios';
import { BUSINESS_CONSTANTS } from '../constants';
import { describeError } from '../lib/errors';
import type { ApiError } from '../types';

const ERROR_CODE_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR:
    'Data yang dimasukkan belum sesuai format. Periksa kembali kolom bertanda merah.',
  UNAUTHORIZED:
    'Email atau kata sandi salah, atau sesi Anda telah berakhir. Silakan masuk kembali.',
  NOT_FOUND: 'Data yang dicari tidak ditemukan di sistem.',
  AI_TIMEOUT:
    'Layanan cerdas AI atau OCR sedang memakan waktu lebih lama. Silakan coba lagi atau gunakan input manual.',
  AI_QUOTA_EXCEEDED:
    'Kuota layanan Gemini AI sedang penuh. Sistem menampilkan ringkasan cadangan berbasis aturan.',
  OCR_LOW_CONFIDENCE:
    'Sebagian teks pada nota kurang terbaca jelas. Periksa dan koreksi kolom secara manual sebelum menyimpan.',
};

type UnauthorizedHandler = (message: string) => void;
type ForbiddenHandler = () => void;

let onUnauthorizedCallback: UnauthorizedHandler | null = null;
let onForbiddenCallback: ForbiddenHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorizedCallback = typeof handler === 'function' ? handler : null;
}

export function setForbiddenHandler(handler: ForbiddenHandler | null): void {
  onForbiddenCallback = typeof handler === 'function' ? handler : null;
}

// Token CSRF hanya hidup di memori; nilai aslinya ada di cookie double-submit milik server.
let csrfToken: string | null = null;
let sessionExpired = false;

export function setCsrfToken(token: string | null | undefined): void {
  csrfToken = token ? String(token) : null;
}

export function clearCsrfToken(): void {
  csrfToken = null;
}

/** Flag sesi berakhir sekali pakai untuk banner `E-SESSION` di halaman Login (UC-A03). */
export function consumeSessionExpired(): boolean {
  const expired = sessionExpired;
  sessionExpired = false;
  return expired;
}

const MUTATION_METHODS = new Set(['post', 'put', 'patch', 'delete']);
const AUTH_PROBE_PATHS = /\/auth\/(login|me)(\/|\?|$)/;
const PASSWORD_CHANGE_PATH = /\/auth\/password(\/|\?|$)/;

const configuredBaseUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL).trim()
    : '';

const isDemoMode =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_DEMO_MODE === 'true';

const apiClient = axios.create({
  baseURL: configuredBaseUrl || 'http://localhost:4000/api/v1',
  timeout: BUSINESS_CONSTANTS.API_TIMEOUT_MS,
  // Sesi = cookie `HttpOnly` milik server; frontend tidak pernah menyimpan token.
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  // Mode simulasi hanya aktif bila VITE_DEMO_MODE=true; produksi selalu memanggil backend.
  adapter: isDemoMode
    ? (config) => {
        if (config.signal?.aborted) {
          const cancelErr = new axios.CanceledError('Permintaan dibatalkan oleh komponen.');
          return Promise.reject(cancelErr);
        }
        const offlineErr = new Error(
          'Mode simulasi lokal aktif (VITE_DEMO_MODE=true).'
        ) as AxiosError;
        offlineErr.config = config;
        offlineErr.isAxiosError = true;
        return Promise.reject(offlineErr);
      }
    : undefined,
});

apiClient.interceptors.request.use(
  (config) => {
    const method = String(config.method || 'get').toLowerCase();
    if (csrfToken && MUTATION_METHODS.has(method)) {
      config.headers.set('X-CSRF-Token', csrfToken);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

interface FieldErrorPayload {
  field: string;
  message: string;
}

interface ErrorPayload {
  code?: string;
  message?: string;
  data?: unknown;
  errors?: FieldErrorPayload[];
  meta?: { request_id?: string; timestamp?: string };
}

type ApiErrorWithDetails = ApiError & {
  errors?: FieldErrorPayload[];
  request_id?: string;
  retryAfterSeconds?: number;
};

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ErrorPayload>) => {
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      const canceledError = new Error('Permintaan dibatalkan.') as ApiError;
      canceledError.code = 'ERR_CANCELED';
      canceledError.status = 0;
      canceledError.isNetworkError = false;
      canceledError.isCanceled = true;
      return Promise.reject(canceledError);
    }

    const status = error.response?.status ?? 0;
    const payload = error.response?.data;
    const code = payload?.code || (status === 401 ? 'UNAUTHORIZED' : null);
    const isNetworkError = !error.response;
    const requestUrl = String(error.config?.url || '');
    // AC-02.2: 401 dari /auth/login (kredensial salah) atau /auth/me (inisialisasi) bukan sesi global.
    const isAuthProbe = AUTH_PROBE_PATHS.test(requestUrl);
    // UC-F02: 401 dari /auth/password karena sandi lama salah bukan sesi berakhir.
    const isCurrentPasswordRejection =
      PASSWORD_CHANGE_PATH.test(requestUrl) &&
      Boolean((payload?.data as { current_password_invalid?: boolean } | null | undefined)?.current_password_invalid);
    const isUnauthorized = status === 401 || code === 'UNAUTHORIZED';

    let mappedMessage =
      payload?.message ||
      (code && ERROR_CODE_MESSAGES[code]) ||
      (isNetworkError
        ? 'Tidak dapat terhubung ke server API. Menggunakan mode data lokal.'
        : error.message || 'Terjadi kesalahan pada sistem.');

    if (isUnauthorized && !isAuthProbe && !isCurrentPasswordRejection) {
      mappedMessage = describeError('UNAUTHORIZED').message;
      clearCsrfToken();
      sessionExpired = true;
      onUnauthorizedCallback?.(mappedMessage);
    } else if (status === 403 && code === 'FORBIDDEN') {
      // ENV-03: 403 "wajib ganti sandi" ditangani modal ganti sandi, bukan toast RBAC.
      const detail = payload?.data as { must_change_password?: boolean } | null | undefined;
      if (!detail?.must_change_password) onForbiddenCallback?.();
    }

    const normalizedError = new Error(mappedMessage) as ApiError;
    normalizedError.code = code || (isNetworkError ? 'NETWORK_OFFLINE' : 'UNKNOWN_ERROR');
    normalizedError.status = status;
    normalizedError.isNetworkError = isNetworkError;
    normalizedError.isCanceled = false;
    normalizedError.details = payload?.data ?? null;

    // Teruskan error field-level, request_id, dan Retry-After (429) dari envelope §2.1.
    const enriched = normalizedError as ApiErrorWithDetails;
    enriched.errors = Array.isArray(payload?.errors) ? payload.errors : [];
    enriched.request_id = payload?.meta?.request_id;
    const retryAfter = Number(error.response?.headers?.['retry-after']);
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      enriched.retryAfterSeconds = Math.round(retryAfter);
    }

    return Promise.reject(normalizedError);
  }
);

export function isApiError(error: unknown): error is ApiError {
  return error instanceof Error && 'isNetworkError' in error;
}

export function isRequestCanceled(error: unknown): boolean {
  return (
    axios.isCancel(error) ||
    (error instanceof Error &&
      ('isCanceled' in error
        ? Boolean((error as ApiError).isCanceled)
        : (error as ApiError).code === 'ERR_CANCELED'))
  );
}

export function getErrorMessageByCode(code: string, fallbackMessage?: string): string {
  return ERROR_CODE_MESSAGES[code] || fallbackMessage || 'Terjadi kesalahan pada sistem.';
}

export default apiClient;
