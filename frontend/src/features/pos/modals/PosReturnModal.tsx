import { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import type { PosTransaction } from '../../../services/posService';
import { formatNumber, formatRupiah } from '../../../utils/formatters';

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
    const over = items.find(
      (line) => line.qty_retur > (remainingByItem.get(line.transaction_item_id) || 0),
    );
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
            Transaksi asli tidak diubah. Stok produk yang diretur dikembalikan, dan omzet/laba laporan
            menyesuaikan otomatis.
          </p>

          <div className="space-y-2">
            {transaction.items.map((item) => {
              const sisa = remainingByItem.get(item.id) || 0;
              const qty = Number(qtyByItem[item.id] || 0);
              return (
                <div key={item.id} className="rounded-xl border border-canvas-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-forest-900">
                      {item.product_nama}
                    </p>
                    <p className="text-xs tabular-nums text-forest-800">
                      Sisa dapat diretur: {formatNumber(sisa, 2)} / {formatNumber(item.qty, 2)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setQtyByItem((prev) => ({ ...prev, [item.id]: Math.max(0, qty - 1) }))
                      }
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
                      onClick={() =>
                        setQtyByItem((prev) => ({ ...prev, [item.id]: Math.min(sisa, qty + 1) }))
                      }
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
