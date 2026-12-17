import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import type { PosTransaction } from '../../../services/posService';
import { todayWibIso } from '../../../services/posService';
import { formatRupiah } from '../../../utils/formatters';

interface PosPaymentModalProps {
  transaction: PosTransaction | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (
    id: string,
    payload: { nominal: number; metode_bayar: string; tanggal_bayar?: string; catatan?: string },
  ) => Promise<{ ok: boolean; error?: string }>;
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
              <dd
                className={`font-sans font-bold tabular-nums ${sisaSetelahBayar > 0 ? 'text-forest-900' : 'text-success-800'}`}
              >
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
            onChange={(event) =>
              setNominal(Math.min(sisa, Math.max(0, Number(event.target.value) || 0)))
            }
            helperText={`Maksimal ${formatRupiah(sisa)}.`}
          />
          <Button variant="outline" size="sm" onClick={() => setNominal(sisa)} disabled={sisa <= 0}>
            Lunasi Semua ({formatRupiah(sisa)})
          </Button>

          <Select
            id="pos-payment-metode"
            label="Metode bayar"
            value={metode}
            onChange={(event) => setMetode(event.target.value)}
          >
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
