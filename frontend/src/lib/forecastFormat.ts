import type { BadgeVariant } from '../types';
import type { DashboardForecast } from '../features/dashboard/dashboardTypes';
// Ekstensi `.ts` eksplisit agar modul murni ini bisa diuji langsung via `node --test`.
import { formatNumber, formatRupiah } from '../utils/formatters.ts';

/** Target omzet mingguan memakai satuan Rupiah, bukan stok bahan. */
export function isSalesForecast(target: string): boolean {
  return target === 'penjualan_mingguan';
}

export function isSalesTarget(fc: Pick<DashboardForecast, 'target' | 'target_type'>): boolean {
  return fc.target_type ? fc.target_type === 'sales' : isSalesForecast(fc.target);
}

/** Badge dari server; fallback rumus yang sama bila server belum mengirim `status`. */
export function forecastBadge(fc: DashboardForecast): { label: string; variant: BadgeVariant } {
  if (isSalesTarget(fc)) return { label: 'Estimasi Penjualan', variant: 'info' };
  const status =
    fc.status ||
    (fc.stok_saat_ini <= 0
      ? 'Habis'
      : fc.rekomendasi_order > 0 || fc.stok_saat_ini <= fc.stok_pengaman
        ? 'Perlu Restock'
        : 'Aman');
  if (status === 'Habis') return { label: 'Habis', variant: 'danger' };
  if (status === 'Aman') return { label: 'Aman', variant: 'sage' };
  return { label: 'Perlu Restock', variant: 'warning' };
}

/** Nilai dengan satuan tampil: `Rp 14.737.954` untuk omzet, `106,2 meter` untuk bahan. */
export function formatForecastValue(fc: DashboardForecast, value: number): string {
  if (isSalesTarget(fc)) return formatRupiah(value);
  return `${formatNumber(value, 1)} ${fc.unit || fc.satuan}`.trim();
}

/** Kunci unik kartu: satu kartu per target (rekomendasi terbaru). */
export function forecastKey(fc: Pick<DashboardForecast, 'target'>): string {
  return fc.target;
}

/** Dedup defensif: satu baris per kunci target, urutan dipertahankan. */
export function dedupeForecasts(items: readonly DashboardForecast[]): DashboardForecast[] {
  const seen = new Set<string>();
  const out: DashboardForecast[] = [];
  for (const item of items) {
    const key = forecastKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
