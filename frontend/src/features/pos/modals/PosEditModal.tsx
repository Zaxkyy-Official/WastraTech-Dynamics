import { useEffect, useState } from 'react';
import { AlertTriangle, Pencil } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import type { PosCreatePayload, PosTransaction } from '../../../services/posService';
import { SEGMENT_OPTIONS_POS } from '../usePosFeature';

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
              const original =
                transaction.items.find((item) => item.product_id === line.product_id) || null;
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
                        setItems((prev) =>
                          prev.map((item) =>
                            item.product_id === line.product_id ? { ...item, qty: value } : item,
                          ),
                        );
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
                        setItems((prev) =>
                          prev.map((item) =>
                            item.product_id === line.product_id ? { ...item, harga: value } : item,
                          ),
                        );
                      }}
                    />
                  </div>
                  {index === 0 && errors.items ? (
                    <p role="alert" className="mt-2 text-xs font-medium text-danger-700">
                      {errors.items}
                    </p>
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
            <p role="alert" className="text-xs font-medium text-danger-700">
              {errors.confirm_below_hpp}
            </p>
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
