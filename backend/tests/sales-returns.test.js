/**
 * Test integrasi UC-F03 Retur Penjualan Parsial (T-F8B-03):
 * retur parsial memulihkan stok atomik, transaksi asli utuh, omzet/laba dashboard neto retur,
 * audit_logs transaction.return, validasi 400 (qty > sisa) & 409 (retur penuh), RBAC kasir 403.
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
let ownerId;
let fixtureProductId;
let fixtureProductCode;
const fixtureTrxIds = [];
const fixtureUserIds = [];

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

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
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
  ownerId = crypto.randomUUID();
  const cashierId = crypto.randomUUID();
  fixtureUserIds.push(ownerId, cashierId);
  const ownerEmail = `f03.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const cashierEmail = `f03.cashier.${crypto.randomBytes(4).toString('hex')}@example.com`;
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, 'Owner Uji F03', ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [cashierId, 'Kasir Uji F03', cashierEmail, await bcrypt.hash(cashierPassword, 10), 'cashier'],
  );

  fixtureProductId = crypto.randomUUID();
  fixtureProductCode = `UJI-F03-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await query(
    `INSERT INTO products (id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin, image_url)
     VALUES ($1,$2,$3,'Kain Batik Tulis',100000,'pcs',50,'ASLI','/products/sekar-jagad.svg')`,
    [fixtureProductId, fixtureProductCode, 'Kain Uji Retur F03'],
  );

  const ownerLogin = await login(ownerEmail, ownerPassword);
  ownerCookie = ownerLogin.cookie;
  ownerCsrf = ownerLogin.csrf;
  assert.equal(ownerLogin.status, 201, 'owner fixture harus bisa login');

  const cashierLogin = await login(cashierEmail, cashierPassword);
  cashierCookie = cashierLogin.cookie;
  cashierCsrf = cashierLogin.csrf;
  assert.equal(cashierLogin.status, 201, 'kasir fixture harus bisa login');
});

test.after(async () => {
  if (fixtureTrxIds.length > 0) {
    await query(
      `DELETE FROM sales_return_items WHERE return_id IN (SELECT id FROM sales_returns WHERE transaction_id = ANY($1::uuid[]))`,
      [fixtureTrxIds],
    ).catch(() => {});
    await query('DELETE FROM sales_returns WHERE transaction_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
    await query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
    await query('DELETE FROM transaction_items WHERE transaction_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
    await query('DELETE FROM transactions WHERE id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
  }
  if (fixtureProductId) await query('DELETE FROM products WHERE id = $1', [fixtureProductId]).catch(() => {});
  if (fixtureUserIds.length > 0) {
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [fixtureUserIds]).catch(() => {});
  }
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

async function createTrx(qty, hargaSatuan) {
  const res = await api('/transactions', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Pelanggan Uji F03',
      metode_bayar: 'transfer',
      status_bayar: 'lunas',
      data_origin: 'ASLI',
      items: [{ product_id: fixtureProductId, qty, harga_satuan: hargaSatuan }],
    },
  });
  assert.equal(res.status, 201, res.text);
  const trx = res.json.data.transaction;
  fixtureTrxIds.push(trx.id);
  return trx;
}

async function productStock() {
  const { rows } = await query('SELECT stok_tersedia FROM products WHERE id = $1', [fixtureProductId]);
  return Number(rows[0].stok_tersedia);
}

test('UC-F03: retur parsial sukses memulihkan stok, transaksi utuh, dashboard neto, audit tercatat', async () => {
  const stockBefore = await productStock();
  const trx = await createTrx(4, 100000);
  const stockAfterSale = await productStock();
  assert.equal(stockAfterSale, stockBefore - 4);

  const aggBefore = await getDashboardAggregates({ data_origin: 'ASLI' });

  const res = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      alasan: 'Kain cacat jahitan',
      items: [{ transaction_item_id: trx.items[0].id, qty_retur: 2 }],
    },
  });
  assert.equal(res.status, 201, res.text);
  assert.match(res.json.data.kode_retur, /^RET-\d{4}-/);
  assert.equal(res.json.data.transaction_id, trx.id);

  // Stok bertambah persis qty_retur.
  assert.equal(await productStock(), stockAfterSale + 2);

  // Transaksi asli tetap utuh (total & item tidak berubah; hanya penanda retur).
  const detail = await api(`/transactions/${trx.id}`, { cookie: ownerCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.data.transaction.total, 400000);
  assert.equal(detail.json.data.transaction.items[0].qty, 4);
  assert.equal(detail.json.data.transaction.has_return, true);
  assert.equal(detail.json.data.transaction.total_retur, 200000);
  assert.equal(detail.json.data.transaction.returns.length, 1);

  // Riwayat retur.
  const returns = await api(`/transactions/${trx.id}/returns`, { cookie: ownerCookie });
  assert.equal(returns.status, 200);
  assert.equal(returns.json.data.returns.length, 1);
  assert.equal(returns.json.data.returns[0].items[0].qty_retur, 2);

  // Dashboard neto retur berkurang tepat sebesar retur.
  const aggAfter = await getDashboardAggregates({ data_origin: 'ASLI' });
  assert.equal(round2(aggAfter.omzet_net), round2(aggBefore.omzet_net - 200000));
  assert.equal(
    round2(aggAfter.total_hpp_net),
    round2(aggBefore.total_hpp_net - 2 * trx.items[0].hpp_snapshot),
  );
  assert.equal(round2(aggAfter.total_retur), round2(aggBefore.total_retur + 200000));

  // Audit tercatat.
  const { rows: auditRows } = await query(
    `SELECT action, after_json FROM audit_logs WHERE entity_id = $1 AND action = 'transaction.return'`,
    [trx.id],
  );
  assert.equal(auditRows.length, 1);
  const after =
    typeof auditRows[0].after_json === 'string' ? JSON.parse(auditRows[0].after_json) : auditRows[0].after_json;
  assert.equal(after.total_retur, 200000);
  assert.equal(after.kode_retur, res.json.data.kode_retur);
});

// DEF-01 (TC-033): transaksi bereturt tidak boleh dihapus -> 409 CONFLICT, stok & data utuh.
test('DEF-01: hapus transaksi bereturt ditolak 409 CONFLICT tanpa mengubah stok/audit', async () => {
  const stockBefore = await productStock();
  const trx = await createTrx(3, 150000);
  const stockAfterSale = await productStock();
  assert.equal(stockAfterSale, stockBefore - 3);

  const retur = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      alasan: 'Motif tidak sesuai pesanan dinas',
      items: [{ transaction_item_id: trx.items[0].id, qty_retur: 1 }],
    },
  });
  assert.equal(retur.status, 201, retur.text);
  const stockAfterReturn = await productStock();
  assert.equal(stockAfterReturn, stockAfterSale + 1);

  const auditBefore = await query(
    `SELECT COUNT(*)::int AS total FROM audit_logs WHERE entity_id = $1 AND action = 'transaction.delete'`,
    [trx.id],
  );

  const del = await api(`/transactions/${trx.id}`, {
    method: 'DELETE',
    cookie: ownerCookie,
    csrf: ownerCsrf,
  });
  assert.equal(del.status, 409, del.text);
  assert.equal(del.json.code, 'CONFLICT');
  assert.match(del.json.message, /retur/i);
  // Pesan tidak boleh membocorkan detail internal (nama tabel/constraint/SQL).
  assert.doesNotMatch(del.json.message, /sales_return|foreign key|constraint|DELETE FROM|23503|23001/i);

  // Transaksi & item tetap ada; stok tidak berubah dua kali.
  const detail = await api(`/transactions/${trx.id}`, { cookie: ownerCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.data.transaction.items[0].qty, 3);
  assert.equal(await productStock(), stockAfterReturn);

  const auditAfter = await query(
    `SELECT COUNT(*)::int AS total FROM audit_logs WHERE entity_id = $1 AND action = 'transaction.delete'`,
    [trx.id],
  );
  assert.equal(auditAfter.rows[0].total, auditBefore.rows[0].total);
});


test('UC-F03: qty retur melebihi sisa ditolak 400 VALIDATION_ERROR', async () => {
  const trx = await createTrx(3, 120000);
  const stockBefore = await productStock();
  const res = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { alasan: 'Salah ukuran', items: [{ transaction_item_id: trx.items[0].id, qty_retur: 5 }] },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
  assert.equal(res.json.message, 'Jumlah retur tidak boleh melebihi jumlah yang dibeli.');
  // Stok tidak berubah oleh request yang ditolak.
  assert.equal(await productStock(), stockBefore);
});

test('UC-F03: retur kedua setelah penuh ditolak 409 CONFLICT', async () => {
  const trx = await createTrx(2, 150000);
  const first = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { alasan: 'Retur penuh sekali jalan', items: [{ transaction_item_id: trx.items[0].id, qty_retur: 2 }] },
  });
  assert.equal(first.status, 201, first.text);

  const second = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { alasan: 'Coba retur lagi', items: [{ transaction_item_id: trx.items[0].id, qty_retur: 1 }] },
  });
  assert.equal(second.status, 409);
  assert.equal(second.json.code, 'CONFLICT');
  assert.equal(second.json.message, 'Transaksi ini sudah diretur penuh.');
});

test('UC-F03: kasir ditolak 403 saat mencoba retur, tetapi boleh melihat riwayat retur', async () => {
  const trx = await createTrx(2, 100000);
  const create = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    body: { alasan: 'Kasir coba retur', items: [{ transaction_item_id: trx.items[0].id, qty_retur: 1 }] },
  });
  assert.equal(create.status, 403);
  assert.equal(create.json.code, 'FORBIDDEN');

  const list = await api(`/transactions/${trx.id}/returns`, { cookie: cashierCookie });
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.data.returns, []);
});

test('UC-F03: alasan wajib diisi (validasi Joi 400)', async () => {
  const trx = await createTrx(1, 100000);
  const res = await api(`/transactions/${trx.id}/returns`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { items: [{ transaction_item_id: trx.items[0].id, qty_retur: 1 }] },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
});
