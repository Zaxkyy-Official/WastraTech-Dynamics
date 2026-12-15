import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';

interface HppConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  isBusy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
}

/** Konfirmasi HPP (hapus resep / unsaved changes): Esc + focus trap (Modal), Batal fokus default. */
export function HppConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Batal',
  isBusy = false,
  onCancel,
  onConfirm,
  children,
}: HppConfirmDialogProps) {
  const footerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      footerRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  return (
    <Modal isOpen={isOpen} onClose={onCancel} title={title} maxWidth="max-w-lg">
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-warning-400 bg-warning-50 p-3 text-sm text-warning-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-700" aria-hidden="true" />
          <div className="space-y-1 leading-relaxed">{message}</div>
        </div>
        {children}
        <div ref={footerRef} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onCancel} disabled={isBusy}>
            {cancelLabel}
          </Button>
          <Button variant="danger" onClick={onConfirm} isLoading={isBusy} disabled={isBusy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
