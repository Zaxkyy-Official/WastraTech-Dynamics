import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { CheckCircle2, Circle, KeyRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isApiError } from '../services/apiClient';
import { cn } from '../utils/cn';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Modal } from './ui/Modal';

interface ChangePasswordDialogProps {
  isOpen: boolean;
  onClose: () => void;
  forced?: boolean;
}

interface FieldErrorItem {
  field: string;
  message: string;
}

type FieldKey = 'current' | 'new' | 'confirm';

function evaluatePasswordStrength(newPassword: string, currentPassword: string) {
  const hasMinLength = newPassword.length >= 10;
  const differsFromCurrent = Boolean(newPassword) && newPassword !== currentPassword;
  const hasMixedCase = /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  const hasSymbol = /[^A-Za-z0-9]/.test(newPassword);

  const bonusCount = [hasMixedCase, hasDigit, hasSymbol].filter(Boolean).length;

  let label: 'Lemah' | 'Sedang' | 'Kuat' = 'Lemah';
  let segments = 1;
  if (!newPassword) {
    segments = 0;
  } else if (hasMinLength && differsFromCurrent) {
    if (bonusCount >= 2 && newPassword.length >= 12) {
      label = 'Kuat';
      segments = 3;
    } else if (bonusCount >= 1) {
      label = 'Sedang';
      segments = 2;
    } else {
      label = 'Lemah';
      segments = 1;
    }
  }

  return {
    hasMinLength,
    differsFromCurrent,
    hasMixedCase,
    hasDigit,
    hasSymbol,
    label,
    segments,
  };
}

/**
 * Dialog ganti kata sandi mandiri (UC-F02) maupun paksa ganti sandi awal (ENV-03).
 * Setelah berhasil, seluruh sesi dicabut dan pengguna diarahkan login ulang.
 */
export function ChangePasswordDialog({
  isOpen,
  onClose,
  forced = false,
}: ChangePasswordDialogProps) {
  const { changePassword, user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [generalError, setGeneralError] = useState('');
  const [capsLock, setCapsLock] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = useCallback(() => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setFieldErrors({});
    setGeneralError('');
    setCapsLock(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
      resetForm();
    }
  }, [isOpen, resetForm]);

  const handleClose = useCallback(() => {
    if (isSubmitting) return;
    resetForm();
    onClose();
  }, [isSubmitting, onClose, resetForm]);

  const strength = useMemo(
    () => evaluatePasswordStrength(newPassword, currentPassword),
    [newPassword, currentPassword]
  );

  const handleCapsLockEvent = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState('CapsLock'));
  };

  const validateNewPassword = (value: string, current: string): string => {
    if (!value) return 'Kata sandi baru wajib diisi.';
    if (value.length < 10) return 'Kata sandi minimal 10 karakter.';
    if (value === current) return 'Kata sandi baru tidak boleh sama dengan kata sandi lama.';
    return '';
  };

  const validateConfirmPassword = (confirmVal: string, newVal: string): string => {
    if (!confirmVal) return 'Konfirmasi kata sandi wajib diisi.';
    if (confirmVal !== newVal) return 'Konfirmasi kata sandi tidak cocok.';
    return '';
  };

  const handleBlurNew = () => {
    setCapsLock(false);
    if (!newPassword) return;
    const msg = validateNewPassword(newPassword, currentPassword);
    setFieldErrors((prev) => ({ ...prev, new: msg || undefined }));
    if (confirmPassword) {
      const confirmMsg = validateConfirmPassword(confirmPassword, newPassword);
      setFieldErrors((prev) => ({ ...prev, confirm: confirmMsg || undefined }));
    }
  };

  const handleBlurConfirm = () => {
    setCapsLock(false);
    if (!confirmPassword && !newPassword) return;
    const msg = validateConfirmPassword(confirmPassword, newPassword);
    setFieldErrors((prev) => ({ ...prev, confirm: msg || undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setGeneralError('');

    const nextErrors: Partial<Record<FieldKey, string>> = {};
    if (!currentPassword) {
      nextErrors.current = 'Kata sandi lama wajib diisi.';
    }
    const newErr = validateNewPassword(newPassword, currentPassword);
    if (newErr) nextErrors.new = newErr;
    const confirmErr = validateConfirmPassword(confirmPassword, newPassword);
    if (confirmErr) nextErrors.confirm = confirmErr;

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      if (nextErrors.current) {
        document.getElementById('change-password-current')?.focus();
      } else if (nextErrors.new) {
        document.getElementById('change-password-new')?.focus();
      } else if (nextErrors.confirm) {
        document.getElementById('change-password-confirm')?.focus();
      }
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword, confirmPassword);
    } catch (err) {
      if (isApiError(err)) {
        const details = err.details as { current_password_invalid?: boolean } | null | undefined;
        if (err.status === 401 && details?.current_password_invalid) {
          setFieldErrors({ current: err.message || 'Kata sandi lama tidak sesuai.' });
          document.getElementById('change-password-current')?.focus();
          return;
        }
        if (err.status === 400) {
          const serverErrors = (err as Error & { errors?: FieldErrorItem[] }).errors || [];
          const mapped: Partial<Record<FieldKey, string>> = {};
          for (const item of serverErrors) {
            if (item.field === 'current_password') mapped.current = item.message;
            else if (item.field === 'new_password') mapped.new = item.message;
            else if (item.field === 'confirm_password') mapped.confirm = item.message;
          }
          if (Object.keys(mapped).length > 0) {
            setFieldErrors(mapped);
            return;
          }
        }
        setGeneralError(err.message || 'Gagal mengganti kata sandi.');
      } else {
        setGeneralError(err instanceof Error ? err.message : 'Gagal mengganti kata sandi.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const rules = [
    { label: 'Minimal 10 karakter (wajib)', met: strength.hasMinLength },
    { label: 'Berbeda dari kata sandi lama (wajib)', met: strength.differsFromCurrent },
    { label: 'Kombinasi huruf besar & kecil (disarankan)', met: strength.hasMixedCase },
    { label: 'Mengandung angka (disarankan)', met: strength.hasDigit },
    { label: 'Mengandung simbol (disarankan)', met: strength.hasSymbol },
  ];

  const barColors = ['bg-danger-600', 'bg-warning-600', 'bg-sage-600'];
  const activeColor = barColors[Math.max(0, strength.segments - 1)] || 'bg-danger-600';

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={forced ? 'Ganti Kata Sandi Awal' : 'Ganti Kata Sandi'}
    >
      <div className="space-y-4 text-sm leading-relaxed text-forest-800">
        {forced ? (
          <p>
            Halo <strong>{user?.nama}</strong>. Akun ini masih memakai kata sandi awal, jadi fitur
            bisnis dikunci sampai kata sandi diganti (kebijakan keamanan ENV-03).
          </p>
        ) : (
          <p>
            Setelah disimpan, semua sesi di perangkat lain akan keluar dan Anda perlu masuk kembali
            dengan kata sandi baru.
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <Input
            id="change-password-current"
            type="password"
            label="Kata Sandi Lama"
            autoComplete="current-password"
            value={currentPassword}
            error={fieldErrors.current}
            disabled={isSubmitting}
            onChange={(event) => {
              setCurrentPassword(event.target.value);
              if (fieldErrors.current) {
                setFieldErrors((prev) => ({ ...prev, current: undefined }));
              }
            }}
            onBlur={() => setCapsLock(false)}
            onKeyDown={handleCapsLockEvent}
            onKeyUp={handleCapsLockEvent}
            aria-describedby={capsLock ? 'change-password-capslock' : undefined}
            required
          />

          <div className="space-y-2">
            <Input
              id="change-password-new"
              type="password"
              label="Kata Sandi Baru"
              autoComplete="new-password"
              value={newPassword}
              error={fieldErrors.new}
              disabled={isSubmitting}
              onChange={(event) => {
                setNewPassword(event.target.value);
                if (fieldErrors.new) {
                  setFieldErrors((prev) => ({ ...prev, new: undefined }));
                }
              }}
              onBlur={handleBlurNew}
              onKeyDown={handleCapsLockEvent}
              onKeyUp={handleCapsLockEvent}
              aria-describedby={capsLock ? 'change-password-capslock' : undefined}
              required
            />

            <div className="rounded-lg border border-soga-600/20 bg-canvas-100/80 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-forest-900">Kekuatan kata sandi</span>
                {newPassword ? (
                  <span
                    className={cn(
                      'font-semibold',
                      strength.segments === 3
                        ? 'text-sage-700'
                        : strength.segments === 2
                          ? 'text-warning-900'
                          : 'text-danger-700'
                    )}
                  >
                    {strength.label}
                  </span>
                ) : (
                  <span className="text-forest-800/60">Belum diisi</span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                {[1, 2, 3].map((step) => (
                  <div
                    key={step}
                    className={cn(
                      'h-1.5 rounded-full transition-colors',
                      strength.segments >= step ? activeColor : 'bg-canvas-200'
                    )}
                  />
                ))}
              </div>
              <ul className="space-y-1 pt-0.5 text-xs">
                {rules.map((rule) => (
                  <li
                    key={rule.label}
                    className={cn(
                      'flex items-center gap-1.5',
                      rule.met ? 'text-sage-700 font-medium' : 'text-forest-800/75'
                    )}
                  >
                    {rule.met ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
                    )}
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <Input
            id="change-password-confirm"
            type="password"
            label="Konfirmasi Kata Sandi Baru"
            autoComplete="new-password"
            value={confirmPassword}
            error={fieldErrors.confirm}
            disabled={isSubmitting}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (fieldErrors.confirm) {
                setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
              }
            }}
            onBlur={handleBlurConfirm}
            onKeyDown={handleCapsLockEvent}
            onKeyUp={handleCapsLockEvent}
            aria-describedby={capsLock ? 'change-password-capslock' : undefined}
            required
          />

          {capsLock ? (
            <p
              id="change-password-capslock"
              role="status"
              className="text-[11px] font-medium text-warning-900"
            >
              Caps Lock aktif
            </p>
          ) : null}

          {generalError ? (
            <p role="alert" className="text-xs font-medium text-danger-700">
              {generalError}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              {forced ? 'Keluar' : 'Batal'}
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              Simpan Kata Sandi Baru
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
