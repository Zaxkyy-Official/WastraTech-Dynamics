import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, Search, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { TableSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { extractFieldErrors, isExtendedErrorCode, type ExtendedErrorCode } from '../lib/errors';
import { isApiError, isRequestCanceled } from '../services/apiClient';
import {
  createUser,
  deleteUser,
  fetchUsers,
  resetUserPassword,
  updateUserStatus,
  type CreateUserPayload,
} from '../services/userService';
import type { ApiError } from '../types';
import type { Pagination, User } from '../types/api';
import { cn } from '../utils/cn';

type FormErrors = Partial<Record<'nama' | 'email' | 'role' | 'password' | 'confirmPassword', string>>;

interface LoadErrorState {
  code: ExtendedErrorCode;
  referenceCode: string | null;
}

const EMPTY_FORM = { nama: '', email: '', role: 'cashier', password: '', confirmPassword: '' };

function toLoadError(err: unknown): LoadErrorState {
  const apiErr = isApiError(err) ? (err as ApiError & { request_id?: string }) : null;
  let code: ExtendedErrorCode = 'INTERNAL_ERROR';
  if (apiErr) {
    if (apiErr.isNetworkError || apiErr.code === 'NETWORK_OFFLINE') {
      code = 'NETWORK_ERROR';
    } else if (apiErr.code === 'ECONNABORTED' || apiErr.code === 'TIMEOUT_ERROR') {
      code = 'TIMEOUT_ERROR';
    } else if (isExtendedErrorCode(apiErr.code)) {
      code = apiErr.code;
    }
  }
  return {
    code,
    referenceCode: apiErr?.request_id ?? null,
  };
}

function validateField(field: string, value: string, passwordRef?: string): string | null {
  if (field === 'nama' && value.trim().length < 2) return 'Nama minimal 2 karakter.';
  if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return 'Format email tidak valid.';
  if (field === 'password' && value.length < 10) return 'Kata sandi minimal 10 karakter.';
  if (field === 'confirmPassword' && value !== (passwordRef ?? '')) {
    return 'Konfirmasi kata sandi tidak cocok.';
  }
  return null;
}

interface StatusDialogState {
  user: User;
  nextActive: boolean;
}

interface ResetDialogState {
  user: User;
  password: string;
  confirmPassword: string;
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 20, total: 0, total_pages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadErrorState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusDialog, setStatusDialog] = useState<StatusDialogState | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const [resetDialog, setResetDialog] = useState<ResetDialogState | null>(null);
  const [resetErrors, setResetErrors] = useState<{ password?: string; confirmPassword?: string }>({});
  const [isResetting, setIsResetting] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<User | null>(null);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!deleteDialog) return undefined;
    const timer = window.setTimeout(() => {
      document.getElementById('delete-user-cancel')?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [deleteDialog]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const params = useMemo(
    () => ({
      page,
      limit: 20,
      q: debouncedSearch || undefined,
      role: roleFilter || undefined,
      is_active: activeFilter || undefined,
    }),
    [page, debouncedSearch, roleFilter, activeFilter],
  );

  const reloadUsers = useCallback(() => {
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    fetchUsers(params, controller.signal)
      .then(({ users: items, pagination: meta }) => {
        if (controller.signal.aborted) return;
        setUsers(items);
        setPagination(meta);
      })
      .catch((err) => {
        if (controller.signal.aborted || isRequestCanceled(err)) return;
        setLoadError(toLoadError(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [params, reloadKey]);

  const handleFormChange = (field: keyof typeof EMPTY_FORM, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFormErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleFormBlur = (field: keyof typeof EMPTY_FORM) => {
    if (field === 'password') {
      const passwordMsg = validateField('password', form.password);
      const confirmMsg = form.confirmPassword
        ? validateField('confirmPassword', form.confirmPassword, form.password)
        : null;
      setFormErrors((prev) => ({
        ...prev,
        password: passwordMsg || undefined,
        ...(form.confirmPassword ? { confirmPassword: confirmMsg || undefined } : {}),
      }));
      return;
    }
    const message =
      field === 'confirmPassword'
        ? validateField('confirmPassword', form.confirmPassword, form.password)
        : validateField(field, form[field]);
    setFormErrors((prev) => ({ ...prev, [field]: message || undefined }));
  };

  const submitDisabled =
    !form.nama.trim() || !form.email.trim() || form.password.length < 10 || form.password !== form.confirmPassword;

  const handleCreate = async () => {
    const payload: CreateUserPayload = {
      nama: form.nama.trim(),
      email: form.email.trim().toLowerCase(),
      role: form.role as 'owner' | 'cashier',
      password: form.password,
    };
    setIsSubmitting(true);
    try {
      await createUser(payload);
      showToast('Akun pengguna baru berhasil ditambahkan.', 'success');
      setIsAddOpen(false);
      setForm(EMPTY_FORM);
      setFormErrors({});
      if (page === 1) {
        reloadUsers();
      } else {
        setPage(1);
      }
    } catch (err) {
      const fields = extractFieldErrors(err);
      if (fields.length > 0) {
        const mapped: FormErrors = {};
        for (const item of fields) {
          mapped[item.field as keyof FormErrors] = item.message;
        }
        setFormErrors(mapped);
      }
      showToast((err as Error).message || 'Gagal menambahkan akun pengguna.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!statusDialog) return;
    setIsToggling(true);
    try {
      const updated = await updateUserStatus(statusDialog.user.id, statusDialog.nextActive);
      showToast(updated?.is_active ? 'Akun berhasil diaktifkan.' : 'Akun berhasil dinonaktifkan.', 'success');
      setStatusDialog(null);
      reloadUsers();
    } catch (err) {
      showToast((err as Error).message || 'Gagal mengubah status akun.', 'error');
    } finally {
      setIsToggling(false);
    }
  };

  const handleResetChange = (field: 'password' | 'confirmPassword', value: string) => {
    setResetDialog((prev) => (prev ? { ...prev, [field]: value } : prev));
    setResetErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleResetBlur = (field: 'password' | 'confirmPassword') => {
    if (!resetDialog) return;
    if (field === 'password') {
      const passwordMsg = validateField('password', resetDialog.password);
      const confirmMsg = resetDialog.confirmPassword
        ? validateField('confirmPassword', resetDialog.confirmPassword, resetDialog.password)
        : null;
      setResetErrors((prev) => ({
        ...prev,
        password: passwordMsg || undefined,
        ...(resetDialog.confirmPassword ? { confirmPassword: confirmMsg || undefined } : {}),
      }));
      return;
    }
    const message = validateField('confirmPassword', resetDialog.confirmPassword, resetDialog.password);
    setResetErrors((prev) => ({ ...prev, confirmPassword: message || undefined }));
  };

  const handleResetPassword = async () => {
    if (!resetDialog) return;
    setIsResetting(true);
    try {
      await resetUserPassword(resetDialog.user.id, resetDialog.password);
      showToast('Kata sandi berhasil direset. Sesi lama akun tersebut dicabut.', 'success');
      setResetDialog(null);
      setResetErrors({});
      reloadUsers();
    } catch (err) {
      const fields = extractFieldErrors(err);
      if (fields.length > 0) {
        const mapped: { password?: string } = {};
        for (const item of fields) {
          if (item.field === 'password') mapped.password = item.message;
        }
        setResetErrors(mapped);
      }
      showToast((err as Error).message || 'Gagal mereset kata sandi.', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  const isDeleteEmailMatched = Boolean(
    deleteDialog &&
      deleteConfirmEmail.trim().toLowerCase() === deleteDialog.email.trim().toLowerCase(),
  );

  const handleDeleteUser = async () => {
    if (!deleteDialog) return;
    if (!isDeleteEmailMatched) {
      setDeleteError('Email konfirmasi tidak sesuai dengan email akun yang akan dihapus.');
      document.getElementById('delete-user-confirm-email')?.focus();
      return;
    }
    setDeleteError('');
    setIsDeleting(true);
    try {
      await deleteUser(deleteDialog.id);
      showToast(`Akun ${deleteDialog.nama} berhasil dihapus permanen.`, 'success');
      setDeleteDialog(null);
      setDeleteConfirmEmail('');
      if (users.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        reloadUsers();
      }
    } catch (err) {
      const msg = (err as Error).message || 'Gagal menghapus akun pengguna.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const roleBadge = (role: string) =>
    role === 'owner' ? (
      <Badge variant="forest">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Pemilik
      </Badge>
    ) : (
      <Badge variant="soga">
        <UserRound className="h-3 w-3" aria-hidden="true" /> Kasir
      </Badge>
    );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Kelola Pengguna"
        description="Tambah akun, aktifkan/nonaktifkan, dan reset kata sandi kasir. Aksi ini hanya untuk Pemilik."
        action={
          <Button onClick={() => setIsAddOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Tambah Akun
          </Button>
        }
      />

      <Card padding="md">
        <CardHeader
          title="Daftar Akun"
          description={`${pagination.total} akun terdaftar`}
          icon={<UserRound className="h-5 w-5" aria-hidden="true" />}
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="users-search" className="block text-sm font-medium text-forest-900">
              Cari akun
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-soga-700"
                aria-hidden="true"
              />
              <Input
                id="users-search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Nama atau email"
                inputClassName="pl-7"
              />
            </div>
          </div>
          <Select
            id="users-role-filter"
            label="Peran"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Peran</option>
            <option value="owner">Pemilik</option>
            <option value="cashier">Kasir</option>
          </Select>
          <Select
            id="users-active-filter"
            label="Status"
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </Select>
        </div>

        <div className="mt-4">
          {isLoading ? (
            <TableSkeleton rows={4} />
          ) : loadError ? (
            <ErrorState
              code={loadError.code}
              referenceCode={loadError.referenceCode}
              onRetry={reloadUsers}
              compact
            />
          ) : users.length === 0 ? (
            <div className="rounded-xl border border-dashed border-soga-600/40 bg-canvas-50 p-8 text-center">
              <p className="text-sm font-medium text-forest-800">Tidak ada akun yang cocok.</p>
              <p className="mt-1 text-xs text-forest-800/70">Ubah filter atau tambah akun baru.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-canvas-200 text-xs uppercase tracking-wide text-forest-800/70">
                    <th scope="col" className="py-2 pr-4">Nama</th>
                    <th scope="col" className="py-2 pr-4">Email</th>
                    <th scope="col" className="py-2 pr-4">Peran</th>
                    <th scope="col" className="py-2 pr-4">Status</th>
                    <th scope="col" className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => {
                    const isSelf = item.id === currentUser?.id;
                    return (
                      <tr key={item.id} className="border-b border-canvas-100 last:border-0">
                        <td className="py-3 pr-4 font-medium text-forest-900">
                          {item.nama}
                          {isSelf ? <span className="ml-2 text-xs text-forest-800/60">(Anda)</span> : null}
                        </td>
                        <td className="py-3 pr-4 text-forest-800">{item.email}</td>
                        <td className="py-3 pr-4">{roleBadge(item.role)}</td>
                        <td className="py-3 pr-4">
                          {item.is_active ? (
                            <Badge variant="sage">Aktif</Badge>
                          ) : (
                            <Badge variant="danger">Nonaktif</Badge>
                          )}
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setResetErrors({});
                                setResetDialog({ user: item, password: '', confirmPassword: '' });
                              }}
                            >
                              <KeyRound className="h-4 w-4" aria-hidden="true" /> Reset Sandi
                            </Button>
                            <Button
                              variant={item.is_active ? 'danger' : 'outline'}
                              size="sm"
                              disabled={isSelf && item.is_active}
                              title={
                                isSelf && item.is_active
                                  ? 'Anda tidak dapat menonaktifkan akun Anda sendiri.'
                                  : undefined
                              }
                              onClick={() => setStatusDialog({ user: item, nextActive: !item.is_active })}
                            >
                              {item.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isSelf}
                              title={isSelf ? 'Anda tidak dapat menghapus akun Anda sendiri.' : undefined}
                              aria-label={`Hapus akun ${item.nama}`}
                              className="text-danger-700 hover:bg-danger-50"
                              onClick={() => {
                                setDeleteConfirmEmail('');
                                setDeleteError('');
                                setDeleteDialog(item);
                              }}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" /> Hapus
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!isLoading && !loadError && pagination.total > 0 ? (
          <nav aria-label="Navigasi halaman pengguna" className="mt-4 flex items-center justify-between gap-2 border-t border-canvas-200 pt-3 text-xs text-forest-800">
            <span>
              Halaman <strong className="tabular-nums">{pagination.page}</strong> dari{' '}
              <strong className="tabular-nums">{Math.max(1, pagination.total_pages)}</strong> ·{' '}
              <span className="tabular-nums">{pagination.total}</span> akun
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => setPage((p) => p - 1)}>
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </nav>
        ) : null}
      </Card>

      <Modal isOpen={isAddOpen} onClose={() => (isSubmitting ? undefined : setIsAddOpen(false))} title="Tambah Akun Pengguna">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!submitDisabled) handleCreate();
          }}
        >
          <Input
            id="user-nama"
            label="Nama Lengkap"
            value={form.nama}
            onChange={(e) => handleFormChange('nama', e.target.value)}
            onBlur={() => handleFormBlur('nama')}
            error={formErrors.nama}
            autoComplete="off"
            required
          />
          <Input
            id="user-email"
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => handleFormChange('email', e.target.value)}
            onBlur={() => handleFormBlur('email')}
            error={formErrors.email}
            autoComplete="off"
            required
          />
          <Select
            id="user-role"
            label="Peran"
            value={form.role}
            onChange={(e) => handleFormChange('role', e.target.value)}
          >
            <option value="cashier">Kasir</option>
            <option value="owner">Pemilik</option>
          </Select>
          <Input
            id="user-password"
            label="Kata Sandi Awal"
            type="password"
            value={form.password}
            onChange={(e) => handleFormChange('password', e.target.value)}
            onBlur={() => handleFormBlur('password')}
            error={formErrors.password}
            helperText="Minimal 10 karakter. Akun wajib mengganti sandi saat login pertama."
            autoComplete="new-password"
            required
          />
          <Input
            id="user-confirm-password"
            label="Konfirmasi Kata Sandi"
            type="password"
            value={form.confirmPassword}
            onChange={(e) => handleFormChange('confirmPassword', e.target.value)}
            onBlur={() => handleFormBlur('confirmPassword')}
            error={formErrors.confirmPassword}
            autoComplete="new-password"
            required
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setIsAddOpen(false)} disabled={isSubmitting}>
              Batal
            </Button>
            <Button type="submit" isLoading={isSubmitting} disabled={isSubmitting || submitDisabled}>
              Tambah Akun
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={statusDialog !== null}
        onClose={() => (isToggling ? undefined : setStatusDialog(null))}
        title={statusDialog?.nextActive ? 'Aktifkan Akun' : 'Nonaktifkan Akun'}
        maxWidth="max-w-lg"
      >
        {statusDialog ? (
          <div className="space-y-4">
            <div
              className={cn(
                'rounded-xl border p-3 text-sm',
                statusDialog.nextActive
                  ? 'border-success-300 bg-success-100 text-success-800'
                  : 'border-warning-400 bg-warning-50 text-warning-900'
              )}
            >
              <p>
                Anda akan {statusDialog.nextActive ? 'mengaktifkan' : 'menonaktifkan'} akun{' '}
                <strong>{statusDialog.user.nama}</strong> ({statusDialog.user.email}).
              </p>
              {!statusDialog.nextActive ? (
                <p className="mt-1 text-xs leading-relaxed">
                  Seluruh sesi aktif akun tersebut akan langsung dicabut dan tidak dapat dipakai lagi.
                </p>
              ) : null}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setStatusDialog(null)} disabled={isToggling}>
                Batal
              </Button>
              <Button
                variant={statusDialog.nextActive ? 'primary' : 'danger'}
                onClick={handleToggleStatus}
                isLoading={isToggling}
                disabled={isToggling}
              >
                {statusDialog.nextActive ? 'Aktifkan' : 'Nonaktifkan'}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={resetDialog !== null}
        onClose={() => (isResetting ? undefined : setResetDialog(null))}
        title="Reset Kata Sandi"
        maxWidth="max-w-lg"
      >
        {resetDialog ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (resetDialog.password.length >= 10 && resetDialog.password === resetDialog.confirmPassword) {
                handleResetPassword();
              }
            }}
          >
            <p className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-sm text-warning-900">
              Reset kata sandi akun <strong>{resetDialog.user.nama}</strong> ({resetDialog.user.email}). Sesi aktif
              akun ini akan langsung dicabut, dan akun wajib mengganti sandi saat login berikutnya.
            </p>
            <Input
              id="reset-password"
              label="Kata Sandi Baru"
              type="password"
              value={resetDialog.password}
              onChange={(e) => handleResetChange('password', e.target.value)}
              onBlur={() => handleResetBlur('password')}
              error={resetErrors.password}
              helperText="Minimal 10 karakter."
              autoComplete="new-password"
              required
            />
            <Input
              id="reset-confirm-password"
              label="Konfirmasi Kata Sandi Baru"
              type="password"
              value={resetDialog.confirmPassword}
              onChange={(e) => handleResetChange('confirmPassword', e.target.value)}
              onBlur={() => handleResetBlur('confirmPassword')}
              error={resetErrors.confirmPassword}
              autoComplete="new-password"
              required
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setResetDialog(null)} disabled={isResetting}>
                Batal
              </Button>
              <Button
                type="submit"
                isLoading={isResetting}
                disabled={isResetting || resetDialog.password.length < 10 || resetDialog.password !== resetDialog.confirmPassword}
              >
                Reset Kata Sandi
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        isOpen={deleteDialog !== null}
        onClose={() => (isDeleting ? undefined : setDeleteDialog(null))}
        title="Hapus Akun Pengguna"
        maxWidth="max-w-lg"
      >
        {deleteDialog ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleDeleteUser();
            }}
          >
            <div className="rounded-xl border border-danger-300 bg-danger-50 p-3.5 text-sm text-danger-900">
              <p>
                Anda akan menghapus akun <strong>{deleteDialog.nama}</strong> ({deleteDialog.email}) · peran{' '}
                <strong>{deleteDialog.role === 'owner' ? 'Pemilik' : 'Kasir'}</strong>.
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed">
                <li>Penghapusan bersifat permanen dan akun tidak dapat dipulihkan.</li>
                <li>Seluruh sesi aktif akun ini langsung dicabut seketika.</li>
                <li>Data transaksi, pengeluaran, dan jejak audit historis tetap tersimpan aman.</li>
              </ul>
            </div>

            <Input
              id="delete-user-confirm-email"
              label="Ketik ulang email akun untuk konfirmasi"
              placeholder={deleteDialog.email}
              value={deleteConfirmEmail}
              onChange={(e) => {
                setDeleteConfirmEmail(e.target.value);
                if (deleteError) setDeleteError('');
              }}
              onBlur={() => {
                if (deleteConfirmEmail.trim() && !isDeleteEmailMatched) {
                  setDeleteError('Email konfirmasi tidak sesuai dengan email akun yang akan dihapus.');
                }
              }}
              error={deleteError || undefined}
              helperText={`Masukkan "${deleteDialog.email}" untuk mengaktifkan tombol hapus.`}
              autoComplete="off"
              disabled={isDeleting}
              required
            />

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                id="delete-user-cancel"
                variant="outline"
                onClick={() => setDeleteDialog(null)}
                disabled={isDeleting}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="danger"
                isLoading={isDeleting}
                disabled={isDeleting || !isDeleteEmailMatched}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

export default UsersPage;
