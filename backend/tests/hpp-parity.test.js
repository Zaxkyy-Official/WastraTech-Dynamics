const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const calculator = require('../src/utils/hppCalculator');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DATA_SCIENCE_DIR = path.join(REPO_ROOT, 'data-science');
const TOLERANCE = 0.01;
const NUMERIC_FIELDS = ['bb', 'tkl', 'penyusutan_alat', 'bop', 'total_produksi', 'hpp_unit', 'harga_saran'];

function runPythonDump() {
  const candidates = [process.env.PYTHON, 'python', 'python3'].filter(Boolean);
  const errors = [];
  for (const python of candidates) {
    const result = spawnSync(python, ['golden_test_hpp.py', '--dump-json'], {
      cwd: DATA_SCIENCE_DIR,
      encoding: 'utf8',
      timeout: 120000,
    });
    if (result.status === 0 && result.stdout && result.stdout.trim().startsWith('{')) {
      return JSON.parse(result.stdout);
    }
    errors.push(`${python}: ${(result.stderr || result.error?.message || result.stdout || '').slice(0, 300)}`);
  }
  throw new Error(
    `Gagal mengekspor matriks golden HPP dari Python. Jalankan "pytest data-science/golden_test_hpp.py -q" lebih dulu.\n${errors.join('\n')}`,
  );
}

let parityDump = null;
let parityError = null;
try {
  parityDump = runPythonDump();
} catch (err) {
  parityError = err;
}

function requireDump() {
  if (parityError) throw parityError;
  return parityDump;
}

function assertClose(field, actual, expected, label) {
  assert.equal(typeof expected, 'number', `${label}: ${field} pada matriks bukan angka`);
  assert.equal(typeof actual, 'number', `${label}: ${field} dari hppCalculator.js bukan angka`);
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= TOLERANCE,
    `${label}: ${field} meleset ${diff} (Node=${actual}, Python=${expected}, toleransi ${TOLERANCE})`,
  );
}

function assertNumericParity(label, actual, expected) {
  assert.ok(expected && typeof expected === 'object', `${label}: expected_live tidak ada`);
  const fields = Object.keys(expected).filter((field) => typeof expected[field] === 'number');
  assert.ok(fields.length > 0, `${label}: tidak ada field numerik untuk dibandingkan`);
  for (const field of fields) assertClose(field, actual[field], expected[field], label);
}

function assertGoldenLocked(label, live, golden) {
  if (!golden) return;
  for (const [field, expected] of Object.entries(golden)) {
    if (typeof expected === 'number') assertClose(`golden.${field}`, live[field], expected, label);
  }
}

const EXPECTED_CASE_IDS = [
  'wma_multi_purchase',
  'material_cost_shrinkage_multi_dip',
  'tool_depreciation',
  'hpp_batik_tulis_sekar_jagad',
  'hpp_seragam_asn_batch_yield',
  'hpp_validation_guards',
  'wrangling_zero_sensitive_data',
  'synthetic_500_rows_integrity',
  'hpp_selendang_batik_sutra',
  'hpp_tas_etnik_batik_kulit',
  'hpp_below_cost_margin_alert',
];

function caseById(id) {
  const dump = requireDump();
  const found = dump.cases.find((item) => item.id === id);
  assert.ok(found, `kasus "${id}" tidak ditemukan pada matriks golden Python`);
  return found;
}

function assertMatrixIntegrity() {
  const dump = requireDump();
  assert.equal(dump.case_count, 11, 'matriks golden harus berisi 11 kasus');
  assert.deepEqual(
    dump.cases.map((item) => item.id).sort(),
    [...EXPECTED_CASE_IDS].sort(),
    'id kasus Node dan Python harus identik (anti-drift)',
  );
  assert.ok(Number(dump.tolerance) <= TOLERANCE, 'toleransi matriks tidak boleh > 0.01');
}

test('paritas 1/11 — wma_multi_purchase (WMA multi pembelian)', () => {
  assertMatrixIntegrity();
  const golden = caseById('wma_multi_purchase');
  const lots = golden.lots.map((lot) => ({ qty_beli: lot.qty_beli, harga_per_satuan: lot.harga_per_satuan }));
  const nodeValue = calculator.computeWmaPrice(lots);
  assertClose('wma', nodeValue, golden.expected_live.wma, golden.id);
  assertClose('golden.wma', nodeValue, golden.expected_golden.wma, golden.id);
});

test('paritas 2/11 — material_cost_shrinkage_multi_dip (susut & multi-celup)', () => {
  const golden = caseById('material_cost_shrinkage_multi_dip');
  const nodeValue = calculator.computeMaterialCost(golden.input);
  assertClose('cost', nodeValue, golden.expected_live.cost, golden.id);
  assertClose('golden.cost', nodeValue, golden.expected_golden.cost, golden.id);
});

test('paritas 3/11 — tool_depreciation (penyusutan alat NP/NS/UP/alokasi)', () => {
  const golden = caseById('tool_depreciation');
  const nodeValue = calculator.computeToolDepreciation(golden.input);
  assertClose('depreciation', nodeValue, golden.expected_live.depreciation, golden.id);
  assertClose('golden.depreciation', nodeValue, golden.expected_golden.depreciation, golden.id);
});

test('paritas 4/11 — hpp_batik_tulis_sekar_jagad (BB/TKL/BOP/HPP/Harga Saran)', () => {
  const golden = caseById('hpp_batik_tulis_sekar_jagad');
  const result = calculator.calculateHpp({ ...golden.payload });
  assertNumericParity(golden.id, result, golden.expected_live);
  assertGoldenLocked(golden.id, result, golden.expected_golden);
});

test('paritas 5/11 — hpp_seragam_asn_batch_yield (yield 10 pcs)', () => {
  const golden = caseById('hpp_seragam_asn_batch_yield');
  const result = calculator.calculateHpp({ ...golden.payload });
  assertNumericParity(golden.id, result, golden.expected_live);
  assert.ok(result.hpp_unit < result.harga_saran, 'hpp_unit harus di bawah harga saran');
  assertClose('harga_saran_margin', result.harga_saran, goldRound(result.hpp_unit / 0.65), golden.id);
});

test('paritas 6/11 — hpp_validation_guards (yield<=0, margin>=1, NS>NP ditolak)', () => {
  const golden = caseById('hpp_validation_guards');
  assert.ok(Array.isArray(golden.invalid_cases) && golden.invalid_cases.length === 3);
  for (const invalid of golden.invalid_cases) {
    if (invalid.type === 'calculate') {
      assert.throws(
        () => calculator.calculateHpp({ ...golden.valid_payload, ...invalid.overrides }),
        `Node harus menolak kasus ${invalid.label}`,
      );
    } else {
      assert.throws(
        () => calculator.computeToolDepreciation(invalid.input),
        `Node harus menolak kasus ${invalid.label}`,
      );
    }
  }
  const pythonResults = golden.expected_live.results || [];
  assert.equal(pythonResults.length, golden.invalid_cases.length);
  for (const item of pythonResults) {
    assert.equal(item.raised, true, `Python harus menolak kasus ${item.label}`);
  }
});

function goldRound(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}


test('paritas 7/11 — wrangling_zero_sensitive_data (Zero Sensitive Data & laba kotor)', () => {
  const golden = caseById('wrangling_zero_sensitive_data');
  const live = golden.expected_live;
  assertClose('laba_kotor', live.laba_kotor, golden.expected_golden.laba_kotor, golden.id);
  assert.deepEqual(live.dropped_sensitive_columns, golden.expected_golden.dropped_sensitive_columns);
});

test('paritas 8/11 — synthetic_500_rows_integrity (500 baris SINTETIS)', () => {
  const golden = caseById('synthetic_500_rows_integrity');
  const live = golden.expected_live;
  assert.equal(live.rows, golden.expected_golden.rows);
  assert.equal(live.all_sintetis, golden.expected_golden.all_sintetis);
  assert.ok(live.min_total_hpp > 0, 'setiap baris sintetis harus punya total_hpp > 0');
  assert.equal(live.min_total_hpp > 0, golden.expected_golden.min_total_hpp_gt_zero);
});

test('paritas 9/11 — hpp_selendang_batik_sutra', () => {
  const golden = caseById('hpp_selendang_batik_sutra');
  const result = calculator.calculateHpp({ ...golden.payload });
  assertNumericParity(golden.id, result, golden.expected_live);
  assertGoldenLocked(golden.id, result, golden.expected_golden);
  assertClose('harga_saran_margin', result.harga_saran, goldRound(result.hpp_unit / 0.55), golden.id);
});

test('paritas 10/11 — hpp_tas_etnik_batik_kulit (yield 4 pcs)', () => {
  const golden = caseById('hpp_tas_etnik_batik_kulit');
  const result = calculator.calculateHpp({ ...golden.payload });
  assertNumericParity(golden.id, result, golden.expected_live);
  assert.ok(result.hpp_unit < result.harga_saran, 'hpp_unit harus di bawah harga saran');
  assertClose('harga_saran_margin', result.harga_saran, goldRound(result.hpp_unit / 0.60), golden.id);
});

test('paritas 11/11 — hpp_below_cost_margin_alert (tawaran di bawah HPP)', () => {
  const golden = caseById('hpp_below_cost_margin_alert');
  const result = calculator.calculateHpp({ ...golden.payload });
  assertNumericParity(golden.id, result, golden.expected_live);
  assert.ok(result.hpp_unit > golden.assertions.hpp_unit_gt, 'hpp_unit harus di atas tawaran 350.000');
});

