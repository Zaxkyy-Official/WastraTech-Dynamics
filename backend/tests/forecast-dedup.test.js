/**
 * Test integrasi UC-D03 Rekomendasi beli stok (forecast ridge-seasonal-v1):
 * POST /forecasts/run berulang tidak boleh menumpuk baris, GET /forecasts wajib dedup,
 * target omzet tidak berstatus stok, dan target bahan dengan saran beli > 0 bukan "Aman".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { closePools, query } = require('../src/config/db');
const { closeRedis } = require('../src/config/redis');
const { resetLoginRateLimit } = require('../src/middleware/rateLimit');

let server;
let baseUrl;
let ownerCookie;
let ownerCsrf;
let ownerId;
let moriId;
let malamId;

const SCOPE_PERIODE = '14 Hari Mendatang';
const SCOPE_ORIGIN = 'SINTETIS';

async function api(pathUrl, { method = 'GET', cookie, csrf, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let payload;
  if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: res.status, json, text };
}

async function login(email, password) {
  resetLoginRateLimit();
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const json = await res.json().catch(() => null);
  return {
    status: res.status,
    cookie: setCookies.map((item) => item.split(';')[0]).join('; '),
    csrf: json?.data?.csrf_token,
  };
}

async function countScopeRows() {
  const { rows } = await query(
    `SELECT target, COUNT(*)::int AS n FROM forecasts
     WHERE periode = $1 AND data_origin = $2 GROUP BY target`,
    [SCOPE_PERIODE, SCOPE_ORIGIN],
  );
  return rows;
}


test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });

  const password = `fcs.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  ownerId = crypto.randomUUID();
  const email = `f03.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, 'Owner Uji Forecast', email, await bcrypt.hash(password, 10), 'owner'],
  );

  // Stok mori sengaja di bawah prediksi + safety stock agar saran beli > 0 (kasus badge restock).
  moriId = crypto.randomUUID();
  malamId = crypto.randomUUID();
  await query(
    `INSERT INTO materials (id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin)
     VALUES ($1,$2,'Kain Mori Primissima Uji','kain_mori','meter',62,40,50000,'ASLI')`,
    [moriId, `UJI-F03-MORI-${crypto.randomBytes(3).toString('hex').toUpperCase()}`],
  );
  await query(
    `INSERT INTO materials (id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin)
     VALUES ($1,$2,'Lilin Malam Klowong Uji','lilin_malam','kg',38.5,10,65000,'ASLI')`,
    [malamId, `UJI-F03-MALAM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`],
  );

  const ownerLogin = await login(email, password);
  assert.equal(ownerLogin.status, 201);
  ownerCookie = ownerLogin.cookie;
  ownerCsrf = ownerLogin.csrf;
});

test.after(async () => {
  await query('DELETE FROM forecasts WHERE periode = $1 AND data_origin = $2', [SCOPE_PERIODE, SCOPE_ORIGIN]).catch(() => {});
  await query('DELETE FROM materials WHERE id = ANY($1::uuid[])', [[moriId, malamId]]).catch(() => {});
  await query('DELETE FROM users WHERE id = $1', [ownerId]).catch(() => {});
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});


test('UC-D03: 3x hitung ulang tidak menduplikasi kartu dan status/format target benar', async () => {
  for (let i = 0; i < 3; i += 1) {
    const run = await api('/forecasts/run', {
      method: 'POST',
      cookie: ownerCookie,
      csrf: ownerCsrf,
      body: { periode: SCOPE_PERIODE, data_origin: SCOPE_ORIGIN, lead_time_hari: 3 },
    });
    assert.equal(run.status, 201, `run #${i + 1} harus 201`);
    assert.equal(run.json.code, 'OK');
    const targets = (run.json.data.forecasts || []).map((item) => item.target);
    assert.equal(new Set(targets).size, targets.length, `run #${i + 1} mengembalikan target duplikat`);
  }

  // Bukti level DB: satu baris per target pada scope yang sama.
  const scopeRows = await countScopeRows();
  assert.equal(scopeRows.length, 3);
  for (const row of scopeRows) assert.equal(row.n, 1, `target ${row.target} punya ${row.n} baris`);

  const res = await api('/forecasts', { cookie: ownerCookie });
  assert.equal(res.status, 200);
  const items = res.json.data.forecasts;
  assert.equal(items.length, 3, 'GET /forecasts wajib mengembalikan 3 kartu unik');
  assert.equal(new Set(items.map((item) => item.target)).size, 3);

  const byTarget = new Map(items.map((item) => [item.target, item]));

  const sales = byTarget.get('penjualan_mingguan');
  assert.ok(sales, 'kartu penjualan mingguan harus ada');
  assert.equal(sales.target_type, 'sales');
  assert.equal(sales.unit, 'Rp');
  assert.equal(sales.status, 'estimasi_penjualan');
  assert.notEqual(sales.status, 'Stok Menipis');
  assert.equal(sales.stok_saat_ini, 0);
  assert.equal(sales.rekomendasi_order, 0);

  const mori = byTarget.get('kain_mori_meter');
  assert.ok(mori, 'kartu kain mori harus ada');
  assert.equal(mori.target_type, 'material');
  assert.equal(mori.unit, 'meter');
  assert.ok(mori.rekomendasi_order > 0, 'saran beli mori harus > 0 pada fixture ini');
  assert.notEqual(mori.status, 'Aman', 'saran beli > 0 tidak boleh berstatus Aman');
  assert.equal(mori.status, 'Perlu Restock');

  const malam = byTarget.get('lilin_malam_kg');
  assert.ok(malam, 'kartu lilin malam harus ada');
  assert.equal(malam.rekomendasi_order, 0);
  assert.equal(malam.status, 'Aman');
});
