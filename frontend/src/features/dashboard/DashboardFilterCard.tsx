import { CalendarRange, RotateCcw, X } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Select } from '../../components/ui/Input';
import type {
  PeriodFilterState,
  PeriodPresetKey,
  ResolvedPeriodRange,
} from '../../lib/periodFilter';
import { PeriodContextualPanel, PeriodSelect } from './PeriodFilterControl';
import {
  KATEGORI_OPTIONS,
  SEGMEN_OPTIONS,
  type DashboardFilters,
} from './dashboardTypes';

interface DashboardFilterCardProps {
  filters: DashboardFilters;
  resolvedPeriod: ResolvedPeriodRange;
  onChangeFilter: <K extends keyof DashboardFilters>(
    key: K,
    value: DashboardFilters[K]
  ) => void;
  onChangePeriodPreset: (preset: PeriodPresetKey) => void;
  onChangePeriodState: (next: PeriodFilterState) => void;
  onRemoveChip: (key: keyof DashboardFilters) => void;
  onReset: () => void;
}

const KATEGORI_LABEL: Record<string, string> = Object.fromEntries(
  KATEGORI_OPTIONS.map((opt) => [opt.value, opt.label])
);

function FilterPill({
  label,
  removable,
  onRemove,
  icon,
}: {
  label: string;
  removable: boolean;
  onRemove?: () => void;
  icon?: React.ReactNode;
}) {
  if (!removable) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-soga-400/45 bg-canvas-50 px-3 py-1 text-xs font-medium text-forest-800">
        {icon}
        <span className="tabular-nums">{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-soga-600/45 bg-canvas-50 py-1 pl-3 pr-2 text-xs font-semibold text-forest-900">
      {icon}
      <span className="tabular-nums">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Hapus filter ${label}`}
        className="relative inline-flex h-5 w-5 items-center justify-center rounded-full text-forest-800/80 transition-colors after:absolute after:-inset-1.5 hover:bg-canvas-200/70 hover:text-danger-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}

export function DashboardFilterCard({
  filters,
  resolvedPeriod,
  onChangeFilter,
  onChangePeriodPreset,
  onChangePeriodState,
  onRemoveChip,
  onReset,
}: DashboardFilterCardProps) {
  const periodTitle =
    filters.period.preset === 'this_month' ||
    filters.period.preset === 'last_month' ||
    filters.period.preset === 'this_quarter' ||
    filters.period.preset === 'this_year'
      ? resolvedPeriod.chip_label.split(' (')[0]
      : resolvedPeriod.chip_label;

  const periodLabel = `Periode: ${periodTitle} (${resolvedPeriod.range_label})`;

  return (
    <Card padding="sm">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="min-w-0">
          <PeriodSelect value={filters.period.preset} onChange={onChangePeriodPreset} />
        </div>

        <Select
          id="dash-filter-kategori"
          label="Kategori"
          className="min-w-0"
          value={filters.kategori}
          onChange={(event) => onChangeFilter('kategori', event.target.value)}
        >
          {KATEGORI_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>

        <Select
          id="dash-filter-segmen"
          label="Segmen"
          className="min-w-0"
          value={filters.segmen}
          onChange={(event) => onChangeFilter('segmen', event.target.value)}
        >
          {SEGMEN_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      <PeriodContextualPanel
        period={filters.period}
        resolved={resolvedPeriod}
        onChange={onChangePeriodState}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-canvas-200 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-forest-800/70">
            Filter aktif
          </span>

          <FilterPill
            label={periodLabel}
            removable={filters.period.preset !== 'all'}
            onRemove={() => onRemoveChip('period')}
            icon={<CalendarRange className="h-3.5 w-3.5 shrink-0 text-soga-700" aria-hidden="true" />}
          />

          {filters.kategori !== 'ALL' ? (
            <FilterPill
              label={`Kategori: ${KATEGORI_LABEL[filters.kategori] || filters.kategori}`}
              removable
              onRemove={() => onRemoveChip('kategori')}
            />
          ) : null}

          {filters.segmen !== 'ALL' ? (
            <FilterPill
              label={`Segmen: ${filters.segmen}`}
              removable
              onRemove={() => onRemoveChip('segmen')}
            />
          ) : null}
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Filter</span>
        </button>
      </div>
    </Card>
  );
}
