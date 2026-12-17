import { useEffect, useMemo, useState } from 'react';
import { Wallet } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import type {
  PosPaymentStatus,
  PosStatusPayload,
  PosTransaction,
} from '../../../services/posService';
import { formatRupiah } from '../../../utils/formatters';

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
    setJatuhTempo(
      transaction.tanggal_jatuh_tempo ? String(transaction.tanggal_jatuh_tempo).slice(0, 10) : '',
    );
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
              <dd
                className={`font-sans font-bold tabular-nums ${sisa > 0 ? 'text-danger-700' : 'text-forest-900'}`}
              >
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
