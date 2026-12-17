import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Code2, Globe, User } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import {
  formatQtyNumber,
  formatRupiah,
  type AuditFormattedItem,
  type AuditItemDiff,
  type FormattedAuditEntry,
} from '../../lib/auditFormatter';
import type { AuditLog } from './dashboardTypes';

interface AuditDetailModalProps {
  log: AuditLog | null;
  formatted: FormattedAuditEntry | null;
  onClose: () => void;
}

const ITEM_DIFF_BADGE: Record<
  AuditItemDiff['status'],
  { label: string; variant: 'sage' | 'danger' | 'info' | 'neutral' }
> = {
  added: { label: 'Ditambah', variant: 'sage' },
  removed: { label: 'Dihapus', variant: 'danger' },
  changed: { label: 'Diubah', variant: 'info' },
  unchanged: { label: 'Tetap', variant: 'neutral' },
};

function formatNumberTransition(
  before: number | null,
  after: number | null,
  formatter: (val: number | null) => string
): string {
  const prev = formatter(before);
  const next = formatter(after);
  if (before === null && after === null) return '-';
  if (before === null) return next;
  if (after === null) return prev;
  if (prev === next) return next;
  return `${prev} → ${next}`;
}

function SingleStateItemsTable({ items }: { items: AuditFormattedItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-forest-800/80">
        Daftar Item ({items.length})
      </h4>
      <div className="overflow-x-auto rounded-xl border border-soga-400/40 bg-white">
        <table className="w-full min-w-[480px] border-collapse text-left text-xs">
          <thead className="bg-canvas-100/90 text-forest-900">
            <tr>
              <th className="px-3 py-2 font-semibold">Nama Produk / Bahan</th>
              <th className="px-3 py-2 text-right font-semibold">Qty</th>
              <th className="px-3 py-2 text-right font-semibold">Harga Satuan</th>
              <th className="px-3 py-2 text-right font-semibold">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.key} className="border-t border-canvas-200">
                <td className="px-3 py-2 font-medium text-forest-900">{item.name}</td>
                <td className="px-3 py-2 text-right tabular-nums text-forest-800">
                  {item.qty !== null ? `${formatQtyNumber(item.qty)} ${item.unit}` : '-'}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-forest-800">
                  {formatRupiah(item.unitPrice)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-forest-900">
                  {formatRupiah(item.subtotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ItemDiffComparisonTable({ diffs }: { diffs: AuditItemDiff[] }) {
  if (diffs.length === 0) return null;
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-forest-800/80">
        Perbandingan Daftar Item ({diffs.length})
      </h4>
      <div className="overflow-x-auto rounded-xl border border-soga-400/40 bg-white">
        <table className="w-full min-w-[540px] border-collapse text-left text-xs">
          <thead className="bg-canvas-100/90 text-forest-900">
            <tr>
              <th className="px-3 py-2 font-semibold">Status</th>
              <th className="px-3 py-2 font-semibold">Nama Produk / Bahan</th>
              <th className="px-3 py-2 text-right font-semibold">Qty</th>
              <th className="px-3 py-2 text-right font-semibold">Harga Satuan</th>
              <th className="px-3 py-2 text-right font-semibold">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {diffs.map((item, index) => {
              const badge = ITEM_DIFF_BADGE[item.status];
              return (
                <tr key={`${item.name}-${index}`} className="border-t border-canvas-200">
                  <td className="px-3 py-2">
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </td>
                  <td className="px-3 py-2 font-medium text-forest-900">{item.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-forest-800">
                    {formatNumberTransition(
                      item.beforeQty,
                      item.afterQty,
                      (val) => (val !== null ? `${formatQtyNumber(val)} ${item.unit}` : '-')
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-forest-800">
                    {formatNumberTransition(item.beforeUnitPrice, item.afterUnitPrice, formatRupiah)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-forest-900">
                    {formatNumberTransition(item.beforeSubtotal, item.afterSubtotal, formatRupiah)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AuditDetailModal({ log, formatted, onClose }: AuditDetailModalProps) {
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    setShowRawJson(false);
  }, [log?.id]);

  const isOpen = Boolean(log && formatted);
  const activeItems =
    formatted?.kind === 'delete'
      ? formatted.beforeItems
      : formatted?.kind === 'create'
        ? formatted.afterItems
        : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Detail Perubahan Audit"
      maxWidth="max-w-3xl"
    >
      {log && formatted ? (
        <div className="space-y-5">
          {/* Header metadata */}
          <div className="rounded-xl border border-soga-400/40 bg-canvas-100/70 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={formatted.actionBadgeVariant}>{formatted.actionLabel}</Badge>
              <span className="text-sm font-semibold text-forest-900">{formatted.entityLabel}</span>
              {formatted.entitySubtext ? (
                <span className="rounded-md border border-soga-400/40 bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-forest-900">
                  {formatted.entitySubtext}
                </span>
              ) : null}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-soga-400/30 pt-3 text-xs sm:grid-cols-3">
              <div className="flex items-start gap-2">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11px] text-forest-800/70">Pengguna</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-forest-900">{formatted.actorName}</span>
                    {formatted.actorRoleLabel ? (
                      <Badge variant={formatted.actorRoleVariant} className="px-2 py-0 text-[10px]">
                        {formatted.actorRoleLabel}
                      </Badge>
                    ) : null}
                  </div>
                  {formatted.actorEmail ? (
                    <p className="truncate text-[11px] text-forest-800/70">{formatted.actorEmail}</p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
                <div>
                  <p className="text-[11px] text-forest-800/70">Waktu (WIB)</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-forest-900">
                    {formatted.timestampWib}
                  </p>
                  {formatted.relativeTime ? (
                    <p className="text-[11px] text-forest-800/70">{formatted.relativeTime}</p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
                <div>
                  <p className="text-[11px] text-forest-800/70">Alamat IP</p>
                  <p className="mt-0.5 font-mono text-xs font-medium tabular-nums text-forest-900">
                    {log.ip || '-'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Ringkasan manusiawi */}
          <div className="rounded-xl border border-soga-400/35 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-forest-800/70">
              Ringkasan Perubahan
            </p>
            <p className="mt-1 text-sm leading-relaxed text-forest-900">{formatted.summary}</p>
          </div>

          {/* Isi utama: Ubah vs Tambah/Hapus */}
          {formatted.kind === 'update' ? (
            <div className="space-y-4">
              {formatted.fieldDiffs.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-forest-800/80">
                    Kolom yang Berubah ({formatted.fieldDiffs.length})
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-soga-400/40 bg-white">
                    <table className="w-full min-w-[440px] border-collapse text-left text-xs">
                      <thead className="bg-canvas-100/90 text-forest-900">
                        <tr>
                          <th className="w-1/3 px-3 py-2 font-semibold">Kolom</th>
                          <th className="w-1/3 px-3 py-2 font-semibold">Sebelum</th>
                          <th className="w-1/3 px-3 py-2 font-semibold">Sesudah</th>
                        </tr>
                      </thead>
                      <tbody>
                        {formatted.fieldDiffs.map((diff) => (
                          <tr key={diff.key} className="border-t border-canvas-200 align-top">
                            <td className="px-3 py-2 font-medium text-forest-900">{diff.label}</td>
                            <td className="px-3 py-2 tabular-nums text-forest-800/80">
                              {diff.before}
                            </td>
                            <td className="px-3 py-2 font-semibold tabular-nums text-forest-900">
                              {diff.after}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <ItemDiffComparisonTable diffs={formatted.itemDiffs} />

              {formatted.fieldDiffs.length === 0 && formatted.itemDiffs.length === 0 ? (
                <p className="rounded-xl border border-canvas-200 bg-canvas-50 p-4 text-xs text-forest-800/80">
                  Tidak ada perubahan kolom utama yang terdeteksi pada catatan ini.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              {formatted.details.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-forest-800/80">
                    {formatted.kind === 'delete' ? 'Data yang Dihapus' : 'Data yang Dicatat'}
                  </h4>
                  <dl className="grid grid-cols-1 gap-2.5 rounded-xl border border-soga-400/40 bg-white p-4 text-xs sm:grid-cols-2">
                    {formatted.details.map((entry) => (
                      <div key={entry.key} className="space-y-0.5">
                        <dt className="text-[11px] text-forest-800/70">{entry.label}</dt>
                        <dd className="font-medium tabular-nums text-forest-900">{entry.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}

              <SingleStateItemsTable items={activeItems} />
            </div>
          )}

          {/* Bagian bawah (tertutup default): JSON mentah */}
          <div className="border-t border-soga-400/30 pt-3">
            <button
              type="button"
              onClick={() => setShowRawJson((prev) => !prev)}
              aria-expanded={showRawJson}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-soga-400/50 bg-canvas-100/70 px-3 py-2 text-xs font-semibold text-forest-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
            >
              <Code2 className="h-4 w-4 text-soga-700" aria-hidden="true" />
              Detail Teknis (JSON Mentah)
              {showRawJson ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {showRawJson ? (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-forest-800/75">
                    Sebelum (before_json)
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-xl border border-soga-400/40 bg-forest-900/95 p-3 font-mono text-[11px] leading-relaxed text-canvas-100">
                    {formatted.sanitizedBefore === null || formatted.sanitizedBefore === undefined
                      ? 'Tidak ada data (null)'
                      : JSON.stringify(formatted.sanitizedBefore, null, 2)}
                  </pre>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-forest-800/75">
                    Sesudah (after_json)
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-xl border border-soga-400/40 bg-forest-900/95 p-3 font-mono text-[11px] leading-relaxed text-canvas-100">
                    {formatted.sanitizedAfter === null || formatted.sanitizedAfter === undefined
                      ? 'Tidak ada data (null)'
                      : JSON.stringify(formatted.sanitizedAfter, null, 2)}
                  </pre>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={onClose}>
              Tutup
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
