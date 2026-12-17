import { KeyRound, Plus, Search, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Input, Select } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { TableSkeleton } from '../components/ui/Skeleton';
import { UserActionModals } from '../features/users/UserActionModals';
import { useUsersFeature } from '../features/users/useUsersFeature';
import { useAuth } from '../hooks/useAuth';

function renderRoleBadge(role: string) {
  return role === 'owner' ? (
    <Badge variant="forest">
      <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Pemilik
    </Badge>
  ) : (
    <Badge variant="soga">
      <UserRound className="h-3 w-3" aria-hidden="true" /> Kasir
    </Badge>
  );
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const {
    users,
    pagination,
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
  } = useUsersFeature();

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
                        <td className="py-3 pr-4">{renderRoleBadge(item.role)}</td>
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
                              onClick={() => openResetModal(item)}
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
                              onClick={() =>
                                setStatusDialog({ user: item, nextActive: !item.is_active })
                              }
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
                              onClick={() => openDeleteModal(item)}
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
          <nav
            aria-label="Navigasi halaman pengguna"
            className="mt-4 flex items-center justify-between gap-2 border-t border-canvas-200 pt-3 text-xs text-forest-800"
          >
            <span>
              Halaman <strong className="tabular-nums">{pagination.page}</strong> dari{' '}
              <strong className="tabular-nums">{Math.max(1, pagination.total_pages)}</strong> ·{' '}
              <span className="tabular-nums">{pagination.total}</span> akun
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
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

      <UserActionModals
        isAddOpen={isAddOpen}
        onCloseAdd={() => setIsAddOpen(false)}
        form={form}
        formErrors={formErrors}
        isSubmitting={isSubmitting}
        submitDisabled={submitDisabled}
        onFormChange={handleFormChange}
        onFormBlur={handleFormBlur}
        onCreateSubmit={() => void handleCreateSubmit()}
        statusDialog={statusDialog}
        onCloseStatus={() => setStatusDialog(null)}
        isToggling={isToggling}
        onConfirmToggleStatus={() => void handleConfirmToggleStatus()}
        resetDialog={resetDialog}
        onCloseReset={() => setResetDialog(null)}
        resetErrors={resetErrors}
        isResetting={isResetting}
        onResetChange={handleResetChange}
        onResetBlur={handleResetBlur}
        onConfirmResetPassword={() => void handleConfirmResetPassword()}
        deleteDialog={deleteDialog}
        onCloseDelete={() => setDeleteDialog(null)}
        deleteConfirmEmail={deleteConfirmEmail}
        onChangeDeleteConfirmEmail={setDeleteConfirmEmail}
        deleteError={deleteError}
        onSetDeleteError={setDeleteError}
        isDeleting={isDeleting}
        isDeleteEmailMatched={isDeleteEmailMatched}
        onConfirmDeleteUser={() => void handleConfirmDeleteUser()}
      />
    </div>
  );
}

export default UsersPage;
