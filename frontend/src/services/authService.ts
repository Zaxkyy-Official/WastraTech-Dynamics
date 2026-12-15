import { API_ENDPOINTS, BUSINESS_CONSTANTS } from '../constants';
import type { ApiError, ApiResponse, User } from '../types';
import apiClient, { isApiError, setCsrfToken } from './apiClient';

interface LoginCredentials {
  email: string;
  password: string;
}

export interface SessionPayload {
  user: User;
  /** Token CSRF dari server; hanya disimpan di memori (bukan localStorage). */
  csrf_token?: string;
}

/** Akun demo hanya hidup saat build dengan `VITE_DEMO_MODE=true` (tanpa backend). */
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';
const DEMO_CSRF_TOKEN = 'demo-csrf-token';

const DEMO_USERS: Record<string, User> = {
  'owner@azryabatik.id': {
    id: 'USR-01',
    nama: 'Ibu Azrya (Pemilik UMKM)',
    email: 'owner@azryabatik.id',
    role: 'owner',
  },
  'kasir@azryabatik.id': {
    id: 'USR-02',
    nama: 'Sandi (Admin / Kasir Galeri)',
    email: 'kasir@azryabatik.id',
    role: 'cashier',
  },
};

export async function loginRequest(
  { email, password }: LoginCredentials,
  signal?: AbortSignal
): Promise<SessionPayload> {
  try {
    const response = await apiClient.post<ApiResponse<SessionPayload>>(
      API_ENDPOINTS.AUTH_LOGIN,
      { email, password },
      { signal }
    );
    const session = response.data.data;
    setCsrfToken(session.csrf_token);
    return session;
  } catch (error) {
    if (DEMO_MODE && isApiError(error) && error.isNetworkError) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const matched = DEMO_USERS[normalizedEmail];
      if (!matched || password !== BUSINESS_CONSTANTS.DEMO_PASSWORD) {
        const authErr = new Error(
          'Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda.'
        ) as ApiError;
        authErr.code = 'UNAUTHORIZED';
        authErr.status = 401;
        authErr.isNetworkError = false;
        throw authErr;
      }
      setCsrfToken(DEMO_CSRF_TOKEN);
      return { user: matched, csrf_token: DEMO_CSRF_TOKEN };
    }
    throw error;
  }
}

/** Inisialisasi sesi: cookie `HttpOnly` diverifikasi server, profil & CSRF diisi ke memori. */
export async function fetchCurrentUser(signal?: AbortSignal): Promise<SessionPayload> {
  const response = await apiClient.get<ApiResponse<SessionPayload>>(API_ENDPOINTS.AUTH_ME, {
    signal,
  });
  const session = response.data.data;
  setCsrfToken(session.csrf_token);
  return session;
}

export async function logoutRequest(): Promise<void> {
  await apiClient.post(API_ENDPOINTS.AUTH_LOGOUT);
}

/** ENV-03 & UC-F02: ganti sandi wajib/mandiri; server menaikkan token_version → sesi lama dicabut. */
export async function changePasswordRequest(payload: {
  current_password: string;
  new_password: string;
  confirm_password?: string;
}): Promise<void> {
  await apiClient.post(API_ENDPOINTS.AUTH_CHANGE_PASSWORD, payload);
}
