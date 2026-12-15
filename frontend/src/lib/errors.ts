import type { ApiCode, FieldError } from '../types/api';

export type ExtendedErrorCode = ApiCode | 'NETWORK_ERROR' | 'TIMEOUT_ERROR' | 'UI_CRASH';
export type ErrorFeedbackType = 'inline' | 'toast' | 'banner' | 'modal' | 'page' | 'boundary';

export interface ErrorDescriptor {
  title: string;
  message: string;
  recovery: string;
  feedbackType: ErrorFeedbackType;
}

export interface ErrorDescriptionOptions {
  retryAfterSeconds?: number;
  entity?: string;
  relation?: string;
  count?: number;
}

type ErrorCodeKey = Exclude<ExtendedErrorCode, 'OK'>;

const DESCRIPTORS: Record<ErrorCodeKey, ErrorDescriptor> = {
  VALIDATION_ERROR: {
    title: 'Data belum valid',
    message: 'Kolom ini wajib diisi.',
    recovery: 'Periksa kolom bertanda merah, perbaiki, lalu kirim ulang.',
    feedbackType: 'inline',
  },
  UNAUTHORIZED: {
    title: 'Sesi berakhir',
    message: 'Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan.',
    recovery: 'Masuk kembali, lalu ulangi pekerjaan yang tadi.',
    feedbackType: 'banner',
  },
  ACCOUNT_INACTIVE: {
    title: 'Akun nonaktif',
    message: 'Akun Anda sedang dinonaktifkan. Hubungi Pemilik Azrya Batik untuk pengaktifan kembali.',
    recovery: 'Hubungi Pemilik; tidak ada percobaan ulang otomatis.',
    feedbackType: 'page',
  },
  FORBIDDEN: {
    title: 'Akses ditolak',
    message: 'Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik.',
    recovery: 'Kembali ke halaman yang tersedia untuk peran Anda.',
    feedbackType: 'page',
  },
  NOT_FOUND: {
    title: 'Data tidak ditemukan',
    message: 'Data yang Anda buka sudah tidak tersedia (mungkin telah dihapus). Daftar akan dimuat ulang.',
    recovery: 'Muat ulang daftar atau kembali ke halaman sebelumnya.',
    feedbackType: 'toast',
  },
  CONFLICT: {
    title: 'Data masih terhubung',
    message: 'Data tidak dapat diubah karena masih digunakan oleh data lain.',
    recovery: 'Lepaskan keterkaitannya terlebih dahulu, lalu coba lagi.',
    feedbackType: 'modal',
  },
  FILE_TOO_LARGE: {
    title: 'Berkas terlalu besar',
    message: 'Ukuran berkas melebihi batas. Maksimal 3 MB untuk gambar produk atau 5 MB untuk nota/impor. Kompres lalu unggah ulang.',
    recovery: 'Kompres berkas atau pilih berkas yang lebih kecil.',
    feedbackType: 'inline',
  },
  UNSUPPORTED_MEDIA_TYPE: {
    title: 'Format tidak didukung',
    message: 'Format berkas tidak didukung. Gunakan JPG, PNG, WEBP, atau .xlsx/.xls/.csv.',
    recovery: 'Pilih berkas dengan format yang didukung.',
    feedbackType: 'inline',
  },
  RATE_LIMITED: {
    title: 'Terlalu banyak percobaan',
    message: 'Terlalu banyak percobaan. Coba lagi dalam beberapa saat.',
    recovery: 'Tunggu sebentar; tombol aktif kembali setelah hitung mundur.',
    feedbackType: 'banner',
  },
  AI_TIMEOUT: {
    title: 'Layanan AI lambat merespons',
    message: 'Permintaan melebihi batas waktu. Server mungkin sedang sibuk. Silakan coba lagi.',
    recovery: 'Coba lagi, atau lanjutkan dengan input manual.',
    feedbackType: 'banner',
  },
  AI_QUOTA_EXCEEDED: {
    title: 'Kuota AI habis',
    message: 'Kuota layanan AI habis. Sistem menampilkan ringkasan otomatis tanpa AI.',
    recovery: 'Gunakan ringkasan otomatis atau input manual sampai kuota pulih.',
    feedbackType: 'banner',
  },
  AI_UNAVAILABLE: {
    title: 'Layanan AI tidak tersedia',
    message: 'Layanan AI sedang tidak tersedia. Anda tetap dapat mengisi data secara manual atau memakai draf yang disiapkan.',
    recovery: 'Pakai input manual atau draf yang disiapkan.',
    feedbackType: 'banner',
  },
  OCR_LOW_CONFIDENCE: {
    title: 'Nota perlu diperiksa',
    message: 'Beberapa baris perlu diperiksa. Angka bertanda kuning belum tentu benar.',
    recovery: 'Koreksi baris bertanda kuning sebelum menyimpan.',
    feedbackType: 'inline',
  },
  STORAGE_ERROR: {
    title: 'Penyimpanan foto bermasalah',
    message: 'Penyimpanan foto sedang tidak tersedia. Foto lama tetap dipakai. Silakan coba lagi.',
    recovery: 'Coba lagi; data utama tetap bisa disimpan tanpa foto baru.',
    feedbackType: 'banner',
  },
  INTERNAL_ERROR: {
    title: 'Kendala teknis',
    message: 'Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi.',
    recovery: 'Coba lagi; jika berulang, hubungi Pemilik dengan kode referensi.',
    feedbackType: 'page',
  },
  NETWORK_ERROR: {
    title: 'Koneksi terputus',
    message: 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi.',
    recovery: 'Periksa jaringan, lalu tekan Coba Lagi.',
    feedbackType: 'banner',
  },
  TIMEOUT_ERROR: {
    title: 'Permintaan habis waktu',
    message: 'Permintaan melebihi batas waktu. Server mungkin sedang sibuk. Silakan coba lagi.',
    recovery: 'Coba lagi dengan koneksi yang stabil.',
    feedbackType: 'banner',
  },
  UI_CRASH: {
    title: 'Tampilan bermasalah',
    message: 'Terjadi kesalahan tak terduga pada tampilan. Muat ulang halaman untuk melanjutkan.',
    recovery: 'Muat ulang halaman; data server tidak berubah.',
    feedbackType: 'boundary',
  },
};

export function isExtendedErrorCode(code: unknown): code is ErrorCodeKey {
  return typeof code === 'string' && code in DESCRIPTORS;
}

export function describeError(
  code: ExtendedErrorCode | string | null | undefined,
  options: ErrorDescriptionOptions = {},
): ErrorDescriptor {
  const key = isExtendedErrorCode(code) ? code : 'INTERNAL_ERROR';
  const base = DESCRIPTORS[key] || DESCRIPTORS.INTERNAL_ERROR;

  if (key === 'RATE_LIMITED') {
    const seconds = Math.max(1, Math.round(options.retryAfterSeconds || 60));
    return { ...base, message: `Terlalu banyak percobaan. Coba lagi dalam ${seconds} detik.` };
  }
  if (key === 'CONFLICT') {
    const entity = options.entity || 'Data';
    const relation = options.relation || 'data lain';
    const count = options.count;
    const message = count
      ? `${entity} tidak dapat dihapus karena masih digunakan pada ${count} ${relation}. Lepaskan keterkaitannya terlebih dahulu.`
      : `${entity} dengan kode/nama ini sudah terdaftar atau masih digunakan. Gunakan nilai lain atau lepaskan keterkaitannya.`;
    return { ...base, message };
  }
  return base;
}

// Ekstraksi error field-level dari envelope backend { errors: [{ field, message }] }.
export function extractFieldErrors(payload: unknown): FieldError[] {
  if (!payload || typeof payload !== 'object') return [];
  const raw = (payload as { errors?: unknown }).errors;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const field = (item as { field?: unknown }).field;
    const message = (item as { message?: unknown }).message;
    if (typeof field !== 'string' || typeof message !== 'string') return [];
    return [{ field, message }];
  });
}

export function fieldErrorMessage(errors: FieldError[], field: string): string | null {
  const found = errors.find((item) => item.field === field || item.field.endsWith(`.${field}`));
  return found ? found.message : null;
}
