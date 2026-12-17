import { ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import type { Expense as ExpenseApi } from '../../types/api';
import type { PendingAction } from './expenseDraftUtils';

interface ExpenseConfirmModalsProps {
  pendingAction: PendingAction;
  onCancelPendingAction: () => void;
  onConfirmPendingAction: () => void;

  cancelOpen: boolean;
  onCloseCancelDraft: () => void;
  onConfirmCancelDraft: () => void;

  approveTarget: ExpenseApi | null;
  onCloseApprove: () => void;
  onConfirmApprove: () => void;

  deleteTarget: ExpenseApi | null;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;

  pendingNavigation: string | null;
  onCancelNavigation: () => void;
  onConfirmNavigation: () => void;
}

export function ExpenseConfirmModals({
  pendingAction,
  onCancelPendingAction,
  onConfirmPendingAction,
  cancelOpen,
  onCloseCancelDraft,
  onConfirmCancelDraft,
  approveTarget,
  onCloseApprove,
  onConfirmApprove,
  deleteTarget,
  onCloseDelete,
  onConfirmDelete,
  pendingNavigation,
  onCancelNavigation,
  onConfirmNavigation,
}: ExpenseConfirmModalsProps) {
  return (
    <>
      <Modal
        isOpen={Boolean(pendingAction)}
        onClose={onCancelPendingAction}
        title="Buang draf saat ini?"
      >
        <p className="text-sm text-forest-800">
          Draf nota dan koreksi yang belum disimpan akan hilang. Lanjutkan hanya jika Anda sudah
          yakin.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancelPendingAction} autoFocus>
            Tetap di Sini
          </Button>
          <Button variant="danger" onClick={onConfirmPendingAction}>
            Buang &amp; Lanjut
          </Button>
        </div>
      </Modal>

      <Modal isOpen={cancelOpen} onClose={onCloseCancelDraft} title="Batalkan draf?">
        <p className="text-sm text-forest-800">
          Seluruh isian dan koreksi pada draf ini akan dikosongkan. Tindakan ini tidak dapat
          dibatalkan.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCloseCancelDraft} autoFocus>
            Tetap di Sini
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onCloseCancelDraft();
              onConfirmCancelDraft();
            }}
          >
            Buang Draf
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(approveTarget)}
        onClose={onCloseApprove}
        title="Tandai pengeluaran terverifikasi?"
      >
        {approveTarget ? (
          <div className="space-y-3">
            <p className="text-sm text-forest-800">
              Pengeluaran <strong>{approveTarget.kode_pengeluaran}</strong> dari{' '}
              <strong>{approveTarget.toko}</strong> akan ditandai terverifikasi dan tidak lagi
              muncul pada filter “Perlu Verifikasi”.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onCloseApprove} autoFocus>
                Batal
              </Button>
              <Button variant="secondary" onClick={onConfirmApprove}>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Tandai Terverifikasi</span>
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal isOpen={Boolean(deleteTarget)} onClose={onCloseDelete} title="Hapus pengeluaran?">
        {deleteTarget ? (
          <div className="space-y-3">
            <p className="text-sm text-forest-800">
              Pengeluaran <strong>{deleteTarget.kode_pengeluaran}</strong> dari{' '}
              <strong>{deleteTarget.toko}</strong> akan dihapus permanen. Stok bahan akan
              dikembalikan dan WMA dihitung ulang dari riwayat tersisa.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onCloseDelete} autoFocus>
                Batal
              </Button>
              <Button variant="danger" onClick={onConfirmDelete}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Hapus Pengeluaran</span>
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(pendingNavigation)}
        onClose={onCancelNavigation}
        title="Tinggalkan halaman?"
      >
        <p className="text-sm text-forest-800">
          Draf nota dan koreksi yang belum disimpan akan hilang jika Anda pindah halaman sekarang.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancelNavigation} autoFocus>
            Tetap di Sini
          </Button>
          <Button variant="danger" onClick={onConfirmNavigation}>
            Tinggalkan Halaman
          </Button>
        </div>
      </Modal>
    </>
  );
}
