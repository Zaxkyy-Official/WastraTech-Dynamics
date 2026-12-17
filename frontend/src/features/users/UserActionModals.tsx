import { Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import type { User } from '../../types/api';
import { cn } from '../../utils/cn';
import type {
  ResetDialogState,
  StatusDialogState,
  UserFormErrors,
  UserFormState,
} from './useUsersFeature';

interface UserActionModalsProps {
  isAddOpen: boolean;
  onCloseAdd: () => void;
  form: UserFormState;
  formErrors: UserFormErrors;
  isSubmitting: boolean;
  submitDisabled: boolean;
  onFormChange: (field: keyof UserFormState, value: string) => void;
  onFormBlur: (field: keyof UserFormState) => void;
  onCreateSubmit: () => void;

  statusDialog: StatusDialogState | null;
  onCloseStatus: () => void;
  isToggling: boolean;
  onConfirmToggleStatus: () => void;

  resetDialog: ResetDialogState | null;
  onCloseReset: () => void;
  resetErrors: { password?: string; confirmPassword?: string };
  isResetting: boolean;
  onResetChange: (field: 'password' | 'confirmPassword', value: string) => void;
  onResetBlur: (field: 'password' | 'confirmPassword') => void;
  onConfirmResetPassword: () => void;

  deleteDialog: User | null;
  onCloseDelete: () => void;
  deleteConfirmEmail: string;
  onChangeDeleteConfirmEmail: (value: string) => void;
  deleteError: string;
  onSetDeleteError: (msg: string) => void;
  isDeleting: boolean;
  isDeleteEmailMatched: boolean;
  onConfirmDeleteUser: () => void;
}

export function UserActionModals({
  isAddOpen,
  onCloseAdd,
  form,
  formErrors,
  isSubmitting,
  submitDisabled,
  onFormChange,
  onFormBlur,
  onCreateSubmit,
  statusDialog,
  onCloseStatus,
  isToggling,
  onConfirmToggleStatus,
  resetDialog,
  onCloseReset,
  resetErrors,
  isResetting,
  onResetChange,
  onResetBlur,
  onConfirmResetPassword,
  deleteDialog,
  onCloseDelete,
  deleteConfirmEmail,
  onChangeDeleteConfirmEmail,
  deleteError,
  onSetDeleteError,
  isDeleting,
  isDeleteEmailMatched,
  onConfirmDeleteUser,
}: UserActionModalsProps) {
  return (
    <>
      <Modal
        isOpen={isAddOpen}
        onClose={() => (isSubmitting ? undefined : onCloseAdd())}
        title="Tambah Akun Pengguna"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!submitDisabled) onCreateSubmit();
          }}
        >
          <Input
            id="user-nama"
            label="Nama Lengkap"
            value={form.nama}
            onChange={(e) => onFormChange('nama', e.target.value)}
            onBlur={() => onFormBlur('nama')}
            error={formErrors.nama}
            autoComplete="off"
            required
          />
          <Input
            id="user-email"
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => onFormChange('email', e.target.value)}
            onBlur={() => onFormBlur('email')}
            error={formErrors.email}
            autoComplete="off"
            required
          />
          <Select
            id="user-role"
            label="Peran"
            value={form.role}
            onChange={(e) => onFormChange('role', e.target.value)}
          >
            <option value="cashier">Kasir</option>
            <option value="owner">Pemilik</option>
          </Select>
          <Input
            id="user-password"
            label="Kata Sandi Awal"
            type="password"
            value={form.password}
            onChange={(e) => onFormChange('password', e.target.value)}
            onBlur={() => onFormBlur('password')}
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
            onChange={(e) => onFormChange('confirmPassword', e.target.value)}
            onBlur={() => onFormBlur('confirmPassword')}
            error={formErrors.confirmPassword}
            autoComplete="new-password"
            required
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onCloseAdd} disabled={isSubmitting}>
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
        onClose={() => (isToggling ? undefined : onCloseStatus())}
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
                  : 'border-warning-400 bg-warning-50 text-warning-900',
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
              <Button variant="outline" onClick={onCloseStatus} disabled={isToggling}>
                Batal
              </Button>
              <Button
                variant={statusDialog.nextActive ? 'primary' : 'danger'}
                onClick={onConfirmToggleStatus}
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
        onClose={() => (isResetting ? undefined : onCloseReset())}
        title="Reset Kata Sandi"
        maxWidth="max-w-lg"
      >
        {resetDialog ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                resetDialog.password.length >= 10 &&
                resetDialog.password === resetDialog.confirmPassword
              ) {
                onConfirmResetPassword();
              }
            }}
          >
            <p className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-sm text-warning-900">
              Reset kata sandi akun <strong>{resetDialog.user.nama}</strong> ({resetDialog.user.email}
              ). Sesi aktif akun ini akan langsung dicabut, dan akun wajib mengganti sandi saat
              login berikutnya.
            </p>
            <Input
              id="reset-password"
              label="Kata Sandi Baru"
              type="password"
              value={resetDialog.password}
              onChange={(e) => onResetChange('password', e.target.value)}
              onBlur={() => onResetBlur('password')}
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
              onChange={(e) => onResetChange('confirmPassword', e.target.value)}
              onBlur={() => onResetBlur('confirmPassword')}
              error={resetErrors.confirmPassword}
              autoComplete="new-password"
              required
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={onCloseReset} disabled={isResetting}>
                Batal
              </Button>
              <Button
                type="submit"
                isLoading={isResetting}
                disabled={
                  isResetting ||
                  resetDialog.password.length < 10 ||
                  resetDialog.password !== resetDialog.confirmPassword
                }
              >
                Reset Kata Sandi
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        isOpen={deleteDialog !== null}
        onClose={() => (isDeleting ? undefined : onCloseDelete())}
        title="Hapus Akun Pengguna"
        maxWidth="max-w-lg"
      >
        {deleteDialog ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              onConfirmDeleteUser();
            }}
          >
            <div className="rounded-xl border border-danger-300 bg-danger-50 p-3.5 text-sm text-danger-900">
              <p>
                Anda akan menghapus akun <strong>{deleteDialog.nama}</strong> ({deleteDialog.email})
                · peran <strong>{deleteDialog.role === 'owner' ? 'Pemilik' : 'Kasir'}</strong>.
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
                onChangeDeleteConfirmEmail(e.target.value);
                if (deleteError) onSetDeleteError('');
              }}
              onBlur={() => {
                if (deleteConfirmEmail.trim() && !isDeleteEmailMatched) {
                  onSetDeleteError('Email konfirmasi tidak sesuai dengan email akun yang akan dihapus.');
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
                onClick={onCloseDelete}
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
    </>
  );
}
