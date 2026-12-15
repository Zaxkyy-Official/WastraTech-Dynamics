import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LifeBuoy,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { BatikDarkBackdrop } from '../components/ui/BatikOrnaments';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { BUSINESS_CONSTANTS } from '../constants';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { describeError } from '../lib/errors';
import { ROUTES } from '../routes/routeConfig';
import { consumeSessionExpired } from '../services/apiClient';
import type { ApiError, User } from '../types';
import { cn } from '../utils/cn';

interface LoginPageProps {
  onLoginSuccess?: (user: User) => void;
}

interface LoginFormErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 128;
/** Tombol akun demo hanya untuk build `VITE_DEMO_MODE=true`; build biasa tanpa prefill. */
const SHOW_DEMO_TOOLS = import.meta.env.VITE_DEMO_MODE === 'true';

function validateEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Email dan kata sandi wajib diisi.';
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Format email tidak valid. Contoh: owner@azryabatik.id';
  }
  return undefined;
}

function validatePassword(value: string): string | undefined {
  if (!value) return 'Email dan kata sandi wajib diisi.';
  if (value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) {
    return `Kata sandi harus ${PASSWORD_MIN}–${PASSWORD_MAX} karakter.`;
  }
  return undefined;
}

function focusField(field: keyof LoginFormErrors): void {
  document.getElementById(`login-${field}`)?.focus();
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const { login, user } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [formErrors, setFormErrors] = useState<LoginFormErrors>({});
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);
  const [showSessionExpired, setShowSessionExpired] = useState(false);

  // Banner `E-SESSION` sekali pakai setelah redirect dari interceptor 401 (UC-A03).
  useEffect(() => {
    if (consumeSessionExpired()) setShowSessionExpired(true);
  }, []);

  // Hitung mundur 429 `E-LIMIT`; input pengguna tetap dipertahankan.
  useEffect(() => {
    if (retryAfter <= 0) return undefined;
    const timer = window.setTimeout(() => setRetryAfter((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfter]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setApiError('');

    const errors: LoginFormErrors = {
      email: validateEmail(email),
      password: validatePassword(password),
    };
    setFormErrors(errors);

    const firstInvalid = errors.email ? 'email' : errors.password ? 'password' : null;
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }
    if (retryAfter > 0) return;

    setIsSubmitting(true);
    try {
      const session = await login({ email: email.trim(), password });
      const roleLabel = session.user.role === 'owner' ? 'Pemilik UMKM' : 'Admin / Kasir';
      showToast(
        `Selamat datang, ${session.user.nama}. Sesi aktif sebagai ${roleLabel}.`,
        'success'
      );
      onLoginSuccess?.(session.user);
    } catch (error) {
      const apiFailure = error as Partial<ApiError> & { retryAfterSeconds?: number };
      if (apiFailure.code === 'RATE_LIMITED') {
        setRetryAfter(Math.max(1, Number(apiFailure.retryAfterSeconds) || 60));
      } else {
        setApiError(
          error instanceof Error && error.message
            ? error.message
            : describeError(apiFailure.code).message
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFillDemoAccount = (targetRole: 'owner' | 'cashier') => {
    setApiError('');
    setFormErrors({});
    setEmail(targetRole === 'owner' ? 'owner@azryabatik.id' : 'kasir@azryabatik.id');
    setPassword(BUSINESS_CONSTANTS.DEMO_PASSWORD);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-soga-600/40 bg-white shadow-elevated lg:grid-cols-12">
        <div className="relative overflow-hidden bg-forest-900 p-6 text-canvas-50 sm:p-8 lg:col-span-5">
          <BatikDarkBackdrop />
          <div className="relative z-10 flex h-full flex-col justify-between gap-6">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-soga-600/50 bg-forest-800 p-1.5">
                  <img
                    src="/assets/logo_azrya_batik.png"
                    alt="Logo Azrya Batik"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <p className="font-display text-lg font-bold tracking-wider">
                    AZRYA BATIK
                  </p>
                  <p className="text-xs text-soga-400">Probolinggo</p>
                </div>
              </div>

              <h1 className="font-display mt-8 text-2xl font-bold leading-snug text-canvas-50">
                Masuk ke ruang kerja
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-sage-200/90">
                Menu yang tampil menyesuaikan peran Anda, Pemilik atau Kasir.
              </p>
            </div>

            <div className="space-y-2.5 rounded-xl border border-soga-600/35 bg-forest-800/80 p-4 text-xs text-sage-200">
              <p className="font-semibold uppercase tracking-wider text-soga-400">
                Hak akses
              </p>
              <p>
                <strong>Pemilik:</strong> semua menu, termasuk Kalkulator HPP dan Laporan.
              </p>
              <p>
                <strong>Kasir:</strong> menu Kasir dan Nota Belanja.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-forest-900">Masuk</h2>
            {user ? (
              <span className="rounded-full border border-sage-400/70 bg-sage-200/40 px-3 py-1 text-xs font-semibold text-forest-900">
                Aktif: {user.email}
              </span>
            ) : null}
          </div>

          {showSessionExpired ? (
            <div
              role="status"
              className="mt-4 flex items-start gap-3 rounded-xl border border-warning-400 bg-warning-100 p-4 text-sm text-warning-900"
            >
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{describeError('UNAUTHORIZED').title}</p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  {describeError('UNAUTHORIZED').message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSessionExpired(false)}
                aria-label="Tutup pemberitahuan sesi berakhir"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-warning-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {retryAfter > 0 ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-3 rounded-xl border border-warning-400 bg-warning-100 p-4 text-sm text-warning-900"
            >
              <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">{describeError('RATE_LIMITED').title}</p>
                <p className="mt-0.5">
                  {describeError('RATE_LIMITED', { retryAfterSeconds: retryAfter }).message}
                </p>
                <p className="mt-0.5 text-xs">{describeError('RATE_LIMITED').recovery}</p>
              </div>
            </div>
          ) : apiError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-3 rounded-xl border border-danger-300 bg-danger-50 p-4 text-sm text-danger-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger-700" />
              <div>
                <p className="font-semibold">Gagal masuk</p>
                <p className="mt-0.5 text-danger-800">{apiError}</p>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <Input
              id="login-email"
              type="email"
              label="Alamat Email"
              placeholder="owner@azryabatik.id"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() =>
                setFormErrors((prev) => ({ ...prev, email: validateEmail(email) }))
              }
              error={formErrors.email}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-forest-900"
              >
                Kata Sandi
              </label>
              <div
                className={cn(
                  'flex min-h-11 items-center rounded-lg border bg-white px-3 focus-within:ring-2 focus-within:ring-soga-700',
                  formErrors.password ? 'border-danger-600' : 'border-soga-400/70'
                )}
              >
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => {
                    setCapsLock(false);
                    setFormErrors((prev) => ({
                      ...prev,
                      password: validatePassword(password),
                    }));
                  }}
                  onKeyDown={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                  onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                  aria-invalid={Boolean(formErrors.password)}
                  aria-describedby={capsLock ? 'login-password-capslock' : undefined}
                  className="w-full bg-transparent py-2 text-base text-forest-900 focus:outline-none"
                  placeholder="Masukkan kata sandi"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  aria-pressed={showPassword}
                  className="flex h-11 w-11 items-center justify-center rounded-md text-forest-800 hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {capsLock ? (
                <p
                  id="login-password-capslock"
                  role="status"
                  className="text-[11px] font-medium text-warning-900"
                >
                  Caps Lock aktif
                </p>
              ) : null}
              {formErrors.password ? (
                <p role="alert" className="text-xs font-medium text-danger-700">
                  {formErrors.password}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={isSubmitting}
              disabled={retryAfter > 0}
              className="w-full"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{isSubmitting ? 'Memverifikasi Sesi...' : 'Masuk ke Workspace'}</span>
            </Button>
          </form>

          <div className="mt-4 flex items-start gap-2 rounded-lg border border-canvas-200 bg-canvas-100/70 p-3 text-xs leading-relaxed text-forest-800">
            <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
            <p>
              <strong className="font-semibold text-forest-900">Lupa kata sandi?</strong>{' '}
              Hubungi Pemilik Azrya Batik lewat WhatsApp galeri (nomor tertera di footer
              halaman) untuk penyetelan ulang. Panduan lengkap ada di{' '}
              <Link
                to={`/${ROUTES.GUIDE}`}
                className="font-semibold text-soga-900 underline underline-offset-2 hover:text-soga-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
              >
                Panduan Pengguna
              </Link>
              .
            </p>
          </div>

          {SHOW_DEMO_TOOLS ? (
            <div className="mt-6 rounded-xl border border-dashed border-soga-600/40 bg-canvas-50 p-4">
              <p className="text-sm font-semibold text-forest-900">Akun demo</p>
              <p className="mt-0.5 text-xs text-forest-800/75">
                Isi otomatis email dan kata sandi{' '}
                <code className="rounded bg-canvas-100 px-1.5 py-0.5 font-semibold">
                  {BUSINESS_CONSTANTS.DEMO_PASSWORD}
                </code>
                , lalu tekan Masuk ke Workspace.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleFillDemoAccount('owner')}
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Pemilik</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleFillDemoAccount('cashier')}
                >
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Kasir</span>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default LoginPage;

