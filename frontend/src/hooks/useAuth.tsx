import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { describeError } from '../lib/errors';
import {
  clearCsrfToken,
  isRequestCanceled,
  setForbiddenHandler,
  setUnauthorizedHandler,
} from '../services/apiClient';
import {
  changePasswordRequest,
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
  type SessionPayload,
} from '../services/authService';
import type { User, UserRole } from '../types';
import { useToast } from './useToast';

interface AuthContextValue {
  user: User | null;
  role: UserRole;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  /** ENV-03: akun seed/baru wajib ganti sandi sebelum memakai fitur bisnis. */
  mustChangePassword: boolean;
  login: (credentials: { email: string; password: string }) => Promise<SessionPayload>;
  logout: (reasonMessage?: string) => Promise<void>;
  lockSession: (reasonMessage?: string) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword?: string
  ) => Promise<void>;
  switchDemoRole: (role: 'owner' | 'cashier') => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_OWNER: User = {
  id: 'USR-01',
  nama: 'Ibu Azrya (Pemilik UMKM)',
  email: 'owner@azryabatik.id',
  role: 'owner',
};

const DEFAULT_CASHIER: User = {
  id: 'USR-02',
  nama: 'Sandi (Admin / Kasir Galeri)',
  email: 'kasir@azryabatik.id',
  role: 'cashier',
};

interface AuthProviderProps {
  children: ReactNode;
  onRequireLoginRedirect?: () => void;
}

export function AuthProvider({ children, onRequireLoginRedirect }: AuthProviderProps) {
  const { showToast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  // Sesi dipulihkan dari cookie `HttpOnly` lewat GET /auth/me; 401 hanya berarti anonim.
  useEffect(() => {
    const controller = new AbortController();

    fetchCurrentUser(controller.signal)
      .then((session) => {
        if (controller.signal.aborted) return;
        setUser(session.user);
        setIsAuthenticated(true);
      })
      .catch((error) => {
        if (controller.signal.aborted || isRequestCanceled(error)) return;
        setUser(null);
        setIsAuthenticated(false);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsAuthLoading(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearCsrfToken();
      setUser(null);
      setIsAuthenticated(false);
      // Banner `E-SESSION` dibaca sekali oleh LoginPage setelah redirect (UC-A03).
      onRequireLoginRedirect?.();
    });

    setForbiddenHandler(() => {
      const descriptor = describeError('FORBIDDEN');
      showToast(`${descriptor.message} ${descriptor.recovery}`, 'warning', 6000);
    });

    return () => {
      setUnauthorizedHandler(null);
      setForbiddenHandler(null);
    };
  }, [onRequireLoginRedirect, showToast]);

  const login = useCallback(async ({ email, password }: { email: string; password: string }) => {
    const session = await loginRequest({ email, password });
    setUser(session.user);
    setIsAuthenticated(true);
    return session;
  }, []);

  const logout = useCallback(
    async (reasonMessage?: string) => {
      // shortcut: konfirmasi memakai dialog bawaan browser; ganti ke Modal bila butuh gaya penuh.
      if (typeof window !== 'undefined' && !window.confirm('Keluar dari sesi Azrya Batik sekarang?')) {
        return;
      }

      try {
        await logoutRequest();
      } catch {
        // Sesi bisa saja sudah kedaluwarsa di server; state klien tetap dibersihkan.
      }

      clearCsrfToken();
      setUser(null);
      setIsAuthenticated(false);
      if (reasonMessage) {
        showToast(reasonMessage, 'warning', 5500);
      }
      onRequireLoginRedirect?.();
    },
    [onRequireLoginRedirect, showToast]
  );

  const lockSession = useCallback(
    async (reasonMessage?: string) => {
      try {
        await logoutRequest();
      } catch {
        // Sesi bisa saja sudah kedaluwarsa; state klien tetap dibersihkan.
      }
      clearCsrfToken();
      setUser(null);
      setIsAuthenticated(false);
      if (reasonMessage) showToast(reasonMessage, 'warning', 5500);
      onRequireLoginRedirect?.();
    },
    [onRequireLoginRedirect, showToast]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string, confirmPassword?: string) => {
      await changePasswordRequest({
        current_password: currentPassword,
        new_password: newPassword,
        ...(confirmPassword !== undefined ? { confirm_password: confirmPassword } : {}),
      });
      // Server mencabut token_version & hapus cookie; state klien ikut dibersihkan.
      clearCsrfToken();
      setUser(null);
      setIsAuthenticated(false);
      showToast(
        'Kata sandi berhasil diperbarui. Silakan masuk kembali dengan kata sandi baru.',
        'success',
        6000
      );
      onRequireLoginRedirect?.();
    },
    [onRequireLoginRedirect, showToast]
  );

  const switchDemoRole = useCallback(
    (targetRole: 'owner' | 'cashier') => {
      const nextUser = targetRole === 'cashier' ? DEFAULT_CASHIER : DEFAULT_OWNER;
      setUser(nextUser);
      setIsAuthenticated(true);
      showToast(
        `Berpindah ke peran ${nextUser.role === 'owner' ? 'Pemilik UMKM' : 'Admin / Kasir'}.`,
        'success',
        3000
      );
    },
    [showToast]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role || 'guest',
      isAuthenticated,
      isAuthLoading,
      mustChangePassword: Boolean(user?.must_change_password),
      login,
      logout,
      lockSession,
      changePassword,
      switchDemoRole,
    }),
    [user, isAuthenticated, isAuthLoading, login, logout, lockSession, changePassword, switchDemoRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }
  return ctx;
}
