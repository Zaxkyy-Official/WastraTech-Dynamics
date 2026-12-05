import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { extractErrorInfo } from '../lib/api';
import LogoMark from '../components/LogoMark';

export default function LoginPage() {
  const { user, login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorBox, setErrorBox] = useState(null);
  const [sessionNotice, setSessionNotice] = useState('');

  useEffect(() => {
    try {
      if (sessionStorage.getItem('azrya_session_expired') === '1') {
        sessionStorage.removeItem('azrya_session_expired');
        setSessionNotice('Sesi login Anda telah kedaluwarsa. Silakan masuk kembali untuk melanjutkan.');
      }
    } catch (_) {
      // Abaikan jika sessionStorage tidak tersedia
    }
  }, []);

  if (user) {
    return <Navigate to={user.role === 'owner' ? '/dashboard' : '/pos'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorBox({
        code: 'VALIDATION_ERROR',
        message: 'Email terdaftar dan kata sandi wajib diisi.',
        step: 'Lengkapi kedua kolom sebelum menekan tombol Masuk ke Workspace.',
      });
      return;
    }

    setSubmitting(true);
    setErrorBox(null);
    setSessionNotice('');
    try {
      const loggedUser = await login(cleanEmail, password);
      showToast(`Selamat datang kembali, ${loggedUser.nama}.`);
      navigate(loggedUser.role === 'owner' ? '/dashboard' : '/pos');
    } catch (err) {
      setErrorBox(extractErrorInfo(err, 'Email atau kata sandi tidak sesuai.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Brand Panel (Crafted Heritage Ledger - Deep Forest Emerald) */}
      <aside className="lg:col-span-5 bg-deep-forest text-on-deep-forest p-6 sm:p-8 lg:p-10 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto flex flex-col justify-between gap-6 border-r border-white/10">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="inline-flex items-center gap-3.5">
              <LogoMark size="lg" />
              <div className="flex flex-col gap-0.5">
                <span className="font-headline text-[18px] font-semibold tracking-tight text-on-deep-forest">
                  AZRYA BATIK
                </span>
                <span className="font-mono text-[12px] text-white/70">
                  Probolinggo | A26-CS087
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="min-h-[44px] min-w-[44px] rounded bg-deep-emerald/75 hover:bg-deep-emerald text-on-deep-emerald flex items-center justify-center border border-white/10 transition-colors duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {theme === 'dark' ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-3 max-w-md">
            <span className="font-mono text-[12px] text-amber-300">
              Buku Kas &amp; Produksi Atelier
            </span>
            <h1 className="font-headline text-[26px] lg:text-[32px] leading-[1.18] font-semibold tracking-tight text-on-deep-forest">
              Manajemen Keuangan, HPP &amp; Stok Batik Tulis
            </h1>
            <p className="font-body text-[14px] leading-6 text-white/75">
              Pencatatan arus kas UMKM Azrya Batik bersama WastraTech Dynamics: pemindaian nota OCR, kalkulasi HPP dinamis, serta rekomendasi stok Kain Mori dan Lilin Malam.
            </p>
          </div>
        </div>

        {/* Ringkasan Kapabilitas Inti Platform */}
        <div className="flex flex-col gap-2.5">
          {[
            {
              icon: 'calculate',
              title: 'Kalkulator HPP Dinamis & WMA Bahan',
              desc: 'Perhitungan BB, TKL nyanting-pewarnaan-ngelorod, BOP, dan harga saran margin.',
            },
            {
              icon: 'receipt_long',
              title: 'OCR Nota Pengeluaran + Verifikasi',
              desc: 'Ekstraksi belanja pemasok otomatis dengan pembaruan stok dan harga rata-rata.',
            },
            {
              icon: 'monitoring',
              title: 'Forecast Kain Mori & Lilin Malam',
              desc: 'Prediksi kebutuhan 14 hari beserta safety stock dan analisis segmen B2G/B2B/B2C.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded bg-deep-emerald/55 border border-white/10 px-4 py-3 flex items-start gap-3"
            >
              <span className="material-symbols-outlined text-[18px] w-5 text-center text-amber-300 mt-0.5 shrink-0" aria-hidden="true">
                {item.icon}
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-[13px] font-semibold text-on-deep-forest">
                  {item.title}
                </span>
                <span className="font-body text-[12px] leading-5 text-white/70">
                  {item.desc}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-md bg-deep-emerald/75 p-4 border border-white/10 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-on-deep-emerald">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              shield_lock
            </span>
            <span className="font-label text-[13px] font-semibold">
              Zero Sensitive Data &amp; Privasi UMKM
            </span>
          </div>
          <p className="font-body text-[12px] leading-5 text-white/75">
            Sistem tidak menyimpan PIN perbankan, nomor rekening sensitif, atau PII pelanggan. Sesi diamankan dengan enkripsi bcrypt, token JWT, dan pembatasan peran.
          </p>
        </div>
      </aside>

      {/* Sign-in Form Panel */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md ledger-card animate-page-enter bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-6 sm:p-8 flex flex-col gap-6">
          <header className="flex flex-col gap-1.5 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
            <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
              Akses Workspace Internal
            </span>
            <h2 className="font-headline text-[22px] font-semibold">Masuk ke Sistem Azrya Batik</h2>
            <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Masukkan email terdaftar dan kata sandi akun Anda untuk melanjutkan.
            </p>
          </header>

          {sessionNotice && (
            <div
              className="rounded bg-warning-container text-on-warning-container border border-sogan-gold/30 dark:bg-amber-950/70 dark:text-amber-100 px-3.5 py-2.5 flex items-start gap-2.5"
              role="status"
            >
              <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
                schedule
              </span>
              <span className="font-body text-[13px]">{sessionNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-semibold">Email Terdaftar</span>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  mail
                </span>
                <input
                  id="email-input"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@azryabatik.id"
                  required
                  className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface pl-10 pr-3 py-2.5 font-body text-[14px] transition-colors duration-state-change ease-azrya focus:border-light-primary dark:focus:border-dark-primary"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-semibold">Kata Sandi</span>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  lock
                </span>
                <input
                  id="password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  required
                  className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface pl-10 pr-12 py-2.5 font-body text-[14px] transition-colors duration-state-change ease-azrya focus:border-light-primary dark:focus:border-dark-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                  className="absolute right-0 min-h-[44px] min-w-[44px] flex items-center justify-center rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors duration-state-change ease-azrya"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            {errorBox && (
              <div
                className="rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border border-light-error/25 p-3 flex items-start gap-2.5 animate-tab-panel"
                role="alert"
              >
                <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
                  error
                </span>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-[13px] font-semibold">
                    {errorBox.message} ({errorBox.code})
                  </span>
                  <span className="font-body text-[12px]">{errorBox.step}</span>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2.5 font-label text-[14px] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-deep-emerald active:scale-[0.985] disabled:opacity-60 mt-1 transition-[background-color,transform] duration-state-change ease-azrya"
            >
              {submitting ? (
                <span
                  className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  login
                </span>
              )}
              <span>{submitting ? 'Memverifikasi Sesi...' : 'Masuk ke Workspace'}</span>
            </button>
          </form>

          <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
            <Link
              to="/guide"
              className="min-h-[44px] inline-flex items-center gap-1.5 font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                menu_book
              </span>
              <span>Panduan Pengguna</span>
            </Link>
            <span className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Akses sesuai peran akun terdaftar
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
