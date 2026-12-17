import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../hooks/useToast';
import { extractFieldErrors, isExtendedErrorCode, type ExtendedErrorCode } from '../../lib/errors';
import { isApiError, isRequestCanceled } from '../../services/apiClient';
import {
  createUser,
  deleteUser,
  fetchUsers,
  resetUserPassword,
  updateUserStatus,
  type CreateUserPayload,
} from '../../services/userService';
import type { ApiError } from '../../types';
import type { Pagination, User } from '../../types/api';

export type UserFormErrors = Partial<
  Record<'nama' | 'email' | 'role' | 'password' | 'confirmPassword', string>
>;

export interface UserFormState {
  nama: string;
  email: string;
  role: string;
  password: string;
  confirmPassword: string;
}

export interface LoadErrorState {
  code: ExtendedErrorCode;
  referenceCode: string | null;
}

export interface StatusDialogState {
  user: User;
  nextActive: boolean;
}

export interface ResetDialogState {
  user: User;
  password: string;
  confirmPassword: string;
}

const INITIAL_FORM: UserFormState = {
  nama: '',
  email: '',
  role: 'cashier',
  password: '',
  confirmPassword: '',
};

const PAGE_LIMIT = 20;

export function toLoadError(err: unknown): LoadErrorState {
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

export function validateUserField(field: string, value: string, passwordRef?: string): string | null {
  if (field === 'nama' && value.trim().length < 2) return 'Nama minimal 2 karakter.';
  if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    return 'Format email tidak valid.';
  }
  if (field === 'password' && value.length < 10) return 'Kata sandi minimal 10 karakter.';
  if (field === 'confirmPassword' && value !== (passwordRef ?? '')) {
    return 'Konfirmasi kata sandi tidak cocok.';
  }
  return null;
}

export function useUsersFeature() {
  const { showToast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    total_pages: 0,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadErrorState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [form, setForm] = useState<UserFormState>(INITIAL_FORM);
  const [formErrors, setFormErrors] = useState<UserFormErrors>({});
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
      limit: PAGE_LIMIT,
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

  const handleFormChange = useCallback((field: keyof UserFormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFormErrors((prev) => ({ ...prev, [field]: undefined }));
  }, []);

  const handleFormBlur = useCallback(
    (field: keyof UserFormState) => {
      if (field === 'password') {
        const passwordMsg = validateUserField('password', form.password);
        const confirmMsg = form.confirmPassword
          ? validateUserField('confirmPassword', form.confirmPassword, form.password)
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
          ? validateUserField('confirmPassword', form.confirmPassword, form.password)
          : validateUserField(field, form[field]);
      setFormErrors((prev) => ({ ...prev, [field]: message || undefined }));
    },
    [form],
  );

  const submitDisabled =
    !form.nama.trim() ||
    !form.email.trim() ||
    form.password.length < 10 ||
    form.password !== form.confirmPassword;

  const handleCreateSubmit = useCallback(async () => {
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
      setForm(INITIAL_FORM);
      setFormErrors({});
      if (page === 1) {
        reloadUsers();
      } else {
        setPage(1);
      }
    } catch (err) {
      const fields = extractFieldErrors(err);
      if (fields.length > 0) {
        const mapped: UserFormErrors = {};
        for (const item of fields) {
          mapped[item.field as keyof UserFormErrors] = item.message;
        }
        setFormErrors(mapped);
      }
      showToast((err as Error).message || 'Gagal menambahkan akun pengguna.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  }, [form, page, reloadUsers, showToast]);

  const handleConfirmToggleStatus = useCallback(async () => {
    if (!statusDialog) return;
    setIsToggling(true);
    try {
      const updated = await updateUserStatus(statusDialog.user.id, statusDialog.nextActive);
      showToast(
        updated?.is_active ? 'Akun berhasil diaktifkan.' : 'Akun berhasil dinonaktifkan.',
        'success',
      );
      setStatusDialog(null);
      reloadUsers();
    } catch (err) {
      showToast((err as Error).message || 'Gagal mengubah status akun.', 'error');
    } finally {
      setIsToggling(false);
    }
  }, [reloadUsers, showToast, statusDialog]);

  const handleResetChange = useCallback((field: 'password' | 'confirmPassword', value: string) => {
    setResetDialog((prev) => (prev ? { ...prev, [field]: value } : prev));
    setResetErrors((prev) => ({ ...prev, [field]: undefined }));
  }, []);

  const handleResetBlur = useCallback(
    (field: 'password' | 'confirmPassword') => {
      if (!resetDialog) return;
      if (field === 'password') {
        const passwordMsg = validateUserField('password', resetDialog.password);
        const confirmMsg = resetDialog.confirmPassword
          ? validateUserField('confirmPassword', resetDialog.confirmPassword, resetDialog.password)
          : null;
        setResetErrors((prev) => ({
          ...prev,
          password: passwordMsg || undefined,
          ...(resetDialog.confirmPassword ? { confirmPassword: confirmMsg || undefined } : {}),
        }));
        return;
      }
      const message = validateUserField(
        'confirmPassword',
        resetDialog.confirmPassword,
        resetDialog.password,
      );
      setResetErrors((prev) => ({ ...prev, confirmPassword: message || undefined }));
    },
    [resetDialog],
  );

  const handleConfirmResetPassword = useCallback(async () => {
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
  }, [reloadUsers, resetDialog, showToast]);

  const isDeleteEmailMatched = Boolean(
    deleteDialog &&
      deleteConfirmEmail.trim().toLowerCase() === deleteDialog.email.trim().toLowerCase(),
  );

  const handleConfirmDeleteUser = useCallback(async () => {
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
  }, [deleteDialog, isDeleteEmailMatched, page, reloadUsers, showToast, users.length]);

  const openResetModal = useCallback((user: User) => {
    setResetErrors({});
    setResetDialog({ user, password: '', confirmPassword: '' });
  }, []);

  const openDeleteModal = useCallback((user: User) => {
    setDeleteConfirmEmail('');
    setDeleteError('');
    setDeleteDialog(user);
  }, []);

  return {
    users,
    pagination,
    page,
    setPage,
    search,
    setSearch,
    roleFilter,
    setRoleFilter,
    activeFilter,
    setActiveFilter,
    isLoading,
    loadError,
    reloadUsers,
    isAddOpen,
    setIsAddOpen,
    form,
    formErrors,
    isSubmitting,
    submitDisabled,
    handleFormChange,
    handleFormBlur,
    handleCreateSubmit,
    statusDialog,
    setStatusDialog,
    isToggling,
    handleConfirmToggleStatus,
    resetDialog,
    setResetDialog,
    resetErrors,
    isResetting,
    openResetModal,
    handleResetChange,
    handleResetBlur,
    handleConfirmResetPassword,
    deleteDialog,
    setDeleteDialog,
    deleteConfirmEmail,
    setDeleteConfirmEmail,
    deleteError,
    setDeleteError,
    isDeleting,
    isDeleteEmailMatched,
    openDeleteModal,
    handleConfirmDeleteUser,
  };
}
