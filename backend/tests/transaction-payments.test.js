/**
 * Test integrasi UC-F04 Cicilan Piutang (T-F8B-04): pembayaran bertahap atomik,
 * status belum_bayar→dp→lunas, piutang dashboard akurat, idempoten, audit, validasi 400/409.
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
const { getDashboardAggregates } = require('../src/repositories/transaction.repo');

let server;
let baseUrl;
let ownerCookie;
let ownerCsrf;
let cashierCookie;
let cashierCsrf;
let fixtureProductId;
const fixtureTrxIds = [];
const fixtureUserIds = [];

async function api(pathUrl, { method = 'GET', cookie, csrf, body, headers: extra } = {}) {
  const headers = { ...(extra || {}) };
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
  return { status: res.status, json, text, headers: res.headers };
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
  const ownerId = crypto.randomUUID();
  const cashierId = crypto.randomUUID();
  fixtureUserIds.push(ownerId, cashierId);
  const ownerEmail = `f04.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const cashierEmail = `f04.cashier.${crypto.randomBytes(4).toString('hex')}@example.com`;
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, 'Owner Uji F04', ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [cashierId, 'Kasir Uji F04', cashierEmail, await bcrypt.hash(cashierPassword, 10), 'cashier'],
  );

  fixtureProductId = crypto.randomUUID();
  await query(
    `INSERT INTO products (id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin, image_url)
     VALUES ($1,$2,'Kain Uji Cicilan F04','Kain Batik Tulis',100000,'pcs',100,'ASLI','/products/sekar-jagad.svg')`,
    [fixtureProductId, `UJI-F04-${crypto.randomBytes(4).toString('hex').toUpperCase()}`],
  );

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
  if (fixtureTrxIds.length > 0) {
    await query('DELETE FROM transaction_payments WHERE transaction_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
    await query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
    await query('DELETE FROM transaction_items WHERE transaction_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
    await query('DELETE FROM transactions WHERE id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
  }
  if (fixtureProductId) await query('DELETE FROM products WHERE id = $1', [fixtureProductId]).catch(() => {});
  if (fixtureUserIds.length > 0) await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [fixtureUserIds]).catch(() => {});
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

/** Transaksi belum bayar (piutang penuh) via API owner. */
async function createUnpaidTrx(qty, hargaSatuan, jatuhTempo = '2027-01-31') {
  const res = await api('/transactions', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      pelanggan_tipe: 'B2G',
      nama_pelanggan_anonim: 'Pelanggan Cicilan F04',
      metode_bayar: 'transfer',
      status_bayar: 'belum_bayar',
      tanggal_jatuh_tempo: jatuhTempo,
      data_origin: 'ASLI',
      items: [{ product_id: fixtureProductId, qty, harga_satuan: hargaSatuan }],
    },
  });
  assert.equal(res.status, 201, res.text);
  fixtureTrxIds.push(res.json.data.transaction.id);
  return res.json.data.transaction;
}

test('UC-F04: cicilan sebagian (belum_bayar→dp) lalu pelunasan (dp→lunas), piutang dashboard akurat, audit tercatat', async () => {
  const trx = await createUnpaidTrx(2, 500000);
  assert.equal(trx.sisa_tagihan, 1000000);
  assert.equal(trx.status_bayar, 'belum_bayar');

  const aggBefore = await getDashboardAggregates({ data_origin: 'ASLI' });

  // Cicilan 1 (kasir): 400.000 → status dp.
  const pay1 = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    body: { nominal: 400000, metode_bayar: 'transfer', catatan: 'Cicilan pertama' },
  });
  assert.equal(pay1.status, 201, pay1.text);
  assert.equal(pay1.json.data.payment.nominal, 400000);
  assert.equal(pay1.json.data.transaction.status_bayar, 'dp');
  assert.equal(pay1.json.data.transaction.nominal_dibayar, 400000);
  assert.equal(pay1.json.data.transaction.sisa_tagihan, 600000);

  // Cicilan 2 (owner): 600.000 → lunas.
  const pay2 = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nominal: 600000, metode_bayar: 'tunai', catatan: 'Pelunasan' },
  });
  assert.equal(pay2.status, 201, pay2.text);
  assert.equal(pay2.json.data.transaction.status_bayar, 'lunas');
  assert.equal(pay2.json.data.transaction.nominal_dibayar, 1000000);
  assert.equal(pay2.json.data.transaction.sisa_tagihan, 0);

  // Riwayat kronologis + ikut di detail transaksi.
  const list = await api(`/transactions/${trx.id}/payments`, { cookie: cashierCookie });
  assert.equal(list.status, 200);
  assert.equal(list.json.data.payments.length, 2);
  assert.deepEqual(list.json.data.payments.map((p) => p.nominal), [400000, 600000]);
  const detail = await api(`/transactions/${trx.id}`, { cookie: ownerCookie });
  assert.equal(detail.json.data.transaction.payments.length, 2);

  // Dashboard: piutang berkurang tepat sebesar pembayaran di periode ini.
  const aggAfter = await getDashboardAggregates({ data_origin: 'ASLI' });
  assert.equal(aggAfter.piutang, aggBefore.piutang - 1000000);
  assert.equal(aggAfter.kas_masuk, aggBefore.kas_masuk + 1000000);

  // Audit: dua baris transaction.payment_add dengan before/after status & nominal.
  const { rows } = await query(
    `SELECT before_json, after_json FROM audit_logs
      WHERE entity_id = $1 AND action = 'transaction.payment_add'
      ORDER BY created_at ASC`,
    [trx.id],
  );
  assert.equal(rows.length, 2);
  const after1 = typeof rows[0].after_json === 'string' ? JSON.parse(rows[0].after_json) : rows[0].after_json;
  const after2 = typeof rows[1].after_json === 'string' ? JSON.parse(rows[1].after_json) : rows[1].after_json;
  assert.equal(after1.status_bayar, 'dp');
  assert.equal(after1.sisa_tagihan, 600000);
  assert.equal(after2.status_bayar, 'lunas');
  assert.equal(after2.sisa_tagihan, 0);
});

test('UC-F04: nominal > sisa tagihan ditolak 400 VALIDATION_ERROR (field nominal)', async () => {
  const trx = await createUnpaidTrx(1, 200000);
  const res = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nominal: 250000, metode_bayar: 'transfer' },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
  assert.equal(res.json.errors[0].field, 'nominal');
});

test('UC-F04: nominal 0 atau negatif ditolak 400 (validasi skema)', async () => {
  const trx = await createUnpaidTrx(1, 150000);
  for (const nominal of [0, -1000]) {
    const res = await api(`/transactions/${trx.id}/payments`, {
      method: 'POST',
      cookie: ownerCookie,
      csrf: ownerCsrf,
      body: { nominal, metode_bayar: 'transfer' },
    });
    assert.equal(res.status, 400, `nominal ${nominal} harus 400`);
    assert.equal(res.json.code, 'VALIDATION_ERROR');
  }
});

test('UC-F04: pembayaran pada transaksi lunas ditolak 409 CONFLICT', async () => {
  const trx = await createUnpaidTrx(1, 100000);
  const pay = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nominal: 100000, metode_bayar: 'transfer' },
  });
  assert.equal(pay.status, 201, pay.text);

  const again = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nominal: 50000, metode_bayar: 'transfer' },
  });
  assert.equal(again.status, 409);
  assert.equal(again.json.code, 'CONFLICT');
  assert.equal(again.json.message, 'Transaksi ini sudah lunas. Tidak perlu pembayaran tambahan.');
});

test('UC-F04: replay Idempotency-Key tidak menduplikasi pembayaran', async () => {
  const trx = await createUnpaidTrx(1, 300000);
  const key = crypto.randomUUID();
  const body = { nominal: 100000, metode_bayar: 'transfer', catatan: 'Cicilan idempoten' };

  const first = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    body,
    headers: { 'Idempotency-Key': key },
  });
  assert.equal(first.status, 201, first.text);

  const second = await api(`/transactions/${trx.id}/payments`, {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    body,
    headers: { 'Idempotency-Key': key },
  });
  assert.equal(second.status, 201);
  assert.equal(second.headers.get('idempotency-replayed'), 'true');

  const { rows } = await query(
    'SELECT COUNT(*)::int AS count, COALESCE(SUM(nominal), 0) AS total FROM transaction_payments WHERE transaction_id = $1',
    [trx.id],
  );
  assert.equal(rows[0].count, 1, 'replay tidak boleh menduplikasi baris pembayaran');
  assert.equal(Number(rows[0].total), 100000);

  const detail = await api(`/transactions/${trx.id}`, { cookie: ownerCookie });
  assert.equal(detail.json.data.transaction.nominal_dibayar, 100000);
});
