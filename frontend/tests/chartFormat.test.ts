import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrendAriaLabel,
  formatCompactRupiah,
  formatMarginPercent,
  formatTooltipRupiah,
  hasNegativeProfit,
  normalizeTrendData,
} from '../src/lib/chartFormat.ts';

test('formatCompactRupiah formats zero, thousands, millions, billions, and negative values', () => {
  assert.equal(formatCompactRupiah(0), 'Rp0');
  assert.equal(formatCompactRupiah(500), 'Rp500');
  assert.equal(formatCompactRupiah(750_000), 'Rp750rb');
  assert.equal(formatCompactRupiah(500_000), 'Rp500rb');
  assert.equal(formatCompactRupiah(10_000_000), 'Rp10jt');
  assert.equal(formatCompactRupiah(12_500_000), 'Rp12,5jt');
  assert.equal(formatCompactRupiah(1_200_000_000), 'Rp1,2M');
  assert.equal(formatCompactRupiah(1_500_000_000), 'Rp1,5M');
  assert.equal(formatCompactRupiah(-2_500_000), '-Rp2,5jt');
  assert.equal(formatCompactRupiah(Number.NaN), 'Rp0');
  assert.equal(formatCompactRupiah(null), 'Rp0');
});

test('formatTooltipRupiah and formatMarginPercent format Indonesian currency and percentages', () => {
  assert.equal(formatTooltipRupiah(39_620_000), 'Rp 39.620.000');
  assert.equal(formatTooltipRupiah(-1_250_000), '-Rp 1.250.000');
  assert.equal(formatTooltipRupiah(0), 'Rp 0');
  assert.equal(formatMarginPercent(37.8), '37,8%');
  assert.equal(formatMarginPercent(-12.5), '-12,5%');
  assert.equal(formatMarginPercent(Number.NaN), '0,0%');
});

test('normalizeTrendData handles empty arrays and single-month points safely', () => {
  assert.deepEqual(normalizeTrendData([]), []);
  assert.deepEqual(normalizeTrendData(null), []);

  const single = normalizeTrendData([
    { key: '2026-11', periode: 'Nov', pendapatan: 39_620_000, hpp: 24_634_888 },
  ]);
  assert.equal(single.length, 1);
  assert.equal(single[0].xLabel, 'Nov');
  assert.equal(single[0].tooltipLabel, 'November 2026');
  assert.equal(single[0].omzet, 39_620_000);
  assert.equal(single[0].hpp, 24_634_888);
  assert.equal(single[0].laba, 14_985_112);
  assert.equal(single[0].margin_pct, 37.8);
  assert.equal(hasNegativeProfit(single), false);
});

test('normalizeTrendData appends 2-digit year when data spans across years', () => {
  const crossYear = normalizeTrendData([
    { key: '2026-11', periode: 'Nov', pendapatan: 10_000_000, hpp: 6_000_000 },
    { key: '2026-12', periode: 'Des', pendapatan: 12_000_000, hpp: 7_000_000 },
    { key: '2027-01', periode: 'Jan', pendapatan: 8_000_000, hpp: 5_000_000 },
  ]);

  assert.deepEqual(
    crossYear.map((p) => p.xLabel),
    ["Nov '26", "Des '26", "Jan '27"]
  );
  assert.deepEqual(
    crossYear.map((p) => p.tooltipLabel),
    ['November 2026', 'Desember 2026', 'Januari 2027']
  );
});

test('normalizeTrendData handles omzet === 0 without NaN/Infinity and loss months (hpp > omzet)', () => {
  const edgeCases = normalizeTrendData([
    { key: '2026-09', periode: 'Sep', pendapatan: 0, hpp: 0 },
    { key: '2026-10', periode: 'Okt', pendapatan: 5_000_000, hpp: 7_500_000 },
  ]);

  assert.equal(edgeCases[0].omzet, 0);
  assert.equal(edgeCases[0].laba, 0);
  assert.equal(edgeCases[0].margin_pct, 0);
  assert.ok(Number.isFinite(edgeCases[0].margin_pct));

  assert.equal(edgeCases[1].laba, -2_500_000);
  assert.equal(edgeCases[1].margin_pct, -50);
  assert.equal(hasNegativeProfit(edgeCases), true);

  const aria = buildTrendAriaLabel(edgeCases, 'Triwulan Ini');
  assert.ok(aria.includes('September 2026 hingga Oktober 2026'), aria);
});
