import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import LogoMark from '../components/LogoMark';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const ERROR_CODES = [
  {
    code: 'VALIDATION_ERROR',
    arti: 'Format input atau parameter tidak memenuhi aturan validasi Joi.',
    solusi: 'Periksa kolom bertanda merah (seperti email, kata sandi, atau harga jual) lalu kirim ulang.',
  },
  {
    code: 'UNAUTHORIZED',
    arti: 'Token JWT tidak ditemukan, tidak cocok, atau sesi login kedaluwarsa.',
    solusi: 'Masuk ulang di halaman /login menggunakan akun Pemilik atau Admin/Kasir yang terdaftar.',
  },
  {
    code: 'ACCOUNT_INACTIVE',
    arti: 'Akun pengguna sedang dinonaktifkan di database.',
    solusi: 'Hubungi Pemilik Azrya Batik untuk mengaktifkan kembali status akun Anda.',
  },
  {
    code: 'RATE_LIMITED',
    arti: 'Terlalu banyak percobaan masuk yang gagal dalam waktu singkat.',
    solusi: 'Tunggu beberapa menit hingga batas percobaan pulih sebelum mencoba masuk kembali.',
  },
  {
    code: 'FORBIDDEN',
    arti: 'Aksi dibatasi khusus untuk akun Pemilik (Anik Suprapti), misalnya hapus data atau ubah master sensitif.',
    solusi: 'Masuk sebagai Pemilik atau hubungi Pemilik sebelum menjalankan aksi tersebut.',
  },
  {
    code: 'CONFLICT',
    arti: 'Data masih terhubung pada transaksi POS atau resep HPP aktif sehingga dilindungi integritas relasi database.',
    solusi: 'Lepaskan atau hapus keterkaitan transaksi/resep terkait terlebih dahulu lalu ulangi.',
  },
  {
    code: 'OCR_LOW_CONFIDENCE',
    arti: 'Skor keyakinan pembacaan nota di bawah ambang batas 75%.',
    solusi: 'Periksa kolom bertanda kuning (Perlu Verifikasi), koreksi angka, lalu tekan Verifikasi & Simpan.',
  },
  {
    code: 'AI_TIMEOUT',
    arti: 'Layanan AI Gemini atau FastAPI melewati batas waktu tunggu.',
    solusi: 'Gunakan mode Input Pengeluaran Manual untuk nota atau lihat Ringkasan otomatis tanpa AI.',
  },
  {
    code: 'AI_QUOTA_EXCEEDED',
    arti: 'Kuota harian API Gemini AI sedang habis.',
    solusi: 'Sistem otomatis beralih ke ringkasan deterministik tanpa mengganggu operasional kasir.',
  },
];

export default function GuidePage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isLoggedIn = Boolean(user);
  const isOwner = user?.role === 'owner';

  const content = (
    <>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
            Dokumentasi Operasional · Azrya Batik
          </span>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-semibold tracking-tight">
            Panduan Pengguna Interaktif Azrya Batik
          </h1>
          <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Langkah operasional untuk Pemilik (Anik Suprapti) dan Admin/Kasir dalam mencatat penjualan, memindai nota, menghitung HPP, dan membaca rekomendasi stok.
          </p>
        </div>
        {!isLoggedIn && (
          <Link
            to="/login"
            className="min-h-[44px] w-fit inline-flex items-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 font-label text-[13px] font-medium hover:bg-deep-emerald active:scale-[0.985] transition-[background-color,transform] duration-state-change ease-azrya shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
            <span>Kembali ke Login</span>
          </Link>
        )}
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <article className="ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-light-primary dark:text-dark-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">point_of_sale</span>
              <h2 className="font-headline text-[18px] font-semibold">1. POS Penjualan Bergambar</h2>
            </div>
            <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pilih kartu motif batik, tentukan segmen (B2G/B2B/B2C) dan status bayar (Lunas/DP/Belum Bayar). Jika harga tawar lebih rendah dari HPP unit, peringatan merah muncul otomatis sebelum disimpan.
            </p>
          </div>
          <Link
            to={isLoggedIn ? '/pos' : '/login'}
            className="min-h-[44px] w-fit inline-flex items-center gap-1.5 font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
          >
            <span>{isLoggedIn ? 'Buka POS Penjualan' : 'Masuk untuk membuka modul'}</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-sogan-text dark:text-amber-300">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">receipt_long</span>
              <h2 className="font-headline text-[18px] font-semibold">2. Scan Nota OCR &amp; Verifikasi</h2>
            </div>
            <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Unggah foto nota pembelian Kain Mori atau Lilin Malam. Item dengan keyakinan rendah ditandai <strong>Perlu Verifikasi</strong>; koreksi angka lalu simpan untuk memperbarui harga rata-rata tertimbang (WMA).
            </p>
          </div>
          <Link
            to={isLoggedIn ? '/expenses/scan' : '/login'}
            className="min-h-[44px] w-fit inline-flex items-center gap-1.5 font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
          >
            <span>{isLoggedIn ? 'Buka Scan Nota OCR' : 'Masuk untuk membuka modul'}</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-light-primary dark:text-dark-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">calculate</span>
              <h2 className="font-headline text-[18px] font-semibold">3. Kalkulator HPP Dinamis</h2>
            </div>
            <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Menghitung biaya Bahan Baku (termasuk faktor susut % dan jumlah celupan), TKL (nyanting, warna, lorod), serta BOP (penyusutan alat, energi, kemasan) dibagi Yield untuk menentukan Harga Saran.
            </p>
          </div>
          {!isLoggedIn ? (
            <Link
              to="/login"
              className="min-h-[44px] w-fit inline-flex items-center gap-1.5 font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
            >
              <span>Masuk untuk membuka modul</span>
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
            </Link>
          ) : isOwner ? (
            <Link
              to="/hpp-calculator"
              className="min-h-[44px] w-fit inline-flex items-center gap-1.5 font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
            >
              <span>Buka Kalkulator HPP</span>
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
            </Link>
          ) : (
            <span className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Khusus akun Pemilik (Anik Suprapti).
            </span>
          )}
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-light-primary dark:text-dark-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">inventory_2</span>
              <h2 className="font-headline text-[18px] font-semibold">4. Master Data, Kamus &amp; Provenance</h2>
            </div>
            <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Lencana <strong>ASLI</strong> menandai transaksi operasional toko, sedangkan <strong>SINTETIS</strong> menandai data simulasi pelatihan forecast stok Kain Mori (meter) dan Lilin Malam (kg).
            </p>
          </div>
          <Link
            to={isLoggedIn ? '/inventory' : '/login'}
            className="min-h-[44px] w-fit inline-flex items-center gap-1.5 font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
          >
            <span>{isLoggedIn ? 'Buka Master & Kamus Data' : 'Masuk untuk membuka modul'}</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </article>
      </section>

      {/* Error Recovery Reference Table */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-3">
        <h2 className="font-headline text-[18px] font-semibold">Daftar Kode Error Standar &amp; Langkah Perbaikan</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-body text-[13px]">
            <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
              <tr>
                <th className="px-3 py-2.5 font-label text-[12px] font-semibold">Kode Error</th>
                <th className="px-3 py-2.5 font-label text-[12px] font-semibold">Penyebab</th>
                <th className="px-3 py-2.5 font-label text-[12px] font-semibold">Langkah Perbaikan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {ERROR_CODES.map((row) => (
                <tr key={row.code}>
                  <td className="px-3 py-2.5 font-mono text-[12px] font-semibold">{row.code}</td>
                  <td className="px-3 py-2.5">{row.arti}</td>
                  <td className="px-3 py-2.5">{row.solusi}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Privacy Notice */}
      <section className="bg-deep-forest text-on-deep-forest rounded-md p-5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">verified_user</span>
          <h2 className="font-headline text-[18px] font-semibold">Komitmen Zero Sensitive Data</h2>
        </div>
        <p className="font-body text-[14px] text-light-outline">
          Sistem Azrya Batik tidak pernah menyimpan PIN/password perbankan, nomor rekening sensitif, atau NIK pelanggan. Seluruh unggahan CSV/Excel otomatis menyaring kolom sensitif sebelum disimpan ke database.
        </p>
      </section>
    </>
  );

  if (isLoggedIn) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col">
      <header className="bg-deep-forest text-on-deep-forest px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 border-b border-white/10">
        <Link to="/login" className="inline-flex items-center gap-3">
          <LogoMark size="md" />
          <div className="flex flex-col">
            <span className="font-headline text-[15px] font-semibold tracking-tight text-on-deep-forest">
              AZRYA BATIK
            </span>
            <span className="font-mono text-[12px] text-white/75">
              Panduan Sistem ERP &amp; Keamanan
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          className="min-h-[44px] min-w-[44px] rounded bg-deep-emerald/80 hover:bg-deep-emerald text-on-deep-emerald flex items-center justify-center border border-white/10 transition-colors duration-state-change ease-azrya"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            {theme === 'dark' ? 'light_mode' : 'dark_mode'}
          </span>
        </button>
      </header>
      <main className="w-full max-w-5xl mx-auto p-4 sm:p-8 flex flex-col gap-6 animate-page-enter">
        {content}
      </main>
    </div>
  );
}
