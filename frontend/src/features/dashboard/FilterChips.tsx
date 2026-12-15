import { RotateCcw, X } from 'lucide-react';
import { SkeletonBox } from '../../components/ui/Skeleton';
import { resolvePeriodRange } from '../../lib/periodFilter';
import type { DashboardFilters } from './dashboardTypes';
import { formatWibDateTime } from './dashboardTypes';

interface FilterChipsProps {
  filters: DashboardFilters;
  lastSyncedAt: string | null;
  isSyncing: boolean;
  onRemove: (key: keyof DashboardFilters) => void;
  onReset: () => void;
}

const KATEGORI_LABEL: Record<string, string> = {
  'kain batik tulis': 'Kain Batik Tulis',
  seragam: 'Seragam Instansi',
  selendang: 'Selendang',
  tas: 'Tas Etnik',
};

function Chip({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-soga-600/40 bg-canvas-50 py-1 pl-3 pr-1 text-xs font-semibold text-forest-900">
      <span className="tabular-nums">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Hapus filter ${label}`}
        className="flex h-11 w-11 items-center justify-center rounded-full text-forest-800/80 transition-colors hover:bg-canvas-100 hover:text-danger-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}

export function FilterChips({
  filters,
  lastSyncedAt,
  isSyncing,
  onRemove,
  onReset,
}: FilterChipsProps) {
  const resolvedPeriod = resolvePeriodRange(filters.period);
  const periodChipText =
    filters.period.preset === 'all'
      ? 'Periode: Semua Periode'
      : `Periode: ${resolvedPeriod.chip_label.split(' (')[0]} (${resolvedPeriod.range_label})`;

  const chips: Array<{ key: keyof DashboardFilters; label: string }> = [
    { key: 'dataOrigin', label: `Asal: ${filters.dataOrigin}` },
    { key: 'period', label: periodChipText },
  ];
  if (filters.kategori !== 'ALL') {
    chips.push({
      key: 'kategori',
      label: `Kategori: ${KATEGORI_LABEL[filters.kategori] || filters.kategori}`,
    });
  }
  if (filters.segmen !== 'ALL') {
    chips.push({ key: 'segmen', label: `Segmen: ${filters.segmen}` });
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-canvas-200 bg-canvas-50/70 px-3 py-2.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-forest-800/70">
        Filter aktif
      </span>
      {chips.map((chip) => (
        <Chip key={chip.key} label={chip.label} onRemove={() => onRemove(chip.key)} />
      ))}

      <button
        type="button"
        onClick={onReset}
        className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-soga-600/50 bg-white px-2.5 py-1 text-xs font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Reset Filter
      </button>

      <span
        className="inline-flex items-center gap-1.5 text-xs text-forest-800/70"
        aria-live="polite"
      >
        {isSyncing ? (
          <>
            <SkeletonBox className="h-3 w-3 rounded-full" />
            <span>Menyinkronkan…</span>
          </>
        ) : (
          <span>
            Terakhir disinkronkan:{' '}
            <strong className="font-semibold text-forest-900">
              {lastSyncedAt ? formatWibDateTime(lastSyncedAt) : '-'}
            </strong>
          </span>
        )}
      </span>
    </div>
  );
}
