import { useMemo, useState } from 'react';
import { Card, CardHeader } from '../../components/ui/Card';
import { cn } from '../../utils/cn';
import { formatRupiah } from '../../utils/formatters';
import type { DashboardData } from '../../types';

type BestSellerSort = 'unit' | 'omzet';

const SORT_OPTIONS = [
  { id: 'unit', label: 'Unit' },
  { id: 'omzet', label: 'Omzet' },
] as const;

interface BestSellerCardProps {
  products: DashboardData['produk_terlaris'];
}

/** Panel "Produk terlaris" (dipisah dari halaman agar orkestrator tetap ringkas). */
export function BestSellerCard({ products }: BestSellerCardProps) {
  const [sort, setSort] = useState<BestSellerSort>('unit');

  const rows = useMemo(() => {
    const sorted = [...products].sort((a, b) =>
      sort === 'unit'
        ? b.terjual - a.terjual || b.omzet - a.omzet
        : b.omzet - a.omzet || b.terjual - a.terjual
    );
    return sorted.slice(0, 5);
  }, [products, sort]);

  return (
    <Card className="lg:col-span-5">
      <CardHeader
        title="Produk terlaris"
        action={
          <div
            className="flex items-center gap-1 rounded-full border border-canvas-200 p-0.5"
            role="group"
            aria-label="Urutkan produk terlaris"
          >
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={sort === opt.id}
                onClick={() => setSort(opt.id)}
                className={cn(
                  'min-h-7 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700',
                  sort === opt.id
                    ? 'bg-soga-800 text-white'
                    : 'text-forest-800/60 hover:bg-canvas-100 hover:text-forest-900'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      />
      <div className="mt-4 space-y-3">
        {rows.length === 0 ? (
          <p className="rounded-xl bg-canvas-100 p-4 text-xs text-forest-800/85">
            Belum ada penjualan produk pada filter yang dipilih.
          </p>
        ) : (
          rows.map((prod, idx) => (
            <div
              key={`${prod.nama}-${idx}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-canvas-200 bg-canvas-50/70 px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-forest-900">
                  {idx + 1}. {prod.nama}
                </p>
                <p className="text-xs tabular-nums text-forest-800/80">{prod.terjual} unit</p>
              </div>
              <span className="shrink-0 font-sans text-sm font-bold tabular-nums text-forest-900">
                {formatRupiah(prod.omzet)}
              </span>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
