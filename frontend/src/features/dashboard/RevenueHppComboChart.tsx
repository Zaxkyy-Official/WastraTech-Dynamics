import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../../components/ui/Card';
import { SkeletonBox } from '../../components/ui/Skeleton';
import {
  buildTrendAriaLabel,
  formatCompactRupiah,
  formatMarginPercent,
  formatTooltipRupiah,
  hasNegativeProfit,
  normalizeTrendData,
  type NormalizedTrendPoint,
} from '../../lib/chartFormat';
import type { TrendPoint } from '../../types';
import { cn } from '../../utils/cn';

interface RevenueHppComboChartProps {
  trend: TrendPoint[];
  isLoading?: boolean;
  periodDescription?: string;
}

type SeriesKey = 'omzet' | 'hpp' | 'laba';

const SERIES_CONFIG: ReadonlyArray<{
  key: SeriesKey;
  label: string;
  color: string;
  swatchClass: string;
}> = [
  { key: 'omzet', label: 'Omzet', color: '#582F0E', swatchClass: 'rounded-sm' },
  { key: 'hpp', label: 'HPP Produksi', color: '#A68A64', swatchClass: 'rounded-sm' },
  { key: 'laba', label: 'Laba Kotor', color: '#18633C', swatchClass: 'rounded-full' },
];

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: NormalizedTrendPoint }>;
}

function ComboChartTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const isLoss = point.laba < 0;

  return (
    <div className="min-w-[220px] rounded-xl border border-soga-600/35 bg-white p-3 text-xs text-forest-900 shadow-elevated">
      <p className="border-b border-canvas-200 pb-1.5 font-display text-sm font-semibold text-forest-900">
        {point.tooltipLabel}
      </p>

      <div className="mt-2 space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-forest-800">
            <span className="h-2 w-2 rounded-full bg-soga-900" aria-hidden="true" />
            Omzet
          </span>
          <span className="font-semibold tabular-nums text-forest-900">
            {formatTooltipRupiah(point.omzet)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-forest-800">
            <span className="h-2 w-2 rounded-full bg-soga-600" aria-hidden="true" />
            HPP Produksi
          </span>
          <span className="font-semibold tabular-nums text-forest-900">
            {formatTooltipRupiah(point.hpp)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-forest-800">
            <span className="h-2 w-2 rounded-full bg-success-700" aria-hidden="true" />
            Laba Kotor
          </span>
          <span
            className={cn(
              'font-bold tabular-nums',
              isLoss ? 'text-danger-700' : 'text-success-700'
            )}
          >
            {formatTooltipRupiah(point.laba)}
          </span>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-4 border-t border-canvas-200 pt-1.5">
        <span className="text-forest-800/75">Margin Kotor</span>
        <span
          className={cn(
            'font-semibold tabular-nums',
            isLoss ? 'text-danger-700' : 'text-forest-900'
          )}
        >
          {formatMarginPercent(point.margin_pct)}
        </span>
      </div>
    </div>
  );
}

export function RevenueHppComboChart({
  trend,
  isLoading = false,
  periodDescription,
}: RevenueHppComboChartProps) {
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({
    omzet: true,
    hpp: true,
    laba: true,
  });

  const points = useMemo(() => normalizeTrendData(trend), [trend]);
  const showZeroRef = useMemo(() => hasNegativeProfit(points), [points]);

  const toggleSeries = (key: SeriesKey) => {
    setVisible((prev) => {
      const currentlyOn = prev[key];
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (currentlyOn && activeCount <= 1) return prev;
      return { ...prev, [key]: !currentlyOn };
    });
  };

  const subtitle = periodDescription
    ? `Perbandingan omzet, HPP, dan laba bulanan • ${periodDescription}`
    : 'Perbandingan omzet, HPP, dan laba bulanan';

  return (
    <Card className="lg:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-canvas-200 pb-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-forest-900">
            Tren Omzet vs HPP
          </h2>
          <p className="mt-0.5 text-xs text-forest-800/75">{subtitle}</p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Tampilkan seri grafik"
        >
          {SERIES_CONFIG.map((item) => {
            const isOn = visible[item.key];
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={isOn}
                onClick={() => toggleSeries(item.key)}
                className={cn(
                  'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700',
                  isOn
                    ? 'border-soga-400/60 bg-canvas-50 text-forest-900 hover:bg-canvas-100'
                    : 'border-canvas-200 bg-white text-forest-800/45 hover:bg-canvas-50'
                )}
              >
                <span
                  className={cn('h-2.5 w-2.5 shrink-0', item.swatchClass, !isOn && 'opacity-40')}
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <SkeletonBox className="mt-4 h-[300px] w-full rounded-xl" />
      ) : points.length === 0 ? (
        <div className="mt-4 flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-soga-400/60 bg-canvas-50 p-6 text-center">
          <BarChart3 className="h-8 w-8 text-soga-700" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-forest-900">
            Belum ada data tren pada filter ini
          </p>
          <p className="mt-1 max-w-xs text-xs text-forest-800/75">
            Ubah periode, kategori, atau segmen untuk melihat perbandingan omzet, HPP, dan laba.
          </p>
        </div>
      ) : (
        <div
          role="img"
          aria-label={buildTrendAriaLabel(points, periodDescription)}
          className="mt-4 w-full overflow-x-auto tabular-nums"
        >
          <div
            style={{
              minWidth: points.length > 8 ? `${Math.max(560, points.length * 64)}px` : undefined,
            }}
          >
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart
                data={points}
                barGap={4}
                margin={{ top: 12, right: 12, left: 4, bottom: 4 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#E8E2D5" />
                <XAxis
                  dataKey="xLabel"
                  axisLine={{ stroke: '#E8E2D5' }}
                  tickLine={false}
                  minTickGap={16}
                  tick={{ fontSize: 11, fill: '#414833' }}
                />
                <YAxis
                  tickFormatter={formatCompactRupiah}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                  tick={{ fontSize: 11, fill: '#414833' }}
                />
                {showZeroRef ? (
                  <ReferenceLine y={0} stroke="#B6AD90" strokeWidth={1.25} />
                ) : null}
                <Tooltip
                  content={<ComboChartTooltip />}
                  cursor={{ fill: 'rgba(166, 138, 100, 0.12)' }}
                />
                {visible.omzet ? (
                  <Bar
                    dataKey="omzet"
                    name="Omzet"
                    fill="#582F0E"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                ) : null}
                {visible.hpp ? (
                  <Bar
                    dataKey="hpp"
                    name="HPP Produksi"
                    fill="#A68A64"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                ) : null}
                {visible.laba ? (
                  <Line
                    type="monotone"
                    dataKey="laba"
                    name="Laba Kotor"
                    stroke="#18633C"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#18633C', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    activeDot={{ r: 6, fill: '#18633C', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                ) : null}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </Card>
  );
}
