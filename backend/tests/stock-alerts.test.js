/**
 * Test integrasi UC-F05 Notifikasi Stok Menipis (T-F8B-05):
 * GET /materials/alerts membaca view v_material_stock_alerts, owner-only (kasir 403, anonim 401),
 * status akurat (Habis untuk 0, Stok Menipis untuk 0 < stok ≤ min), dan mutakhir setelah pembelian.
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
let cashierCookie;
let cashierCsrf;
let fixtureIds = { owner: null, cashier: null, habis: null, menipis: null, aman: null, expenseIds: [] };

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

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });

  const ownerPassword = `own.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  const cashierPassword = `cas.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  fixtureIds.owner = crypto.randomUUID();
  fixtureIds.cashier = crypto.randomUUID();
  const ownerEmail = `f05.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const cashierEmail = `f05.cashier.${crypto.randomBytes(4).toString('hex')}@example.com`;
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [fixtureIds.owner, 'Owner Uji F05', ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [fixtureIds.cashier, 'Kasir Uji F05', cashierEmail, await bcrypt.hash(cashierPassword, 10), 'cashier'],
  );

  // Tiga bahan: habis (0), menipis (0 < stok ≤ min), dan aman (stok > min).
  fixtureIds.habis = crypto.randomUUID();
  fixtureIds.menipis = crypto.randomUUID();
  fixtureIds.aman = crypto.randomUUID();
  for (const [id, stok, min] of [
    [fixtureIds.habis, 0, 10],
    [fixtureIds.menipis, 5, 10],
    [fixtureIds.aman, 50, 10],
  ]) {
    await query(
      `INSERT INTO materials (id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin)
       VALUES ($1,$2,$3,'kain_mori','meter',$4,$5,50000,'ASLI')`,
      [id, `UJI-F05-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, `Bahan Uji F05 ${stok}`, stok, min],
    );
  }

  const ownerLogin = await login(ownerEmail, ownerPassword);
  ownerCookie = ownerLogin.cookie;
  ownerCsrf = ownerLogin.csrf;
  assert.equal(ownerLogin.status, 201);

  const cashierLogin = await login(cashierEmail, cashierPassword);
  cashierCookie = cashierLogin.cookie;
  cashierCsrf = cashierLogin.csrf;
  assert.equal(cashierLogin.status, 201);
});

test.after(async () => {
  const materialIds = [fixtureIds.habis, fixtureIds.menipis, fixtureIds.aman].filter(Boolean);
  if (fixtureIds.expenseIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [fixtureIds.expenseIds]).catch(() => {});
    await query('DELETE FROM expenses WHERE id = ANY($1::uuid[])', [fixtureIds.expenseIds]).catch(() => {});
  }
  if (materialIds.length > 0) {
    await query('DELETE FROM material_prices WHERE material_id = ANY($1::uuid[])', [materialIds]).catch(() => {});
    await query('DELETE FROM materials WHERE id = ANY($1::uuid[])', [materialIds]).catch(() => {});
  }
  await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [fixtureIds.owner, fixtureIds.cashier].filter(Boolean)).catch(() => {});
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

test('UC-F05: owner melihat alert habis + menipis dengan status akurat, bahan aman tidak muncul', async () => {
  const res = await api('/materials/alerts', { cookie: ownerCookie });
  assert.equal(res.status, 200);
  assert.equal(res.json.code, 'OK');
  const { total_alerts, critical_count, low_count, items } = res.json.data;
  assert.equal(typeof total_alerts, 'number');
  assert.equal(typeof critical_count, 'number');
  assert.equal(typeof low_count, 'number');
  assert.equal(total_alerts, critical_count + low_count);

  const byId = new Map(items.map((item) => [item.material_id, item]));
  const habis = byId.get(fixtureIds.habis);
  const menipis = byId.get(fixtureIds.menipis);
  assert.ok(habis, 'bahan stok 0 wajib muncul di alert');
  assert.equal(habis.status_stok, 'Habis');
  assert.equal(habis.stok_saat_ini, 0);
  assert.ok(menipis, 'bahan 0 < stok ≤ min wajib muncul');
  assert.equal(menipis.status_stok, 'Stok Menipis');
  assert.equal(menipis.stok_saat_ini, 5);
  assert.equal(menipis.stok_minimum, 10);
  assert.ok(!byId.has(fixtureIds.aman), 'bahan stok > min tidak boleh muncul');
  assert.ok(critical_count >= 1, 'critical_count menghitung bahan habis');
  assert.equal(items[0].status_stok, 'Habis', 'urutan: habis paling atas');
  for (const item of items) {
    assert.ok(item.material_id && item.kode_bahan && item.nama && item.satuan);
    assert.equal(typeof item.stok_saat_ini, 'number');
    assert.equal(typeof item.stok_minimum, 'number');
  }
});

test('UC-F05: setelah pembelian hingga stok > min, bahan hilang dari alert', async () => {
  const add = await api(`/materials/${fixtureIds.menipis}/prices`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { harga_per_satuan: 50000, qty_beli: 10, sumber: 'manual', data_origin: 'ASLI' },
  });
  assert.equal(add.status, 201, add.text);

  const res = await api('/materials/alerts', { cookie: ownerCookie });
  assert.equal(res.status, 200);
  const ids = res.json.data.items.map((item) => item.material_id);
  assert.ok(!ids.includes(fixtureIds.menipis), 'bahan yang sudah diisi tidak boleh muncul lagi');
  assert.ok(ids.includes(fixtureIds.habis), 'bahan habis tetap muncul');
});

test('UC-F05: setelah mencatat pengeluaran pembelian (POST /expenses) hingga stok > min, bahan hilang dari alert', async () => {
  const created = await api('/expenses', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      toko: 'Toko Uji Restok F05',
      kategori: 'bahan_baku',
      total: 600000,
      sumber: 'manual',
      data_origin: 'ASLI',
      items: [
        {
          material_id: fixtureIds.habis,
          nama_bahan: 'Bahan Uji F05 0',
          qty: 12,
          satuan: 'meter',
          harga_satuan: 50000,
        },
      ],
    },
  });
  assert.equal(created.status, 201, created.text);
  if (created.json?.data?.expense?.id) {
    fixtureIds.expenseIds.push(created.json.data.expense.id);
  }

  const res = await api('/materials/alerts', { cookie: ownerCookie });
  assert.equal(res.status, 200);
  const ids = res.json.data.items.map((item) => item.material_id);
  assert.ok(!ids.includes(fixtureIds.habis), 'bahan habis yang direstok via pengeluaran wajib hilang dari alert');
});

test('UC-F05: kasir ditolak 403 dan anonim ditolak 401 pada /materials/alerts', async () => {
  const cashierRes = await api('/materials/alerts', { cookie: cashierCookie });
  assert.equal(cashierRes.status, 403);
  assert.equal(cashierRes.json.code, 'FORBIDDEN');

  const anonRes = await api('/materials/alerts');
  assert.equal(anonRes.status, 401);
  assert.equal(anonRes.json.code, 'UNAUTHORIZED');
});
