import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPeriodState,
  getPeriodOptionGroups,
  getPresetLabel,
  resolvePeriodRange,
  sanitizePeriodState,
  serializePeriodState,
} from '../src/lib/periodFilter.ts';

// 14 Des 2026 pukul 10:00 WIB (03:00 UTC)
const DEC_2026_NOW = new Date('2026-12-14T03:00:00Z');

test('all 7 quick presets resolve accurately in WIB without hardcoded dates', () => {
  assert.deepEqual(resolvePeriodRange({ preset: 'all' }, DEC_2026_NOW), {
    chip_label: 'Semua Periode',
    range_label: 'Semua waktu',
  });

  assert.deepEqual(resolvePeriodRange({ preset: 'today' }, DEC_2026_NOW), {
    start_date: '2026-12-14',
    end_date: '2026-12-14',
    chip_label: 'Hari Ini',
    range_label: '14 Des 2026',
  });

  assert.deepEqual(resolvePeriodRange({ preset: 'last_7_days' }, DEC_2026_NOW), {
    start_date: '2026-12-08',
    end_date: '2026-12-14',
    chip_label: '7 Hari Terakhir',
    range_label: '8 Des – 14 Des 2026',
  });

  assert.deepEqual(resolvePeriodRange({ preset: 'this_month' }, DEC_2026_NOW), {
    start_date: '2026-12-01',
    end_date: '2026-12-31',
    chip_label: 'Bulan Ini (Des 2026)',
    range_label: '1 Des – 31 Des 2026',
  });

  assert.deepEqual(resolvePeriodRange({ preset: 'last_month' }, DEC_2026_NOW), {
    start_date: '2026-11-01',
    end_date: '2026-11-30',
    chip_label: 'Bulan Lalu (Nov 2026)',
    range_label: '1 Nov – 30 Nov 2026',
  });

  assert.deepEqual(resolvePeriodRange({ preset: 'this_quarter' }, DEC_2026_NOW), {
    start_date: '2026-10-01',
    end_date: '2026-12-31',
    chip_label: 'Triwulan Ini (Q4 2026)',
    range_label: '1 Okt – 31 Des 2026',
  });

  assert.deepEqual(resolvePeriodRange({ preset: 'this_year' }, DEC_2026_NOW), {
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    chip_label: 'Tahun Ini (2026)',
    range_label: '1 Jan – 31 Des 2026',
  });
});

test('WIB timezone boundary: 01:30 WIB (18:30 UTC previous day) resolves to WIB calendar day', () => {
  const earlyMorningWib = new Date('2026-12-13T18:30:00Z'); // 2026-12-14 01:30 WIB
  const resolved = resolvePeriodRange({ preset: 'today' }, earlyMorningWib);
  assert.equal(resolved.start_date, '2026-12-14');
  assert.equal(resolved.end_date, '2026-12-14');
});

test('last_month rolls over year accurately when current month is January', () => {
  const jan2027 = new Date('2027-01-05T04:00:00Z');
  const resolved = resolvePeriodRange({ preset: 'last_month' }, jan2027);
  assert.equal(resolved.start_date, '2026-12-01');
  assert.equal(resolved.end_date, '2026-12-31');
  assert.equal(resolved.chip_label, 'Bulan Lalu (Des 2026)');
  assert.equal(getPresetLabel('last_month', jan2027), 'Bulan Lalu (Des 2026)');
});

test('this_quarter covers Q1, Q2, Q3, and Q4 accurately including leap year February', () => {
  const q1Leap = resolvePeriodRange({ preset: 'this_quarter' }, new Date('2024-02-15T04:00:00Z'));
  assert.equal(q1Leap.start_date, '2024-01-01');
  assert.equal(q1Leap.end_date, '2024-03-31');
  assert.equal(q1Leap.chip_label, 'Triwulan Ini (Q1 2024)');

  const q2 = resolvePeriodRange({ preset: 'this_quarter' }, new Date('2026-05-10T04:00:00Z'));
  assert.equal(q2.start_date, '2026-04-01');
  assert.equal(q2.end_date, '2026-06-30');
  assert.equal(q2.chip_label, 'Triwulan Ini (Q2 2026)');

  const q3 = resolvePeriodRange({ preset: 'this_quarter' }, new Date('2026-08-17T04:00:00Z'));
  assert.equal(q3.start_date, '2026-07-01');
  assert.equal(q3.end_date, '2026-09-30');
  assert.equal(q3.chip_label, 'Triwulan Ini (Q3 2026)');

  const febLeap = resolvePeriodRange({ preset: 'this_month' }, new Date('2024-02-10T04:00:00Z'));
  assert.equal(febLeap.start_date, '2024-02-01');
  assert.equal(febLeap.end_date, '2024-02-29');

  const febNonLeap = resolvePeriodRange({ preset: 'this_month' }, new Date('2026-02-10T04:00:00Z'));
  assert.equal(febNonLeap.start_date, '2026-02-01');
  assert.equal(febNonLeap.end_date, '2026-02-28');
});

test('specific_month resolves April 2026 and leap February 2024 accurately', () => {
  const apr = resolvePeriodRange({ preset: 'specific_month', year: 2026, month: 4 }, DEC_2026_NOW);
  assert.equal(apr.start_date, '2026-04-01');
  assert.equal(apr.end_date, '2026-04-30');
  assert.equal(apr.chip_label, 'April 2026');
  assert.equal(apr.range_label, '1 Apr – 30 Apr 2026');

  const feb = resolvePeriodRange({ preset: 'specific_month', year: 2024, month: 2 }, DEC_2026_NOW);
  assert.equal(feb.start_date, '2024-02-01');
  assert.equal(feb.end_date, '2024-02-29');
});

test('custom_range auto-swaps reversed start_date and end_date with swapped flag', () => {
  const reversed = resolvePeriodRange(
    { preset: 'custom_range', start_date: '2026-05-20', end_date: '2026-05-01' },
    DEC_2026_NOW
  );
  assert.equal(reversed.start_date, '2026-05-01');
  assert.equal(reversed.end_date, '2026-05-20');
  assert.equal(reversed.swapped, true);
  assert.equal(reversed.range_label, '1 Mei – 20 Mei 2026');

  const normal = resolvePeriodRange(
    { preset: 'custom_range', start_date: '2026-05-01', end_date: '2026-05-20' },
    DEC_2026_NOW
  );
  assert.equal(normal.swapped, undefined);
});

test('sanitizePeriodState safely falls back to all for legacy localStorage strings and corrupt values', () => {
  assert.deepEqual(sanitizePeriodState('Mei 2026', DEC_2026_NOW), { preset: 'all' });
  assert.deepEqual(sanitizePeriodState('Q2 2026', DEC_2026_NOW), { preset: 'all' });
  assert.deepEqual(sanitizePeriodState('2026', DEC_2026_NOW), { preset: 'all' });
  assert.deepEqual(sanitizePeriodState(null, DEC_2026_NOW), { preset: 'all' });
  assert.deepEqual(sanitizePeriodState({ preset: 'unknown_preset' }, DEC_2026_NOW), {
    preset: 'all',
  });

  // Preset relatif hanya menyimpan kunci preset tanpa tanggal statis
  assert.deepEqual(
    serializePeriodState({ preset: 'this_month', start_date: '2026-12-01', end_date: '2026-12-31' }),
    { preset: 'this_month' }
  );

  // specific_month & custom_range menyimpan parameternya
  const spec = createPeriodState('specific_month', DEC_2026_NOW);
  assert.deepEqual(serializePeriodState(spec), { preset: 'specific_month', month: 12, year: 2026 });

  const groups = getPeriodOptionGroups(DEC_2026_NOW);
  assert.equal(groups.quick.length, 7);
  assert.equal(groups.specific.length, 2);
});
