/**
 * Test integrasi UC-F01 Kelola Pengguna (T-F8B-01):
 * CRUD owner-only, 409 email duplikat, 400 anti self-lockout, 403 kasir,
 * pencabutan sesi seketika (token_version), dan audit_logs tanpa kredensial.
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
let cashierId;
let ownerId;

const createdUserIds = [];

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

function loginSession(res) {
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return {
    cookie: setCookies.map((item) => item.split(';')[0]).join('; '),
    csrf: res.json?.data?.csrf_token,
  };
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

  // Fixture owner & kasir khusus test ini (bcrypt cost 10 agar cepat; bukan data produksi).
  const ownerPassword = `own.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  const cashierPassword = `cas.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  const ownerEmail = `f01.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const cashierEmail = `f01.cashier.${crypto.randomBytes(4).toString('hex')}@example.com`;
  ownerId = crypto.randomUUID();
  cashierId = crypto.randomUUID();
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, TRUE)',
    [ownerId, 'Owner Uji F01', ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, TRUE)',
    [cashierId, 'Kasir Uji F01', cashierEmail, await bcrypt.hash(cashierPassword, 10), 'cashier'],
  );
  createdUserIds.push(ownerId, cashierId);

  const ownerLogin = await login(ownerEmail, ownerPassword);
  ownerCookie = ownerLogin.cookie;
  ownerCsrf = ownerLogin.csrf;
  assert.equal(ownerLogin.status, 201, 'akun owner fixture harus bisa login');

  const cashierLogin = await login(cashierEmail, cashierPassword);
  cashierCookie = cashierLogin.cookie;
  cashierCsrf = cashierLogin.csrf;
  assert.equal(cashierLogin.status, 201, 'akun kasir fixture harus bisa login');
});

test.after(async () => {
  if (createdUserIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE entity_type = $1 AND entity_id = ANY($2::uuid[])', [
      'users',
      createdUserIds,
    ]).catch(() => {});
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
  }
  await query('DELETE FROM audit_logs WHERE entity_type = $1 AND entity_id = $2', ['users', cashierId]).catch(() => {});
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

test('UC-F01: owner dapat melihat daftar pengguna berpaginasi tanpa password_hash', async () => {
  const res = await api('/users?page=1&limit=20', { cookie: ownerCookie, csrf: ownerCsrf });
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'success');
  const { users } = res.json.data;
  const meta = res.json.meta;
  assert.ok(Array.isArray(users));
  assert.ok(meta.pagination.page >= 1);
  for (const user of users) {
    assert.equal(user.password_hash, undefined, 'password_hash tidak boleh bocor di list');
    assert.equal(user.token_version, undefined, 'token_version tidak boleh bocor di list');
  }
});

test('UC-F01: owner menambah akun kasir baru (201, must_change_password true)', async () => {
  const res = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      nama: 'Kasir Uji F01',
      email: `f01.${crypto.randomBytes(4).toString('hex')}@example.com`,
      role: 'cashier',
      password: 'sandirahasia01',
    },
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.json.data.user.role, 'cashier');
  assert.equal(res.json.data.user.is_active, true);
  assert.equal(res.json.data.user.must_change_password, true);
  assert.equal(res.json.data.user.password_hash, undefined);
  createdUserIds.push(res.json.data.user.id);
});

test('UC-F01: email duplikat (beda kapital) ditolak 409 CONFLICT', async () => {
  const email = `f01.dup.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const first = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nama: 'Dup Satu', email, role: 'cashier', password: 'sandirahasia01' },
  });
  assert.equal(first.status, 201);
  createdUserIds.push(first.json.data.user.id);

  const second = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nama: 'Dup Dua', email: email.toUpperCase(), role: 'cashier', password: 'sandirahasia02' },
  });
  assert.equal(second.status, 409);
  assert.equal(second.json.code, 'CONFLICT');
  assert.equal(second.json.message, 'Email ini sudah terdaftar. Gunakan email lain.');
});

test('UC-F01: owner menonaktifkan diri sendiri ditolak 400 VALIDATION_ERROR', async () => {
  const me = await api('/auth/me', { cookie: ownerCookie });
  const ownerMe = me.json.data.user;
  const ownerId = ownerMe.id;
  const res = await api(`/users/${ownerId}/status`, {
    method: 'PATCH',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { is_active: false },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
  assert.equal(res.json.message, 'Anda tidak dapat menonaktifkan akun Anda sendiri.');
});

test('UC-F01: kasir ditolak 403 saat mengakses /users', async () => {
  const res = await api('/users', { cookie: cashierCookie });
  assert.equal(res.status, 403);
  assert.equal(res.json.code, 'FORBIDDEN');
});

test('UC-F01: kasir ditolak 403 saat mencoba tambah akun', async () => {
  const res = await api('/users', {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    body: { nama: 'Ilegal', email: `ilegal.${crypto.randomBytes(3).toString('hex')}@x.local`, role: 'owner', password: 'sandirahasia01' },
  });
  assert.equal(res.status, 403);
});

test('UC-F01: sesi kasir aktif langsung dicabut setelah dinonaktifkan owner (401)', async () => {
  const password = 'sandirahasia01';
  const created = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      nama: 'Kasir Revoke',
      email: `f01.revoke.${crypto.randomBytes(4).toString('hex')}@example.com`,
      role: 'cashier',
      password,
    },
  });
  assert.equal(created.status, 201);
  const targetId = created.json.data.user.id;
  createdUserIds.push(targetId);

  const session = await login(created.json.data.user.email, password);
  assert.equal(session.status, 201);
  const before = await api('/auth/me', { cookie: session.cookie });
  assert.equal(before.status, 200);

  const toggle = await api(`/users/${targetId}/status`, {
    method: 'PATCH',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { is_active: false },
  });
  assert.equal(toggle.status, 200);
  assert.equal(toggle.json.data.user.is_active, false);

  const after = await api('/auth/me', { cookie: session.cookie });
  assert.equal(after.status, 401, 'request berikutnya harus 401 setelah token_version naik');
});

test('UC-F01: reset password mencabut sesi lama + set must_change_password', async () => {
  const password = 'sandirahasia01';
  const created = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      nama: 'Kasir Reset',
      email: `f01.reset.${crypto.randomBytes(4).toString('hex')}@example.com`,
      role: 'cashier',
      password,
    },
  });
  assert.equal(created.status, 201);
  const targetId = created.json.data.user.id;
  createdUserIds.push(targetId);

  const session = await login(created.json.data.user.email, password);
  assert.equal(session.status, 201);

  const reset = await api(`/users/${targetId}/reset-password`, {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { password: 'sandibaru9999' },
  });
  assert.equal(reset.status, 200);
  assert.equal(reset.json.data.user.must_change_password, true);

  const oldSession = await api('/auth/me', { cookie: session.cookie });
  assert.equal(oldSession.status, 401, 'sesi lama harus 401 setelah reset sandi');

  const newLogin = await login(created.json.data.user.email, 'sandibaru9999');
  assert.equal(newLogin.status, 201, 'sandi baru harus bisa dipakai login');
});

test('UC-F01: audit_logs tercatat tanpa password/password_hash', async () => {
  if (createdUserIds.length === 0) return;
  const { rows } = await query(
    `SELECT action, before_json, after_json FROM audit_logs
      WHERE entity_type = 'users' AND entity_id = ANY($1::uuid[])`,
    [createdUserIds],
  );
  assert.ok(rows.length >= 3, `minimal 3 aksi audit tercatat, dapat ${rows.length}`);
  const actions = new Set(rows.map((row) => row.action));
  assert.ok(actions.has('user.create'));
  assert.ok(actions.has('user.status_change'));
  for (const row of rows) {
    const serialized = JSON.stringify([row.before_json, row.after_json]).toLowerCase();
    assert.equal(serialized.includes('password_hash'), false, `audit tidak boleh memuat password_hash: ${serialized}`);
    assert.ok(!/\$2[aby]\$/.test(serialized), `audit tidak boleh memuat hash bcrypt: ${serialized}`);
  }
});

test('UC-F01: filter query is_active=true dan is_active=false menyaring daftar akun dengan akurat', async () => {
  const activeRes = await api('/users?page=1&limit=50&is_active=true', { cookie: ownerCookie, csrf: ownerCsrf });
  assert.equal(activeRes.status, 200);
  assert.ok(activeRes.json.data.users.length > 0);
  assert.ok(
    activeRes.json.data.users.every((u) => u.is_active === true),
    'filter is_active=true tidak boleh mengembalikan akun nonaktif',
  );

  const inactiveRes = await api('/users?page=1&limit=50&is_active=false', { cookie: ownerCookie, csrf: ownerCsrf });
  assert.equal(inactiveRes.status, 200);
  assert.ok(inactiveRes.json.data.users.length > 0, 'harus ada minimal 1 akun nonaktif dari test sebelumnya');
  assert.ok(
    inactiveRes.json.data.users.every((u) => u.is_active === false),
    'filter is_active=false tidak boleh mengembalikan akun aktif',
  );
});

test('UC-F01: owner menghapus akun kasir permanen -> 200, sesi lama 401, audit user.delete tanpa password', async () => {
  const email = `f01.del.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const created = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nama: 'Kasir Untuk Hapus', email, role: 'cashier', password: 'sandihapus999' },
  });
  assert.equal(created.status, 201);
  const targetId = created.json.data.user.id;
  createdUserIds.push(targetId);

  const session = await login(email, 'sandihapus999');
  assert.equal(session.status, 201);

  const delRes = await api(`/users/${targetId}`, {
    method: 'DELETE',
    cookie: ownerCookie,
    csrf: ownerCsrf,
  });
  assert.equal(delRes.status, 200, delRes.text);
  assert.equal(delRes.json.data.deleted_id, targetId);

  const oldSession = await api('/auth/me', { cookie: session.cookie });
  assert.equal(oldSession.status, 401, 'sesi akun yang dihapus harus langsung ditolak 401');

  const checkDb = await query('SELECT id FROM users WHERE id = $1', [targetId]);
  assert.equal(checkDb.rows.length, 0, 'baris user harus benar-benar terhapus dari tabel users');

  const auditRes = await query(
    `SELECT action, before_json, after_json FROM audit_logs
      WHERE entity_type = 'users' AND entity_id = $1 AND action = 'user.delete'`,
    [targetId],
  );
  assert.equal(auditRes.rows.length, 1);
  const serialized = JSON.stringify(auditRes.rows[0]).toLowerCase();
  assert.equal(serialized.includes('password_hash'), false);
  assert.equal(serialized.includes('sandihapus999'), false);
  assert.ok(!/\$2[aby]\$/.test(serialized));
});

test('UC-F01: owner menghapus diri sendiri ditolak 400 VALIDATION_ERROR', async () => {
  const res = await api(`/users/${ownerId}`, {
    method: 'DELETE',
    cookie: ownerCookie,
    csrf: ownerCsrf,
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
  assert.equal(res.json.message, 'Anda tidak dapat menghapus akun Anda sendiri.');
});

test('UC-F01: kasir ditolak 403 saat mencoba menghapus akun', async () => {
  const res = await api(`/users/${ownerId}`, {
    method: 'DELETE',
    cookie: cashierCookie,
    csrf: cashierCsrf,
  });
  assert.equal(res.status, 403);
});

test('UC-F01: hapus pengguna dengan UUID tidak valid (400) dan ID tidak ada (404)', async () => {
  const badRes = await api('/users/bukan-uuid', {
    method: 'DELETE',
    cookie: ownerCookie,
    csrf: ownerCsrf,
  });
  assert.equal(badRes.status, 400);
  assert.equal(badRes.json.code, 'VALIDATION_ERROR');

  const notFoundRes = await api(`/users/${crypto.randomUUID()}`, {
    method: 'DELETE',
    cookie: ownerCookie,
    csrf: ownerCsrf,
  });
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.json.code, 'NOT_FOUND');
});

test('UC-F01: hapus user hanya menghapus akun di users; transaksi historis tetap utuh dan tetap terbaca API', async () => {
  const email = `f01.keep.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const created = await api('/users', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: { nama: 'Kasir Historis', email, role: 'cashier', password: 'sandihistoris99' },
  });
  assert.equal(created.status, 201);
  const targetId = created.json.data.user.id;
  createdUserIds.push(targetId);

  const trxId = crypto.randomUUID();
  const kodeTrx = `TRX-TEST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await query(
    `INSERT INTO transactions
       (id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim, total, total_hpp, laba_kotor, metode_bayar, status_bayar, nominal_dibayar, sisa_tagihan, data_origin, created_by)
     VALUES ($1, $2, NOW(), 'B2C', 'Pelanggan Uji Preservasi', 500000, 280000, 220000, 'transfer', 'lunas', 500000, 0, 'ASLI', $3)`,
    [trxId, kodeTrx, targetId],
  );

  try {
    const delRes = await api(`/users/${targetId}`, {
      method: 'DELETE',
      cookie: ownerCookie,
      csrf: ownerCsrf,
    });
    assert.equal(delRes.status, 200, delRes.text);

    // Hanya akun user yang hilang.
    const userRow = await query('SELECT id FROM users WHERE id = $1', [targetId]);
    assert.equal(userRow.rows.length, 0);

    // Transaksi historis tetap utuh 100%, created_by otomatis SET NULL.
    const trxRow = await query(
      'SELECT id, kode_transaksi, nama_pelanggan_anonim, total, created_by FROM transactions WHERE id = $1',
      [trxId],
    );
    assert.equal(trxRow.rows.length, 1);
    assert.equal(trxRow.rows[0].kode_transaksi, kodeTrx);
    assert.equal(trxRow.rows[0].nama_pelanggan_anonim, 'Pelanggan Uji Preservasi');
    assert.equal(Number(trxRow.rows[0].total), 500000);
    assert.equal(trxRow.rows[0].created_by, null);

    // Endpoint GET /transactions tetap 200 dan menampilkan transaksi tersebut.
    const listRes = await api(`/transactions?q=${encodeURIComponent(kodeTrx)}`, {
      cookie: ownerCookie,
      csrf: ownerCsrf,
    });
    assert.equal(listRes.status, 200);
    assert.ok(
      listRes.json.data.transactions.some((t) => t.id === trxId),
      'transaksi milik user yang dihapus harus tetap tampil di daftar transaksi',
    );
  } finally {
    await query('DELETE FROM transactions WHERE id = $1', [trxId]).catch(() => {});
  }
});
