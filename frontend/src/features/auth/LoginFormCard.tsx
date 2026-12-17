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
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { BUSINESS_CONSTANTS } from '../../constants';
import { useAuth } from '../../hooks/useAuth';
import { describeError } from '../../lib/errors';
import { ROUTES } from '../../routes/routeConfig';
import { cn } from '../../utils/cn';
import { useLoginForm } from './useLoginForm';

interface LoginFormCardProps {
  /** Banner sesi berakhir (`401`) dikendalikan halaman agar tetap sekali tampil. */
  showSessionExpired: boolean;
  onDismissSessionExpired: () => void;
  /** Dipanggil setelah login sukses; redirect peran ditangani pemanggil. */
  onLoggedIn: (role: 'owner' | 'cashier') => void;
}

export function LoginFormCard({
  showSessionExpired,
  onDismissSessionExpired,
  onLoggedIn,
}: LoginFormCardProps) {
  const { user } = useAuth();
  const form = useLoginForm({ onLoggedIn });

  return (
    <div className="p-6 sm:p-8 md:col-span-7">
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
            onClick={onDismissSessionExpired}
            aria-label="Tutup pemberitahuan sesi berakhir"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-warning-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {form.retryAfter > 0 ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-3 rounded-xl border border-warning-400 bg-warning-100 p-4 text-sm text-warning-900"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{describeError('RATE_LIMITED').title}</p>
            <p className="mt-0.5">
              {describeError('RATE_LIMITED', { retryAfterSeconds: form.retryAfter }).message}
            </p>
            <p className="mt-0.5 text-xs">{describeError('RATE_LIMITED').recovery}</p>
          </div>
        </div>
      ) : form.apiError ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-3 rounded-xl border border-danger-300 bg-danger-50 p-4 text-sm text-danger-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger-700" />
          <div>
            <p className="font-semibold">Gagal masuk</p>
            <p className="mt-0.5 text-danger-800">{form.apiError}</p>
          </div>
        </div>
      ) : null}

      <form onSubmit={form.handleSubmit} noValidate className="mt-6 space-y-4">
        <Input
          id="login-email"
          type="email"
          label="Alamat Email"
          placeholder="owner@azryabatik.id"
          autoComplete="email"
          autoFocus
          value={form.email}
          onChange={(e) => form.setEmail(e.target.value)}
          onBlur={form.validateEmailField}
          error={form.formErrors.email}
        />

        <div className="space-y-1.5">
          <label htmlFor="login-password" className="block text-sm font-medium text-forest-900">
            Kata Sandi
          </label>
          <div
            className={cn(
              'flex min-h-11 items-center rounded-lg border bg-white px-3 focus-within:ring-2 focus-within:ring-soga-700',
              form.formErrors.password ? 'border-danger-600' : 'border-soga-400/70'
            )}
          >
            <input
              id="login-password"
              type={form.showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => form.setPassword(e.target.value)}
              onBlur={form.validatePasswordField}
              onKeyDown={form.handleCapsLock}
              onKeyUp={form.handleCapsLock}
              aria-invalid={Boolean(form.formErrors.password)}
              aria-describedby={form.capsLock ? 'login-password-capslock' : undefined}
              className="w-full bg-transparent py-2 text-base text-forest-900 focus:outline-none"
              placeholder="Masukkan kata sandi"
            />
            <button
              type="button"
              onClick={form.toggleShowPassword}
              aria-label={form.showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
              aria-pressed={form.showPassword}
              className="flex h-11 w-11 items-center justify-center rounded-md text-forest-800 hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
            >
              {form.showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {form.capsLock ? (
            <p
              id="login-password-capslock"
              role="status"
              className="text-[11px] font-medium text-warning-900"
            >
              Caps Lock aktif
            </p>
          ) : null}
          {form.formErrors.password ? (
            <p role="alert" className="text-xs font-medium text-danger-700">
              {form.formErrors.password}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          isLoading={form.isSubmitting}
          disabled={form.retryAfter > 0}
          className="w-full"
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>{form.isSubmitting ? 'Memverifikasi Sesi...' : 'Masuk ke Workspace'}</span>
        </Button>
      </form>

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-canvas-200 bg-canvas-100/70 p-3 text-xs leading-relaxed text-forest-800">
        <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-forest-900">Lupa kata sandi?</strong> Hubungi Pemilik
          Azrya Batik lewat WhatsApp galeri (nomor tertera di footer halaman) untuk penyetelan ulang.
          Panduan lengkap ada di{' '}
          <Link
            to={`/${ROUTES.GUIDE}`}
            className="font-semibold text-soga-900 underline underline-offset-2 hover:text-soga-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
          >
            Panduan Pengguna
          </Link>
          .
        </p>
      </div>

      {form.showDemoTools ? (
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
            <Button variant="outline" size="sm" onClick={() => form.fillDemoAccount('owner')}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Pemilik</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => form.fillDemoAccount('cashier')}>
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              <span>Kasir</span>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
