/**
 * T-F8A-02 regression: KPI dashboard & konteks AI dari SQL agregat.
 * Memverifikasi invarian angka, pembulatan 2 desimal, dan bahwa tidak ada
 * pemuatan massal 500 transaksi / 300 pengeluaran di service.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { closePools, query } = require('../src/config/db');
const { closeRedis } = require('../src/config/redis');
const transactionRepo = require('../src/repositories/transaction.repo');
const expenseRepo = require('../src/repositories/expense.repo');
const aiService = require('../src/services/ai.service');

let server;
let baseUrl;
let ownerCookie = '';
let ownerId = null;

test.before(async () => {
  ownerId = crypto.randomUUID();
  const email = `kpi.owner.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`;
  const password = `KpiOwner${crypto.randomBytes(4).toString('hex')}!Aa1`;
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, 'Owner KPI Regression', email, await bcrypt.hash(password, 10), 'owner'],
  );

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });

  const loginRes = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 201);
  const setCookies = typeof loginRes.headers.getSetCookie === 'function' ? loginRes.headers.getSetCookie() : [];
  ownerCookie = setCookies.map((item) => item.split(';')[0]).join('; ');
});

test.after(async () => {
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  if (ownerId) await query('DELETE FROM users WHERE id = $1', [ownerId]).catch(() => {});
  await closeRedis().catch(() => {});
  await closePools();
});

function rounded2(value) {
  return Math.round(Number(value) * 100) / 100;
}

async function getSummary(query) {
  const started = Date.now();
  const res = await fetch(`${baseUrl}/dashboard/summary${query}`, {
    headers: { Cookie: ownerCookie },
  });
  assert.equal(res.status, 200, `summary ${query} harus 200`);
  const json = await res.json();
  assert.equal(json.status, 'success');
  return { data: json.data, durationMs: Date.now() - started };
}

test('KPI invariants konsisten untuk kombinasi filter', async () => {
  const combos = [
    ['', { data_origin: 'ASLI', periode: 'all', kategori: 'Semua Kategori', segmen: 'Semua Segmen' }],
    ['?data_origin=SEMUA', { data_origin: 'SEMUA', periode: 'all', kategori: 'Semua Kategori', segmen: 'Semua Segmen' }],
    ['?periode=Mei%202026', { data_origin: 'ASLI', periode: 'Mei 2026', kategori: 'Semua Kategori', segmen: 'Semua Segmen' }],
    ['?kategori=seragam', { data_origin: 'ASLI', periode: 'all', kategori: 'seragam', segmen: 'Semua Segmen' }],
    ['?segmen=B2G', { data_origin: 'ASLI', periode: 'all', kategori: 'Semua Kategori', segmen: 'B2G' }],
  ];

  for (const [query, filters] of combos) {
    const [{ data, durationMs }, agg] = await Promise.all([
      getSummary(query),
      transactionRepo.getDashboardAggregates({
        data_origin: filters.data_origin,
        periode: filters.periode,
        kategori: filters.kategori,
        pelanggan_tipe: filters.segmen === 'Semua Segmen' ? undefined : filters.segmen,
        use_daily_trend: false,
      }),
    ]);
    const kpi = data.kpi;

    // Paritas angka inti dengan agregat SQL (pembulatan 2 desimal).
    assert.equal(rounded2(kpi.omzet), rounded2(agg.omzet), `omzet ${query}`);
    assert.equal(rounded2(kpi.total_hpp), rounded2(agg.total_hpp), `hpp ${query}`);
    assert.equal(kpi.jumlah_transaksi, agg.jumlah_transaksi, `jumlah_transaksi ${query}`);
    assert.equal(
      kpi.lunas_count + kpi.dp_count + kpi.belum_bayar_count,
      kpi.jumlah_transaksi,
      `status counts ${query}`,
    );

    // Invarian finansial.
    assert.equal(rounded2(kpi.omzet - kpi.total_hpp), rounded2(kpi.laba_kotor), `laba_kotor ${query}`);
    assert.equal(
      rounded2(kpi.laba_kotor - kpi.biaya_operasional),
      rounded2(kpi.laba_bersih),
      `laba_bersih ${query}`,
    );
    assert.equal(rounded2(kpi.belanja_bahan_baku + kpi.biaya_operasional), rounded2(kpi.total_pengeluaran_kas));

    // Breakdown harus menjumlah ke omzet.
    const methodSum = kpi.payment_method_breakdown.reduce((acc, row) => acc + row.total, 0);
    assert.equal(rounded2(methodSum), rounded2(kpi.omzet), `payment breakdown ${query}`);
    const segmentSum = data.segment_breakdown.reduce((acc, row) => acc + row.omzet, 0);
    assert.equal(rounded2(segmentSum), rounded2(kpi.omzet), `segment breakdown ${query}`);

    assert.ok(Number.isFinite(durationMs) && durationMs >= 0);
  }
});

test('Konteks live AI Advisor identik dengan agregat SQL', async () => {
  const [metrics, trxAgg, expAgg] = await Promise.all([
    aiService.buildLiveContextMetrics('ASLI'),
    transactionRepo.getDashboardAggregates({ data_origin: 'ASLI', use_daily_trend: false }),
    expenseRepo.getExpenseAggregates({
      data_origin: 'ASLI',
      inventory_categories: [
        'bahan_baku', 'kain_mori', 'lilin_malam', 'pewarna', 'alat_canting', 'canting',
      ],
    }),
  ]);
  assert.equal(rounded2(metrics.omzet), rounded2(trxAgg.omzet));
  assert.equal(rounded2(metrics.total_hpp), rounded2(trxAgg.total_hpp));
  assert.equal(rounded2(metrics.kas_masuk_diterima), rounded2(trxAgg.kas_masuk));
  assert.equal(rounded2(metrics.piutang_tertunda), rounded2(trxAgg.piutang));
  assert.equal(metrics.jumlah_transaksi, trxAgg.jumlah_transaksi);
  assert.equal(metrics.transaksi_dp_belum_lunas, trxAgg.dp_count + trxAgg.belum_count);
  assert.equal(rounded2(metrics.biaya_operasional), rounded2(expAgg.biaya_operasional));
  assert.equal(rounded2(metrics.belanja_bahan_baku), rounded2(expAgg.belanja_bahan_baku));
});

test('Tidak ada pemuatan massal 500 transaksi / 300 pengeluaran di service', () => {
  const dashboardSrc = fs.readFileSync(path.join(__dirname, '../src/services/dashboard.service.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(__dirname, '../src/services/ai.service.js'), 'utf8');
  const sliceFn = (src, startMarker, endMarker) => {
    const start = src.indexOf(startMarker);
    if (start === -1) return '';
    const end = src.indexOf(endMarker, start);
    return src.slice(start, end === -1 ? undefined : end);
  };
  const dashFn = sliceFn(dashboardSrc, 'async function getDashboardSummary', 'function cleanNumber');
  const aiFn = sliceFn(aiSrc, 'async function buildLiveContextMetrics', 'function attachLiveMaterialStock');
  for (const [name, body] of [['dashboard', dashFn], ['ai', aiFn]]) {
    assert.ok(body.length > 0, `${name} function tidak ditemukan`);
    assert.doesNotMatch(body, /listTransactions|listExpenses/, `${name} masih memuat baris mentah`);
    assert.match(body, /getDashboardAggregates/, `${name} harus memakai agregasi SQL`);
  }
});
