/**
 * Test integrasi UC-F02 Ganti Kata Sandi (T-F8B-02):
 * Verifikasi sandi lama (401), min 10 karakter (400), konfirmasi & anti-sama (400),
 * CSRF (403), rate limit (429), pencabutan seluruh sesi lama (token_version),
 * hapus must_change_password, dan audit_logs tanpa membocorkan kredensial.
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
const createdUserIds = [];

async function api(pathUrl, { method = 'GET', cookie, csrf, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { method, headers, body: payload });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, setCookies };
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
    json,
    cookie: setCookies.map((item) => item.split(';')[0]).join('; '),
    csrf: json?.data?.csrf_token,
  };
}

async function createUserFixture({ role = 'cashier', mustChangePassword = false } = {}) {
  const id = crypto.randomUUID();
  const email = `f02.${role}.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const password = `Awal.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  const passwordHash = await bcrypt.hash(password, 10);
  await query(
    `INSERT INTO users (id, nama, email, password_hash, role, is_active, must_change_password)
     VALUES ($1, $2, $3, $4, $5, TRUE, $6)`,
    [id, `Uji F02 ${role}`, email, passwordHash, role, mustChangePassword],
  );
  createdUserIds.push(id);
  return { id, email, password, passwordHash, role };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdUserIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE entity_type = $1 AND entity_id = ANY($2::uuid[])', [
      'users',
      createdUserIds,
    ]).catch(() => {});
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
  }
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

test('UC-F02 (1): owner ganti sandi sukses -> cabut semua sesi lama, hapus must_change_password, cost 12', async () => {
  const owner = await createUserFixture({ role: 'owner', mustChangePassword: true });
  const beforeDb = await query('SELECT token_version FROM users WHERE id = $1', [owner.id]);
  const initialTv = Number(beforeDb.rows[0].token_version);

  const sessionA = await login(owner.email, owner.password);
  const sessionB = await login(owner.email, owner.password);
  assert.equal(sessionA.status, 201);
  assert.equal(sessionB.status, 201);
  assert.equal(sessionA.json.data.user.must_change_password, true);

  const newPassword = `Baru.${crypto.randomBytes(6).toString('hex')}Zz8!`;
  const res = await api('/auth/password', {
    method: 'POST',
    cookie: sessionA.cookie,
    csrf: sessionA.csrf,
    body: {
      current_password: owner.password,
      new_password: newPassword,
      confirm_password: newPassword,
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.status, 'success');
  assert.equal(res.json.data.must_change_password, false);
  assert.equal(res.json.data.relogin_required, true);
  assert.equal(res.json.data.token_version, undefined, 'token_version tidak boleh dibocorkan ke klien');
  assert.ok(
    res.setCookies.some((c) => c.startsWith('azrya_session=;')),
    'cookie azrya_session harus dihapus setelah ganti sandi',
  );

  // Sesi A dan sesi B wajib langsung ditolak 401.
  const checkA = await api('/auth/me', { cookie: sessionA.cookie });
  const checkB = await api('/auth/me', { cookie: sessionB.cookie });
  assert.equal(checkA.status, 401);
  assert.equal(checkB.status, 401);

  // Login sandi lama gagal 401.
  const oldLogin = await login(owner.email, owner.password);
  assert.equal(oldLogin.status, 401);

  // Login sandi baru sukses 201 dengan must_change_password === false & akses fitur terbuka.
  const newLogin = await login(owner.email, newPassword);
  assert.equal(newLogin.status, 201);
  assert.equal(newLogin.json.data.user.must_change_password, false);
  const products = await api('/products', { cookie: newLogin.cookie });
  assert.equal(products.status, 200);

  // Verifikasi DB: token_version naik 1, must_change_password FALSE, bcrypt cost 12.
  const afterDb = await query(
    'SELECT password_hash, must_change_password, token_version FROM users WHERE id = $1',
    [owner.id],
  );
  assert.equal(Number(afterDb.rows[0].token_version), initialTv + 1);
  assert.equal(afterDb.rows[0].must_change_password, false);
  assert.match(afterDb.rows[0].password_hash, /^\$2[aby]\$12\$/);
  assert.equal(await bcrypt.compare(newPassword, afterDb.rows[0].password_hash), true);
});

test('UC-F02 (2): cashier ganti sandi sukses -> cabut semua sesi lama, login ulang berhasil', async () => {
  const cashier = await createUserFixture({ role: 'cashier', mustChangePassword: false });
  const sessionA = await login(cashier.email, cashier.password);
  const sessionB = await login(cashier.email, cashier.password);
  assert.equal(sessionA.status, 201);
  assert.equal(sessionB.status, 201);

  const newPassword = `Kasir.${crypto.randomBytes(6).toString('hex')}Kk9!`;
  const res = await api('/auth/password', {
    method: 'POST',
    cookie: sessionA.cookie,
    csrf: sessionA.csrf,
    body: {
      current_password: cashier.password,
      new_password: newPassword,
      confirm_password: newPassword,
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.data.must_change_password, false);

  const checkA = await api('/auth/me', { cookie: sessionA.cookie });
  const checkB = await api('/auth/me', { cookie: sessionB.cookie });
  assert.equal(checkA.status, 401);
  assert.equal(checkB.status, 401);

  const oldLogin = await login(cashier.email, cashier.password);
  assert.equal(oldLogin.status, 401);

  const newLogin = await login(cashier.email, newPassword);
  assert.equal(newLogin.status, 201);
  assert.equal(newLogin.json.data.user.must_change_password, false);
});

test('UC-F02 (3): sandi lama salah -> 401 UNAUTHORIZED tanpa mencabut sesi dan tanpa audit', async () => {
  const user = await createUserFixture({ role: 'cashier' });
  const beforeDb = await query('SELECT token_version FROM users WHERE id = $1', [user.id]);
  const session = await login(user.email, user.password);

  const res = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
    body: {
      current_password: 'SandiLamaSalah123!',
      new_password: 'SandiBaruValid123!',
      confirm_password: 'SandiBaruValid123!',
    },
  });
  assert.equal(res.status, 401);
  assert.equal(res.json.code, 'UNAUTHORIZED');
  assert.equal(res.json.message, 'Kata sandi lama tidak sesuai.');
  assert.equal(res.json.data.current_password_invalid, true);

  // Sesi tidak ikut tercabut saat salah input sandi lama.
  const me = await api('/auth/me', { cookie: session.cookie });
  assert.equal(me.status, 200);

  const afterDb = await query('SELECT token_version FROM users WHERE id = $1', [user.id]);
  assert.equal(afterDb.rows[0].token_version, beforeDb.rows[0].token_version);

  const audits = await query(
    'SELECT id FROM audit_logs WHERE entity_type = $1 AND entity_id = $2 AND action = $3',
    ['users', user.id, 'auth.password_change'],
  );
  assert.equal(audits.rows.length, 0);
});

test('UC-F02 (4): sandi baru < 10 karakter -> 400 VALIDATION_ERROR dan respons bebas nilai sandi', async () => {
  const user = await createUserFixture({ role: 'owner' });
  const session = await login(user.email, user.password);
  const weakPassword = 'Pendek1!';

  const res = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
    body: {
      current_password: user.password,
      new_password: weakPassword,
      confirm_password: weakPassword,
    },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
  assert.ok(
    Array.isArray(res.json.errors) &&
      res.json.errors.some((e) => e.message === 'Kata sandi minimal 10 karakter.'),
    `Error pesan tidak sesuai: ${JSON.stringify(res.json.errors)}`,
  );
  assert.equal(res.text.includes(weakPassword), false);
  assert.equal(res.text.includes(user.password), false);
});

test('UC-F02 (5): sandi baru sama dengan lama atau konfirmasi tidak cocok -> 400 VALIDATION_ERROR', async () => {
  const user = await createUserFixture({ role: 'cashier' });
  const session = await login(user.email, user.password);

  const sameRes = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
    body: {
      current_password: user.password,
      new_password: user.password,
      confirm_password: user.password,
    },
  });
  assert.equal(sameRes.status, 400);
  assert.equal(sameRes.json.code, 'VALIDATION_ERROR');

  const mismatchRes = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
    body: {
      current_password: user.password,
      new_password: 'SandiBaruPanjang1!',
      confirm_password: 'SandiBaruBerbeda2!',
    },
  });
  assert.equal(mismatchRes.status, 400);
  assert.equal(mismatchRes.json.code, 'VALIDATION_ERROR');
  assert.ok(
    Array.isArray(mismatchRes.json.errors) &&
      mismatchRes.json.errors.some((e) => e.message === 'Konfirmasi kata sandi tidak cocok.'),
  );
});

test('UC-F02 (6): tanpa header X-CSRF-Token saat memakai cookie sesi -> 403 FORBIDDEN', async () => {
  const user = await createUserFixture({ role: 'owner' });
  const session = await login(user.email, user.password);

  const res = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    body: {
      current_password: user.password,
      new_password: 'SandiBaruTanpaCsrf1!',
    },
  });
  assert.equal(res.status, 403);
  assert.equal(res.json.code, 'FORBIDDEN');

  const dbUser = await query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  assert.equal(dbUser.rows[0].password_hash, user.passwordHash);
});

test('UC-F02 (7): tanpa sesi login -> 401 UNAUTHORIZED', async () => {
  const res = await api('/auth/password', {
    method: 'POST',
    body: {
      current_password: 'SandiApaSaja123!',
      new_password: 'SandiBaruPanjang123!',
    },
  });
  assert.equal(res.status, 401);
  assert.equal(res.json.code, 'UNAUTHORIZED');
});

test('UC-F02 (8): brute-force sandi lama dibatasi rate limiter -> percobaan ke-6 429 RATE_LIMITED', async () => {
  const user = await createUserFixture({ role: 'cashier' });
  const session = await login(user.email, user.password);

  for (let i = 1; i <= 5; i += 1) {
    const attempt = await api('/auth/password', {
      method: 'POST',
      cookie: session.cookie,
      csrf: session.csrf,
      body: {
        current_password: `SalahKe${i}!!`,
        new_password: 'SandiBaruValid123!',
      },
    });
    assert.equal(attempt.status, 401, `percobaan ke-${i} harus 401, bukan ${attempt.status}`);
  }

  const limited = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
    body: {
      current_password: user.password,
      new_password: 'SandiBaruValid123!',
    },
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.json.code, 'RATE_LIMITED');
});

test('UC-F02 (9): audit_logs mencatat auth.password_change tanpa sandi maupun hash', async () => {
  const user = await createUserFixture({ role: 'owner' });
  const session = await login(user.email, user.password);
  const newPassword = `Audit.${crypto.randomBytes(6).toString('hex')}Aa9!`;

  const res = await api('/auth/password', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
    body: {
      current_password: user.password,
      new_password: newPassword,
      confirm_password: newPassword,
    },
  });
  assert.equal(res.status, 200);

  const dbUser = await query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  const newHash = dbUser.rows[0].password_hash;

  const auditRes = await query(
    `SELECT actor_id, action, entity_type, entity_id, before_json, after_json
       FROM audit_logs
      WHERE entity_type = 'users' AND entity_id = $1 AND action = 'auth.password_change'`,
    [user.id],
  );
  assert.equal(auditRes.rows.length, 1);
  const row = auditRes.rows[0];
  assert.equal(row.actor_id, user.id);
  assert.equal(row.entity_id, user.id);

  const serialized = JSON.stringify(row);
  assert.equal(serialized.includes(user.password), false, 'sandi lama tidak boleh masuk audit_logs');
  assert.equal(serialized.includes(newPassword), false, 'sandi baru tidak boleh masuk audit_logs');
  assert.equal(serialized.includes(user.passwordHash), false, 'hash lama tidak boleh masuk audit_logs');
  assert.equal(serialized.includes(newHash), false, 'hash baru tidak boleh masuk audit_logs');
  assert.equal(serialized.includes('$2'), false, 'prefix bcrypt tidak boleh masuk audit_logs');
  assert.equal(serialized.includes('password_hash'), false, 'nama kolom password_hash tidak boleh masuk audit_logs');
});
