import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { BUSINESS_CONSTANTS } from '../../constants';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { describeError } from '../../lib/errors';
import type { ApiError } from '../../types';

interface LoginFormErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 128;
const SHOW_DEMO_TOOLS = import.meta.env.VITE_DEMO_MODE === 'true';

function validateEmailValue(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Email dan kata sandi wajib diisi.';
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Format email tidak valid. Contoh: owner@azryabatik.id';
  }
  return undefined;
}

function validatePasswordValue(value: string): string | undefined {
  if (!value) return 'Email dan kata sandi wajib diisi.';
  if (value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) {
    return `Kata sandi harus ${PASSWORD_MIN}–${PASSWORD_MAX} karakter.`;
  }
  return undefined;
}

/** State & penanganan form login (autentikasi tetap 100% lewat `useAuth`). */
export function useLoginForm({ onLoggedIn }: { onLoggedIn: (role: 'owner' | 'cashier') => void }) {
  const { login } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [formErrors, setFormErrors] = useState<LoginFormErrors>({});
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);

  // Hitung mundur 429 `E-LIMIT`; input pengguna tetap dipertahankan.
  useEffect(() => {
    if (retryAfter <= 0) return undefined;
    const timer = window.setTimeout(() => setRetryAfter((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfter]);

  const validateEmailField = useCallback(() => {
    setFormErrors((prev) => ({ ...prev, email: validateEmailValue(email) }));
  }, [email]);

  const validatePasswordField = useCallback(() => {
    setCapsLock(false);
    setFormErrors((prev) => ({ ...prev, password: validatePasswordValue(password) }));
  }, [password]);

  const handleCapsLock = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState('CapsLock'));
  }, []);
  const toggleShowPassword = useCallback(() => setShowPassword((prev) => !prev), []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setApiError('');

    const errors: LoginFormErrors = {
      email: validateEmailValue(email),
      password: validatePasswordValue(password),
    };
    setFormErrors(errors);

    const firstInvalid = errors.email ? 'email' : errors.password ? 'password' : null;
    if (firstInvalid) {
      document.getElementById(`login-${firstInvalid}`)?.focus();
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
      onLoggedIn(session.user.role === 'cashier' ? 'cashier' : 'owner');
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

  const fillDemoAccount = useCallback((targetRole: 'owner' | 'cashier') => {
    setApiError('');
    setFormErrors({});
    setEmail(targetRole === 'owner' ? 'owner@azryabatik.id' : 'kasir@azryabatik.id');
    setPassword(BUSINESS_CONSTANTS.DEMO_PASSWORD);
  }, []);

  return {
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    capsLock,
    formErrors,
    apiError,
    isSubmitting,
    retryAfter,
    showDemoTools: SHOW_DEMO_TOOLS,
    validateEmailField,
    validatePasswordField,
    handleCapsLock,
    toggleShowPassword,
    handleSubmit,
    fillDemoAccount,
  };
}
