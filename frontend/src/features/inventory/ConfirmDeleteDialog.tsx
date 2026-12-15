import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { InventoryDialog } from './InventoryDialog';
interface ConfirmDeleteDialogProps {
  isOpen: boolean;
  title: string;
  objectLabel: string;
  objectName: string;
  consequence: string;
  confirmLabel: string;
  isBusy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  extra?: ReactNode;
}

/** Konfirmasi destruktif UX-1/UX-6: fokus default di Batal, aksi merah di kanan. */
export function ConfirmDeleteDialog({
  isOpen,
  title,
  objectLabel,
  objectName,
  consequence,
  confirmLabel,
  isBusy = false,
  onCancel,
  onConfirm,
  extra,
}: ConfirmDeleteDialogProps) {
  const footerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    // Button komponen belum meneruskan ref; fokus default aman = tombol pertama di footer (Batal).
    const timer = window.setTimeout(() => {
      footerRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  return (
    <InventoryDialog isOpen={isOpen} onClose={onCancel} title={title} maxWidth="max-w-lg">
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-warning-400 bg-warning-50 p-3 text-sm text-warning-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-700" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              Anda akan menghapus {objectLabel}{' '}
              <strong className="font-semibold">{objectName}</strong>.
            </p>
            <p className="text-xs leading-relaxed">{consequence}</p>
            {extra}
          </div>
        </div>
        <div ref={footerRef} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onCancel} disabled={isBusy}>
            Batal
          </Button>
          <Button variant="danger" onClick={onConfirm} isLoading={isBusy} disabled={isBusy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </InventoryDialog>
  );
}
