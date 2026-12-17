import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dedupeForecasts,
  forecastBadge,
  formatForecastValue,
  isSalesTarget,
} from '../src/lib/forecastFormat.ts';
import type { DashboardForecast } from '../src/features/dashboard/dashboardTypes.ts';

function fc(overrides: Partial<DashboardForecast> = {}): DashboardForecast {
  return {
    id: 'cfc00000-0000-4000-8000-000000000001',
    target: 'kain_mori_meter',
    label: 'Kain Mori Primissima',
    satuan: 'meter',
    unit: 'meter',
    periode: 'Semua Periode',
    nilai_prediksi: 106.24,
    stok_pengaman: 40,
    rekomendasi_order: 84.24,
    stok_saat_ini: 62,
    mae: 4.2,
    rmse: 5.8,
    model_version: 'ridge-seasonal-v1',
    data_origin: 'ASLI',
    target_type: 'material',
    status: 'Perlu Restock',
    ...overrides,
  };
}

test('formatForecastValue memakai format Rupiah di depan untuk target omzet', () => {
  const sales = fc({
    target: 'penjualan_mingguan',
    label: 'Penjualan Mingguan',
    target_type: 'sales',
    unit: 'Rp',
    satuan: 'Rp',
    nilai_prediksi: 14737953.62,
    status: 'estimasi_penjualan',
  });
  assert.equal(formatForecastValue(sales, sales.nilai_prediksi), 'Rp14.737.954');
  assert.ok(!formatForecastValue(sales, sales.nilai_prediksi).endsWith('Rp'));
  assert.equal(formatForecastValue(sales, 1218817.87), 'Rp1.218.818');
});

test('formatForecastValue memakai satuan bahan untuk target stok', () => {
  const mori = fc();
  assert.equal(formatForecastValue(mori, mori.nilai_prediksi), '106,2 meter');
  assert.equal(formatForecastValue(mori, mori.stok_pengaman), '40 meter');
});

test('target omzet tidak pernah diberi badge stok', () => {
  const sales = fc({
    target: 'penjualan_mingguan',
    target_type: 'sales',
    unit: 'Rp',
    stok_saat_ini: 0,
    stok_pengaman: 0,
    status: 'estimasi_penjualan',
  });
  assert.equal(isSalesTarget(sales), true);
  assert.deepEqual(forecastBadge(sales), { label: 'Estimasi Penjualan', variant: 'info' });
});

test('saran beli > 0 selalu memetakan ke Perlu Restock, bukan Aman', () => {
  const mori = fc();
  assert.deepEqual(forecastBadge(mori), { label: 'Perlu Restock', variant: 'warning' });
});

test('badge Aman hanya ketika saran beli 0 dan stok di atas safety stock', () => {
  const malam = fc({
    target: 'lilin_malam_kg',
    label: 'Lilin Malam Klowong',
    satuan: 'kg',
    unit: 'kg',
    nilai_prediksi: 19.92,
    stok_pengaman: 10,
    rekomendasi_order: 0,
    stok_saat_ini: 38.5,
    status: 'Aman',
  });
  assert.deepEqual(forecastBadge(malam), { label: 'Aman', variant: 'sage' });
});

test('badge Habis untuk stok live 0 dan fallback rumus tanpa status server', () => {
  const habis = fc({ stok_saat_ini: 0, rekomendasi_order: 146.24, status: undefined });
  assert.deepEqual(forecastBadge(habis), { label: 'Habis', variant: 'danger' });
  const fallbackAman = fc({ rekomendasi_order: 0, stok_saat_ini: 62, status: undefined });
  assert.deepEqual(forecastBadge(fallbackAman), { label: 'Aman', variant: 'sage' });
});

test('dedupeForecasts menyisakan satu kartu per target meski server mengirim baris ganda', () => {
  const rows = [
    fc({ id: 'a' }),
    fc({ id: 'b' }),
    fc({ id: 'c', target: 'penjualan_mingguan', target_type: 'sales', unit: 'Rp' }),
    fc({ id: 'd', target: 'lilin_malam_kg', unit: 'kg', status: 'Aman' }),
  ];
  const deduped = dedupeForecasts(rows);
  assert.equal(deduped.length, 3);
  assert.equal(deduped[0].id, 'a');
  assert.equal(new Set(deduped.map((item) => item.target)).size, 3);
});
