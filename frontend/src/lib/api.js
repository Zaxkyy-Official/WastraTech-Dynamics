import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

export const STREAMLIT_URL =
  import.meta.env.VITE_STREAMLIT_URL || 'http://localhost:8501';

export function resolveImageUrl(url, fallback = '/products/sekar-jagad.svg') {
  if (!url) return fallback;
  const trimmed = String(url).trim();
  if (!trimmed) return fallback;
  if (/^(https?:|data:image\/|blob:)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/uploads/')) return `${API_ORIGIN}${trimmed}`;
  return trimmed;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('azrya_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const code = error?.response?.data?.code;
    const isLoginEndpoint = error?.config?.url?.includes('/auth/login');

    if (status === 401 && !isLoginEndpoint) {
      localStorage.removeItem('azrya_token');
      localStorage.removeItem('azrya_user');
      try {
        sessionStorage.setItem('azrya_session_expired', '1');
      } catch (_) {
        // Abaikan jika sessionStorage tidak tersedia pada browser
      }
      window.dispatchEvent(new CustomEvent('azrya:unauthorized', { detail: { code } }));
    }
    return Promise.reject(error);
  },
);

const RECOVERY_HINTS = {
  VALIDATION_ERROR: 'Periksa kembali nilai kolom yang ditandai merah lalu kirim ulang.',
  UNAUTHORIZED: 'Masuk ulang menggunakan akun Pemilik atau Admin/Kasir yang terdaftar.',
  ACCOUNT_INACTIVE: 'Hubungi Pemilik Azrya Batik untuk mengaktifkan kembali akun Anda.',
  RATE_LIMITED: 'Tunggu beberapa menit sebelum mencoba masuk kembali demi keamanan akun.',
  FORBIDDEN: 'Halaman atau aksi ini khusus untuk akun Pemilik (Anik Suprapti).',
  NOT_FOUND: 'Muat ulang daftar data terbaru karena item mungkin telah berubah.',
  CONFLICT:
    'Data masih terhubung dengan transaksi POS atau resep HPP aktif. Lepaskan keterkaitan tersebut sebelum menghapus.',
  AI_TIMEOUT: 'Gunakan mode Input Pengeluaran Manual atau muat ulang ringkasan otomatis.',
  AI_QUOTA_EXCEEDED: 'Sistem otomatis menampilkan ringkasan tanpa AI selama kuota dipulihkan.',
  OCR_LOW_CONFIDENCE: 'Periksa dan koreksi angka pada baris bertanda kuning sebelum menyimpan.',
};

export function extractErrorInfo(error, fallbackMessage = 'Terjadi kendala saat memproses permintaan.') {
  if (error?.code === 'ECONNABORTED') {
    return {
      code: 'AI_TIMEOUT',
      message: 'Koneksi ke server melewati batas waktu.',
      step: 'Periksa apakah server backend (port 4000) aktif, lalu coba lagi.',
      data: null,
    };
  }
  const respData = error?.response?.data;
  const code = respData?.code || (error?.response ? 'INTERNAL_ERROR' : 'NETWORK_ERROR');
  const message =
    respData?.message ||
    (error?.response
      ? fallbackMessage
      : 'Tidak dapat terhubung ke API backend. Pastikan layanan backend berjalan.');
  const step =
    RECOVERY_HINTS[code] || 'Coba ulangi aksi beberapa saat lagi atau cek koneksi jaringan.';
  return {
    code,
    message,
    step,
    data: respData?.data || null,
  };
}

export default api;
