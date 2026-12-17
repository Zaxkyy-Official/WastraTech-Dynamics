import { useMemo } from 'react';
import { AlertTriangle, FileText, Pencil, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import type {
  PosPaymentStatus,
  PosTransaction,
  TransactionPayment,
} from '../../../services/posService';
import { formatNumber, formatRupiah, formatTanggalId } from '../../../utils/formatters';

const STATUS_LABEL: Record<PosPaymentStatus, string> = {
  lunas: 'Lunas',
  dp: 'DP',
  belum_bayar: 'Belum Bayar',
};

interface PosDetailModalProps {
  transaction: PosTransaction | null;
  canModify: (trx: PosTransaction | null) => { allowed: boolean; reason?: string };
  isOwner: boolean;
  onClose: () => void;
  onEdit: (trx: PosTransaction) => void;
  onStatus: (trx: PosTransaction) => void;
  onDelete: (trx: PosTransaction) => void;
  onReceipt: (trx: PosTransaction) => void;
  onReturn: (trx: PosTransaction) => void;
  onPayment: (trx: PosTransaction) => void;
}

export function PosDetailModal({
  transaction,
  canModify,
  isOwner,
  onClose,
  onEdit,
  onStatus,
  onDelete,
  onReceipt,
  onReturn,
  onPayment,
}: PosDetailModalProps) {
  const modify = canModify(transaction);
  const returns = transaction?.returns || [];
  const hasReturn = Boolean(transaction?.has_return) || returns.length > 0;
  const payments: TransactionPayment[] = transaction?.payments || [];

  // UC-F03: sisa qty yang masih dapat diretur per item (qty terjual − Σ qty_retur).
  const remainingByItem = useMemo(() => {
    const map = new Map<string, number>();
    if (!transaction) return map;
    for (const item of transaction.items) map.set(item.id, Number(item.qty) || 0);
    for (const doc of returns) {
      for (const line of doc.items) {
        map.set(
          line.transaction_item_id,
          Math.max(0, (map.get(line.transaction_item_id) || 0) - Number(line.qty_retur)),
        );
      }
    }
    return map;
  }, [transaction, returns]);
  const canReturn = Boolean(transaction) && [...remainingByItem.values()].some((qty) => qty > 0);

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Detail ${transaction.kode_transaksi}` : 'Detail transaksi'}
      maxWidth="max-w-2xl"
    >
      {transaction ? (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="soga">{transaction.pelanggan_tipe}</Badge>
            <Badge variant="soga">{transaction.metode_bayar}</Badge>
            <Badge variant="warning">{STATUS_LABEL[transaction.status_bayar]}</Badge>
            <Badge variant="neutral">{formatTanggalId(transaction.tanggal)}</Badge>
            {hasReturn ? (
              <Badge variant="danger">
                <RotateCcw className="h-3 w-3" aria-hidden="true" /> Ada Retur
              </Badge>
            ) : null}
          </div>

          <p className="text-xs text-forest-800/80">
            Pelanggan:{' '}
            <strong className="font-semibold text-forest-900">
              {transaction.nama_pelanggan_anonim}
            </strong>
          </p>

          <div className="space-y-2 rounded-xl border border-soga-400/50 bg-white p-3.5">
            {transaction.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 border-b border-canvas-200 pb-2 last:border-b-0 last:pb-0"
              >
                <div>
                  <p className="font-semibold text-forest-900">{item.product_nama}</p>
                  <p className="text-xs tabular-nums text-forest-800">
                    {formatNumber(item.qty, 2)} × {formatRupiah(item.harga_satuan)} (HPP{' '}
                    {formatRupiah(item.hpp_snapshot)})
                  </p>
                </div>
                <p className="font-sans font-bold tabular-nums text-forest-900">
                  {formatRupiah(item.subtotal)}
                </p>
              </div>
            ))}
          </div>

          <dl className="space-y-1 rounded-xl bg-canvas-100 p-3.5 text-xs">
            <div className="flex justify-between">
              <dt>Total</dt>
              <dd className="font-sans font-bold tabular-nums">{formatRupiah(transaction.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Dibayar</dt>
              <dd className="font-sans tabular-nums">
                {formatRupiah(transaction.nominal_dibayar)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Sisa tagihan</dt>
              <dd className="font-sans tabular-nums">{formatRupiah(transaction.sisa_tagihan)}</dd>
            </div>
            {hasReturn ? (
              <div className="flex justify-between text-danger-800">
                <dt>Total retur</dt>
                <dd className="font-sans font-bold tabular-nums">
                  {formatRupiah(transaction.total_retur || 0)}
                </dd>
              </div>
            ) : null}
          </dl>

          {payments.length > 0 ? (
            <section aria-label="Riwayat pembayaran cicilan" className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-forest-800/80">
                Riwayat Pembayaran ({payments.length})
              </h4>
              <ul className="divide-y divide-canvas-200 rounded-xl border border-soga-400/40 bg-white text-xs">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div>
                      <p className="font-sans font-semibold tabular-nums text-forest-900">
                        {formatRupiah(payment.nominal)}
                        <span className="ml-2 font-normal text-forest-800/80">
                          {payment.metode_bayar}
                        </span>
                      </p>
                      <p className="text-[11px] text-forest-800/70">
                        {formatTanggalId(payment.tanggal_bayar)}
                        {payment.actor_nama ? ` · oleh ${payment.actor_nama}` : ''}
                        {payment.catatan ? ` · ${payment.catatan}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {hasReturn ? (
            <section aria-label="Riwayat retur transaksi" className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-forest-800/80">
                Riwayat Retur ({returns.length})
              </h4>
              {returns.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-danger-300/60 bg-danger-50/50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-sans font-semibold tabular-nums text-forest-900">
                      {doc.kode_retur}
                    </p>
                    <p className="tabular-nums text-forest-800">{formatTanggalId(doc.tanggal)}</p>
                  </div>
                  <p className="mt-1 text-forest-800/85">Alasan: {doc.alasan}</p>
                  <ul className="mt-1 space-y-0.5">
                    {doc.items.map((line) => (
                      <li key={line.id} className="flex justify-between gap-2 tabular-nums">
                        <span>
                          {line.product_nama} × {formatNumber(line.qty_retur, 2)}
                        </span>
                        <span>{formatRupiah(line.subtotal_retur)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}

          {!modify.allowed && modify.reason ? (
            <p
              role="status"
              className="rounded-lg border border-warning-400 bg-warning-50 p-2 text-xs text-warning-900"
            >
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              {modify.reason}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onReceipt(transaction)}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              Cetak Struk
            </Button>
            {Number(transaction.sisa_tagihan) > 0 ? (
              <Button variant="secondary" size="sm" onClick={() => onPayment(transaction)}>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                Tambah Pembayaran
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStatus(transaction)}
              disabled={!modify.allowed}
              title={modify.reason}
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Ubah Status
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onEdit(transaction)}
              disabled={!modify.allowed}
              title={modify.reason}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Ubah
            </Button>
            {isOwner && canReturn ? (
              <Button variant="secondary" size="sm" onClick={() => onReturn(transaction)}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Retur Parsial
              </Button>
            ) : null}
            {isOwner ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDelete(transaction)}
                className="text-danger-700 hover:bg-danger-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Hapus
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
