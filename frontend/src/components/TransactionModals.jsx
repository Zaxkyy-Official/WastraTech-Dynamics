import { useEffect, useState } from 'react';
import CustomOptionSelect from './CustomOptionSelect';
import { ErrorState } from './StatePanel';
import { OriginBadge, PaymentStatusBadge } from './StatusBadge';
import api, { extractErrorInfo } from '../lib/api';
import {
  formatDateId,
  formatDateTimeId,
  formatNumber,
  formatPercent,
  formatRupiah,
  toLocalDateInputValue,
} from '../lib/format';
import {
  computeTransactionPaymentSummary,
  formatPaymentMethodLabel,
  formatSegmentLabel,
  saveStoredCustomOption,
} from '../lib/receiptPrinter';

function resolveInitialDpAmount(totalPenjualan, existingNominal, existingStatus) {
  if (
    existingStatus === 'dp' &&
    existingNominal > 0 &&
    existingNominal < totalPenjualan
  ) {
    return Math.round(existingNominal);
  }
  return totalPenjualan > 0 ? Math.round(totalPenjualan * 0.5) : 0;
}

export function TransactionDetailModal({
  open,
  onClose,
  transaction,
  isOwner = false,
  onPrintReceipt,
  onEdit,
  onDelete,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !transaction) return null;

  const { total, status, paid, remaining } = computeTransactionPaymentSummary(transaction);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-transaction-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="detail-transaction-title" className="font-headline text-[20px] font-bold">
                Detail Transaksi ({transaction.kode_transaksi})
              </h2>
              <OriginBadge origin={transaction.data_origin} />
              <PaymentStatusBadge status={status} />
            </div>
            <p className="font-body text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Dicatat pada {formatDateTimeId(transaction.tanggal)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail transaksi"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pelanggan &amp; Segmen
            </span>
            <strong className="font-title text-[14px]">{transaction.nama_pelanggan_anonim}</strong>
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Segmen: {formatSegmentLabel(transaction.pelanggan_tipe)}
            </span>
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Metode: {formatPaymentMethodLabel(transaction.metode_bayar)}
            </span>
          </div>

          <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1 tabular-nums">
            <span className="font-label text-[11px] uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Status Pembayaran &amp; Piutang
            </span>
            <div className="flex justify-between">
              <span>Nominal Dibayar / DP:</span>
              <strong className="text-light-primary dark:text-dark-primary">{formatRupiah(paid)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Sisa Kekurangan:</span>
              <strong className={remaining > 0 ? 'text-light-error dark:text-dark-error' : ''}>
                {formatRupiah(remaining)}
              </strong>
            </div>
            <div className="flex justify-between text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>{status === 'dp' ? 'Tanggal Bayar DP:' : 'Tanggal Pelunasan:'}</span>
              <span>{transaction.tanggal_bayar ? formatDateId(transaction.tanggal_bayar) : '-'}</span>
            </div>
            {transaction.tanggal_jatuh_tempo && status !== 'lunas' && (
              <div className="flex justify-between text-[12px] text-sogan-text dark:text-amber-300">
                <span>Jatuh Tempo:</span>
                <span>{formatDateId(transaction.tanggal_jatuh_tempo)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded border border-light-outline-variant dark:border-dark-outline-variant">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
              <tr>
                <th className="px-3 py-2 font-label text-[11.5px] font-semibold">Produk</th>
                <th className="px-3 py-2 font-label text-[11.5px] font-semibold text-right">Qty</th>
                <th className="px-3 py-2 font-label text-[11.5px] font-semibold text-right">Harga Satuan</th>
                <th className="px-3 py-2 font-label text-[11.5px] font-semibold text-right">HPP Snapshot</th>
                <th className="px-3 py-2 font-label text-[11.5px] font-semibold text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant tabular-nums">
              {(transaction.items || []).map((it) => (
                <tr key={it.id || `${it.product_id}-${it.qty}`}>
                  <td className="px-3 py-2 font-medium">{it.product_nama || 'Produk Batik'}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(it.qty)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(it.harga_satuan)}</td>
                  <td className="px-3 py-2 text-right text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {formatRupiah(it.hpp_snapshot)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold">{formatRupiah(it.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[13px] tabular-nums">
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Total Penjualan
            </span>
            <strong className="text-[15px]">{formatRupiah(total)}</strong>
          </div>
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Total Snapshot HPP
            </span>
            <strong className="text-[15px]">{formatRupiah(transaction.total_hpp)}</strong>
          </div>
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Laba Kotor (Margin)
            </span>
            <strong
              className={`text-[15px] ${
                transaction.laba_kotor < 0
                  ? 'text-light-error dark:text-dark-error'
                  : 'text-light-primary dark:text-dark-primary'
              }`}
            >
              {formatRupiah(transaction.laba_kotor)} ({formatPercent(transaction.margin_persen)})
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex flex-wrap items-center gap-2">
            {onPrintReceipt && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPrintReceipt(transaction);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
                <span>Cetak Struk</span>
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(transaction);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                <span>Edit Transaksi</span>
              </button>
            )}
            {isOwner && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete(transaction);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-error/40 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container px-4 py-2 font-label text-[13px] font-semibold"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                <span>Hapus</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant px-4 py-2 font-label text-[13px] font-semibold"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

export function QuickPaymentStatusModal({ open, onClose, transaction, onSaved }) {
  const [statusBayar, setStatusBayar] = useState('lunas');
  const [nominalDp, setNominalDp] = useState('');
  const [tanggalBayar, setTanggalBayar] = useState('');
  const [tanggalJatuhTempo, setTanggalJatuhTempo] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open || !transaction) return;
    const total = Number(transaction.total || 0);
    const nextStatus = transaction.nextStatusPreset || transaction.status_bayar || 'lunas';
    setStatusBayar(nextStatus);
    setNominalDp(
      String(resolveInitialDpAmount(total, Number(transaction.nominal_dibayar || 0), transaction.status_bayar)),
    );
    setTanggalBayar(
      toLocalDateInputValue(
        nextStatus === 'lunas' ? new Date() : transaction.tanggal_bayar || new Date(),
      ),
    );
    setTanggalJatuhTempo(transaction.tanggal_jatuh_tempo || '');
    setErrorInfo(null);
  }, [open, transaction]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open || !transaction) return null;

  const total = Number(transaction.total || 0);
  const parsedDp = Math.max(0, Number(nominalDp) || 0);
  const sisaTagihan =
    statusBayar === 'lunas'
      ? 0
      : statusBayar === 'dp'
        ? Math.max(0, Math.round(total - parsedDp))
        : total;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (statusBayar === 'dp' && (parsedDp <= 0 || parsedDp >= total)) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Nominal DP harus lebih dari Rp 0 dan lebih kecil dari Total Transaksi.',
        step: 'Atur nominal DP yang sesuai atau pilih Lunas jika dibayar penuh.',
      });
      return;
    }

    setSaving(true);
    setErrorInfo(null);
    try {
      const res = await api.patch(`/transactions/${transaction.id}/status`, {
        status_bayar: statusBayar,
        nominal_dibayar: statusBayar === 'dp' ? parsedDp : statusBayar === 'lunas' ? total : 0,
        tanggal_bayar: statusBayar === 'belum_bayar' ? null : tanggalBayar || null,
        tanggal_jatuh_tempo: statusBayar === 'lunas' ? null : tanggalJatuhTempo || null,
      });
      onSaved(res.data.data.transaction);
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal memperbarui status pembayaran transaksi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-status-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="modal-panel w-full max-w-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="quick-status-title" className="font-headline text-[19px] font-bold">
              Perbarui Pembayaran ({transaction.kode_transaksi})
            </h2>
            <p className="font-body text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Catat pelunasan, jumlah DP yang diterima, sisa kekurangan, dan tanggal pembayaran.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup pembaruan status pembayaran"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3 flex justify-between text-[13px] tabular-nums">
          <span>Total Tagihan Transaksi</span>
          <strong className="text-light-primary dark:text-dark-primary">{formatRupiah(total)}</strong>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold">Status Pembayaran</span>
          <select
            value={statusBayar}
            onChange={(e) => setStatusBayar(e.target.value)}
            className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
          >
            <option value="lunas">Lunas</option>
            <option value="dp">DP (Uang Muka)</option>
            <option value="belum_bayar">Belum Bayar</option>
          </select>
        </label>

        {statusBayar === 'dp' && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Nominal Uang DP (Rp)</span>
              <input
                type="number"
                min="1"
                max={Math.max(1, total - 1)}
                step="1000"
                required
                value={nominalDp}
                onChange={(e) => setNominalDp(e.target.value)}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[0.3, 0.5, 0.7].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setNominalDp(String(Math.round(total * pct)))}
                  className="min-h-[34px] px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-semibold tabular-nums hover:border-light-primary"
                >
                  {Math.round(pct * 100)}% ({formatRupiah(Math.round(total * pct))})
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {statusBayar !== 'belum_bayar' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">
                {statusBayar === 'dp' ? 'Tanggal Pembayaran DP' : 'Tanggal Pelunasan'}
              </span>
              <input
                type="date"
                required
                value={tanggalBayar}
                onChange={(e) => setTanggalBayar(e.target.value)}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
          )}
          {statusBayar !== 'lunas' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Tanggal Jatuh Tempo (Opsional)</span>
              <input
                type="date"
                value={tanggalJatuhTempo}
                onChange={(e) => setTanggalJatuhTempo(e.target.value)}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
          )}
        </div>

        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 grid grid-cols-2 gap-2 text-[13px] tabular-nums">
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Nominal Diterima
            </span>
            <strong className="text-light-primary dark:text-dark-primary">
              {formatRupiah(statusBayar === 'lunas' ? total : statusBayar === 'dp' ? parsedDp : 0)}
            </strong>
          </div>
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Sisa Kekurangan
            </span>
            <strong className={sisaTagihan > 0 ? 'text-light-error dark:text-dark-error' : ''}>
              {formatRupiah(sisaTagihan)}
            </strong>
          </div>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant px-4 py-2 font-label text-[13px] font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check_circle</span>
            <span>{saving ? 'Menyimpan...' : 'Simpan Status Pembayaran'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function EditTransactionModal({
  open,
  onClose,
  transaction,
  products = [],
  segmentOptions = [],
  paymentMethodOptions = [],
  onSaved,
}) {
  const [form, setForm] = useState({
    nama_pelanggan_anonim: '',
    pelanggan_tipe: 'B2C',
    metode_bayar: 'transfer',
    status_bayar: 'lunas',
    nominal_dibayar: '',
    tanggal: '',
    tanggal_bayar: '',
    tanggal_jatuh_tempo: '',
    confirm_below_hpp: false,
  });
  const [editItems, setEditItems] = useState([]);
  const [addProductId, setAddProductId] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open || !transaction) return;
    const mappedItems = (transaction.items || []).map((it) => {
      const catalogMatch = products.find((p) => p.id === it.product_id);
      return {
        product_id: it.product_id,
        product_nama: it.product_nama || catalogMatch?.nama || 'Produk Batik',
        qty: Number(it.qty || 1),
        harga_satuan: Number(it.harga_satuan || 0),
        hpp_unit: Number(
          it.hpp_snapshot ??
            catalogMatch?.hpp_unit_snapshot ??
            Math.round(Number(it.harga_satuan || 0) * 0.56),
        ),
      };
    });
    const total = mappedItems.reduce((acc, it) => acc + it.qty * it.harga_satuan, 0) || Number(transaction.total || 0);
    setEditItems(mappedItems);
    setAddProductId(products[0]?.id || '');
    setForm({
      nama_pelanggan_anonim: transaction.nama_pelanggan_anonim || '',
      pelanggan_tipe: transaction.pelanggan_tipe || 'B2C',
      metode_bayar: transaction.metode_bayar || 'transfer',
      status_bayar: transaction.status_bayar || 'lunas',
      nominal_dibayar: String(
        resolveInitialDpAmount(total, Number(transaction.nominal_dibayar || 0), transaction.status_bayar),
      ),
      tanggal: toLocalDateInputValue(transaction.tanggal || new Date()),
      tanggal_bayar: transaction.tanggal_bayar
        ? toLocalDateInputValue(transaction.tanggal_bayar)
        : toLocalDateInputValue(transaction.tanggal || new Date()),
      tanggal_jatuh_tempo: transaction.tanggal_jatuh_tempo || '',
      confirm_below_hpp: false,
    });
    setErrorInfo(null);
  }, [open, transaction, products]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open || !transaction) return null;

  const computedTotal =
    editItems.length > 0
      ? editItems.reduce((acc, it) => acc + Number(it.qty || 0) * Number(it.harga_satuan || 0), 0)
      : Number(transaction.total || 0);
  const computedHpp =
    editItems.length > 0
      ? editItems.reduce((acc, it) => acc + Number(it.qty || 0) * Number(it.hpp_unit || 0), 0)
      : Number(transaction.total_hpp || 0);
  const hasBelowHpp = editItems.some((it) => Number(it.harga_satuan) < Number(it.hpp_unit));

  const parsedDp = Math.max(0, Number(form.nominal_dibayar) || 0);
  const paidPreview =
    form.status_bayar === 'lunas'
      ? computedTotal
      : form.status_bayar === 'dp'
        ? parsedDp
        : 0;
  const remainingPreview = Math.max(0, Math.round(computedTotal - paidPreview));

  const handleUpdateLine = (idx, patch) => {
    setEditItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
    setForm((p) => ({ ...p, confirm_below_hpp: false }));
  };

  const handleAddLine = () => {
    const prod = products.find((p) => p.id === addProductId);
    if (!prod) return;
    setEditItems((prev) => {
      const idx = prev.findIndex((it) => it.product_id === prod.id);
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, qty: Number(it.qty) + 1 } : it));
      }
      return [
        ...prev,
        {
          product_id: prod.id,
          product_nama: prod.nama,
          qty: 1,
          harga_satuan: Number(prod.harga_katalog || 0),
          hpp_unit: Number(prod.hpp_unit_snapshot ?? Math.round(Number(prod.harga_katalog || 0) * 0.56)),
        },
      ];
    });
  };

  const handleRemoveLine = (idx) => {
    if (editItems.length <= 1) return;
    setEditItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.nama_pelanggan_anonim.trim().length < 2) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Nama pelanggan anonim minimal 2 karakter.',
        step: 'Isi nama pelanggan atau instansi tanpa data PII sensitif.',
      });
      return;
    }
    if (form.pelanggan_tipe.trim().length < 2 || form.metode_bayar.trim().length < 2) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Segmen pelanggan dan metode pembayaran minimal 2 karakter.',
        step: 'Pilih opsi preset atau isi input manual dengan benar.',
      });
      return;
    }
    if (hasBelowHpp && !form.confirm_below_hpp) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Terdapat item dengan harga jual di bawah HPP unit.',
        step: 'Centang konfirmasi harga di bawah HPP atau sesuaikan harga jual item.',
      });
      return;
    }
    if (form.status_bayar === 'dp' && (parsedDp <= 0 || parsedDp >= computedTotal)) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Nominal uang DP harus lebih besar dari Rp 0 dan lebih kecil dari total penjualan.',
        step: 'Perbaiki nominal DP atau ubah status menjadi Lunas / Belum Bayar.',
      });
      return;
    }

    setSaving(true);
    setErrorInfo(null);
    try {
      const segClean = form.pelanggan_tipe.trim();
      const methodClean = form.metode_bayar.trim();
      const bodyPayload = {
        nama_pelanggan_anonim: form.nama_pelanggan_anonim.trim(),
        pelanggan_tipe: segClean,
        metode_bayar: methodClean,
        status_bayar: form.status_bayar,
        nominal_dibayar:
          form.status_bayar === 'dp'
            ? parsedDp
            : form.status_bayar === 'lunas'
              ? computedTotal
              : 0,
        tanggal: form.tanggal,
        tanggal_bayar: form.status_bayar === 'belum_bayar' ? null : form.tanggal_bayar || null,
        tanggal_jatuh_tempo:
          form.status_bayar === 'lunas' ? null : form.tanggal_jatuh_tempo || null,
        confirm_below_hpp: form.confirm_below_hpp,
      };
      if (editItems.length > 0) {
        bodyPayload.items = editItems.map((it) => ({
          product_id: it.product_id,
          qty: Number(it.qty),
          harga_satuan: Number(it.harga_satuan),
        }));
      }

      const res = await api.put(`/transactions/${transaction.id}`, bodyPayload);
      saveStoredCustomOption('segment', segClean);
      saveStoredCustomOption('method', methodClean);
      onSaved(res.data.data.transaction);
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal menyimpan perubahan transaksi POS.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-transaction-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="modal-panel w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-transaction-title" className="font-headline text-[20px] font-bold">
              Edit Transaksi POS ({transaction.kode_transaksi})
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Edit item produk, segmen, metode bayar, nominal DP, dan tanggal pembayaran secara menyeluruh.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup form edit transaksi"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Item Produk Penjualan */}
        <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-[12px] font-semibold">Item Produk Terjual</span>
            <span className="font-mono text-[12px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
              Total: {formatRupiah(computedTotal)}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {editItems.map((it, idx) => {
              const isBelow = Number(it.harga_satuan) < Number(it.hpp_unit);
              return (
                <div
                  key={`${it.product_id}-${idx}`}
                  className={`grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded p-2.5 border ${
                    isBelow
                      ? 'border-light-error bg-light-error-container/25 dark:bg-dark-error-container/20'
                      : 'border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                >
                  <div className="sm:col-span-5">
                    <span className="font-title text-[13px] font-semibold block truncate">
                      {it.product_nama}
                    </span>
                    <span className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      HPP: {formatRupiah(it.hpp_unit)}
                    </span>
                  </div>
                  <label className="sm:col-span-2 flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold">Qty</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={it.qty}
                      onChange={(e) =>
                        handleUpdateLine(idx, { qty: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1 text-[13px] tabular-nums"
                    />
                  </label>
                  <label className="sm:col-span-4 flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold">Harga Jual / Unit (Rp)</span>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={it.harga_satuan}
                      onChange={(e) =>
                        handleUpdateLine(idx, { harga_satuan: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1 text-[13px] tabular-nums"
                    />
                  </label>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={editItems.length <= 1}
                      onClick={() => handleRemoveLine(idx)}
                      aria-label={`Hapus item ${it.product_nama}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error disabled:opacity-40"
                    >
                      <span className="material-symbols-outlined text-[17px]" aria-hidden="true">delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {products.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={addProductId}
                onChange={(e) => setAddProductId(e.target.value)}
                aria-label="Pilih produk untuk ditambahkan"
                className="min-h-[40px] flex-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13px]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama} ({formatRupiah(p.harga_katalog)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddLine}
                className="min-h-[40px] inline-flex items-center gap-1 rounded border border-light-primary dark:border-dark-primary px-3 py-1.5 text-[12.5px] font-semibold text-light-primary dark:text-dark-primary"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                <span>Tambah Item</span>
              </button>
            </div>
          )}

          {hasBelowHpp && (
            <label className="inline-flex items-center gap-2 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container p-2.5 text-[12px] font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.confirm_below_hpp}
                onChange={(e) => setForm((p) => ({ ...p, confirm_below_hpp: e.target.checked }))}
              />
              <span>Konfirmasi simpan meskipun ada harga jual di bawah HPP unit</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-[12px] font-semibold">Pelanggan Anonim (Zero PII)</span>
            <input
              type="text"
              required
              value={form.nama_pelanggan_anonim}
              onChange={(e) => setForm((p) => ({ ...p, nama_pelanggan_anonim: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Tanggal Transaksi</span>
            <input
              type="date"
              required
              value={form.tanggal}
              onChange={(e) => setForm((p) => ({ ...p, tanggal: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <CustomOptionSelect
            id="edit-trx-segmen"
            label="Segmen Pelanggan"
            value={form.pelanggan_tipe}
            onChange={(val) => setForm((p) => ({ ...p, pelanggan_tipe: val }))}
            options={segmentOptions}
            customPlaceholder="Contoh: Komunitas Batik Probolinggo"
          />
          <CustomOptionSelect
            id="edit-trx-metode"
            label="Metode Pembayaran"
            value={form.metode_bayar}
            onChange={(val) => setForm((p) => ({ ...p, metode_bayar: val }))}
            options={paymentMethodOptions}
            customPlaceholder="Contoh: VA Bank Jatim / EDC BRI"
          />
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Status Pembayaran</span>
            <select
              value={form.status_bayar}
              onChange={(e) => setForm((p) => ({ ...p, status_bayar: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              <option value="lunas">Lunas</option>
              <option value="dp">DP (Uang Muka)</option>
              <option value="belum_bayar">Belum Bayar</option>
            </select>
          </label>

          {form.status_bayar === 'dp' && (
            <div className="sm:col-span-2 flex flex-col gap-2">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[12px] font-semibold">Nominal Uang DP (Rp)</span>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, computedTotal - 1)}
                  step="1000"
                  required
                  value={form.nominal_dibayar}
                  onChange={(e) => setForm((p) => ({ ...p, nominal_dibayar: e.target.value }))}
                  className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[0.3, 0.5, 0.7].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() =>
                      setForm((p) => ({ ...p, nominal_dibayar: String(Math.round(computedTotal * pct)) }))
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-semibold tabular-nums"
                  >
                    {Math.round(pct * 100)}% ({formatRupiah(Math.round(computedTotal * pct))})
                  </button>
                ))}
              </div>
            </div>
          )}

          {form.status_bayar !== 'belum_bayar' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">
                {form.status_bayar === 'dp' ? 'Tanggal Pembayaran DP' : 'Tanggal Pelunasan'}
              </span>
              <input
                type="date"
                required
                value={form.tanggal_bayar}
                onChange={(e) => setForm((p) => ({ ...p, tanggal_bayar: e.target.value }))}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
          )}

          {form.status_bayar !== 'lunas' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Tanggal Jatuh Tempo (Opsional)</span>
              <input
                type="date"
                value={form.tanggal_jatuh_tempo}
                onChange={(e) => setForm((p) => ({ ...p, tanggal_jatuh_tempo: e.target.value }))}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
          )}
        </div>

        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12.5px] tabular-nums">
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Dibayar / DP
            </span>
            <strong className="text-light-primary dark:text-dark-primary">{formatRupiah(paidPreview)}</strong>
          </div>
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Sisa Kekurangan
            </span>
            <strong className={remainingPreview > 0 ? 'text-light-error dark:text-dark-error' : ''}>
              {formatRupiah(remainingPreview)}
            </strong>
          </div>
          <div>
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Estimasi Laba Kotor
            </span>
            <strong>{formatRupiah(computedTotal - computedHpp)}</strong>
          </div>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function ConfirmDeleteTransactionModal({
  open,
  onClose,
  transaction,
  deleting = false,
  errorInfo = null,
  onConfirm,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, deleting, onClose]);

  if (!open || !transaction) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-trx-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[20px]">warning</span>
            </span>
            <h2 id="confirm-delete-trx-title" className="font-headline text-[19px] font-bold">
              Hapus Transaksi POS?
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Tutup konfirmasi hapus transaksi"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-1.5 text-[13px] tabular-nums">
          <span className="font-title text-[14px] font-semibold">
            {transaction.kode_transaksi} | {transaction.nama_pelanggan_anonim}
          </span>
          <span>
            Tanggal {formatDateId(transaction.tanggal)} | Total <strong>{formatRupiah(transaction.total)}</strong>
          </span>
          <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Menghapus transaksi ini otomatis mengembalikan stok produk jadi yang terjual ke katalog dan menghitung ulang ringkasan Dashboard.
          </p>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-error text-light-on-error dark:bg-dark-error dark:text-dark-on-error px-4 py-2 font-label text-[13px] font-semibold hover:opacity-90 disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
            <span>{deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
