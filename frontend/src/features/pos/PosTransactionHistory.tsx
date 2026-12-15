import { Eye, FileText, Pencil, Trash2, Wallet } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input, Select } from '../../components/ui/Input';
import { TableSkeleton } from '../../components/ui/Skeleton';
import type { Pagination } from '../../types/api';
import { posErrorCode, type PosPaymentStatus, type PosTransaction } from '../../services/posService';
import { formatRupiah, formatTanggalShort } from '../../utils/formatters';
import type { HistoryStatusFilter, PosSort } from './usePosHistory';

const STATUS_LABEL: Record<PosPaymentStatus, string> = {
  lunas: 'Lunas',
  dp: 'DP',
  belum_bayar: 'Belum Bayar',
};

const STATUS_VARIANT: Record<PosPaymentStatus, 'sage' | 'warning' | 'danger'> = {
  lunas: 'sage',
  dp: 'warning',
  belum_bayar: 'danger',
};

interface PosTransactionHistoryProps {
  items: PosTransaction[];
  pagination: Pagination;
  isLoading: boolean;
  error: unknown;
  query: string;
  status: HistoryStatusFilter;
  sort: PosSort;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: HistoryStatusFilter) => void;
  onSortChange: (value: PosSort) => void;
  onLoadMore: () => void;
  onResetFilters: () => void;
  onRetry: () => void;
  onCreateNew: () => void;
  onDetail: (trx: PosTransaction) => void;
  onReceipt: (trx: PosTransaction) => void;
  onEdit: (trx: PosTransaction) => void;
  onStatus: (trx: PosTransaction) => void;
  onDelete: (trx: PosTransaction) => void;
  canModify: (trx: PosTransaction | null) => { allowed: boolean; reason?: string };
  isOwner: boolean;
}

export function PosTransactionHistory({
  items,
  pagination,
  isLoading,
  error,
  query,
  status,
  sort,
  onQueryChange,
  onStatusChange,
  onSortChange,
  onLoadMore,
  onResetFilters,
  onRetry,
  onCreateNew,
  onDetail,
  onReceipt,
  onEdit,
  onStatus,
  onDelete,
  canModify,
  isOwner,
}: PosTransactionHistoryProps) {
  const hasFilter = Boolean(query.trim() || status !== 'SEMUA');
  const hasMore = pagination.page < pagination.total_pages;

  return (
    <Card padding="sm" className="space-y-3">
      <CardHeader
        title="Daftar Transaksi"
        description="Cari kode/nama pelanggan, filter status bayar, lalu urutkan sesuai kebutuhan."
        action={<Badge variant="neutral" className="tabular-nums">{pagination.total} transaksi cocok</Badge>}
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input
          id="pos-history-search"
          label="Cari transaksi"
          placeholder="Kode transaksi atau nama pelanggan"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
        <Select
          id="pos-history-status"
          label="Status bayar"
          value={status}
          onChange={(event) => onStatusChange(event.target.value as HistoryStatusFilter)}
        >
          <option value="SEMUA">Semua Status</option>
          <option value="lunas">Lunas</option>
          <option value="dp">DP</option>
          <option value="belum_bayar">Belum Bayar</option>
        </Select>
        <Select
          id="pos-history-sort"
          label="Urutkan"
          value={sort}
          onChange={(event) => onSortChange(event.target.value as PosSort)}
        >
          <option value="-tanggal">Terbaru</option>
          <option value="tanggal">Terlama</option>
          <option value="-total">Total terbesar</option>
        </Select>
      </div>

      {isLoading && items.length === 0 ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState code={posErrorCode(error)} onRetry={onRetry} compact />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-soga-600/40 bg-canvas-50 p-5 text-center">
          <FileText className="mx-auto h-7 w-7 text-soga-700" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-forest-900">
            {hasFilter ? 'Tidak ada transaksi yang cocok' : 'Belum ada transaksi'}
          </p>
          <p className="mt-1 text-xs text-forest-800/75">
            {hasFilter
              ? 'Ubah kata kunci/status, atau buat transaksi baru.'
              : 'Transaksi yang Anda simpan akan tampil di sini.'}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {hasFilter ? (
              <Button variant="outline" size="sm" onClick={onResetFilters}>
                Reset Filter
              </Button>
            ) : null}
            <Button variant="primary" size="sm" onClick={onCreateNew}>
              Buat Transaksi
            </Button>
          </div>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Riwayat transaksi penjualan POS</caption>
            <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
              <tr>
                <th scope="col" className="px-3 py-2">Kode</th>
                <th scope="col" className="px-3 py-2">Tanggal</th>
                <th scope="col" className="px-3 py-2">Pelanggan</th>
                <th scope="col" className="px-3 py-2 text-right">Total</th>
                <th scope="col" className="px-3 py-2">Status</th>
                <th scope="col" className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-canvas-200">
              {items.map((trx) => {
                const modify = canModify(trx);
                return (
                  <tr key={trx.id}>
                    <th scope="row" className="px-3 py-2 text-left align-top">
                      <button
                        type="button"
                        onClick={() => onDetail(trx)}
                        className="font-semibold text-forest-900 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
                      >
                        {trx.kode_transaksi}
                      </button>
                      <p className="text-[11px] text-forest-800/65">{trx.metode_bayar}</p>
                    </th>
                    <td className="px-3 py-2 align-top text-forest-800">
                      {formatTanggalShort(trx.tanggal)}
                    </td>
                    <td className="px-3 py-2 align-top text-forest-800">
                      <span className="font-medium text-forest-900">{trx.nama_pelanggan_anonim}</span>
                      <p className="text-[11px] text-forest-800/65">{trx.pelanggan_tipe}</p>
                    </td>
                    <td className="px-3 py-2 text-right align-top font-sans font-bold tabular-nums text-forest-900">
                      {formatRupiah(trx.total)}
                      {Number(trx.sisa_tagihan) > 0 ? (
                        <p className="text-[11px] font-normal text-danger-700">
                          sisa {formatRupiah(trx.sisa_tagihan)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <Badge variant={STATUS_VARIANT[trx.status_bayar] || 'neutral'}>
                        {STATUS_LABEL[trx.status_bayar] || trx.status_bayar}
                      </Badge>
                      {!modify.allowed && !isOwner ? (
                        <p className="mt-1 text-[11px] text-warning-900">Perlu approve Pemilik</p>
                      ) : null}
                    </td>

<td className="px-3 py-2 align-top">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onDetail(trx)}
                          aria-label={`Lihat detail ${trx.kode_transaksi}`}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Detail</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onReceipt(trx)}
                          aria-label={`Cetak struk ${trx.kode_transaksi}`}
                        >
                          <FileText className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Struk</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onEdit(trx)}
                          disabled={!modify.allowed}
                          title={modify.reason}
                          aria-label={`Ubah transaksi ${trx.kode_transaksi}`}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Ubah</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onStatus(trx)}
                          disabled={!modify.allowed}
                          title={modify.reason}
                          aria-label={`Ubah status bayar ${trx.kode_transaksi}`}
                        >
                          <Wallet className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Status</span>
                        </Button>
                        {isOwner ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onDelete(trx)}
                            aria-label={`Hapus transaksi ${trx.kode_transaksi}`}
                            className="text-danger-700 hover:bg-danger-50"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline">Hapus</span>
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}


</tbody>
          </table>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-200 pt-3 text-xs text-forest-800">
          <span className="tabular-nums">
            Menampilkan <strong className="text-forest-900">{items.length}</strong> dari{' '}
            <strong className="text-forest-900">{pagination.total}</strong> transaksi
          </span>
          {hasMore ? (
            <Button variant="outline" size="sm" onClick={onLoadMore} isLoading={isLoading}>
              Muat {Math.min(30, pagination.total - items.length)} Lagi
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}