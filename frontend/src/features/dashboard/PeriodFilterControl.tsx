import { useMemo } from 'react';
import { CalendarRange, Info, X } from 'lucide-react';
import { Input, Select } from '../../components/ui/Input';
import {
  getPeriodOptionGroups,
  getYearOptions,
  MONTH_LONG_ID,
  type PeriodFilterState,
  type PeriodPresetKey,
  type ResolvedPeriodRange,
} from '../../lib/periodFilter';

interface PeriodSelectProps {
  value: PeriodPresetKey;
  onChange: (preset: PeriodPresetKey) => void;
}

export function PeriodSelect({ value, onChange }: PeriodSelectProps) {
  const groups = useMemo(() => getPeriodOptionGroups(), []);

  return (
    <Select
      id="dash-filter-periode"
      label="Periode"
      value={value}
      onChange={(event) => onChange(event.target.value as PeriodPresetKey)}
    >
      <optgroup label="Preset Cepat">
        {groups.quick.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Pilih Spesifik">
        {groups.specific.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}

interface PeriodContextualPanelProps {
  period: PeriodFilterState;
  resolved: ResolvedPeriodRange;
  onChange: (next: PeriodFilterState) => void;
}

export function PeriodContextualPanel({
  period,
  resolved,
  onChange,
}: PeriodContextualPanelProps) {
  const yearOptions = useMemo(
    () => getYearOptions(new Date(), 4, period.year),
    [period.year]
  );

  if (period.preset !== 'specific_month' && period.preset !== 'custom_range') {
    return null;
  }

  return (
    <div className="mt-3 rounded-xl border border-soga-400/45 bg-canvas-50/90 p-3.5">
      <div className="flex flex-wrap items-end gap-3">
        {period.preset === 'specific_month' ? (
          <>
            <Select
              id="dash-period-month"
              label="Bulan"
              className="min-w-[150px] flex-1 sm:max-w-[200px]"
              value={String(period.month ?? 1)}
              onChange={(event) =>
                onChange({
                  ...period,
                  month: Number(event.target.value),
                })
              }
            >
              {MONTH_LONG_ID.map((monthName, idx) => (
                <option key={monthName} value={String(idx + 1)}>
                  {monthName}
                </option>
              ))}
            </Select>
            <Select
              id="dash-period-year"
              label="Tahun"
              className="min-w-[110px] sm:max-w-[140px]"
              value={String(period.year ?? yearOptions[0])}
              onChange={(event) =>
                onChange({
                  ...period,
                  year: Number(event.target.value),
                })
              }
            >
              {yearOptions.map((year) => (
                <option key={year} value={String(year)}>
                  {year}
                </option>
              ))}
            </Select>
          </>
        ) : (
          <>
            <Input
              id="dash-period-start"
              type="date"
              label="Dari"
              className="min-w-[160px] flex-1 sm:max-w-[210px]"
              value={period.start_date || ''}
              onChange={(event) =>
                onChange({
                  ...period,
                  start_date: event.target.value,
                })
              }
            />
            <Input
              id="dash-period-end"
              type="date"
              label="Sampai"
              className="min-w-[160px] flex-1 sm:max-w-[210px]"
              value={period.end_date || ''}
              onChange={(event) =>
                onChange({
                  ...period,
                  end_date: event.target.value,
                })
              }
            />
          </>
        )}

        <div className="ml-auto flex items-center gap-1.5 pb-2 text-xs text-forest-800/80">
          <CalendarRange className="h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
          <span className="tabular-nums">
            Rentang aktif:{' '}
            <strong className="font-semibold text-forest-900">{resolved.range_label}</strong>
          </span>
        </div>
      </div>

      {resolved.swapped ? (
        <p
          role="status"
          className="mt-2.5 flex items-center gap-1.5 text-xs text-soga-900"
        >
          <Info className="h-3.5 w-3.5 shrink-0 text-soga-700" aria-hidden="true" />
          <span>
            Urutan tanggal disesuaikan otomatis menjadi{' '}
            <strong className="font-semibold tabular-nums">{resolved.range_label}</strong>.
          </span>
        </p>
      ) : null}
    </div>
  );
}

interface ActivePeriodChipProps {
  preset: PeriodPresetKey;
  resolved: ResolvedPeriodRange;
  onClear: () => void;
}

export function ActivePeriodChip({ preset, resolved, onClear }: ActivePeriodChipProps) {
  if (preset === 'all') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-soga-400/50 bg-canvas-50 px-3 py-1.5 text-xs font-medium text-forest-800">
        <CalendarRange className="h-3.5 w-3.5 text-soga-700" aria-hidden="true" />
        <span className="tabular-nums">Periode: Semua Periode ({resolved.range_label})</span>
      </span>
    );
  }

  const label =
    preset === 'this_month' ||
    preset === 'last_month' ||
    preset === 'this_quarter' ||
    preset === 'this_year'
      ? `Periode: ${resolved.chip_label.split(' (')[0]} (${resolved.range_label})`
      : `Periode: ${resolved.chip_label} (${resolved.range_label})`;

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-soga-600/45 bg-canvas-50 pl-3 pr-1 text-xs font-semibold text-forest-900">
      <CalendarRange className="h-3.5 w-3.5 shrink-0 text-soga-700" aria-hidden="true" />
      <span className="py-1.5 tabular-nums">{label}</span>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Hapus filter ${label}`}
        className="flex h-11 w-11 items-center justify-center rounded-full text-forest-800/80 transition-colors hover:bg-canvas-100 hover:text-danger-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}
