import { AlertTriangle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { InventoryDialog } from './InventoryDialog';

interface ConflictDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  recovery: string;
  items?: string[];
  onClose: () => void;
}

/** Modal 409 dependensi (E-CONFLICT-DEP) sesuai DESIGN §4.2-A. */
export function ConflictDialog({ isOpen, title, message, recovery, items = [], onClose }: ConflictDialogProps) {
  return (
    <InventoryDialog isOpen={isOpen} onClose={onClose} title={title} maxWidth="max-w-lg">
      <div className="space-y-4 text-sm">
        <div className="flex items-start gap-3 rounded-xl border border-danger-300 bg-danger-50 p-3 text-danger-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger-700" aria-hidden="true" />
          <p className="leading-relaxed">{message}</p>
        </div>
        {items.length > 0 ? (
          <ul className="space-y-1 rounded-xl border border-canvas-200 bg-canvas-100 p-3 text-xs text-forest-800">
            {items.slice(0, 5).map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-soga-700" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="rounded-xl border border-canvas-200 bg-canvas-50 px-3 py-2 text-xs text-forest-800/85">
          {recovery}
        </p>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </InventoryDialog>
  );
}
