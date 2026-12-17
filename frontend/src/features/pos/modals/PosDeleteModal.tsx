import { useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import type { PosTransaction } from '../../../services/posService';
import { formatRupiah } from '../../../utils/formatters';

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
            Transaksi{' '}
            <strong className="font-sans font-bold tabular-nums">{transaction.kode_transaksi}</strong>{' '}
            senilai{' '}
            <strong className="font-sans font-bold tabular-nums">
              {formatRupiah(transaction.total)}
            </strong>{' '}
            akan dihapus permanen.
          </p>
          <p className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-xs text-warning-900">
            Stok seluruh item akan <strong>dikembalikan</strong> ke katalog dan transaksi tidak dapat
            dipulihkan.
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
