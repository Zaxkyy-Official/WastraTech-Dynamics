import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, History, RotateCcw } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Select } from '../../components/ui/Input';
import { TableSkeleton } from '../../components/ui/Skeleton';
import {
  formatAuditEntry,
  type AuditResolvedRefs,
  type FormattedAuditEntry,
} from '../../lib/auditFormatter';
import { type ExtendedErrorCode } from '../../lib/errors';
import { isRequestCanceled } from '../../services/apiClient';
import { getAuditLogs } from '../../services/dashboardService';
import { AuditDetailModal } from './AuditDetailModal';
import type { AuditActorOption, AuditLog, AuditPagination } from './dashboardTypes';

const ENTITY_OPTIONS = [
  { value: '', label: 'Semua entitas' },
  { value: 'transaction', label: 'Transaksi POS' },
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'product', label: 'Produk' },
  { value: 'material', label: 'Bahan Baku' },
  { value: 'hpp_recipe', label: 'Resep HPP' },
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'users', label: 'Pengguna' },
];

const ACTION_OPTIONS = [
  { value: '', label: 'Semua aksi' },
  { value: 'create', label: 'Tambah Data' },
  { value: 'update', label: 'Ubah Data' },
  { value: 'transaction.status_change', label: 'Ubah Status Bayar' },
  { value: 'delete', label: 'Hapus Data' },
  { value: 'approve', label: 'Verifikasi Pengeluaran' },
  { value: 'transaction.return', label: 'Retur Penjualan' },
  { value: 'transaction.payment_add', label: 'Cicilan Piutang' },
  { value: 'dashboard.import', label: 'Impor Data Transaksi' },
  { value: 'user.reset_password', label: 'Reset Kata Sandi' },
  { value: 'auth.password_change', label: 'Ganti Kata Sandi' },
];

const PAGE_SIZE = 10;

function roleLabelShort(role: string): string {
  if (role === 'owner') return 'Pemilik';
  if (role === 'cashier') return 'Kasir';
  return role;
}

export function AuditTrailPanel() {
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [resolvedRefs, setResolvedRefs] = useState<AuditResolvedRefs>({
    products: {},
    materials: {},
  });
  const [actors, setActors] = useState<AuditActorOption[]>([]);
  const [pagination, setPagination] = useState<AuditPagination>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    total_pages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<ExtendedErrorCode | ''>('');
  const [selectedEntry, setSelectedEntry] = useState<{
    log: AuditLog;
    formatted: FormattedAuditEntry;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadLogs = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorCode('');
    try {
      const result = await getAuditLogs(
        {
          page,
          limit: PAGE_SIZE,
          entity_type: entityType || undefined,
          action: action || undefined,
          actor_id: actorId || undefined,
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      setLogs(result.logs);
      setResolvedRefs(result.resolvedRefs);
      setActors(result.actors);
      setPagination(result.pagination);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      const apiErr = err as { code?: ExtendedErrorCode };
      setErrorCode(apiErr?.code || 'INTERNAL_ERROR');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [action, actorId, entityType, page]);

  useEffect(() => {
    void loadLogs();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadLogs]);

  const formattedRows = useMemo(
    () =>
      logs.map((log) => ({
        log,
        formatted: formatAuditEntry(log, resolvedRefs),
      })),
    [logs, resolvedRefs]
  );

  const hasActiveFilter = Boolean(entityType || action || actorId);
  const totalPages = Math.max(1, pagination.total_pages);

  const handleResetFilters = () => {
    setEntityType('');
    setAction('');
    setActorId('');
    setPage(1);
  };

  return (
    <Card>
      <CardHeader
        icon={<History className="h-5 w-5" aria-hidden="true" />}
        title="Audit Trail"
        description="Riwayat perubahan data bisnis dan akun (khusus Pemilik) dengan ringkasan yang mudah dibaca."
        action={
          <div className="flex items-center gap-2">
            {hasActiveFilter ? (
              <Button variant="outline" size="sm" onClick={handleResetFilters}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </Button>
            ) : null}
            <Badge variant="forest">Pemilik</Badge>
          </div>
        }
      />

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Select
          id="audit-entity"
          label="Jenis entitas"
          value={entityType}
          onChange={(event) => {
            setEntityType(event.target.value);
            setPage(1);
          }}
        >
          {ENTITY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>

        <Select
          id="audit-action"
          label="Aksi"
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
        >
          {ACTION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>

        <Select
          id="audit-actor"
          label="Pengguna"
          value={actorId}
          onChange={(event) => {
            setActorId(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua pengguna</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.nama} ({roleLabelShort(actor.role)})
            </option>
          ))}
          <option value="system">Sistem (Otomatis)</option>
        </Select>
      </div>

      <div className="mt-4">
        {isLoading ? (
          <TableSkeleton rows={4} />
        ) : errorCode ? (
          <ErrorState code={errorCode || 'INTERNAL_ERROR'} compact onRetry={loadLogs} />
        ) : formattedRows.length === 0 ? (
          <div className="rounded-xl border border-canvas-200 bg-canvas-50 p-6 text-center">
            <History className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-forest-900">
              {hasActiveFilter ? 'Tidak ada catatan audit yang cocok' : 'Belum ada catatan audit'}
            </p>
            <p className="mt-1 text-xs text-forest-800/80">
              {hasActiveFilter
                ? 'Coba ubah atau reset filter entitas, aksi, atau pengguna.'
                : 'Aksi penting seperti tambah, ubah, hapus transaksi, verifikasi, dan pengelolaan akun akan tercatat di sini.'}
            </p>
            {hasActiveFilter ? (
              <div className="mt-3">
                <Button variant="outline" size="sm" onClick={handleResetFilters}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Filter
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-soga-400/35 bg-white">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead className="bg-canvas-100/90 text-forest-900">
                <tr>
                  <th className="w-36 px-3.5 py-2.5 font-semibold">Waktu (WIB)</th>
                  <th className="w-44 px-3.5 py-2.5 font-semibold">Pengguna</th>
                  <th className="w-40 px-3.5 py-2.5 font-semibold">Aksi</th>
                  <th className="w-40 px-3.5 py-2.5 font-semibold">Entitas</th>
                  <th className="px-3.5 py-2.5 font-semibold">Perubahan</th>
                  <th className="hidden w-28 px-3.5 py-2.5 font-semibold xl:table-cell">IP</th>
                  <th className="w-24 px-3.5 py-2.5 text-right font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody>
                {formattedRows.map(({ log, formatted }) => (
                  <tr
                    key={log.id}
                    className="border-t border-canvas-200 align-top transition-colors hover:bg-canvas-50/80"
                  >
                    <td className="px-3.5 py-3">
                      <span className="block font-medium tabular-nums text-forest-900">
                        {formatted.timestampWib}
                      </span>
                      {formatted.relativeTime ? (
                        <span className="mt-0.5 block text-[11px] text-forest-800/70">
                          {formatted.relativeTime}
                        </span>
                      ) : null}
                    </td>

                    <td className="px-3.5 py-3">
                      {formatted.isSystemActor ? (
                        <span className="font-medium text-forest-800/75">
                          {formatted.actorName}
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <span className="block font-semibold text-forest-900">
                            {formatted.actorName}
                          </span>
                          {formatted.actorRoleLabel ? (
                            <Badge
                              variant={formatted.actorRoleVariant}
                              className="px-2 py-0 text-[10px]"
                            >
                              {formatted.actorRoleLabel}
                            </Badge>
                          ) : null}
                        </div>
                      )}
                    </td>

                    <td className="px-3.5 py-3">
                      <Badge variant={formatted.actionBadgeVariant}>{formatted.actionLabel}</Badge>
                    </td>

                    <td className="px-3.5 py-3">
                      <span className="block font-medium text-forest-900">
                        {formatted.entityLabel}
                      </span>
                      {formatted.entitySubtext ? (
                        <span className="mt-0.5 block text-[11px] font-medium tabular-nums text-forest-800/75">
                          {formatted.entitySubtext}
                        </span>
                      ) : null}
                    </td>

                    <td className="max-w-sm px-3.5 py-3">
                      <p className="line-clamp-2 leading-relaxed text-forest-900">
                        {formatted.summary}
                      </p>
                      {log.ip ? (
                        <span className="mt-1 block font-mono text-[10px] tabular-nums text-forest-800/65 xl:hidden">
                          IP: {log.ip}
                        </span>
                      ) : null}
                    </td>

                    <td className="hidden px-3.5 py-3 font-mono text-[11px] tabular-nums text-forest-800/80 xl:table-cell">
                      {log.ip || '-'}
                    </td>

                    <td className="px-3.5 py-2 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 px-3"
                        onClick={() => setSelectedEntry({ log, formatted })}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Detail
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-forest-800/80">
        <span className="tabular-nums">
          Halaman {pagination.page} dari {totalPages} • {pagination.total} catatan
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || isLoading}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Sebelumnya
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || isLoading}
            onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
          >
            Berikutnya
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <AuditDetailModal
        log={selectedEntry?.log || null}
        formatted={selectedEntry?.formatted || null}
        onClose={() => setSelectedEntry(null)}
      />
    </Card>
  );
}
