import { History, SlidersHorizontal } from 'lucide-react';
import { Button } from '../../components/ui/Button';

interface AiContextBarProps {
  periodLabel: string;
  rangeLabel: string;
  kategori: string;
  kategoriLabel: string;
  segmen: string;
  onBackToSummary: () => void;
  onOpenHistory: () => void;
}

/** Banner konteks filter + tombol Riwayat AI pada tab Prediksi & Asisten AI. */
export function AiContextBar({
  periodLabel,
  rangeLabel,
  kategori,
  kategoriLabel,
  segmen,
  onBackToSummary,
  onOpenHistory,
}: AiContextBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-soga-600/25 bg-canvas-100/75 px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-forest-800">
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-soga-700" aria-hidden="true" />
        <span className="tabular-nums">
          Konteks:{' '}
          <strong className="font-semibold text-forest-900">
            {periodLabel} ({rangeLabel})
          </strong>
          {kategori !== 'ALL' ? ` • ${kategoriLabel}` : ''}
          {segmen !== 'ALL' ? ` • ${segmen}` : ''}
        </span>
        <button
          type="button"
          onClick={onBackToSummary}
          className="font-semibold text-soga-900 underline decoration-soga-600/60 underline-offset-2 hover:text-soga-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
        >
          Ubah Filter
        </button>
      </div>

      <Button variant="outline" size="sm" onClick={onOpenHistory}>
        <History className="h-4 w-4" aria-hidden="true" />
        <span>Riwayat AI</span>
      </Button>
    </div>
  );
}
