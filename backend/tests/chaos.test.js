/**
 * Chaos test 2 service (T-F7-02).
 * Skenario A (FastAPI AI mati), B (Redis mati), C (Object storage mati).
 * Tidak boleh ada 500 INTERNAL_ERROR, kebocoran URL internal/secret, atau unhandledRejection.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const XLSX = require('xlsx');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const env = require('../src/config/env');
const { closePools, query } = require('../src/config/db');
const { resetLoginRateLimit } = require('../src/middleware/rateLimit');
const { closeRedis, cacheRedis, securityRedis } = require('../src/config/redis');
const storage = require('../src/services/storage');

let server;
let baseUrl;
let ownerSession;
let cashierSession;
const sessionCookies = new Map();

const processFailures = [];
const onUnhandled = (reason) =>
  processFailures.push(`unhandledRejection: ${reason && reason.message ? reason.message : reason}`);
const onUncaught = (err) =>
  processFailures.push(`uncaughtException: ${err && err.message ? err.message : err}`);

async function api(pathUrl, { method = 'GET', token, body, formData, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  const session = token ? sessionCookies.get(token) : null;
  if (session) {
    headers.Cookie = session.cookie;
    headers['X-CSRF-Token'] = session.csrf;
  }
  let payload = body;
  if (body && !formData) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { method, headers, body: formData || payload });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function rawLogin(email, password) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json().catch(() => null);
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const cookie = setCookies.map((item) => item.split(';')[0]).join('; ');
  const csrf = json?.data?.csrf_token;
  if (csrf && cookie) sessionCookies.set(csrf, { csrf, cookie });
  return { status: res.status, json, cookie, csrf };
}

function assertNoLeak(body, label) {
  const text = typeof body === 'string' ? body : JSON.stringify(body || {});
  assert.ok(!/127\.0\.0\.1:\d{2,5}|localhost:\d{2,5}/.test(text), `${label}: URL internal bocor`);
  assert.ok(!/X-Internal-Token|internal_api_token|INTERNAL_API_TOKEN/i.test(text), `${label}: token internal bocor`);
  assert.ok(!/\$2[aby]\$/.test(text), `${label}: hash password bocor`);
}

function assertNo500(res, label) {
  assert.notEqual(res.status, 500, `${label}: tidak boleh 500 INTERNAL_ERROR (${res.text})`);
  if (res.json && res.json.code) assert.notEqual(res.json.code, 'INTERNAL_ERROR', `${label}: kode INTERNAL_ERROR`);
  assertNoLeak(res.text, label);
}

const FIXTURE_USERS = [
  ['11111111-1111-4111-8111-111111111101', 'Anik Suprapti (Chaos)', 'chaos.owner@azryabatik.local', '$2a$12$HHH4GVPir5LmTUNl4BoyQOGzx.pvghUpwX.7FTnc1fyU4zs0MQAyW', 'owner'],
  ['11111111-1111-4111-8111-111111111102', 'Kasir Galeri Azrya (Chaos)', 'chaos.cashier@azryabatik.local', '$2a$12$q/RR9KkD3pEzwBWoe3WQN.BeJsGSaTr5fvO0PjPz3h5eJnj9hXdqa', 'cashier'],
];

const FIXTURE_PRODUCTS = [
  ['22222222-2222-4222-8222-222222222201', 'PRD-BTK-01', 'Kain Batik Tulis Motif Kustom', 'Kain Batik Tulis', 1850000, 'pcs', 8, 'ASLI', '/products/sekar-jagad.svg'],
  ['22222222-2222-4222-8222-222222222203', 'PRD-ASN-01', 'Seragam Instansi / Batik ASN Motif Parang', 'Seragam Instansi / ASN', 400000, 'pcs', 24, 'ASLI', '/products/seragam-parang.svg'],
];

const FIXTURE_MATERIALS = [
  ['33333333-3333-4333-8333-333333333301', 'MAT-MORI-01', 'Kain Mori Primissima', 'kain_mori', 'meter', 62, 80, 42000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333302', 'MAT-MLM-01', 'Lilin Malam Klowong', 'lilin_malam', 'kg', 38.5, 15, 66000, 'ASLI'],
];

const FIXTURE_RECIPES = [
  ['66666666-6666-4666-8666-666666666601', '22222222-2222-4222-8222-222222222201', 'Resep Batik Tulis Motif Kustom (2,5 m)', 1, 0.47, 2.5, 150000, 110000, 60000, 72000, 40000, 1500000, 150000, 150, 1, 960177, 1811654.72],
];

const FIXTURE_RECIPE_ITEMS = [
  ['77777777-7777-4777-8777-777777777701', '66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333301', 2.5, 4, 1],
];

async function createTempOwner() {
  const user = {
    id: crypto.randomUUID(),
    email: `chaos.temp.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`,
    password: `TempChaos${crypto.randomBytes(4).toString('hex')}!Aa1`,
  };
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [user.id, 'Akun Chaos Sementara', user.email, await bcrypt.hash(user.password, 10), 'owner'],
  );
  return user;
}

async function flushRedis() {
  for (const client of [cacheRedis, securityRedis]) {
    for (let attempt = 0; attempt < 20 && client && client.status !== 'ready'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (client && client.status === 'ready') await client.flushdb().catch(() => {});
  }
}

test.before(async () => {
  process.on('unhandledRejection', onUnhandled);
  process.on('uncaughtException', onUncaught);

  // Baseline deterministik agar setiap run identik.
  for (const table of [
    'transaction_items', 'transactions', 'hpp_recipe_items', 'hpp_recipes',
    'material_prices', 'expenses', 'ocr_logs', 'products', 'materials',
    'ai_insights', 'forecasts', 'chat_logs', 'audit_logs', 'idempotency_keys',
  ]) {
    await query(`DELETE FROM ${table}`).catch(() => {});
  }
  await flushRedis();
  await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [FIXTURE_USERS.map((row) => row[0])]).catch(() => {});

  for (const row of FIXTURE_USERS) {
    await query(
      'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE) ON CONFLICT DO NOTHING',
      row,
    );
  }
  for (const row of FIXTURE_PRODUCTS) {
    await query(
      'INSERT INTO products (id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin, image_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING',
      row,
    );
  }
  for (const row of FIXTURE_MATERIALS) {
    await query(
      'INSERT INTO materials (id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING',
      row,
    );
  }
  for (const row of FIXTURE_RECIPES) {
    await query(
      'INSERT INTO hpp_recipes (id, product_id, nama_resep, yield_qty, m_target, m_canting, u_canting, u_warna, u_lorod, biaya_energi, biaya_kemasan, nilai_perolehan, nilai_sisa, umur_pakai, alokasi_alat, hpp_unit_snapshot, harga_saran_snapshot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT DO NOTHING',
      row,
    );
  }
  for (const row of FIXTURE_RECIPE_ITEMS) {
    await query(
      'INSERT INTO hpp_recipe_items (id, recipe_id, material_id, pemakaian_qty, susut_persen, jumlah_celup) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
      row,
    );
  }

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });

  resetLoginRateLimit();
  // Kata sandi fixture di-set ulang per run agar tidak bergantung pada .env.
  const ownerPassword = `ChaosOwner${crypto.randomBytes(4).toString('hex')}!Aa1`;
  const cashierPassword = `ChaosKasir${crypto.randomBytes(4).toString('hex')}!Aa1`;
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(ownerPassword, 10), FIXTURE_USERS[0][0]]);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(cashierPassword, 10), FIXTURE_USERS[1][0]]);
  ownerSession = await rawLogin(FIXTURE_USERS[0][2], ownerPassword);
  cashierSession = await rawLogin(FIXTURE_USERS[1][2], cashierPassword);
  assert.equal(ownerSession.status, 201, 'login owner fixture harus 201');
  assert.equal(cashierSession.status, 201, 'login kasir fixture harus 201');
});

test.after(async () => {
  process.removeListener('unhandledRejection', onUnhandled);
  process.removeListener('uncaughtException', onUncaught);
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
  assert.deepEqual(processFailures, [], `Proses Node tidak boleh crash: ${processFailures.join('; ')}`);
});

test('A. FastAPI AI mati / COMPUTE_ENABLED=false: alur inti jalan, AI degradasi terkendali', async () => {
  const original = { enabled: env.computeEnabled, url: env.aiServiceUrl };
  try {
    // Arahkan ke port mati agar benar-benar "tidak terjangkau".
    env.computeEnabled = false;
    env.aiServiceUrl = 'http://127.0.0.1:1';

    // A.1 Alur inti 100% berjalan tanpa AI.
    const trx = await api('/transactions', {
      method: 'POST',
      token: cashierSession.csrf,
      body: {
        tanggal: '2026-11-20',
        pelanggan_tipe: 'B2C',
        nama_pelanggan_anonim: 'Chaos Uji POS',
        metode_bayar: 'tunai',
        status_bayar: 'lunas',
        data_origin: 'ASLI',
        items: [{ product_id: FIXTURE_PRODUCTS[1][0], qty: 1, harga_satuan: 400000 }],
      },
    });
    assertNo500(trx, 'POS checkout');
    assert.equal(trx.status, 201, trx.text);

    const exp = await api('/expenses', {
      method: 'POST',
      token: ownerSession.csrf,
      body: {
        toko: 'Toko Chaos Manual',
        tanggal: '2026-11-20',
        kategori: 'bahan_baku',
        total: 100000,
        sumber: 'manual',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [{ nama_item: 'Kain Chaos', kategori_bahan: 'kain_mori', qty: 1, satuan: 'meter', harga_satuan: 100000 }],
      },
    });
    assertNo500(exp, 'expense manual');
    assert.equal(exp.status, 201, exp.text);

    const calc = await api('/hpp/calculate', {
      method: 'POST',
      token: ownerSession.csrf,
      body: {
        yield_qty: 1,
        m_target: 0.4,
        items: [{ material_id: FIXTURE_MATERIALS[0][0], pemakaian_qty: 2.5, susut_persen: 4, jumlah_celup: 1 }],
      },
    });
    assertNo500(calc, 'hpp calculate');
    assert.equal(calc.status, 200, calc.text);
    assert.equal(typeof calc.json.data.hpp_unit, 'number');

    // A.2 OCR fallback ramah.
    const scanForm = new FormData();
    scanForm.append('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'chaos.png');
    const scan = await api('/expenses/scan', { method: 'POST', token: ownerSession.csrf, formData: scanForm });
    assertNo500(scan, 'OCR scan');
    assert.equal(scan.status, 200, scan.text);
    assert.equal(scan.json.data.is_fallback, true);
    assert.equal(scan.json.data.perlu_verifikasi, true);
    assert.ok(scan.json.data.ocr_log_id);

    // A.3 Advisor fallback deterministik.
    const insight = await api('/ai/insights/generate', { method: 'POST', token: ownerSession.csrf, body: { periode: 'Chaos A', data_origin: 'ASLI' } });
    assertNo500(insight, 'advisor');
    assert.equal(insight.status, 201, insight.text);
    assert.equal(insight.json.data.insight.is_fallback, true);

    // A.4 Forecast & chat degradasi terkendali tanpa membocorkan URL internal.
    for (const [endpoint, body] of [
      ['/forecasts/run', { periode: 'Chaos A', data_origin: 'SINTETIS', lead_time_hari: 3 }],
      ['/ai/chat', { pertanyaan: 'Berapa HPP batik tulis?' }],
    ]) {
      const res = await api(endpoint, { method: 'POST', token: ownerSession.csrf, body });
      assertNo500(res, endpoint);
      assert.ok([200, 201, 429, 503].includes(res.status), `${endpoint} status ${res.status}`);
      if (res.status === 503) {
        assert.ok(['AI_UNAVAILABLE', 'AI_TIMEOUT'].includes(res.json.code), `${endpoint} kode ${res.json.code}`);
      }
    }

    // A.5 Impor XLSX tetap diproses lewat fallback validasi Node.
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['tanggal', 'total'], ['2026-11-21', 250000]]), 'Sheet1');
    const importForm = new FormData();
    importForm.append('file', new Blob([XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'chaos.xlsx');
    importForm.append('data_origin', 'SINTETIS');
    const imported = await api('/dashboard/upload-data', { method: 'POST', token: ownerSession.csrf, formData: importForm });
    assertNo500(imported, 'impor XLSX');
    assert.equal(imported.status, 201, imported.text);
    assert.ok(imported.json.data.inserted_rows >= 1);
  } finally {
    env.computeEnabled = original.enabled;
    env.aiServiceUrl = original.url;
  }
});




test('B. Redis mati: data cache fail-open, kontrol keamanan fail-closed', async () => {
  const clients = [cacheRedis, securityRedis].filter(Boolean);
  const originals = clients.map((client) => ({ client, call: client.call.bind(client) }));
  const savedCounters = [];
  try {
    // Catat counter rate-limit di Redis asli agar dapat dipulihkan persis setelah skenario.
    for (const client of clients) {
      if (client.status !== 'ready') continue;
      const keys = await client.keys('security:*').catch(() => []);
      for (const key of keys) {
        savedCounters.push({ client, key, value: await client.get(key), pttl: await client.pttl(key) });
      }
    }

    // Simulasi Redis tidak siap: setiap perintah gagal seperti koneksi putus.
    for (const { client } of originals) {
      client.call = async () => {
        throw new Error('ECONNREFUSED chaos-redis');
      };
    }

    // B.1 Data cache fail-open: produk tetap 200 langsung dari PostgreSQL.
    const products = await api('/products?page=1&limit=5', { token: ownerSession.csrf });
    assertNo500(products, 'products cache down');
    assert.equal(products.status, 200, products.text);
    assert.ok(Array.isArray(products.json.data.products) && products.json.data.products.length >= 1);
    assert.ok(!/redis|cache/i.test(products.json.message || ''), 'pengguna tidak boleh melihat pesan error cache');

    // B.2 Kontrol keamanan fail-closed: rate limit login tetap memblokir setelah batas.
    resetLoginRateLimit();
    const targetEmail = `chaos.rl.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`;
    let lastStatus = 0;
    for (let i = 0; i < env.loginRateLimit.maxAttempts + 2; i += 1) {
      const attempt = await api('/auth/login', {
        method: 'POST',
        body: { email: targetEmail, password: 'WrongPassword123!' },
      });
      lastStatus = attempt.status;
      assertNo500(attempt, 'login rate limit');
      if (attempt.status === 429) {
        assert.equal(attempt.json.code, 'RATE_LIMITED');
        break;
      }
    }
    assert.equal(lastStatus, 429, 'rate limit harus tetap menolak (fail-closed) saat Redis mati');

    // B.3 token_version dari DB: token yang sudah logout ditolak 401.
    const temp = await createTempOwner();
    try {
      const session = await rawLogin(temp.email, temp.password);
      assert.equal(session.status, 201);
      const logout = await api('/auth/logout', { method: 'POST', token: session.csrf });
      assert.notEqual(logout.status, 500);
      const meAfter = await api('/auth/me', { token: session.csrf });
      assert.equal(meAfter.status, 401, 'token setelah logout harus 401');
      assert.equal(meAfter.json.code, 'UNAUTHORIZED');
    } finally {
      await query('DELETE FROM users WHERE id = $1', [temp.id]).catch(() => {});
    }
  } finally {
    for (const { client, call } of originals) client.call = call;
    // Pulihkan counter agar run berikutnya identik.
    for (const { client, key, value, pttl } of savedCounters) {
      if (client.status !== 'ready') continue;
      if (pttl > 0) await client.set(key, value, 'PX', pttl).catch(() => {});
      else await client.del(key).catch(() => {});
    }
    resetLoginRateLimit();
  }
});

test('C. Object storage mati: 503 STORAGE_ERROR, data produk/pengeluaran tidak rusak', async () => {
  const originalDriver = env.storage.driver;
  const originalUpload = storage.uploadProductImage;
  const originalPrivate = storage.uploadPrivateReceipt;
  try {
    env.storage.driver = 's3';
    env.storage.s3.endpoint = 'http://127.0.0.1:1';

    // C.1 Unggah foto produk -> 503 STORAGE_ERROR, bukan 500.
    const imgForm = new FormData();
    imgForm.append('image', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'chaos.png');
    const upload = await api('/products/upload-image', { method: 'POST', token: ownerSession.csrf, formData: imgForm });
    assertNo500(upload, 'upload image');
    assert.equal(upload.status, 503, upload.text);
    assert.equal(upload.json.code, 'STORAGE_ERROR');

    // C.2 Simpan produk tanpa foto tetap sukses; produk eksisting tidak hilang.
    const created = await api('/products', {
      method: 'POST',
      token: ownerSession.csrf,
      body: { kode_produk: `CHAOS-NOPHOTO-${crypto.randomBytes(3).toString('hex')}`, nama: 'Produk Chaos Tanpa Foto', kategori: 'Tas Etnik', harga_katalog: 100000, satuan: 'pcs', stok_tersedia: 1, data_origin: 'ASLI' },
    });
    assertNo500(created, 'create product');
    assert.equal(created.status, 201, created.text);
    const existing = await query('SELECT COUNT(*)::int AS c FROM products WHERE id = $1', [FIXTURE_PRODUCTS[0][0]]);
    assert.equal(existing.rows[0].c, 1, 'produk eksisting tidak boleh rusak');

    // C.3 Unggah bukti nota gagal -> 503 STORAGE_ERROR, data pengeluaran tetap ada.
    // Dibuat di dalam skenario agar mandiri (tidak bergantung pada skenario lain).
    const seededExpense = await api('/expenses', {
      method: 'POST',
      token: ownerSession.csrf,
      body: {
        toko: 'Toko Chaos Bukti',
        tanggal: '2026-11-20',
        kategori: 'bahan_baku',
        total: 50000,
        sumber: 'manual',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [{ nama_item: 'Kain Bukti Chaos', kategori_bahan: 'kain_mori', qty: 1, satuan: 'meter', harga_satuan: 50000 }],
      },
    });
    assertNo500(seededExpense, 'seeded expense');
    assert.equal(seededExpense.status, 201, seededExpense.text);
    const expenseId = seededExpense.json.data.expense.id;
    storage.uploadPrivateReceipt = async () => {
      // Tiru perilaku produksi: storage.js membungkus kegagalan menjadi AppError 503 STORAGE_ERROR.
      const { AppError } = require('../src/utils/response');
      throw new AppError('Layanan penyimpanan berkas sedang tidak tersedia.', 'STORAGE_ERROR', 503);
    };
    const receiptForm = new FormData();
    receiptForm.append('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'bukti.png');
    const receipt = await api(`/expenses/${expenseId}/receipt`, { method: 'POST', token: ownerSession.csrf, formData: receiptForm });
    assertNo500(receipt, 'receipt upload');
    assert.equal(receipt.status, 503, receipt.text);
    assert.equal(receipt.json.code, 'STORAGE_ERROR');
    const stillThere = await query('SELECT id FROM expenses WHERE id = $1', [expenseId]);
    assert.equal(stillThere.rowCount, 1, 'data pengeluaran tidak boleh terhapus');
  } finally {
    env.storage.driver = originalDriver;
    storage.uploadProductImage = originalUpload;
    storage.uploadPrivateReceipt = originalPrivate;
  }
});
