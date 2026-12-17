/**
 * Test integrasi UC-F06 Audit Trail:
 * - Memastikan PUT dan DELETE transaksi oleh owner menulis actor_id = owner.id (bukan null)
 *   serta tidak meninggalkan subtotal = null pada before_json/after_json.
 * - Memastikan GET /api/v1/audit-logs mengembalikan actor_name, actor_role, entity_code,
 *   resolved_refs.products, dan daftar actors sambil menjaga kontrak eksisting + RBAC owner-only.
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
let ownerId;
let ownerName;
let ownerEmail;
let ownerCookie;
let ownerCsrf;
let cashierCookie;
let fixtureProductId;
let fixtureProductName;
const fixtureUserIds = [];
const fixtureTrxIds = [];

async function api(pathUrl, { method = 'GET', cookie, csrf, body, headers: extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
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
  ownerId = crypto.randomUUID();
  const cashierId = crypto.randomUUID();
  fixtureUserIds.push(ownerId, cashierId);

  ownerName = 'Ibu Sari Pemilik Audit';
  ownerEmail = `f06.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const cashierEmail = `f06.cashier.${crypto.randomBytes(4).toString('hex')}@example.com`;

  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, ownerName, ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [cashierId, 'Kasir Audit F06', cashierEmail, await bcrypt.hash(cashierPassword, 10), 'cashier'],
  );

  fixtureProductId = crypto.randomUUID();
  fixtureProductName = 'Batik Tulis Mega Mendung Uji Audit';
  const productCode = `UJI-F06-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await query(
    `INSERT INTO products (id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin, image_url)
     VALUES ($1,$2,$3,'Kain Batik Tulis',1850000,'pcs',50,'ASLI','/products/sekar-jagad.svg')`,
    [fixtureProductId, productCode, fixtureProductName],
  );

  const ownerLogin = await login(ownerEmail, ownerPassword);
  assert.equal(ownerLogin.status, 201);
  ownerCookie = ownerLogin.cookie;
  ownerCsrf = ownerLogin.csrf;

  const cashierLogin = await login(cashierEmail, cashierPassword);
  assert.equal(cashierLogin.status, 201);
  cashierCookie = cashierLogin.cookie;
});

test.after(async () => {
  if (fixtureTrxIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])', [fixtureTrxIds]).catch(
      () => {},
    );
    await query('DELETE FROM transaction_items WHERE transaction_id = ANY($1::uuid[])', [
      fixtureTrxIds,
    ]).catch(() => {});
    await query('DELETE FROM transactions WHERE id = ANY($1::uuid[])', [fixtureTrxIds]).catch(
      () => {},
    );
  }
  if (fixtureUserIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [fixtureUserIds]).catch(
      () => {},
    );
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [fixtureUserIds]).catch(() => {});
  }
  if (fixtureProductId) {
    await query('DELETE FROM products WHERE id = $1', [fixtureProductId]).catch(() => {});
  }

  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

test('UC-F06 (1): PUT dan DELETE transaksi oleh owner menulis actor_id, subtotal valid, dan GET /audit-logs meresolusi nama aktor serta produk', async () => {
  // 1. Buat transaksi
  const createRes = await api('/transactions', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    body: {
      tanggal: '2026-12-14',
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Pelanggan Uji Audit',
      metode_bayar: 'transfer',
      status_bayar: 'lunas',
      items: [{ product_id: fixtureProductId, qty: 2, harga_satuan: 1850000 }],
    },
  });
  assert.equal(createRes.status, 201, `Create trx gagal: ${createRes.text}`);
  const trx = createRes.json.data.transaction;
  fixtureTrxIds.push(trx.id);

  // 2. PUT update transaksi (ubah qty 2 -> 3)
  const updateRes = await api(`/transactions/${trx.id}`, {
    method: 'PUT',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      pelanggan_tipe: 'B2B',
      nama_pelanggan_anonim: 'Pelanggan Uji Audit Diubah',
      metode_bayar: 'transfer',
      status_bayar: 'lunas',
      items: [{ product_id: fixtureProductId, qty: 3, harga_satuan: 1850000 }],
    },
  });
  assert.equal(updateRes.status, 200, `Update trx gagal: ${updateRes.text}`);

  // 3. DELETE transaksi
  const deleteRes = await api(`/transactions/${trx.id}`, {
    method: 'DELETE',
    cookie: ownerCookie,
    csrf: ownerCsrf,
  });
  assert.equal(deleteRes.status, 200, `Delete trx gagal: ${deleteRes.text}`);

  // 4. Cek langsung di tabel audit_logs bahwa actor_id bukan null & subtotal tidak null
  const dbLogs = await query(
    `SELECT actor_id, action, before_json, after_json
       FROM audit_logs
      WHERE entity_type = 'transaction' AND entity_id = $1
      ORDER BY created_at ASC`,
    [trx.id],
  );
  assert.equal(dbLogs.rows.length, 3, 'Harus ada 3 baris audit: create, update, delete');
  for (const row of dbLogs.rows) {
    assert.equal(row.actor_id, ownerId, `actor_id untuk ${row.action} harus ownerId (bukan null)`);
  }

  const updateDbRow = dbLogs.rows.find((r) => r.action === 'transaction.update');
  assert.ok(updateDbRow, 'Harus ada log transaction.update');
  const beforeUpdate =
    typeof updateDbRow.before_json === 'string'
      ? JSON.parse(updateDbRow.before_json)
      : updateDbRow.before_json;
  const afterUpdate =
    typeof updateDbRow.after_json === 'string'
      ? JSON.parse(updateDbRow.after_json)
      : updateDbRow.after_json;
  assert.equal(beforeUpdate.items[0].subtotal, 3700000, 'before_json subtotal tidak boleh null');
  assert.equal(afterUpdate.items[0].subtotal, 5550000, 'after_json subtotal tidak boleh null');

  // 5. Cek GET /api/v1/audit-logs mengembalikan actor_name, actor_role, entity_code, resolved_refs.products
  const listRes = await api(`/audit-logs?entity_type=transaction&actor_id=${ownerId}&page=1&limit=10`, {
    cookie: ownerCookie,
  });
  assert.equal(listRes.status, 200, listRes.text);
  assert.ok(listRes.json.meta?.pagination, 'meta.pagination wajib tetap ada');
  assert.equal(
    listRes.json.data.resolved_refs?.products?.[fixtureProductId],
    fixtureProductName,
    'resolved_refs.products top-level harus memuat nama produk',
  );
  assert.ok(
    Array.isArray(listRes.json.data.actors) &&
      listRes.json.data.actors.some((a) => a.id === ownerId && a.nama === ownerName),
    'daftar actors harus memuat owner fixture',
  );

  const logs = listRes.json.data.audit_logs;
  const delEntry = logs.find((l) => l.entity_id === trx.id && l.action === 'transaction.delete');
  const updEntry = logs.find((l) => l.entity_id === trx.id && l.action === 'transaction.update');
  assert.ok(delEntry, 'Log transaction.delete harus tampil di GET /audit-logs');
  assert.ok(updEntry, 'Log transaction.update harus tampil di GET /audit-logs');

  for (const entry of [delEntry, updEntry]) {
    assert.equal(entry.actor_id, ownerId);
    assert.equal(entry.actor_name, ownerName);
    assert.equal(entry.actor_email, ownerEmail);
    assert.equal(entry.actor_role, 'owner');
    assert.equal(entry.entity_code, trx.kode_transaksi);
    assert.equal(entry.resolved_refs?.products?.[fixtureProductId], fixtureProductName);
  }

  // 6. Filter action singkat ('delete') harus cocok dengan 'transaction.delete'
  const delFilterRes = await api(`/audit-logs?action=delete&actor_id=${ownerId}&page=1&limit=10`, {
    cookie: ownerCookie,
  });
  assert.equal(delFilterRes.status, 200);
  assert.ok(
    delFilterRes.json.data.audit_logs.some((l) => l.entity_id === trx.id && l.action === 'transaction.delete'),
    'Filter action=delete harus mengembalikan transaction.delete',
  );
});

test('UC-F06 (2): kasir tetap ditolak 403 saat mengakses GET /audit-logs', async () => {
  const res = await api('/audit-logs?page=1&limit=5', { cookie: cashierCookie });
  assert.equal(res.status, 403);
});
