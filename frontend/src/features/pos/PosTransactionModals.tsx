import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileText, Pencil, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import type {
  PosCreatePayload,
  PosPaymentStatus,
  PosStatusPayload,
  PosTransaction,
  TransactionPayment,
} from '../../services/posService';
import { todayWibIso } from '../../services/posService';
import { SEGMENT_OPTIONS_POS } from './usePosFeature';
import { formatNumber, formatRupiah, formatTanggalId } from '../../utils/formatters';

const STATUS_LABEL: Record<PosPaymentStatus, string> = {
  lunas: 'Lunas',
  dp: 'DP',
  belum_bayar: 'Belum Bayar',
};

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
}: {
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
}) {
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
        map.set(line.transaction_item_id, Math.max(0, (map.get(line.transaction_item_id) || 0) - Number(line.qty_retur)));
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
            Pelanggan: <strong className="font-semibold text-forest-900">{transaction.nama_pelanggan_anonim}</strong>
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
              <dd className="font-sans tabular-nums">{formatRupiah(transaction.nominal_dibayar)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Sisa tagihan</dt>
              <dd className="font-sans tabular-nums">{formatRupiah(transaction.sisa_tagihan)}</dd>
            </div>
            {hasReturn ? (
              <div className="flex justify-between text-danger-800">
                <dt>Total retur</dt>
                <dd className="font-sans font-bold tabular-nums">{formatRupiah(transaction.total_retur || 0)}</dd>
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
                        <span className="ml-2 font-normal text-forest-800/80">{payment.metode_bayar}</span>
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
                <div key={doc.id} className="rounded-xl border border-danger-300/60 bg-danger-50/50 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-sans font-semibold tabular-nums text-forest-900">{doc.kode_retur}</p>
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
            <p role="status" className="rounded-lg border border-warning-400 bg-warning-50 p-2 text-xs text-warning-900">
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
            <Button variant="outline" size="sm" onClick={() => onStatus(transaction)} disabled={!modify.allowed} title={modify.reason}>
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Ubah Status
            </Button>
            <Button variant="outline" size="sm" onClick={() => onEdit(transaction)} disabled={!modify.allowed} title={modify.reason}>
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
              <Button variant="ghost" size="sm" onClick={() => onDelete(transaction)} className="text-danger-700 hover:bg-danger-50">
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
interface PosEditModalProps {
  transaction: PosTransaction | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (id: string, payload: Partial<PosCreatePayload>) => Promise<{ ok: boolean; error?: string }>;
}

export function PosEditModal({ transaction, isSaving, onClose, onSave }: PosEditModalProps) {
  const [items, setItems] = useState<Array<{ product_id: string; qty: number; harga: number }>>([]);
  const [pelanggan, setPelanggan] = useState('B2C');
  const [nama, setNama] = useState('');
  const [metode, setMetode] = useState('transfer');
  const [confirmBelowHpp, setConfirmBelowHpp] = useState(false);
  const [formError, setFormError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!transaction) return;
    setPelanggan(transaction.pelanggan_tipe);
    setNama(transaction.nama_pelanggan_anonim);
    setMetode(transaction.metode_bayar);
    setConfirmBelowHpp(false);
    setFormError('');
    setErrors({});
    setItems(
      transaction.items.map((item) => ({
        product_id: item.product_id,
        qty: item.qty,
        harga: item.harga_satuan,
      })),
    );
  }, [transaction]);

  const hasBelowHpp = items.some((line) => {
    const original = transaction?.items.find((item) => item.product_id === line.product_id);
    return original ? line.harga < Number(original.hpp_snapshot) : false;
  });

  const handleSubmit = async () => {
    if (!transaction) return;
    setFormError('');
    if (!nama.trim() || nama.trim().length < 2) {
      setErrors({ nama_pelanggan_anonim: 'Nama pelanggan 2–120 karakter.' });
      document.getElementById('pos-edit-customer-name')?.focus();
      return;
    }
    if (items.some((line) => line.qty <= 0 || line.harga < 0)) {
      setErrors({ items: 'Qty minimal 1 dan harga tidak boleh negatif.' });
      return;
    }
    if (hasBelowHpp && !confirmBelowHpp) {
      setErrors({ confirm_below_hpp: 'Centang konfirmasi harga di bawah HPP.' });
      return;
    }
    const result = await onSave(transaction.id, {
      pelanggan_tipe: pelanggan,
      nama_pelanggan_anonim: nama.trim(),
      metode_bayar: metode,
      confirm_below_hpp: confirmBelowHpp,
      items: items.map((line) => ({
        product_id: line.product_id,
        qty: line.qty,
        harga_satuan: line.harga,
      })),
    });
    if (!result.ok && result.error) setFormError(result.error);
  };
return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Ubah ${transaction.kode_transaksi}` : 'Ubah transaksi'}
      maxWidth="max-w-2xl"
    >
      {transaction ? (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Select
              id="pos-edit-segmen"
              label="Tipe pelanggan"
              value={pelanggan}
              onChange={(event) => setPelanggan(event.target.value)}
            >
              {SEGMENT_OPTIONS_POS.map((seg) => (
                <option key={seg.id} value={seg.id}>
                  {seg.title}
                </option>
              ))}
            </Select>
            <Input
              id="pos-edit-customer-name"
              label="Nama pelanggan"
              value={nama}
              onChange={(event) => setNama(event.target.value)}
              error={errors.nama_pelanggan_anonim}
            />
            <Select
              id="pos-edit-metode"
              label="Metode bayar"
              value={metode}
              onChange={(event) => setMetode(event.target.value)}
            >
              <option value="transfer">Transfer Bank</option>
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
            </Select>
          </div>

          <div className="space-y-2">
            {items.map((line, index) => {
              const original = transaction.items.find((item) => item.product_id === line.product_id) || null;
              const below = original ? line.harga < Number(original.hpp_snapshot) : false;
              return (
                <div key={line.product_id} className="rounded-xl border border-canvas-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-forest-900">
                      {original?.product_nama || line.product_id}
                    </p>
                    {below ? (
                      <Badge variant="danger">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Di bawah HPP
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Input
                      id={`pos-edit-qty-${line.product_id}`}
                      type="number"
                      min={1}
                      label="Qty"
                      value={line.qty}
                      onChange={(event) => {
                        const value = Math.max(1, Math.round(Number(event.target.value) || 1));
                        setItems((prev) => prev.map((item) => (item.product_id === line.product_id ? { ...item, qty: value } : item)));
                      }}
                    />
                    <Input
                      id={`pos-edit-harga-${line.product_id}`}
                      type="number"
                      min={0}
                      label="Harga satuan"
                      value={line.harga}
                      onChange={(event) => {
                        const parsed = Number(event.target.value);
                        const value = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
                        setItems((prev) => prev.map((item) => (item.product_id === line.product_id ? { ...item, harga: value } : item)));
                      }}
                    />
                  </div>
                  {index === 0 && errors.items ? (
                    <p role="alert" className="mt-2 text-xs font-medium text-danger-700">{errors.items}</p>
                  ) : null}
                </div>
              );
            })}
          </div>


{hasBelowHpp ? (
            <label
              htmlFor="pos-edit-confirm"
              className="flex items-start gap-2 rounded-xl border border-danger-300 bg-danger-50 p-3 text-xs text-danger-900"
            >
              <input
                id="pos-edit-confirm"
                type="checkbox"
                checked={confirmBelowHpp}
                onChange={(event) => setConfirmBelowHpp(event.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>Konfirmasi satu atau lebih item dijual di bawah HPP.</span>
            </label>
          ) : null}
          {errors.confirm_below_hpp ? (
            <p role="alert" className="text-xs font-medium text-danger-700">{errors.confirm_below_hpp}</p>
          ) : null}

          {formError ? (
            <p role="alert" className="rounded-lg border border-danger-300 bg-danger-50 p-2 text-xs text-danger-800">{formError}</p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={isSaving}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleSubmit} isLoading={isSaving} disabled={isSaving}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Simpan Perubahan
            </Button>
          </div>
          <p className="text-[11px] text-forest-800/70">
            Perubahan stok dan HPP dihitung ulang oleh server (sumber kebenaran: API).
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

interface PosStatusModalProps {
  transaction: PosTransaction | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (id: string, payload: PosStatusPayload) => Promise<{ ok: boolean; error?: string }>;
}

export function PosStatusModal({ transaction, isSaving, onClose, onSave }: PosStatusModalProps) {
  const [status, setStatus] = useState<PosPaymentStatus>('lunas');
  const [nominal, setNominal] = useState(0);
  const [jatuhTempo, setJatuhTempo] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!transaction) return;
    setStatus(transaction.status_bayar);
    setNominal(Number(transaction.nominal_dibayar) || 0);
    setJatuhTempo(transaction.tanggal_jatuh_tempo ? String(transaction.tanggal_jatuh_tempo).slice(0, 10) : '');
    setFormError('');
  }, [transaction]);

  const total = Number(transaction?.total || 0);
  const sisa = useMemo(() => Math.max(0, total - nominal), [total, nominal]);
  const needsDueDate = status === 'dp' || status === 'belum_bayar';

  const handleSubmit = async () => {
    if (!transaction) return;
    setFormError('');
    if (status === 'lunas' && nominal !== total) {
      setFormError(`Nominal lunas harus sama dengan total ${formatRupiah(total)}.`);
      document.getElementById('pos-status-nominal')?.focus();
      return;
    }
    if (status === 'dp' && !(nominal > 0 && nominal < total)) {
      setFormError(`DP harus lebih dari 0 dan kurang dari total ${formatRupiah(total)}.`);
      document.getElementById('pos-status-nominal')?.focus();
      return;
    }
    if (status === 'belum_bayar' && nominal !== 0) {
      setFormError('Belum bayar berarti nominal dibayar 0.');
      document.getElementById('pos-status-nominal')?.focus();
      return;
    }
    if (needsDueDate && !jatuhTempo) {
      setFormError('Tanggal jatuh tempo wajib untuk status DP atau Belum Bayar.');
      document.getElementById('pos-status-jatuh-tempo')?.focus();
      return;
    }
    const result = await onSave(transaction.id, {
      status_bayar: status,
      nominal_dibayar: nominal,
      tanggal_jatuh_tempo: needsDueDate ? jatuhTempo : undefined,
    });
    if (!result.ok && result.error) setFormError(result.error);
  };

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Ubah Status ${transaction.kode_transaksi}` : 'Ubah status bayar'}
      maxWidth="max-w-md"
    >
      {transaction ? (
        <div className="space-y-3 text-sm">
          <dl className="space-y-1 rounded-xl bg-canvas-100 p-3 text-xs">
            <div className="flex justify-between">
              <dt>Total</dt>
              <dd className="font-sans font-bold tabular-nums">{formatRupiah(total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Dibayar</dt>
              <dd className="font-sans tabular-nums">{formatRupiah(nominal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Live sisa tagihan</dt>
              <dd className={`font-sans font-bold tabular-nums ${sisa > 0 ? 'text-danger-700' : 'text-forest-900'}`}>
                {formatRupiah(sisa)}
              </dd>
            </div>
          </dl>

          <Select
            id="pos-status-bayar"
            label="Status bayar"
            value={status}
            onChange={(event) => {
              const next = event.target.value as PosPaymentStatus;
              setStatus(next);
              if (next === 'lunas') setNominal(total);
              else if (next === 'belum_bayar') setNominal(0);
              else if (total > 0) setNominal(Math.round(total / 2));
            }}
          >
            <option value="lunas">Lunas</option>
            <option value="dp">DP (uang muka)</option>
            <option value="belum_bayar">Belum Bayar</option>
          </Select>

          <Input
            id="pos-status-nominal"
            type="number"
            min={0}
            label="Nominal dibayar"
            value={nominal}
            onChange={(event) => setNominal(Math.max(0, Number(event.target.value) || 0))}
          />

          {needsDueDate ? (
            <Input
              id="pos-status-jatuh-tempo"
              type="date"
              label="Tanggal jatuh tempo"
              value={jatuhTempo}
              onChange={(event) => setJatuhTempo(event.target.value)}
            />
          ) : null}

          {formError ? (
            <p role="alert" className="rounded-lg border border-danger-300 bg-danger-50 p-2 text-xs text-danger-800">
              {formError}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={isSaving}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleSubmit} isLoading={isSaving} disabled={isSaving}>
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Simpan Status
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

interface PosReturnModalProps {
  transaction: PosTransaction | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (
    id: string,
    payload: { alasan: string; items: Array<{ transaction_item_id: string; qty_retur: number }> },
  ) => Promise<{ ok: boolean; error?: string }>;
}

/** Helper UC-F03: sisa qty per item = qty terjual − Σ qty_retur dokumen sebelumnya. */
export function remainingQtyByItem(transaction: PosTransaction | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!transaction) return map;
  for (const item of transaction.items) map.set(item.id, Number(item.qty) || 0);
  for (const doc of transaction.returns || []) {
    for (const line of doc.items) {
      map.set(
        line.transaction_item_id,
        Math.max(0, (map.get(line.transaction_item_id) || 0) - Number(line.qty_retur)),
      );
    }
  }
  return map;
}

/**
 * UC-F03 retur parsial (owner): pilih item, qty ≤ sisa (stepper), alasan wajib,
 * pratinjau nilai retur + stok kembali. Fokus default aman = Batal.
 */
export function PosReturnModal({ transaction, isSaving, onClose, onSave }: PosReturnModalProps) {
  const [qtyByItem, setQtyByItem] = useState<Record<string, number>>({});
  const [alasan, setAlasan] = useState('');
  const [formError, setFormError] = useState('');

  const remainingByItem = useMemo(() => remainingQtyByItem(transaction), [transaction]);

  useEffect(() => {
    if (!transaction) return;
    setQtyByItem({});
    setAlasan('');
    setFormError('');
    const timer = window.setTimeout(() => document.getElementById('pos-return-cancel')?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [transaction]);

  const preview = useMemo(() => {
    if (!transaction) return { total: 0, stokKembali: 0 };
    let total = 0;
    let stokKembali = 0;
    for (const item of transaction.items) {
      const qty = Number(qtyByItem[item.id] || 0);
      if (qty <= 0) continue;
      total += qty * Number(item.harga_satuan);
      stokKembali += qty;
    }
    return { total: Math.round(total * 100) / 100, stokKembali };
  }, [transaction, qtyByItem]);

  const handleSubmit = async () => {
    if (!transaction) return;
    setFormError('');
    const items = transaction.items
      .map((item) => ({ transaction_item_id: item.id, qty_retur: Number(qtyByItem[item.id] || 0) }))
      .filter((line) => line.qty_retur > 0);
    if (items.length === 0) {
      setFormError('Pilih minimal satu item dan isi qty retur.');
      return;
    }
    const over = items.find((line) => line.qty_retur > (remainingByItem.get(line.transaction_item_id) || 0));
    if (over) {
      setFormError('Qty retur tidak boleh melebihi sisa yang dapat diretur.');
      return;
    }
    if (alasan.trim().length < 3) {
      setFormError('Alasan retur wajib diisi minimal 3 karakter.');
      document.getElementById('pos-return-alasan')?.focus();
      return;
    }
    const result = await onSave(transaction.id, { alasan: alasan.trim(), items });
    if (!result.ok && result.error) setFormError(result.error);
  };

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Retur Parsial ${transaction.kode_transaksi}` : 'Retur parsial'}
      maxWidth="max-w-xl"
    >
      {transaction ? (
        <div className="space-y-4 text-sm">
          <p className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-xs text-warning-900">
            Transaksi asli tidak diubah. Stok produk yang diretur dikembalikan, dan omzet/laba laporan menyesuaikan
            otomatis.
          </p>

          <div className="space-y-2">
            {transaction.items.map((item) => {
              const sisa = remainingByItem.get(item.id) || 0;
              const qty = Number(qtyByItem[item.id] || 0);
              return (
                <div key={item.id} className="rounded-xl border border-canvas-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-forest-900">{item.product_nama}</p>
                    <p className="text-xs tabular-nums text-forest-800">
                      Sisa dapat diretur: {formatNumber(sisa, 2)} / {formatNumber(item.qty, 2)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQtyByItem((prev) => ({ ...prev, [item.id]: Math.max(0, qty - 1) }))}
                      disabled={sisa <= 0 || qty <= 0}
                      aria-label={`Kurangi qty retur ${item.product_nama}`}
                    >
                      −
                    </Button>
                    <Input
                      id={`pos-return-qty-${item.id}`}
                      type="number"
                      min={0}
                      max={sisa}
                      label="Qty retur"
                      value={qty}
                      onChange={(event) =>
                        setQtyByItem((prev) => ({
                          ...prev,
                          [item.id]: Math.min(sisa, Math.max(0, Number(event.target.value) || 0)),
                        }))
                      }
                      disabled={sisa <= 0}
                      helperText={sisa <= 0 ? 'Item ini sudah diretur penuh.' : undefined}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQtyByItem((prev) => ({ ...prev, [item.id]: Math.min(sisa, qty + 1) }))}
                      disabled={sisa <= 0 || qty >= sisa}
                      aria-label={`Tambah qty retur ${item.product_nama}`}
                    >
                      +
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <Input
            id="pos-return-alasan"
            label="Alasan retur"
            value={alasan}
            onChange={(event) => setAlasan(event.target.value)}
            helperText="Contoh: kain cacat jahitan, ukuran tidak sesuai."
            maxLength={255}
          />

          <dl className="space-y-1 rounded-xl bg-canvas-100 p-3 text-xs">
            <div className="flex justify-between">
              <dt>Nilai pengembalian</dt>
              <dd className="font-sans font-bold tabular-nums">{formatRupiah(preview.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Stok kembali</dt>
              <dd className="font-sans tabular-nums">{formatNumber(preview.stokKembali, 2)}</dd>
            </div>
          </dl>

          {formError ? (
            <p role="alert" className="rounded-lg border border-danger-300 bg-danger-50 p-2 text-xs text-danger-800">
              {formError}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button id="pos-return-cancel" variant="outline" onClick={onClose} disabled={isSaving}>
              Batal
            </Button>
            <Button variant="secondary" onClick={handleSubmit} isLoading={isSaving} disabled={isSaving}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Simpan Retur
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

interface PosPaymentModalProps {
  transaction: PosTransaction | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (id: string, payload: { nominal: number; metode_bayar: string; tanggal_bayar?: string; catatan?: string }) => Promise<{ ok: boolean; error?: string }>;
}

/** UC-F04 cicilan piutang: nominal ≤ sisa, pratinjau sisa, fokus default aman = Batal. */
export function PosPaymentModal({ transaction, isSaving, onClose, onSave }: PosPaymentModalProps) {
  const [nominal, setNominal] = useState(0);
  const [metode, setMetode] = useState('transfer');
  const [tanggal, setTanggal] = useState(todayWibIso());
  const [catatan, setCatatan] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!transaction) return;
    setNominal(0);
    setMetode('transfer');
    setTanggal(todayWibIso());
    setCatatan('');
    setFormError('');
    const timer = window.setTimeout(() => document.getElementById('pos-payment-cancel')?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [transaction]);

  const sisa = Number(transaction?.sisa_tagihan || 0);
  const sisaSetelahBayar = Math.max(0, sisa - nominal);

  const handleSubmit = async () => {
    if (!transaction) return;
    setFormError('');
    if (!(nominal > 0)) {
      setFormError('Nominal harus lebih dari Rp 0.');
      document.getElementById('pos-payment-nominal')?.focus();
      return;
    }
    if (nominal > sisa) {
      setFormError(`Nominal maksimal sisa tagihan ${formatRupiah(sisa)}.`);
      document.getElementById('pos-payment-nominal')?.focus();
      return;
    }
    if (metode.trim().length < 2) {
      setFormError('Metode bayar wajib diisi.');
      return;
    }
    const result = await onSave(transaction.id, {
      nominal,
      metode_bayar: metode,
      tanggal_bayar: tanggal || todayWibIso(),
      catatan: catatan.trim() || undefined,
    });
    if (!result.ok && result.error) setFormError(result.error);
  };

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Tambah Pembayaran ${transaction.kode_transaksi}` : 'Tambah pembayaran'}
      maxWidth="max-w-md"
    >
      {transaction ? (
        <div className="space-y-4 text-sm">
          <dl className="space-y-1 rounded-xl bg-canvas-100 p-3 text-xs">
            <div className="flex justify-between">
              <dt>Sisa tagihan</dt>
              <dd className="font-sans font-bold tabular-nums">{formatRupiah(sisa)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Pratinjau sisa setelah bayar</dt>
              <dd className={`font-sans font-bold tabular-nums ${sisaSetelahBayar > 0 ? 'text-forest-900' : 'text-success-800'}`}>
                {formatRupiah(sisaSetelahBayar)}
              </dd>
            </div>
          </dl>

          <Input
            id="pos-payment-nominal"
            type="number"
            min={1}
            max={sisa}
            label="Nominal bayar"
            value={nominal}
            onChange={(event) => setNominal(Math.min(sisa, Math.max(0, Number(event.target.value) || 0)))}
            helperText={`Maksimal ${formatRupiah(sisa)}.`}
          />
          <Button variant="outline" size="sm" onClick={() => setNominal(sisa)} disabled={sisa <= 0}>
            Lunasi Semua ({formatRupiah(sisa)})
          </Button>

          <Select id="pos-payment-metode" label="Metode bayar" value={metode} onChange={(event) => setMetode(event.target.value)}>
            <option value="transfer">Transfer Bank</option>
            <option value="tunai">Tunai</option>
            <option value="qris">QRIS</option>
          </Select>

          <Input
            id="pos-payment-tanggal"
            type="date"
            label="Tanggal bayar"
            value={tanggal}
            onChange={(event) => setTanggal(event.target.value)}
          />

          <Input
            id="pos-payment-catatan"
            label="Catatan (opsional)"
            value={catatan}
            onChange={(event) => setCatatan(event.target.value)}
            maxLength={255}
          />

          {formError ? (
            <p role="alert" className="rounded-lg border border-danger-300 bg-danger-50 p-2 text-xs text-danger-800">
              {formError}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button id="pos-payment-cancel" variant="outline" onClick={onClose} disabled={isSaving}>
              Batal
            </Button>
            <Button variant="secondary" onClick={handleSubmit} isLoading={isSaving} disabled={isSaving}>
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Simpan Pembayaran
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

interface PosDeleteModalProps {
  transaction: PosTransaction | null;
  isSaving: boolean;
  onClose: () => void;
  onConfirm: (transaction: PosTransaction) => void;
}

export function PosDeleteModal({ transaction, isSaving, onClose, onConfirm }: PosDeleteModalProps) {
  useEffect(() => {
    if (!transaction) return;
    const timer = window.setTimeout(() => document.getElementById('pos-delete-cancel')?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [transaction]);

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title="Hapus transaksi?"
      maxWidth="max-w-md"
    >
      {transaction ? (
        <div className="space-y-4 text-sm">
          <p className="text-forest-900">
            Transaksi <strong className="font-sans font-bold tabular-nums">{transaction.kode_transaksi}</strong>{' '}
            senilai <strong className="font-sans font-bold tabular-nums">{formatRupiah(transaction.total)}</strong>{' '}
            akan dihapus permanen.
          </p>
          <p className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-xs text-warning-900">
            Stok seluruh item akan <strong>dikembalikan</strong> ke katalog dan transaksi tidak dapat dipulihkan.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button id="pos-delete-cancel" variant="outline" onClick={onClose} disabled={isSaving}>
              Batal
            </Button>
            <Button
              variant="danger"
              onClick={() => onConfirm(transaction)}
              isLoading={isSaving}
              disabled={isSaving}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {isSaving ? 'Menghapus...' : 'Ya, Hapus Transaksi'}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}