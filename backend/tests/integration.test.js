const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const XLSX = require('xlsx');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const env = require('../src/config/env');
const { closePools, query } = require('../src/config/db');
const { calculateHpp } = require('../src/utils/hppCalculator');
const { resetLoginRateLimit } = require('../src/middleware/rateLimit');
const { closeRedis, securityRedis, cacheRedis } = require('../src/config/redis');
const { SESSION_COOKIE_NAME } = require('../src/middleware/csrf');
const storage = require('../src/services/storage');

let server;
let baseUrl;
let ownerToken;
let cashierToken;
let ephemeralOwner;
let ephemeralCashier;

const sessionCookies = new Map();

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
  const res = await fetch(`${baseUrl}${pathUrl}`, {
    method,
    headers,
    body: formData || payload,
  });
  const json = await res.json();
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (json?.data?.csrf_token && setCookies.length) {
    sessionCookies.set(json.data.csrf_token, {
      csrf: json.data.csrf_token,
      cookie: setCookies.map((item) => item.split(';')[0]).join('; '),
    });
  }
  return { status: res.status, headers: res.headers, json };
}

// Request mentah dengan kendali penuh atas cookie & header CSRF (AC-01/AC-02/CSRF).
async function rawApi(pathUrl, { method = 'GET', cookie, csrf, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (csrf !== undefined) headers['X-CSRF-Token'] = csrf;
  let payload = body;
  if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { method, headers, body: payload });
  const json = await res.json().catch(() => null);
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return {
    status: res.status,
    headers: res.headers,
    json,
    setCookies,
    cookieHeader: setCookies.map((item) => item.split(';')[0]).join('; '),
  };
}

// Akun uji tambahan (dibersihkan di test.after) agar skenario auth tidak menyentuh akun test 2.
const extraUserIds = [];

async function createUserFixture({ role, isActive = true, nama = 'Akun Uji T-F1-03' }) {
  const user = {
    id: crypto.randomUUID(),
    nama,
    email: `at.${role}.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`,
    password: `${crypto.randomBytes(10).toString('hex')}Aa9!`,
  };
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, $6)',
    [user.id, user.nama, user.email, await bcrypt.hash(user.password, 10), role, isActive ? 1 : 0],
  );
  extraUserIds.push(user.id);
  return user;
}

// Bersihkan counter rate-limit login (memori + Redis bila siap) agar tiap run idempoten.
async function clearLoginLimiters() {
  resetLoginRateLimit();
  if (securityRedis) {
    for (let i = 0; i < 20 && securityRedis.status !== 'ready'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (securityRedis.status === 'ready') {
      const keys = await securityRedis.keys('security:login:*').catch(() => []);
      if (keys.length) await securityRedis.del(...keys).catch(() => {});
    }
  }
}

async function loginSession(email, password) {
  resetLoginRateLimit();
  const res = await rawApi('/auth/login', { method: 'POST', body: { email, password } });
  const csrf = res.json?.data?.csrf_token;
  if (csrf && res.cookieHeader) {
    sessionCookies.set(csrf, { csrf, cookie: res.cookieHeader });
  }
  return { ...res, cookie: res.cookieHeader, csrf };
}
// T-F5-06: fixture & helper berskala AC-04 (OCR, ownership, approve, bukti privat).
const PRIVATE_RECEIPT_ROOT = path.resolve(__dirname, '../private-uploads');

async function createExpenseMaterialFixture({
  nama,
  stok = 5,
  wma = 10000,
  satuan = 'meter',
  kategori = 'kain_mori',
} = {}) {
  const id = crypto.randomUUID();
  const kode = `UJI-AC04-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await query(
    `INSERT INTO materials (id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7, 'ASLI')`,
    [id, kode, nama, kategori, satuan, stok, wma],
  );
  return { id, kode, nama };
}

async function expenseMaterialState(materialId) {
  const res = await query(
    'SELECT stok_saat_ini, harga_rata_rata_tertimbang FROM materials WHERE id = $1',
    [materialId],
  );
  return {
    stok: Number(res.rows[0]?.stok_saat_ini || 0),
    wma: Number(res.rows[0]?.harga_rata_rata_tertimbang || 0),
  };
}

async function createOcrLogFixture({ confidence = 45, perluVerifikasi = true } = {}) {
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO ocr_logs (id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config)
     VALUES ($1, NULL, $2, $3, $4, 'config_a_tesseract')`,
    [id, JSON.stringify({ toko: 'Nota Uji AC-04', items: [{ nama_bahan: 'Baris Uji', qty: 1 }] }), confidence, perluVerifikasi],
  );
  return id;
}

function buildExpensePayload({
  toko = 'Toko Uji AC-04',
  kategori = 'bahan_baku',
  sumber = 'ocr',
  statusVerifikasi,
  items = [],
  ocrLogId = null,
  koreksiPengguna,
} = {}) {
  const total = items.reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.harga_satuan || 0), 0);
  return {
    toko,
    tanggal: '2026-11-22',
    kategori,
    total,
    sumber,
    ...(statusVerifikasi ? { status_verifikasi: statusVerifikasi } : {}),
    ...(ocrLogId ? { ocr_log_id: ocrLogId } : {}),
    ...(koreksiPengguna ? { koreksi_pengguna: koreksiPengguna } : {}),
    items,
  };
}

function makeSamplePng() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
}

async function uploadReceipt(expenseId, buffer, token, { mime = 'image/png', filename = 'bukti-nota.png' } = {}) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), filename);
  return api(`/expenses/${expenseId}/receipt`, { method: 'POST', token, formData: form });
}

// GET biner (streaming bukti lokal) tanpa memaksa JSON envelope.
async function fetchBytes(pathUrl, { token, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  const session = token ? sessionCookies.get(token) : null;
  if (session) {
    headers.Cookie = session.cookie;
    headers['X-CSRF-Token'] = session.csrf;
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { headers });
  const buffer = Buffer.from(await res.arrayBuffer());
  let json = null;
  try {
    json = JSON.parse(buffer.toString('utf8'));
  } catch (_) {
    json = null;
  }
  return { status: res.status, headers: res.headers, buffer, json };
}

function receiptFilePath(buktiKey) {
  return path.join(PRIVATE_RECEIPT_ROOT, String(buktiKey).replace(/\//g, path.sep));
}

async function cleanupAc04Artifacts({
  expenseIds = [],
  ocrLogIds = [],
  materialIds = [],
  idempotencyKeys = [],
  receiptKeys = [],
} = {}) {
  if (expenseIds.length > 0) {
    await query('DELETE FROM material_prices WHERE expense_id = ANY($1::uuid[])', [expenseIds]).catch(() => {});
    await query('DELETE FROM ocr_logs WHERE expense_id = ANY($1::uuid[])', [expenseIds]).catch(() => {});
    await query("DELETE FROM audit_logs WHERE entity_type = 'expense' AND entity_id = ANY($1::uuid[])", [expenseIds]).catch(() => {});
    await query('DELETE FROM expenses WHERE id = ANY($1::uuid[])', [expenseIds]).catch(() => {});
  }
  if (ocrLogIds.length > 0) {
    await query('DELETE FROM ocr_logs WHERE id = ANY($1::uuid[])', [ocrLogIds]).catch(() => {});
  }
  for (const materialId of materialIds.filter(Boolean)) {
    await query('DELETE FROM material_prices WHERE material_id = $1', [materialId]).catch(() => {});
    await query('DELETE FROM materials WHERE id = $1', [materialId]).catch(() => {});
  }
  for (const key of idempotencyKeys.filter(Boolean)) {
    await query('DELETE FROM idempotency_keys WHERE key = $1', [key]).catch(() => {});
  }
  for (const key of receiptKeys.filter(Boolean)) {
    try {
      fs.unlinkSync(receiptFilePath(key));
    } catch (_) {
      // sudah dihapus endpoint/cleanup
    }
  }
}

// T-F4-05: fixture produk uji + pembersihan transaksi/produk agar suite idempoten.
const t405ProductIds = [];

async function createProductFixture({ nama, harga = 500000, stok = 10, hpp = null } = {}) {
  const kode = `UJI-AC03-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const res = await query(
    `INSERT INTO products (kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, hpp_unit_snapshot)
     VALUES ($1, $2, 'Kain Batik Tulis', $3, 'pcs', $4, $5) RETURNING id`,
    [kode, nama, harga, stok, hpp],
  );
  const id = res.rows[0].id;
  t405ProductIds.push(id);
  return { id, kode };
}

async function productStock(productId) {
  const res = await query('SELECT stok_tersedia FROM products WHERE id = $1', [productId]);
  return Number(res.rows[0].stok_tersedia);
}

async function cleanupTransactions(ids) {
  for (const id of ids.filter(Boolean)) {
    await query('DELETE FROM audit_logs WHERE entity_id = $1', [id]).catch(() => {});
    await query('DELETE FROM transactions WHERE id = $1', [id]).catch(() => {});
  }
}

function posPayload({ items, status = 'lunas', nominal, dueDate, extra = {} }) {
  return {
    pelanggan_tipe: 'B2C',
    nama_pelanggan_anonim: 'Uji AC-03 T-F4-05',
    metode_bayar: 'transfer',
    status_bayar: status,
    nominal_dibayar: nominal,
    tanggal_jatuh_tempo: dueDate,
    items,
    ...extra,
  };
}



test.before(async () => {
  await clearLoginLimiters();
  const runSuffix = crypto.randomBytes(4).toString('hex');
  ephemeralOwner = {
    id: crypto.randomUUID(),
    nama: 'Anik Suprapti (Uji Integrasi)',
    email: `test.owner.${runSuffix}@azryabatik.local`,
    password: `${crypto.randomBytes(12).toString('hex')}Aa1!`,
  };
  ephemeralCashier = {
    id: crypto.randomUUID(),
    nama: 'Kasir Uji Integrasi',
    email: `test.cashier.${runSuffix}@azryabatik.local`,
    password: `${crypto.randomBytes(12).toString('hex')}Bb2!`,
  };
  const [ownerHash, cashierHash] = await Promise.all([
    bcrypt.hash(ephemeralOwner.password, 10),
    bcrypt.hash(ephemeralCashier.password, 10),
  ]);
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, $6)',
    [ephemeralOwner.id, ephemeralOwner.nama, ephemeralOwner.email, ownerHash, 'owner', 1],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, $6)',
    [ephemeralCashier.id, ephemeralCashier.nama, ephemeralCashier.email, cashierHash, 'cashier', 1],
  );

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  for (const userId of [ephemeralOwner?.id, ephemeralCashier?.id, ...extraUserIds]) {
    if (userId) {
      await query('DELETE FROM users WHERE id = $1', [userId]).catch(() => {});
    }
  }
  resetLoginRateLimit();
  for (const productId of t405ProductIds) {
    await query(
      'DELETE FROM transactions WHERE id IN (SELECT transaction_id FROM transaction_items WHERE product_id = $1)',
      [productId],
    ).catch(() => {});
    await query('DELETE FROM products WHERE id = $1', [productId]).catch(() => {});
  }
  await query('DELETE FROM idempotency_keys WHERE user_id = ANY($1::uuid[])', [
    [ephemeralOwner?.id, ephemeralCashier?.id].filter(Boolean),
  ]).catch(() => {});
  await closeRedis().catch(() => {});
  await closePools();
});

// Fixture kanonik (identik dengan database/xampp/02_xampp_seed_azrya_batik.sql) agar suite
// mandiri pada DB baru: test.before memastikan master data tersedia sebelum test dijalankan.
const FIXTURE_PRODUCTS = [
  ['22222222-2222-4222-8222-222222222201', 'PRD-BTK-01', 'Kain Batik Tulis Motif Kustom', 'Kain Batik Tulis', 1850000, 'pcs', 8, 'ASLI', '/products/sekar-jagad.svg'],
  ['22222222-2222-4222-8222-222222222202', 'PRD-BTK-02', 'Kain Batik Tulis Parang Kusumo Klasik', 'Kain Batik Tulis', 2100000, 'pcs', 5, 'ASLI', '/products/parang-kusumo.svg'],
  ['22222222-2222-4222-8222-222222222203', 'PRD-ASN-01', 'Seragam Instansi / Batik ASN Motif Parang', 'Seragam Instansi / ASN', 400000, 'pcs', 24, 'ASLI', '/products/seragam-parang.svg'],
  ['22222222-2222-4222-8222-222222222204', 'PRD-ASN-02', 'Seragam Instansi / Batik ASN Motif Kawung Probolinggo', 'Seragam Instansi / ASN', 415000, 'pcs', 18, 'ASLI', '/products/seragam-kawung.svg'],
  ['22222222-2222-4222-8222-222222222205', 'PRD-SLD-01', 'Selendang Batik Tulis Sutra Buketan', 'Selendang', 680000, 'pcs', 11, 'ASLI', '/products/selendang-buketan.svg'],
  ['22222222-2222-4222-8222-222222222206', 'PRD-TAS-01', 'Tas Etnik Kulit & Batik Tulis', 'Tas Etnik', 750000, 'pcs', 6, 'ASLI', '/products/tas-etnik.svg'],
];

const FIXTURE_MATERIALS = [
  ['33333333-3333-4333-8333-333333333301', 'MAT-MORI-01', 'Kain Mori Primissima', 'kain_mori', 'meter', 62, 80, 42000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333302', 'MAT-MLM-01', 'Lilin Malam Klowong', 'lilin_malam', 'kg', 38.5, 15, 66000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333303', 'MAT-MLM-02', 'Lilin Malam Tembokan', 'lilin_malam', 'kg', 22, 10, 58000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333304', 'MAT-WRN-01', 'Pewarna Naptol', 'pewarna', 'kg', 4.8, 3, 320000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333305', 'MAT-WRN-02', 'Pewarna Indigosol', 'pewarna', 'kg', 4.2, 3, 340000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333306', 'MAT-CNT-01', 'Canting Tulis Tembaga', 'canting', 'pcs', 18, 8, 45000, 'ASLI'],
  ['33333333-3333-4333-8333-333333333307', 'MAT-OPR-01', 'Waterglass & Soda Abu', 'operasional', 'liter', 25, 10, 18000, 'ASLI'],
];

const FIXTURE_EXPENSES = [
  ['44444444-4444-4444-8444-444444444401', 'EXP-2026-001', '2026-09-10 09:00:00', 'UD Mori Jaya Pekalongan', 'bahan_baku', 4100000, 'manual', 'terverifikasi', null, 'ASLI'],
  ['44444444-4444-4444-8444-444444444402', 'EXP-2026-002', '2026-10-02 10:30:00', 'Toko Warna Nusantara', 'bahan_baku', 2600000, 'manual', 'terverifikasi', null, 'ASLI'],
  ['44444444-4444-4444-8444-444444444403', 'EXP-2026-003', '2026-10-18 11:15:00', 'Bengkel Canting Probolinggo', 'alat_canting', 540000, 'manual', 'terverifikasi', null, 'ASLI'],
  ['44444444-4444-4444-8444-444444444404', 'EXP-2026-004', '2026-11-04 09:40:00', 'Toko Bahan Batik Sumber Rejeki', 'bahan_baku', 1290000, 'manual', 'terverifikasi', null, 'ASLI'],
  ['44444444-4444-4444-8444-444444444405', 'EXP-2026-005', '2026-11-10 13:20:00', 'PLN & Gas Workshop Probolinggo', 'operasional', 860000, 'manual', 'terverifikasi', null, 'ASLI'],
  ['44444444-4444-4444-8444-444444444406', 'EXP-2026-006', '2026-11-15 16:00:00', 'Upah Pembatik Lepas (3 Pengrajin)', 'tenaga_kerja', 3250000, 'manual', 'terverifikasi', null, 'ASLI'],
  ['44444444-4444-4444-8444-444444444407', 'EXP-2026-007', '2026-11-18 10:05:00', 'Toko Bahan Batik Sumber Rejeki', 'bahan_baku', 3120000, 'ocr', 'perlu_verifikasi', '/samples/nota-contoh.png', 'ASLI'],
  ['44444444-4444-4444-8444-444444444408', 'EXP-2026-008', '2026-11-19 14:45:00', 'Sentra Kemasan Etnik Jatim', 'operasional', 640000, 'ocr', 'terverifikasi', null, 'ASLI'],
];

const FIXTURE_MATERIAL_PRICES = [
  ['55555555-5555-4555-8555-555555555501', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444401', '2026-09-10 09:00:00', 41000, 100, 'seed', 'ASLI'],
  ['55555555-5555-4555-8555-555555555502', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444407', '2026-11-18 10:05:00', 44000, 50, 'ocr', 'ASLI'],
  ['55555555-5555-4555-8555-555555555503', '33333333-3333-4333-8333-333333333302', '44444444-4444-4444-8444-444444444404', '2026-11-04 09:40:00', 64500, 20, 'manual', 'ASLI'],
  ['55555555-5555-4555-8555-555555555504', '33333333-3333-4333-8333-333333333302', '44444444-4444-4444-8444-444444444407', '2026-11-18 10:05:00', 68000, 15, 'ocr', 'ASLI'],
  ['55555555-5555-4555-8555-555555555505', '33333333-3333-4333-8333-333333333303', null, '2026-10-08 10:00:00', 58000, 25, 'seed', 'ASLI'],
  ['55555555-5555-4555-8555-555555555506', '33333333-3333-4333-8333-333333333304', '44444444-4444-4444-8444-444444444402', '2026-10-02 10:30:00', 320000, 4, 'manual', 'ASLI'],
  ['55555555-5555-4555-8555-555555555507', '33333333-3333-4333-8333-333333333305', '44444444-4444-4444-8444-444444444402', '2026-10-02 10:30:00', 340000, 4, 'manual', 'ASLI'],
  ['55555555-5555-4555-8555-555555555508', '33333333-3333-4333-8333-333333333306', '44444444-4444-4444-8444-444444444403', '2026-10-18 11:15:00', 45000, 12, 'manual', 'ASLI'],
  ['55555555-5555-4555-8555-555555555509', '33333333-3333-4333-8333-333333333307', null, '2026-10-20 09:15:00', 18000, 30, 'seed', 'ASLI'],
];

const FIXTURE_RECIPES = [
  ['66666666-6666-4666-8666-666666666601', '22222222-2222-4222-8222-222222222201', 'Resep Batik Tulis Motif Kustom (2,5 m)', 1, 0.47, 2.5, 150000, 110000, 60000, 72000, 40000, 1500000, 150000, 150, 1, 960177, 1811654.72],
  ['66666666-6666-4666-8666-666666666602', '22222222-2222-4222-8222-222222222202', 'Resep Parang Kusumo Klasik (2,5 m)', 1, 0.50, 2.5, 165000, 120000, 65000, 75000, 45000, 1500000, 150000, 150, 1, 1046390, 2092780],
  ['66666666-6666-4666-8666-666666666603', '22222222-2222-4222-8222-222222222203', 'Resep Seragam ASN Parang (Batch 10 pcs)', 10, 0.34, 22, 18000, 180000, 120000, 140000, 100000, 2500000, 250000, 150, 2, 264184, 400278.79],
  ['66666666-6666-4666-8666-666666666604', '22222222-2222-4222-8222-222222222204', 'Resep Seragam ASN Kawung (Batch 10 pcs)', 10, 0.34, 22, 20000, 190000, 125000, 145000, 100000, 2500000, 250000, 150, 2, 272189.60, 412408.48],
  ['66666666-6666-4666-8666-666666666605', '22222222-2222-4222-8222-222222222205', 'Resep Selendang Sutra Buketan (Batch 4 pcs)', 4, 0.42, 7.2, 55000, 160000, 80000, 96000, 60000, 1500000, 150000, 150, 1, 372042, 641451.72],
  ['66666666-6666-4666-8666-666666666606', '22222222-2222-4222-8222-222222222206', 'Resep Tas Etnik Kulit & Batik (Batch 5 pcs)', 5, 0.44, 4.5, 70000, 250000, 90000, 110000, 350000, 2000000, 200000, 150, 2, 330262, 589753.57],
];

const FIXTURE_RECIPE_ITEMS = [
  ['77777777-7777-4777-8777-777777777701', '66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333301', 2.5, 4, 1],
  ['77777777-7777-4777-8777-777777777702', '66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333302', 0.85, 5, 1],
  ['77777777-7777-4777-8777-777777777703', '66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333305', 0.12, 3, 3],
  ['77777777-7777-4777-8777-777777777704', '66666666-6666-4666-8666-666666666602', '33333333-3333-4333-8333-333333333301', 2.5, 4, 1],
  ['77777777-7777-4777-8777-777777777705', '66666666-6666-4666-8666-666666666602', '33333333-3333-4333-8333-333333333302', 0.9, 5, 1],
  ['77777777-7777-4777-8777-777777777706', '66666666-6666-4666-8666-666666666602', '33333333-3333-4333-8333-333333333304', 0.15, 3, 3],
  ['77777777-7777-4777-8777-777777777707', '66666666-6666-4666-8666-666666666603', '33333333-3333-4333-8333-333333333301', 22, 2, 1],
  ['77777777-7777-4777-8777-777777777708', '66666666-6666-4666-8666-666666666603', '33333333-3333-4333-8333-333333333303', 3.5, 4, 1],
  ['77777777-7777-4777-8777-777777777709', '66666666-6666-4666-8666-666666666603', '33333333-3333-4333-8333-333333333304', 0.8, 2, 2],
  ['77777777-7777-4777-8777-777777777710', '66666666-6666-4666-8666-666666666604', '33333333-3333-4333-8333-333333333301', 22, 2, 1],
  ['77777777-7777-4777-8777-777777777711', '66666666-6666-4666-8666-666666666604', '33333333-3333-4333-8333-333333333303', 3.8, 4, 1],
  ['77777777-7777-4777-8777-777777777712', '66666666-6666-4666-8666-666666666604', '33333333-3333-4333-8333-333333333305', 0.75, 2, 2],
  ['77777777-7777-4777-8777-777777777713', '66666666-6666-4666-8666-666666666605', '33333333-3333-4333-8333-333333333301', 7.2, 3, 1],
  ['77777777-7777-4777-8777-777777777714', '66666666-6666-4666-8666-666666666605', '33333333-3333-4333-8333-333333333302', 1.8, 4, 1],
  ['77777777-7777-4777-8777-777777777715', '66666666-6666-4666-8666-666666666605', '33333333-3333-4333-8333-333333333305', 0.36, 3, 2],
  ['77777777-7777-4777-8777-777777777716', '66666666-6666-4666-8666-666666666606', '33333333-3333-4333-8333-333333333301', 4.5, 3, 1],
  ['77777777-7777-4777-8777-777777777717', '66666666-6666-4666-8666-666666666606', '33333333-3333-4333-8333-333333333302', 1.25, 4, 1],
  ['77777777-7777-4777-8777-777777777718', '66666666-6666-4666-8666-666666666606', '33333333-3333-4333-8333-333333333304', 0.3, 2, 2],
  ['77777777-7777-4777-8777-777777777719', '66666666-6666-4666-8666-666666666606', '33333333-3333-4333-8333-333333333307', 2, 0, 1],
];

const FIXTURE_USERS = [
  ['11111111-1111-4111-8111-111111111101', 'Anik Suprapti (Fixture)', 'fixed.owner@azryabatik.local', '$2a$12$HHH4GVPir5LmTUNl4BoyQOGzx.pvghUpwX.7FTnc1fyU4zs0MQAyW', 'owner'],
  ['11111111-1111-4111-8111-111111111102', 'Kasir Galeri Azrya (Fixture)', 'fixed.cashier@azryabatik.local', '$2a$12$q/RR9KkD3pEzwBWoe3WQN.BeJsGSaTr5fvO0PjPz3h5eJnj9hXdqa', 'cashier'],
];

const FIXTURE_TRANSACTIONS = [
  ['88888888-8888-4888-8888-888888888801', 'TRX-2026-0601', '2026-06-12 10:15:00', 'B2G', 'Dinas Pendidikan Kab. Probolinggo', 9750000, 6604600, 3145400, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888802', 'TRX-2026-0602', '2026-06-24 14:20:00', 'B2C', 'Kolektor Wastra Probolinggo #01', 3700000, 1920354, 1779646, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888803', 'TRX-2026-0701', '2026-07-08 09:45:00', 'B2B', 'Sekolah Mitra Kraksaan', 6150000, 4082844, 2067156, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888804', 'TRX-2026-0702', '2026-07-19 15:10:00', 'B2C', 'Pelanggan Galeri #02', 2040000, 1116126, 923874, 'tunai', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888805', 'TRX-2026-0801', '2026-08-05 11:00:00', 'B2G', 'Sekretariat Pemkab Probolinggo', 11850000, 7925520, 3924480, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888806', 'TRX-2026-0802', '2026-08-22 13:30:00', 'B2B', 'Hotel Bromo Heritage', 5920000, 2642096, 3277904, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888807', 'TRX-2026-0901', '2026-09-10 10:05:00', 'B2C', 'Kolektor Batik Surabaya #03', 4200000, 2092780, 2107220, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888808', 'TRX-2026-0902', '2026-09-25 16:40:00', 'B2B', 'Koperasi Batik Jatim', 7920000, 4464504, 3455496, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888809', 'TRX-2026-1001', '2026-10-03 09:30:00', 'B2G', 'Dinas Kebudayaan Kab. Probolinggo', 16600000, 10887584, 5712416, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888810', 'TRX-2026-1002', '2026-10-14 14:15:00', 'B2C', 'Pelanggan Galeri #04', 5550000, 2880531, 2669469, 'tunai', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888811', 'TRX-2026-1101', '2026-11-02 10:20:00', 'B2G', 'Dinas Kesehatan Kab. Probolinggo', 14000000, 9246440, 4753560, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888812', 'TRX-2026-1102', '2026-11-07 11:45:00', 'B2B', 'Bank Mitra Probolinggo', 9960000, 6532550.40, 3427449.60, 'transfer', 'dp', 'ASLI', '11111111-1111-4111-8111-111111111101'],
  ['88888888-8888-4888-8888-888888888813', 'TRX-2026-1103', '2026-11-11 15:00:00', 'B2C', 'Kolektor Wastra #05', 4200000, 2092780, 2107220, 'transfer', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888814', 'TRX-2026-1104', '2026-11-15 13:10:00', 'B2B', 'Sekolah Menengah Probolinggo', 6320000, 4226944, 2093056, 'transfer', 'belum_bayar', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888815', 'TRX-2026-1105', '2026-11-18 16:00:00', 'B2C', 'Wisatawan Bromo #06', 3000000, 1321048, 1678952, 'tunai', 'lunas', 'ASLI', '11111111-1111-4111-8111-111111111102'],
  ['88888888-8888-4888-8888-888888888816', 'TRX-2026-1106', '2026-11-20 10:50:00', 'B2C', 'Pelanggan Galeri #07', 2040000, 1116126, 923874, 'tunai', 'dp', 'ASLI', '11111111-1111-4111-8111-111111111102'],
];

const FIXTURE_TRANSACTION_ITEMS = [
  ['99999999-9999-4999-8999-999999999901', '88888888-8888-4888-8888-888888888801', '22222222-2222-4222-8222-222222222203', 25, 390000, 264184, 9750000],
  ['99999999-9999-4999-8999-999999999902', '88888888-8888-4888-8888-888888888802', '22222222-2222-4222-8222-222222222201', 2, 1850000, 960177, 3700000],
  ['99999999-9999-4999-8999-999999999903', '88888888-8888-4888-8888-888888888803', '22222222-2222-4222-8222-222222222204', 15, 410000, 272189.60, 6150000],
  ['99999999-9999-4999-8999-999999999904', '88888888-8888-4888-8888-888888888804', '22222222-2222-4222-8222-222222222205', 3, 680000, 372042, 2040000],
  ['99999999-9999-4999-8999-999999999905', '88888888-8888-4888-8888-888888888805', '22222222-2222-4222-8222-222222222203', 30, 395000, 264184, 11850000],
  ['99999999-9999-4999-8999-999999999906', '88888888-8888-4888-8888-888888888806', '22222222-2222-4222-8222-222222222206', 8, 740000, 330262, 5920000],
  ['99999999-9999-4999-8999-999999999907', '88888888-8888-4888-8888-888888888807', '22222222-2222-4222-8222-222222222202', 2, 2100000, 1046390, 4200000],
  ['99999999-9999-4999-8999-999999999908', '88888888-8888-4888-8888-888888888808', '22222222-2222-4222-8222-222222222205', 12, 660000, 372042, 7920000],
  ['99999999-9999-4999-8999-999999999909', '88888888-8888-4888-8888-888888888809', '22222222-2222-4222-8222-222222222204', 40, 415000, 272189.60, 16600000],
  ['99999999-9999-4999-8999-999999999910', '88888888-8888-4888-8888-888888888810', '22222222-2222-4222-8222-222222222201', 3, 1850000, 960177, 5550000],
  ['99999999-9999-4999-8999-999999999911', '88888888-8888-4888-8888-888888888811', '22222222-2222-4222-8222-222222222203', 35, 400000, 264184, 14000000],
  ['99999999-9999-4999-8999-999999999912', '88888888-8888-4888-8888-888888888812', '22222222-2222-4222-8222-222222222204', 24, 415000, 272189.60, 9960000],
  ['99999999-9999-4999-8999-999999999913', '88888888-8888-4888-8888-888888888813', '22222222-2222-4222-8222-222222222202', 2, 2100000, 1046390, 4200000],
  ['99999999-9999-4999-8999-999999999914', '88888888-8888-4888-8888-888888888814', '22222222-2222-4222-8222-222222222203', 16, 395000, 264184, 6320000],
  ['99999999-9999-4999-8999-999999999915', '88888888-8888-4888-8888-888888888815', '22222222-2222-4222-8222-222222222206', 4, 750000, 330262, 3000000],
  ['99999999-9999-4999-8999-999999999916', '88888888-8888-4888-8888-888888888816', '22222222-2222-4222-8222-222222222205', 3, 680000, 372042, 2040000],
];


test.before(async () => {
  // Baseline deterministik: bersihkan data operasional agar setiap run identik & idempoten.
  const resetTables = [
    'transaction_items', 'transactions', 'hpp_recipe_items', 'hpp_recipes',
    'material_prices', 'expenses', 'ocr_logs', 'products', 'materials',
    'ai_insights', 'forecasts', 'chat_logs', 'audit_logs', 'idempotency_keys',
  ];
  for (const table of resetTables) {
    await query(`DELETE FROM ${table}`).catch(() => {});
  }
  // Expenses dikosongkan (bukan diisi fixture) agar test riwayat/urutan pengeluaran deterministik.
  // Cache & counter Redis dibersihkan agar run berikutnya tidak membaca data basi/rate-limit lama.
  for (const client of [cacheRedis, securityRedis]) {
    for (let attempt = 0; attempt < 20 && client && client.status !== 'ready'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (client && client.status === 'ready') {
      await client.flushdb().catch(() => {});
    }
  }
  await query(
    'DELETE FROM users WHERE id = ANY($1::uuid[])',
    [FIXTURE_USERS.map((row) => row[0])],
  ).catch(() => {});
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
  for (const row of FIXTURE_EXPENSES) {
    await query(
      'INSERT INTO expenses (id, kode_pengeluaran, tanggal, toko, kategori, total, sumber, status_verifikasi, bukti_url, data_origin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING',
      row,
    );
  }
  for (const row of FIXTURE_MATERIAL_PRICES) {
    await query(
      'INSERT INTO material_prices (id, material_id, expense_id, tanggal, harga_per_satuan, qty_beli, sumber, data_origin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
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
  for (const row of FIXTURE_TRANSACTIONS) {
    await query(
      'INSERT INTO transactions (id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim, total, total_hpp, laba_kotor, metode_bayar, status_bayar, data_origin, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING',
      row,
    );
  }
  for (const row of FIXTURE_TRANSACTION_ITEMS) {
    await query(
      'INSERT INTO transaction_items (id, transaction_id, product_id, qty, harga_satuan, hpp_snapshot, subtotal) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
      row,
    );
  }
});




test('1. Health check minimal publik tanpa metadata internal', async () => {

  const { status, json } = await api('/health');
  assert.equal(status, 200);
  assert.deepEqual(json, { status: 'ok' }, 'health publik hanya status minimal');
});

test('2. Autentikasi RBAC owner & cashier dengan bcrypt/JWT serta penolakan UNAUTHORIZED', async () => {
  const bad = await api('/auth/login', {
    method: 'POST',
    body: { email: ephemeralOwner.email, password: `WrongPass_${crypto.randomBytes(4).toString('hex')}` },
  });
  assert.equal(bad.status, 401);
  assert.equal(bad.json.code, 'UNAUTHORIZED');
  resetLoginRateLimit();

  const ownerLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: ephemeralOwner.email, password: ephemeralOwner.password },
  });
  assert.equal(ownerLogin.status, 201);
  assert.equal(ownerLogin.json.data.user.nama, ephemeralOwner.nama);
  assert.equal(ownerLogin.json.data.user.role, 'owner');
  ownerToken = ownerLogin.json.data.csrf_token;

  const cashierLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: ephemeralCashier.email, password: ephemeralCashier.password },
  });
  assert.equal(cashierLogin.status, 201);
  assert.equal(cashierLogin.json.data.user.role, 'cashier');
  cashierToken = cashierLogin.json.data.csrf_token;

  // Kasir dilarang mengakses endpoint dashboard pemilik
  const forbidden = await api('/dashboard/summary', { token: cashierToken });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.json.code, 'FORBIDDEN');
});

test('3. Kesesuaian kalkulasi HPP dinamis dengan golden test Python', async () => {
  const calc = calculateHpp({
    items: [
      { nama: 'Kain Mori', pemakaian_qty: 2.5, harga_wma: 42000, susut_persen: 4, jumlah_celup: 1 },
      { nama: 'Lilin Malam', pemakaian_qty: 0.85, harga_wma: 66000, susut_persen: 5, jumlah_celup: 1 },
      { nama: 'Indigosol', pemakaian_qty: 0.12, harga_wma: 340000, susut_persen: 3, jumlah_celup: 3 },
    ],
    m_canting: 2.5,
    u_canting: 150000,
    u_warna: 110000,
    u_lorod: 60000,
    biaya_energi: 72000,
    biaya_kemasan: 40000,
    nilai_perolehan: 1500000,
    nilai_sisa: 150000,
    umur_pakai: 150,
    alokasi_alat: 1.0,
    yield_qty: 1.0,
    m_target: 0.47,
  });
  assert.equal(calc.bb, 294177);
  assert.equal(calc.tkl, 545000);
  assert.equal(calc.bop, 121000);
  assert.equal(calc.hpp_unit, 960177);
  assert.equal(calc.harga_saran, 1811654.72);

  const matsRes = await api('/materials', { token: ownerToken });
  assert.equal(matsRes.status, 200);
  const byId = new Map(matsRes.json.data.materials.map((m) => [m.id, m]));
  const expectedLiveCalc = calculateHpp({
    items: [
      {
        nama: byId.get('33333333-3333-4333-8333-333333333301').nama,
        pemakaian_qty: 2.5,
        harga_wma: byId.get('33333333-3333-4333-8333-333333333301').harga_rata_rata_tertimbang,
        susut_persen: 4,
        jumlah_celup: 1,
      },
      {
        nama: byId.get('33333333-3333-4333-8333-333333333302').nama,
        pemakaian_qty: 0.85,
        harga_wma: byId.get('33333333-3333-4333-8333-333333333302').harga_rata_rata_tertimbang,
        susut_persen: 5,
        jumlah_celup: 1,
      },
      {
        nama: byId.get('33333333-3333-4333-8333-333333333305').nama,
        pemakaian_qty: 0.12,
        harga_wma: byId.get('33333333-3333-4333-8333-333333333305').harga_rata_rata_tertimbang,
        susut_persen: 3,
        jumlah_celup: 3,
      },
    ],
    m_canting: 2.5,
    u_canting: 150000,
    u_warna: 110000,
    u_lorod: 60000,
    biaya_energi: 72000,
    biaya_kemasan: 40000,
    nilai_perolehan: 1500000,
    nilai_sisa: 150000,
    umur_pakai: 150,
    alokasi_alat: 1.0,
    yield_qty: 1.0,
    m_target: 0.47,
  });

  const apiCalc = await api('/hpp/calculate', {
    method: 'POST',
    token: ownerToken,
    body: {
      yield_qty: 1,
      m_target: 0.47,
      m_canting: 2.5,
      u_canting: 150000,
      u_warna: 110000,
      u_lorod: 60000,
      biaya_energi: 72000,
      biaya_kemasan: 40000,
      nilai_perolehan: 1500000,
      nilai_sisa: 150000,
      umur_pakai: 150,
      alokasi_alat: 1.0,
      items: [
        { material_id: '33333333-3333-4333-8333-333333333301', pemakaian_qty: 2.5, susut_persen: 4, jumlah_celup: 1 },
        { material_id: '33333333-3333-4333-8333-333333333302', pemakaian_qty: 0.85, susut_persen: 5, jumlah_celup: 1 },
        { material_id: '33333333-3333-4333-8333-333333333305', pemakaian_qty: 0.12, susut_persen: 3, jumlah_celup: 3 },
      ],
    },
  });
  assert.equal(apiCalc.status, 200);
  assert.equal(apiCalc.json.data.breakdown.hpp_unit, expectedLiveCalc.hpp_unit);
});

test('4. Proteksi POS harga di bawah HPP, transaksi valid, dan pembersihan uji', async () => {
  const blocked = await api('/transactions', {
    method: 'POST',
    token: cashierToken,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Uji Coba Di Bawah HPP',
      metode_bayar: 'tunai',
      status_bayar: 'lunas',
      confirm_below_hpp: false,
      items: [
        {
          product_id: '22222222-2222-4222-8222-222222222201',
          qty: 1,
          harga_satuan: 900000,
        },
      ],
    },
  });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.json.code, 'VALIDATION_ERROR');
  assert.equal(blocked.json.data.below_hpp_warning, true);

  const created = await api('/transactions', {
    method: 'POST',
    token: cashierToken,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Uji Integrasi POS #01',
      metode_bayar: 'transfer',
      status_bayar: 'dp',
      tanggal_jatuh_tempo: '2026-12-31',
      confirm_below_hpp: false,
      items: [
        {
          product_id: '22222222-2222-4222-8222-222222222201',
          qty: 1,
          harga_satuan: 1850000,
        },
      ],
    },
  });
  assert.equal(created.status, 201);
  const trxId = created.json.data.transaction.id;

  const patched = await api(`/transactions/${trxId}/status`, {
    method: 'PATCH',
    token: cashierToken,
    body: { status_bayar: 'lunas' },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.data.transaction.status_bayar, 'lunas');

  // Kembalikan stok dan hapus baris uji agar data seed tetap bersih
  await query('DELETE FROM transactions WHERE id = $1', [trxId]);
  await query('UPDATE products SET stok_tersedia = stok_tersedia + 1 WHERE id = $1', [
    '22222222-2222-4222-8222-222222222201',
  ]);
});

test('5. Kamus Data 18 tabel, metrik Arus Kas & Insight, dan endpoint kanonik AI/RAG/Forecast', async () => {
  const dict = await api('/dictionary', { token: ownerToken });
  assert.equal(dict.status, 200);
  assert.equal(dict.json.data.tables.length, 18);
  const dictNames = dict.json.data.tables.map((t) => t.nama_tabel);
  assert.ok(dictNames.includes('audit_logs'), 'audit_logs wajib ada di kamus');
  assert.ok(dictNames.includes('idempotency_keys'), 'idempotency_keys wajib ada di kamus');
  assert.ok(dict.json.data.tables.every((t) => Number.isInteger(t.jumlah_baris) && t.jumlah_baris >= 0));

  const dash = await api('/dashboard/summary?data_origin=ASLI', { token: ownerToken });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.data.kpi.omzet > 0);
  assert.equal(typeof dash.json.data.kpi.kas_masuk_diterima, 'number');
  assert.equal(typeof dash.json.data.kpi.piutang_tertunda, 'number');
  assert.equal(typeof dash.json.data.kpi.transfer_total, 'number');
  assert.equal(typeof dash.json.data.kpi.tunai_total, 'number');
  assert.ok(Array.isArray(dash.json.data.business_insights) && dash.json.data.business_insights.length >= 4);

  const chatRes = await api('/ai/chat', {
    method: 'POST',
    token: ownerToken,
    body: { pertanyaan: 'Apa resep masakan ayam goreng?' },
  });
  assert.equal(chatRes.status, 201);
  assert.equal(chatRes.json.data.chat_log.ditolak_luar_konteks, true);
  await query('DELETE FROM chat_logs WHERE id = $1', [chatRes.json.data.chat_log.id]);

  const weeklyRes = await api('/ai/insights/generate', {
    method: 'POST',
    token: ownerToken,
    body: { periode: 'Uji Integrasi Mingguan', data_origin: 'ASLI' },
  });
  assert.equal(weeklyRes.status, 201);
  assert.ok(weeklyRes.json.data.insight.isi_json.ringkasan);
  await query('DELETE FROM ai_insights WHERE id = $1', [weeklyRes.json.data.insight.id]);

  const fcRes = await api('/forecasts/run', {
    method: 'POST',
    token: ownerToken,
    body: { periode: 'Uji Integrasi Forecast', data_origin: 'SINTETIS', lead_time_hari: 3 },
  });
  assert.equal(fcRes.status, 201);
  assert.ok(fcRes.json.data.forecasts.length >= 2);
  await query('DELETE FROM forecasts WHERE periode = $1', ['Uji Integrasi Forecast']);
});

test('6. Health probe AI & Streamlit, OCR scan (/expenses/scan), simpan expense WMA, dan upload gambar produk', async () => {
  const [stRes, aiHealthRes] = await Promise.all([
    api('/health/streamlit', { token: ownerToken }),
    api('/health/ai'),
  ]);
  assert.equal(stRes.status, 200);
  assert.equal(typeof stRes.json.data.reachable, 'boolean');
  assert.ok(stRes.json.data.url);

  assert.equal(aiHealthRes.status, 200);
  assert.equal(typeof aiHealthRes.json.data.reachable, 'boolean');
  assert.equal(aiHealthRes.json.data.ocr_endpoint, '/internal/v1/ocr');

  const samplePng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  // Uji alias /expenses/scan (mengembalikan hasil AI OCR atau draf fallback ramah tanpa raw 'fetch failed')
  const ocrForm = new FormData();
  ocrForm.append('file', new Blob([samplePng], { type: 'image/png' }), 'nota-uji.png');
  const ocrRes = await api('/expenses/scan', {
    method: 'POST',
    token: ownerToken,
    formData: ocrForm,
  });
  assert.equal(ocrRes.status, 200);
  assert.ok(ocrRes.json.data.ocr_log_id);
  assert.ok(Array.isArray(ocrRes.json.data.items) && ocrRes.json.data.items.length >= 1);
  if (ocrRes.json.data.fallback_reason) {
    assert.equal(ocrRes.json.data.fallback_reason.toLowerCase().includes('fetch failed'), false);
  }

  // Simpan pengeluaran terverifikasi beserta penautan ocr_logs dan pembaruan WMA materials
  const matRowsRes = await api('/materials', { token: ownerToken });
  const moriMat = matRowsRes.json.data.materials.find((m) => m.kategori_bahan === 'kain_mori');
  assert.ok(moriMat);
  const origMoriStock = Number(moriMat.stok_saat_ini);
  const origMoriWma = Number(moriMat.harga_rata_rata_tertimbang);

  let createdExpenseId = null;
  try {
    const saveExp = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'Toko Uji Integrasi OCR',
        tanggal: '2026-11-22',
        kategori: 'bahan_baku',
        total: 430000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        ocr_log_id: ocrRes.json.data.ocr_log_id,
        items: [
          {
            material_id: moriMat.id,
            nama_bahan: moriMat.nama,
            qty: 10,
            satuan: moriMat.satuan,
            harga_satuan: 43000,
          },
        ],
      },
    });
    assert.equal(saveExp.status, 201);
    createdExpenseId = saveExp.json.data.expense.id;
    assert.equal(saveExp.json.data.wma_updates.length, 1);

    const ocrRowCheck = await query('SELECT model_config FROM ocr_logs WHERE id = $1 LIMIT 1', [
      ocrRes.json.data.ocr_log_id,
    ]);
    assert.ok(['config_a_tesseract', 'config_b_gemini_vision'].includes(ocrRowCheck.rows[0]?.model_config));

    const expListRes = await api('/expenses', { token: ownerToken });
    assert.equal(expListRes.status, 200);
    const savedListedExp = expListRes.json.data.expenses.find((x) => x.id === createdExpenseId);
    assert.ok(savedListedExp);
    assert.ok(Array.isArray(savedListedExp.items) && savedListedExp.items.length >= 1);
    assert.ok(savedListedExp.ocr_summary);
  } finally {
    if (createdExpenseId) {
      await api(`/expenses/${createdExpenseId}`, { method: 'DELETE', token: ownerToken }).catch(() => {});
      await query('DELETE FROM material_prices WHERE expense_id = $1', [createdExpenseId]).catch(() => {});
      await query('DELETE FROM ocr_logs WHERE expense_id = $1', [createdExpenseId]).catch(() => {});
      await query('DELETE FROM expenses WHERE id = $1', [createdExpenseId]).catch(() => {});
      await query(
        'UPDATE materials SET stok_saat_ini = $1, harga_rata_rata_tertimbang = $2 WHERE id = $3',
        [origMoriStock, origMoriWma, moriMat.id],
      ).catch(() => {});
    }
    await query('DELETE FROM ocr_logs WHERE id = $1', [ocrRes.json.data.ocr_log_id]).catch(() => {});
  }

  // Kasir dilarang mengunggah gambar master produk
  const forbiddenImgForm = new FormData();
  forbiddenImgForm.append('image', new Blob([samplePng], { type: 'image/png' }), 'produk-uji.png');
  const forbiddenUpload = await api('/products/upload-image', {
    method: 'POST',
    token: cashierToken,
    formData: forbiddenImgForm,
  });
  assert.equal(forbiddenUpload.status, 403);

  // Pemilik berhasil mengunggah gambar produk, menyimpannya ke DB, lalu membersihkan artefak uji
  const imgForm = new FormData();
  imgForm.append('image', new Blob([samplePng], { type: 'image/png' }), 'produk-uji.png');
  const uploadRes = await api('/products/upload-image', {
    method: 'POST',
    token: ownerToken,
    formData: imgForm,
  });
  assert.equal(uploadRes.status, 201);
  const uploadedUrl = uploadRes.json.data.image_url;
  assert.ok(uploadedUrl.startsWith('/uploads/products/'));

  const staticOrigin = baseUrl.replace(/\/api\/v1$/, '');
  const staticCheck = await fetch(`${staticOrigin}${uploadedUrl}`);
  assert.equal(staticCheck.status, 200);

  let createdProductId = null;
  try {
    // Idempotensi: buang sisa product UJI-IMG-2026 dari run sebelumnya (bisa memicu 409).
    await query(
      'DELETE FROM transactions WHERE id IN (SELECT transaction_id FROM transaction_items WHERE product_id IN (SELECT id FROM products WHERE kode_produk = $1))',
      ['UJI-IMG-2026'],
    ).catch(() => {});
    await query('DELETE FROM products WHERE kode_produk = $1', ['UJI-IMG-2026']).catch(() => {});

    const createProd = await api('/products', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_produk: 'UJI-IMG-2026',
        nama: 'Batik Uji Upload Gambar',
        kategori: 'Kain Batik Tulis',
        harga_katalog: 1250000,
        satuan: 'pcs',
        stok_tersedia: 4,
        data_origin: 'ASLI',
        image_url: uploadedUrl,
      },
    });
    assert.equal(createProd.status, 201, JSON.stringify(createProd.json));
    createdProductId = createProd.json.data.product.id;
    assert.equal(createProd.json.data.product.image_url, uploadedUrl);
  } finally {
    await query('DELETE FROM products WHERE kode_produk = $1', ['UJI-IMG-2026']).catch(() => {});
    if (createdProductId) {
      await query('DELETE FROM products WHERE id = $1', [createdProductId]);
    }
    const localFile = path.resolve(__dirname, '..', uploadedUrl.replace(/^\//, ''));
    if (fs.existsSync(localFile)) {
      fs.unlinkSync(localFile);
    }
    // Bersihkan juga object utama (bukan hanya thumbnail) agar tidak ada artefak tersisa.
    const uploadedKey = uploadRes.json.data.image_key;
    const mainFile = path.resolve(__dirname, '..', 'uploads', uploadedKey);
    if (fs.existsSync(mainFile)) {
      try {
        fs.unlinkSync(mainFile);
      } catch (_) {
        // handle Windows dapat ditahan sebentar — artefak uji, bukan data pengguna
      }
    }
  }
});

test('7. Pembaruan stok bahan baku via PUT /materials/:id dan proteksi RBAC kasir', async () => {
  const matListRes = await api('/materials', { token: ownerToken });
  assert.equal(matListRes.status, 200);
  const targetMat = matListRes.json.data.materials[0];
  assert.ok(targetMat);

  const origStock = Number(targetMat.stok_saat_ini);
  const origMin = Number(targetMat.stok_minimum);

  const denied = await api(`/materials/${targetMat.id}`, {
    method: 'PUT',
    token: cashierToken,
    body: { stok_saat_ini: origStock + 5, stok_minimum: origMin },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.json.code, 'FORBIDDEN');

  try {
    const updated = await api(`/materials/${targetMat.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: { stok_saat_ini: origStock + 7.5, stok_minimum: origMin + 2 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.data.material.stok_saat_ini, origStock + 7.5);
    assert.equal(updated.json.data.material.stok_minimum, origMin + 2);
  } finally {
    await api(`/materials/${targetMat.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: { stok_saat_ini: origStock, stok_minimum: origMin },
    });
  }
});

test('8. Filter kalender real-time hari berjalan serta payload all_materials dan catalog_products di dashboard', async () => {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayIso = `${nowWib.getUTCFullYear()}-${String(nowWib.getUTCMonth() + 1).padStart(2, '0')}-${String(nowWib.getUTCDate()).padStart(2, '0')}`;
  const yestWib = new Date(nowWib.getTime() - 86400000);
  const yesterdayIso = `${yestWib.getUTCFullYear()}-${String(yestWib.getUTCMonth() + 1).padStart(2, '0')}-${String(yestWib.getUTCDate()).padStart(2, '0')}`;

  const createdTrx = await api('/transactions', {
    method: 'POST',
    token: cashierToken,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Uji Real-Time Kalender Hari Ini',
      metode_bayar: 'transfer',
      status_bayar: 'lunas',
      // Tanggal eksplisit WIB "hari ini" agar hasil tidak bergantung jam dinding runner (UTC/CI).
      tanggal: todayIso,
      confirm_below_hpp: false,
      items: [
        {
          product_id: '22222222-2222-4222-8222-222222222201',
          qty: 1,
          harga_satuan: 1850000,
        },
      ],
    },
  });
  assert.equal(createdTrx.status, 201);
  const trxId = createdTrx.json.data.transaction.id;

  try {
    const todayDash = await api(
      `/dashboard/summary?data_origin=ASLI&start_date=${todayIso}&end_date=${todayIso}`,
      { token: ownerToken },
    );
    assert.equal(todayDash.status, 200);
    assert.ok(todayDash.json.data.kpi.jumlah_transaksi >= 1);
    assert.ok(todayDash.json.data.kpi.omzet >= 1850000);
    assert.ok(Array.isArray(todayDash.json.data.all_materials) && todayDash.json.data.all_materials.length >= 7);
    assert.ok(Array.isArray(todayDash.json.data.catalog_products) && todayDash.json.data.catalog_products.length >= 6);
    assert.ok(todayDash.json.data.last_updated_at);
    assert.equal(todayDash.json.data.trend_granularity, 'daily');

    const yestDash = await api(
      `/dashboard/summary?data_origin=ASLI&start_date=${yesterdayIso}&end_date=${yesterdayIso}`,
      { token: ownerToken },
    );
    assert.equal(yestDash.status, 200);
    assert.equal(yestDash.json.data.kpi.omzet < todayDash.json.data.kpi.omzet, true);
  } finally {
    await query('DELETE FROM transactions WHERE id = $1', [trxId]);
    await query('UPDATE products SET stok_tersedia = stok_tersedia + 1 WHERE id = $1', [
      '22222222-2222-4222-8222-222222222201',
    ]);
  }
});

test('9. Detail satu per satu & DELETE produk, bahan baku, riwayat harga beserta proteksi konflik FK', async () => {
  const seededProdDetail = await api('/products/22222222-2222-4222-8222-222222222201', { token: ownerToken });
  assert.equal(seededProdDetail.status, 200);
  assert.ok(Array.isArray(seededProdDetail.json.data.product.hpp_recipes));
  assert.ok(seededProdDetail.json.data.product.transaction_count >= 1);

  const conflictProdDelete = await api('/products/22222222-2222-4222-8222-222222222201', {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(conflictProdDelete.status, 409);
  assert.equal(conflictProdDelete.json.code, 'CONFLICT');

  const cashierForbidden = await api('/products/22222222-2222-4222-8222-222222222201', {
    method: 'DELETE',
    token: cashierToken,
  });
  assert.equal(cashierForbidden.status, 403);
  assert.equal(cashierForbidden.json.code, 'FORBIDDEN');

  const tempProd = await api('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_produk: 'UJI-DEL-PRD',
      nama: 'Batik Uji Hapus Sementara',
      kategori: 'Kain Batik Tulis',
      harga_katalog: 950000,
      satuan: 'pcs',
      stok_tersedia: 5,
      data_origin: 'ASLI',
    },
  });
  assert.equal(tempProd.status, 201);
  const tempProdId = tempProd.json.data.product.id;

  const delTempProd = await api(`/products/${tempProdId}`, {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(delTempProd.status, 200);

  const missingProd = await api(`/products/${tempProdId}`, { token: ownerToken });
  assert.equal(missingProd.status, 404);
  assert.equal(missingProd.json.code, 'NOT_FOUND');

  const seededMatDetail = await api('/materials/33333333-3333-4333-8333-333333333301', { token: ownerToken });
  assert.equal(seededMatDetail.status, 200);
  assert.ok(seededMatDetail.json.data.material.linked_recipes.length >= 1);

  const conflictMatDelete = await api('/materials/33333333-3333-4333-8333-333333333301', {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(conflictMatDelete.status, 409);
  assert.equal(conflictMatDelete.json.code, 'CONFLICT');

  const tempMat = await api('/materials', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_bahan: 'UJI-DEL-MAT',
      nama: 'Pewarna Uji Hapus Sementara',
      kategori_bahan: 'pewarna',
      satuan: 'kg',
      stok_saat_ini: 10,
      stok_minimum: 2,
      harga_rata_rata_tertimbang: 100000,
      data_origin: 'ASLI',
    },
  });
  assert.equal(tempMat.status, 201);
  const tempMatId = tempMat.json.data.material.id;

  try {
    const priceOne = await api(`/materials/${tempMatId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 100000, qty_beli: 10, sumber: 'manual', data_origin: 'ASLI' },
    });
    assert.equal(priceOne.status, 201);

    const priceTwo = await api(`/materials/${tempMatId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 140000, qty_beli: 10, sumber: 'manual', data_origin: 'ASLI' },
    });
    assert.equal(priceTwo.status, 201);
    assert.equal(priceTwo.json.data.wma_baru, 120000);

    const pricesRes = await api(`/materials/${tempMatId}/prices`, { token: ownerToken });
    const latestPriceRow = pricesRes.json.data.prices.find((p) => p.harga_per_satuan === 140000);
    assert.ok(latestPriceRow);

    const delPriceRes = await api(`/prices/${latestPriceRow.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delPriceRes.status, 200);
    assert.equal(delPriceRes.json.data.wma_recalculated, true);
    assert.equal(delPriceRes.json.data.wma_baru, 100000);

    const delTempMat = await api(`/materials/${tempMatId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delTempMat.status, 200);

    const missingMat = await api(`/materials/${tempMatId}`, { token: ownerToken });
    assert.equal(missingMat.status, 404);
  } finally {
    await query('DELETE FROM materials WHERE id = $1', [tempMatId]);
  }
});

test('10. Edit lengkap Produk Katalog (PUT /products/:id) dan Riwayat Harga Bahan (PUT /prices/:id) dengan hitung ulang WMA', async () => {
  // Buat produk sementara lalu ubah seluruh atribut katalognya
  const tempProdRes = await api('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_produk: 'UJI-EDT-01',
      nama: 'Batik Uji Awal Edit',
      kategori: 'Kain Batik Tulis',
      harga_katalog: 1100000,
      satuan: 'pcs',
      stok_tersedia: 4,
      data_origin: 'ASLI',
      image_url: '/products/sekar-jagad.svg',
    },
  });
  assert.equal(tempProdRes.status, 201);
  const tempProdId = tempProdRes.json.data.product.id;

  let tempMatAId = null;
  let tempMatBId = null;

  try {
    // Kasir ditolak mengedit produk
    const deniedProdEdit = await api(`/products/${tempProdId}`, {
      method: 'PUT',
      token: cashierToken,
      body: { nama: 'Diubah Kasir' },
    });
    assert.equal(deniedProdEdit.status, 403);
    assert.equal(deniedProdEdit.json.code, 'FORBIDDEN');

    // Kode produk duplikat ditolak
    const dupCodeRes = await api(`/products/${tempProdId}`, {
      method: 'PUT',
      token: ownerToken,
      body: { kode_produk: 'PRD-BTK-01' },
    });
    assert.equal(dupCodeRes.status, 400);
    assert.equal(dupCodeRes.json.code, 'VALIDATION_ERROR');

    // Update lengkap produk oleh pemilik
    const updatedProd = await api(`/products/${tempProdId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        kode_produk: 'UJI-EDT-02',
        nama: 'Selendang Sutra Uji Teredit',
        kategori: 'Selendang',
        harga_katalog: 1350000,
        stok_tersedia: 9,
        satuan: 'lembar',
        image_url: '/products/selendang-sutra.svg',
      },
    });
    assert.equal(updatedProd.status, 200);
    const pData = updatedProd.json.data.product;
    assert.equal(pData.kode_produk, 'UJI-EDT-02');
    assert.equal(pData.nama, 'Selendang Sutra Uji Teredit');
    assert.equal(pData.kategori, 'Selendang');
    assert.equal(pData.harga_katalog, 1350000);
    assert.equal(pData.stok_tersedia, 9);
    assert.equal(pData.satuan, 'lembar');
    assert.equal(pData.image_url, '/products/selendang-sutra.svg');

    // Uji edit riwayat harga bahan + hitung ulang WMA otomatis pada dua bahan sementara
    const matARes = await api('/materials', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_bahan: 'UJI-MP-A',
        nama: 'Bahan Uji WMA A',
        kategori_bahan: 'pewarna',
        satuan: 'kg',
        stok_saat_ini: 10,
        stok_minimum: 2,
        harga_rata_rata_tertimbang: 100000,
        data_origin: 'ASLI',
      },
    });
    assert.equal(matARes.status, 201);
    tempMatAId = matARes.json.data.material.id;

    const matBRes = await api('/materials', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_bahan: 'UJI-MP-B',
        nama: 'Bahan Uji WMA B',
        kategori_bahan: 'pewarna',
        satuan: 'kg',
        stok_saat_ini: 5,
        stok_minimum: 2,
        harga_rata_rata_tertimbang: 80000,
        data_origin: 'ASLI',
      },
    });
    assert.equal(matBRes.status, 201);
    tempMatBId = matBRes.json.data.material.id;

    await api(`/materials/${tempMatAId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 100000, qty_beli: 10, tanggal: '2026-11-10', sumber: 'manual', data_origin: 'ASLI' },
    });
    await api(`/materials/${tempMatAId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 140000, qty_beli: 10, tanggal: '2026-11-15', sumber: 'manual', data_origin: 'ASLI' },
    });

    const listPricesA = await api(`/materials/${tempMatAId}/prices`, { token: ownerToken });
    const targetPriceRow = listPricesA.json.data.prices.find((x) => x.harga_per_satuan === 140000);
    assert.ok(targetPriceRow);

    // Kasir ditolak mengedit riwayat harga
    const deniedPriceEdit = await api(`/prices/${targetPriceRow.id}`, {
      method: 'PUT',
      token: cashierToken,
      body: { harga_per_satuan: 200000 },
    });
    assert.equal(deniedPriceEdit.status, 403);

    // Pemilik mengubah harga menjadi 200000 (qty 10) -> WMA baru = (10*100000 + 10*200000)/20 = 150000
    const editedPrice = await api(`/prices/${targetPriceRow.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        material_id: tempMatAId,
        tanggal: '2026-11-22',
        harga_per_satuan: 200000,
        qty_beli: 10,
        sumber: 'OCR',
      },
    });
    assert.equal(editedPrice.status, 200);
    assert.equal(editedPrice.json.data.price.sumber, 'ocr');
    assert.equal(editedPrice.json.data.wma_baru, 150000);

    const checkMatA = await api(`/materials/${tempMatAId}`, { token: ownerToken });
    assert.equal(checkMatA.json.data.material.harga_rata_rata_tertimbang, 150000);

    // Pindahkan entri ke bahan B dan cek WMA kedua bahan terhitung ulang
    const movedPrice = await api(`/prices/${targetPriceRow.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        material_id: tempMatBId,
        harga_per_satuan: 90000,
        qty_beli: 5,
        sumber: 'SEED',
      },
    });
    assert.equal(movedPrice.status, 200);
    assert.equal(movedPrice.json.data.material_id, tempMatBId);
    assert.equal(movedPrice.json.data.wma_baru, 90000);

    const checkMatAAfterMove = await api(`/materials/${tempMatAId}`, { token: ownerToken });
    assert.equal(checkMatAAfterMove.json.data.material.harga_rata_rata_tertimbang, 100000);
  } finally {
    await query('DELETE FROM products WHERE id = $1', [tempProdId]);
    if (tempMatAId) await query('DELETE FROM materials WHERE id = $1', [tempMatAId]);
    if (tempMatBId) await query('DELETE FROM materials WHERE id = $1', [tempMatBId]);
  }
});

test('11. Penambahan otomatis kategori kustom dan bahan baku baru + WMA dari verifikasi pengeluaran/OCR (/expenses)', async () => {
  let exp1Id = null;
  let exp2Id = null;
  let autoMatId = null;

  try {
    const firstExp = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'CV Kemasan Jaya Probolinggo',
        tanggal: '2026-11-22',
        kategori: 'kemasan_eksklusif',
        total: 250000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            material_id: null,
            nama_item: 'Box Kemasan Batik Kraft',
            kategori_bahan: 'kemasan_eksklusif',
            qty: 20,
            satuan: 'pcs',
            harga_satuan: 12500,
          },
        ],
      },
    });
    assert.equal(firstExp.status, 201);
    exp1Id = firstExp.json.data.expense.id;
    assert.equal(firstExp.json.data.expense.kategori, 'kemasan_eksklusif');
    assert.equal(firstExp.json.data.created_materials.length, 1);
    autoMatId = firstExp.json.data.created_materials[0].id;
    assert.equal(firstExp.json.data.created_materials[0].nama, 'Box Kemasan Batik Kraft');
    assert.equal(firstExp.json.data.created_materials[0].kategori_bahan, 'kemasan_eksklusif');
    assert.equal(firstExp.json.data.created_materials[0].stok_saat_ini, 20);
    assert.equal(firstExp.json.data.created_materials[0].harga_rata_rata_tertimbang, 12500);

    // Pastikan muncul di /materials dan /materials/:id/prices
    const matListRes = await api('/materials', { token: ownerToken });
    const foundMat = matListRes.json.data.materials.find((m) => m.id === autoMatId);
    assert.ok(foundMat);
    assert.equal(foundMat.harga_rata_rata_tertimbang, 12500);

    const priceListRes = await api(`/materials/${autoMatId}/prices`, { token: ownerToken });
    assert.equal(priceListRes.json.data.prices.length, 1);
    assert.equal(priceListRes.json.data.prices[0].harga_per_satuan, 12500);

    // Simpan nota kedua dengan item yang sama (tanpa material_id): tidak membuat duplikat, melainkan memperbarui WMA & stok
    const secondExp = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'CV Kemasan Jaya Probolinggo',
        tanggal: '2026-11-22',
        kategori: 'kemasan_eksklusif',
        total: 350000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_bahan: 'Box Kemasan Batik Kraft',
            qty: 20,
            satuan: 'pcs',
            harga_satuan: 17500,
          },
        ],
      },
    });
    assert.equal(secondExp.status, 201);
    exp2Id = secondExp.json.data.expense.id;
    assert.equal(secondExp.json.data.created_materials.length, 0);
    assert.equal(secondExp.json.data.wma_updates[0].wma_baru, 15000);
    assert.equal(secondExp.json.data.wma_updates[0].stok_baru, 40);
  } finally {
    if (exp1Id) {
      await query('DELETE FROM material_prices WHERE expense_id = $1', [exp1Id]);
      await query('DELETE FROM ocr_logs WHERE expense_id = $1', [exp1Id]);
      await query('DELETE FROM expenses WHERE id = $1', [exp1Id]);
    }
    if (exp2Id) {
      await query('DELETE FROM material_prices WHERE expense_id = $1', [exp2Id]);
      await query('DELETE FROM ocr_logs WHERE expense_id = $1', [exp2Id]);
      await query('DELETE FROM expenses WHERE id = $1', [exp2Id]);
    }
    if (autoMatId) {
      await query('DELETE FROM materials WHERE id = $1', [autoMatId]);
    }
  }
});

test('12. Urutan teratas Riwayat Pengeluaran terbaru, CRUD PUT/DELETE /expenses/:id + rollback stok/WMA, & pemisahan Laba Bersih OPEX vs bahan baku', async () => {
  const dashBefore = await api('/dashboard/summary?data_origin=ASLI', { token: ownerToken });
  assert.equal(dashBefore.status, 200);
  const netProfitBefore = dashBefore.json.data.kpi.laba_bersih;
  const opexBefore = dashBefore.json.data.kpi.biaya_operasional;
  const belanjaBahanBefore = dashBefore.json.data.kpi.belanja_bahan_baku;

  let createdExpId = null;
  let tempMatId = null;

  try {
    // Simpan pengeluaran bahan_baku bertanggal nota lampau (2024-05-15)
    const createRes = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'Toko Uji Riwayat Teratas',
        tanggal: '2024-05-15',
        kategori: 'bahan_baku',
        total: 500000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_item: 'Kain Uji CRUD Pengeluaran',
            kategori_bahan: 'kain_mori',
            qty: 10,
            satuan: 'meter',
            harga_satuan: 50000,
          },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    createdExpId = createRes.json.data.expense.id;
    tempMatId = createRes.json.data.created_materials[0]?.id;
    assert.ok(tempMatId);

    // Pastikan muncul di indeks pertama daftar riwayat meskipun tanggal nota 2024-05-15
    const listRes = await api('/expenses', { token: ownerToken });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.expenses[0].id, createdExpId);

    // Pastikan Laba Bersih dan Biaya Operasional tidak terpotong ganda oleh belanja bahan baku
    const dashAfterBahan = await api('/dashboard/summary?data_origin=ASLI', { token: ownerToken });
    assert.equal(dashAfterBahan.status, 200);
    assert.equal(dashAfterBahan.json.data.kpi.belanja_bahan_baku, belanjaBahanBefore + 500000);
    assert.equal(dashAfterBahan.json.data.kpi.biaya_operasional, opexBefore);
    assert.equal(dashAfterBahan.json.data.kpi.laba_bersih, netProfitBefore);

    // Ambil detail GET /expenses/:id
    const detailRes = await api(`/expenses/${createdExpId}`, { token: ownerToken });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.data.expense.items.length, 1);

    // Edit pengeluaran (PUT /expenses/:id): qty menjadi 15, harga_satuan menjadi 60000
    const editRes = await api(`/expenses/${createdExpId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        toko: 'Toko Uji Riwayat Teredit',
        status_verifikasi: 'perlu_verifikasi',
        items: [
          {
            material_id: tempMatId,
            nama_bahan: 'Kain Uji CRUD Pengeluaran',
            kategori_bahan: 'kain_mori',
            qty: 15,
            satuan: 'meter',
            harga_satuan: 60000,
          },
        ],
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.json.data.expense.toko, 'Toko Uji Riwayat Teredit');
    assert.equal(editRes.json.data.expense.total, 900000);
    assert.equal(editRes.json.data.expense.status_verifikasi, 'perlu_verifikasi');

    const matAfterEdit = await api(`/materials/${tempMatId}`, { token: ownerToken });
    assert.equal(matAfterEdit.json.data.material.stok_saat_ini, 15);
    assert.equal(matAfterEdit.json.data.material.harga_rata_rata_tertimbang, 60000);

    // Kasir ditolak menghapus pengeluaran
    const deniedDelete = await api(`/expenses/${createdExpId}`, {
      method: 'DELETE',
      token: cashierToken,
    });
    assert.equal(deniedDelete.status, 403);

    // Pemilik menghapus pengeluaran -> 404 setelahnya dan stok bahan dikembalikan ke 0
    const delRes = await api(`/expenses/${createdExpId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delRes.status, 200);

    const missingExp = await api(`/expenses/${createdExpId}`, { token: ownerToken });
    assert.equal(missingExp.status, 404);
    createdExpId = null;

    const matAfterDelete = await api(`/materials/${tempMatId}`, { token: ownerToken });
    assert.equal(matAfterDelete.json.data.material.stok_saat_ini, 0);
  } finally {
    if (createdExpId) {
      await query('DELETE FROM material_prices WHERE expense_id = $1', [createdExpId]);
      await query('DELETE FROM ocr_logs WHERE expense_id = $1', [createdExpId]);
      await query('DELETE FROM expenses WHERE id = $1', [createdExpId]);
    }
    if (tempMatId) {
      await query('DELETE FROM materials WHERE id = $1', [tempMatId]);
    }
  }
});

test('13. Filter & pencarian GET /api/v1/expenses (q kode/toko/item bahan, sumber, status_verifikasi, kategori, rentang tanggal hari berjalan, & validasi Joi)', async () => {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayWib = `${nowWib.getUTCFullYear()}-${String(nowWib.getUTCMonth() + 1).padStart(2, '0')}-${String(nowWib.getUTCDate()).padStart(2, '0')}`;

  let expOcrId = null;
  let expManualId = null;
  let tempMat1Id = null;
  let tempMat2Id = null;

  try {
    const res1 = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'CV Filter Kemasan Solo',
        tanggal: todayWib,
        kategori: 'uji_filter_kemasan',
        total: 100000,
        sumber: 'ocr',
        status_verifikasi: 'perlu_verifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_item: 'Kotak Batik Uji Filter 13',
            kategori_bahan: 'kemasan',
            qty: 4,
            satuan: 'box',
            harga_satuan: 25000,
          },
        ],
      },
    });
    assert.equal(res1.status, 201);
    expOcrId = res1.json.data.expense.id;
    const expOcrKode = res1.json.data.expense.kode_pengeluaran;
    tempMat1Id = res1.json.data.created_materials[0]?.id;

    const res2 = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'Toko Filter Listrik Lama',
        tanggal: '2024-06-10',
        kategori: 'operasional',
        total: 75000,
        sumber: 'manual',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_item: 'Token Listrik Uji Filter 13',
            kategori_bahan: 'operasional',
            qty: 1,
            satuan: 'paket',
            harga_satuan: 75000,
          },
        ],
      },
    });
    assert.equal(res2.status, 201);
    expManualId = res2.json.data.expense.id;
    tempMat2Id = res2.json.data.created_materials[0]?.id;

    // 1. Cari lewat kode pengeluaran (?q=)
    const byCode = await api(`/expenses?q=${encodeURIComponent(expOcrKode)}`, { token: ownerToken });
    assert.equal(byCode.status, 200);
    assert.equal(byCode.json.data.expenses.length, 1);
    assert.equal(byCode.json.data.expenses[0].id, expOcrId);

    // 2. Cari lewat nama item bahan di dalam nota (?search=)
    const byItem = await api(`/expenses?search=${encodeURIComponent('Kotak Batik Uji Filter 13')}`, {
      token: ownerToken,
    });
    assert.equal(byItem.status, 200);
    assert.ok(byItem.json.data.expenses.some((e) => e.id === expOcrId));
    assert.ok(!byItem.json.data.expenses.some((e) => e.id === expManualId));

    // 3. Gabungan filter sumber, status_verifikasi, dan kategori + validasi summary
    const combo = await api(
      '/expenses?sumber=ocr&status_verifikasi=perlu_verifikasi&kategori=uji_filter_kemasan',
      { token: ownerToken },
    );
    assert.equal(combo.status, 200);
    assert.equal(combo.json.data.expenses.length, 1);
    assert.equal(combo.json.data.expenses[0].id, expOcrId);
    assert.equal(combo.json.data.summary.total_count, 1);
    assert.equal(combo.json.data.summary.total_nominal, 100000);
    assert.equal(combo.json.data.summary.perlu_verifikasi_count, 1);

    // 4. Filter rentang tanggal hari berjalan WIB
    const todayRange = await api(`/expenses?start_date=${todayWib}&end_date=${todayWib}`, {
      token: ownerToken,
    });
    assert.equal(todayRange.status, 200);
    assert.ok(todayRange.json.data.expenses.some((e) => e.id === expOcrId));
    assert.ok(!todayRange.json.data.expenses.some((e) => e.id === expManualId));

    // 5. Filter rentang tanggal terbalik tetap di-swap dan menjaring 2024-06-10
    const swappedRange = await api('/expenses?start_date=2024-06-15&end_date=2024-06-01', {
      token: ownerToken,
    });
    assert.equal(swappedRange.status, 200);
    assert.ok(swappedRange.json.data.expenses.some((e) => e.id === expManualId));

    // 6. available_categories tetap menyertakan kategori dinamis meski daftar sedang difilter kategori lain
    const filteredOp = await api('/expenses?kategori=operasional', { token: ownerToken });
    assert.equal(filteredOp.status, 200);
    assert.ok(filteredOp.json.data.available_categories.includes('uji_filter_kemasan'));

    // 7. Validasi Joi query menolak sumber & tanggal kalender tidak valid
    const badSumber = await api('/expenses?sumber=invalid_source', { token: ownerToken });
    assert.equal(badSumber.status, 400);
    assert.equal(badSumber.json.code, 'VALIDATION_ERROR');

    const badDate = await api('/expenses?start_date=2026-99-99', { token: ownerToken });
    assert.equal(badDate.status, 400);
    assert.equal(badDate.json.code, 'VALIDATION_ERROR');
  } finally {
    for (const id of [expOcrId, expManualId]) {
      if (id) {
        await query('DELETE FROM material_prices WHERE expense_id = $1', [id]);
        await query('DELETE FROM ocr_logs WHERE expense_id = $1', [id]);
        await query('DELETE FROM expenses WHERE id = $1', [id]);
      }
    }
    for (const matId of [tempMat1Id, tempMat2Id]) {
      if (matId) {
        await query('DELETE FROM materials WHERE id = $1', [matId]);
      }
    }
  }
});

test('14. Audit seluruh rute Edit (PUT) & Hapus (DELETE) Express dan CRUD penuh transaksi POS, resep HPP, master bahan, & riwayat harga', async () => {
  // 1. Verifikasi seluruh route PUT & DELETE penting terdaftar pada router Express
  const registeredRoutes = [];
  for (const layer of app._router.stack) {
    if (layer.name === 'router' && layer.regexp && layer.handle?.stack) {
      const prefixMatch = layer.regexp.source
        .replace(/\\\/\?\(\?=\\\/\|\$\)/g, '')
        .replace(/\\\//g, '/')
        .replace(/^\^/, '');
      for (const sub of layer.handle.stack) {
        if (sub.route) {
          const methods = Object.keys(sub.route.methods).map((m) => m.toUpperCase());
          registeredRoutes.push({ path: `${prefixMatch}${sub.route.path}`, methods });
        }
      }
    }
  }
  const hasRoute = (path, method) =>
    registeredRoutes.some((r) => r.path === path && r.methods.includes(method));

  assert.ok(hasRoute('/api/v1/expenses/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/expenses/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/materials/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/materials/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/products/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/products/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/prices/:id', 'GET'));
  assert.ok(hasRoute('/api/v1/prices/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/prices/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/transactions/:id', 'GET'));
  assert.ok(hasRoute('/api/v1/transactions/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/transactions/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/hpp/recipes/:id', 'GET'));
  assert.ok(hasRoute('/api/v1/hpp/recipes/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/hpp/recipes/:id', 'DELETE'));

  const prodList = await api('/products', { token: ownerToken });
  const matList = await api('/materials', { token: ownerToken });
  const targetProd = prodList.json.data.products[0];
  const initialStock = Number(targetProd.stok_tersedia);

  let tempTrxId = null;
  let tempRecipeId = null;
  let tempMatId = null;
  let tempRecipeProductId = null;

  try {
    // 2. Uji lengkap Transaksi POS: POST -> GET -> PUT -> DELETE + pemulihan stok
    const createTrx = await api('/transactions', {
      method: 'POST',
      token: ownerToken,
      body: {
        pelanggan_tipe: 'B2C',
        nama_pelanggan_anonim: 'Uji CRUD POS Sementara',
        metode_bayar: 'tunai',
        status_bayar: 'dp',
        tanggal_jatuh_tempo: '2026-12-31',
        data_origin: 'SINTETIS',
        confirm_below_hpp: true,
        items: [{ product_id: targetProd.id, qty: 2, harga_satuan: targetProd.harga_katalog }],
      },
    });
    assert.equal(createTrx.status, 201);
    tempTrxId = createTrx.json.data.transaction.id;

    const getTrx = await api(`/transactions/${tempTrxId}`, { token: ownerToken });
    assert.equal(getTrx.status, 200);

    const putTrx = await api(`/transactions/${tempTrxId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        nama_pelanggan_anonim: 'Uji CRUD POS Diperbarui',
        pelanggan_tipe: 'B2B',
        metode_bayar: 'transfer',
        status_bayar: 'lunas',
      },
    });
    assert.equal(putTrx.status, 200);
    assert.equal(putTrx.json.data.transaction.nama_pelanggan_anonim, 'Uji CRUD POS Diperbarui');
    assert.equal(putTrx.json.data.transaction.status_bayar, 'lunas');

    const cashierDelTrx = await api(`/transactions/${tempTrxId}`, {
      method: 'DELETE',
      token: cashierToken,
    });
    assert.equal(cashierDelTrx.status, 403);

    const delTrx = await api(`/transactions/${tempTrxId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delTrx.status, 200);
    tempTrxId = null;

    const prodAfterDel = await api(`/products/${targetProd.id}`, { token: ownerToken });
    assert.equal(Number(prodAfterDel.json.data.product.stok_tersedia), initialStock);

    // 3. Uji lengkap Resep HPP: POST -> GET -> PUT -> DELETE
    const firstMat = matList.json.data.materials[0];
    // Fixture seed memberi setiap produk tepat satu resep (unique product_id), jadi uji POST memakai produk sementara.
    const recipeProdRes = await api('/products', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_produk: `UJI-RCP14-${crypto.randomBytes(3).toString('hex')}`,
        nama: 'Produk Uji Resep CRUD 14',
        kategori: 'Kain Batik Tulis',
        harga_katalog: 500000,
        satuan: 'pcs',
        stok_tersedia: 1,
        data_origin: 'ASLI',
      },
    });
    assert.equal(recipeProdRes.status, 201);
    tempRecipeProductId = recipeProdRes.json.data.product.id;
    const createRec = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: {
        product_id: tempRecipeProductId,
        nama_resep: 'Resep Uji CRUD 14',
        yield_qty: 2,
        m_target: 0.4,
        m_canting: 2,
        u_canting: 50000,
        u_warna: 40000,
        u_lorod: 20000,
        biaya_energi: 15000,
        biaya_kemasan: 10000,
        nilai_perolehan: 1000000,
        nilai_sisa: 100000,
        umur_pakai: 100,
        alokasi_alat: 1,
        items: [{ material_id: firstMat.id, pemakaian_qty: 2, susut_persen: 0, jumlah_celup: 1 }],
      },
    });
    assert.equal(createRec.status, 201);
    tempRecipeId = createRec.json.data.recipe.id;

    const getRec = await api(`/hpp/recipes/${tempRecipeId}`, { token: ownerToken });
    assert.equal(getRec.status, 200);

    const delRec = await api(`/hpp/recipes/${tempRecipeId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delRec.status, 200);
    const missingRec = await api(`/hpp/recipes/${tempRecipeId}`, { token: ownerToken });
    assert.equal(missingRec.status, 404);
    tempRecipeId = null;

    // 4. Uji lengkap PUT & DELETE Master Bahan Baku termasuk kode_bahan + GET /prices/:id
    const createMat = await api('/materials', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_bahan: 'MAT-CRUD14-A',
        nama: 'Bahan Uji CRUD 14',
        kategori_bahan: 'kemasan',
        satuan: 'pcs',
        stok_saat_ini: 10,
        stok_minimum: 2,
        harga_rata_rata_tertimbang: 1500,
        data_origin: 'ASLI',
      },
    });
    assert.equal(createMat.status, 201);
    tempMatId = createMat.json.data.material.id;

    const putMat = await api(`/materials/${tempMatId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        kode_bahan: 'MAT-CRUD14-B',
        nama: 'Bahan Uji CRUD 14 Edit',
        kategori_bahan: 'kemasan_eksklusif',
        satuan: 'box',
        stok_saat_ini: 25,
        stok_minimum: 5,
        harga_rata_rata_tertimbang: 2500,
      },
    });
    assert.equal(putMat.status, 200);
    assert.equal(putMat.json.data.material.kode_bahan, 'MAT-CRUD14-B');
    assert.equal(putMat.json.data.material.stok_saat_ini, 25);

    const pricesList = await api('/prices', { token: ownerToken });
    assert.equal(pricesList.status, 200);
    if (pricesList.json.data.prices.length > 0) {
      const onePriceId = pricesList.json.data.prices[0].id;
      const getOnePrice = await api(`/prices/${onePriceId}`, { token: ownerToken });
      assert.equal(getOnePrice.status, 200);
      assert.equal(getOnePrice.json.data.price.id, onePriceId);
    }

    const delMat = await api(`/materials/${tempMatId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delMat.status, 200);
    tempMatId = null;
  } finally {
    if (tempTrxId) {
      await query('DELETE FROM transaction_items WHERE transaction_id = $1', [tempTrxId]);
      await query('DELETE FROM transactions WHERE id = $1', [tempTrxId]);
    }
    if (tempRecipeId) {
      await query('DELETE FROM hpp_recipe_items WHERE recipe_id = $1', [tempRecipeId]);
      await query('DELETE FROM hpp_recipes WHERE id = $1', [tempRecipeId]);
    }
    if (tempMatId) {
      await query('DELETE FROM material_prices WHERE material_id = $1', [tempMatId]);
      await query('DELETE FROM materials WHERE id = $1', [tempMatId]);
    }
    if (tempRecipeProductId) {
      await query('DELETE FROM products WHERE id = $1', [tempRecipeProductId]);
    }
  }
});

test('15. Pengamanan akun nonaktif (401/403), penolakan RBAC kasir di seluruh rute sensitif, & rate limiting login (429)', async () => {
  const probeId = crypto.randomUUID();
  const probeEmail = `inactive.probe.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`;
  const probePassword = `${crypto.randomBytes(10).toString('hex')}Cc3!`;
  const probeHash = await bcrypt.hash(probePassword, 10);

  try {
    await query(
      'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, $6)',
      [probeId, 'Akun Uji Nonaktif', probeEmail, probeHash, 'cashier', 1],
    );

    const activeLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: probeEmail, password: probePassword },
    });
    assert.equal(activeLogin.status, 201);
    const issuedToken = activeLogin.json.data.csrf_token;

    // Nonaktifkan akun -> token lama ditolak 401 dan login baru ditolak 403 ACCOUNT_INACTIVE
    await query('UPDATE users SET is_active = FALSE WHERE id = $1', [probeId]);

    const meAfterDeactivate = await api('/auth/me', { token: issuedToken });
    assert.equal(meAfterDeactivate.status, 401);
    assert.equal(meAfterDeactivate.json.code, 'UNAUTHORIZED');

    const loginInactive = await api('/auth/login', {
      method: 'POST',
      body: { email: probeEmail, password: probePassword },
    });
    assert.equal(loginInactive.status, 403);
    assert.equal(loginInactive.json.code, 'ACCOUNT_INACTIVE');

    // Verifikasi RBAC 403 kasir pada rute sensitif pemilik
    const dummyId = '00000000-0000-0000-0000-000000000000';
    const cashierBlockedTargets = [
      ['GET', '/dashboard/summary'],
      ['POST', '/products', { kode_produk: 'BLK-1', nama: 'Uji Blokir', kategori: 'Kain Batik Tulis', harga_katalog: 1000 }],
      ['DELETE', `/expenses/${dummyId}`],
      ['DELETE', `/transactions/${dummyId}`],
      ['DELETE', `/hpp/recipes/${dummyId}`],
      ['GET', '/ai/insights'],
      ['GET', '/ai/chat/history'],
      ['GET', '/forecasts'],
      ['GET', '/audit-logs'],
      ['POST', '/ai/chat', { pertanyaan: 'Bagaimana cara verifikasi scan nota OCR?' }],
      ['POST', '/ai/insights/generate', { periode: 'Uji RBAC', data_origin: 'ASLI' }],
      ['POST', '/forecasts/run', { periode: 'Uji RBAC', data_origin: 'SINTETIS', lead_time_hari: 3 }],
    ];
    for (const [method, endpoint, body] of cashierBlockedTargets) {
      const blocked = await api(endpoint, { method, token: cashierToken, body });
      assert.equal(blocked.status, 403, `Kasir seharusnya 403 pada ${method} ${endpoint}`);
      assert.equal(blocked.json.code, 'FORBIDDEN');
    }

    // Verifikasi rate limiter login mengembalikan 429 setelah melewati batas maxAttempts
    resetLoginRateLimit();
    const rateTargetEmail = `ratelimit.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`;
    for (let i = 0; i < env.loginRateLimit.maxAttempts; i += 1) {
      const attempt = await api('/auth/login', {
        method: 'POST',
        body: { email: rateTargetEmail, password: 'WrongPassword123!' },
      });
      assert.equal(attempt.status, 401);
    }
    const blockedAttempt = await api('/auth/login', {
      method: 'POST',
      body: { email: rateTargetEmail, password: 'WrongPassword123!' },
    });
    assert.equal(blockedAttempt.status, 429);
    assert.equal(blockedAttempt.json.code, 'RATE_LIMITED');
    assert.ok(Number(blockedAttempt.headers.get('retry-after')) >= 1);
  } finally {
    resetLoginRateLimit();
    await query('DELETE FROM users WHERE id = $1', [probeId]).catch(() => {});
  }
});

test('16. POS segmen & metode bayar kustom, DP + sisa_tagihan + kalender bayar, edit item (delta stok), pelunasan, & akurasi Dashboard', async () => {
  const prodRes = await api('/products', { token: ownerToken });
  assert.equal(prodRes.status, 200);
  const targetProduct = prodRes.json.data.products[0];
  assert.ok(targetProduct);

  const initialStock = Number(targetProduct.stok_tersedia);
  const unitPrice = Number(targetProduct.harga_katalog);
  const customSegment = 'Komunitas Wastra Probolinggo';
  const customMethod = 'QRIS Dinamis';

  let createdTrxId = null;
  try {
    // 1. Validasi DP >= total harus ditolak 400
    const badDpHigh = await api('/transactions', {
      method: 'POST',
      token: cashierToken,
      body: {
        tanggal: '2026-11-28',
        pelanggan_tipe: customSegment,
        nama_pelanggan_anonim: 'Uji Validasi DP Berlebih',
        metode_bayar: customMethod,
        status_bayar: 'dp',
        nominal_dibayar: unitPrice * 2,
        tanggal_bayar: '2026-11-28',
        tanggal_jatuh_tempo: '2026-12-05',
        items: [{ product_id: targetProduct.id, qty: 2, harga_satuan: unitPrice }],
      },
    });
    assert.equal(badDpHigh.status, 400);
    assert.equal(badDpHigh.json.code, 'VALIDATION_ERROR');

    // 2. Buat transaksi dengan segmen kustom, metode bayar kustom, DP kustom (30%), & tanggal bayar/jatuh tempo
    const totalSale = unitPrice * 2;
    const customDp = Math.round(totalSale * 0.3);
    const expectedRemaining = Math.round((totalSale - customDp) * 100) / 100;

    const dashBefore = await api('/dashboard/summary', {
      token: ownerToken,
    });
    assert.equal(dashBefore.status, 200);

    const createRes = await api('/transactions', {
      method: 'POST',
      token: cashierToken,
      body: {
        tanggal: '2026-11-28',
        pelanggan_tipe: customSegment,
        nama_pelanggan_anonim: 'Kolektor Komunitas Uji',
        metode_bayar: customMethod,
        status_bayar: 'dp',
        nominal_dibayar: customDp,
        tanggal_bayar: '2026-11-28',
        tanggal_jatuh_tempo: '2026-12-05',
        data_origin: 'ASLI',
        items: [{ product_id: targetProduct.id, qty: 2, harga_satuan: unitPrice }],
      },
    });
    assert.equal(createRes.status, 201);
    const createdTrx = createRes.json.data.transaction;
    createdTrxId = createdTrx.id;
    assert.equal(createdTrx.pelanggan_tipe, customSegment);
    assert.equal(createdTrx.metode_bayar, customMethod);
    assert.equal(createdTrx.status_bayar, 'dp');
    assert.equal(Number(createdTrx.nominal_dibayar), customDp);
    assert.equal(Number(createdTrx.sisa_tagihan), expectedRemaining);
    assert.ok(createdTrx.tanggal_bayar);
    assert.equal(createdTrx.tanggal_jatuh_tempo, '2026-12-05');

    // 3. Opsi dinamis segmen & metode tersimpan terbaca di GET /transactions
    const listRes = await api('/transactions', { token: cashierToken });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.json.data.available_segments.includes(customSegment));
    assert.ok(listRes.json.data.available_payment_methods.includes(customMethod));

    // 4. Dashboard merefleksikan nominal_dibayar & sisa_tagihan aktual + segmen kustom
    const dashCustom = await api(`/dashboard/summary?segmen=${encodeURIComponent(customSegment)}`, {
      token: ownerToken,
    });
    assert.equal(dashCustom.status, 200);
    assert.equal(Number(dashCustom.json.data.kpi.kas_masuk_diterima), customDp);
    assert.equal(Number(dashCustom.json.data.kpi.piutang_tertunda), expectedRemaining);
    assert.ok(dashCustom.json.data.available_segments.includes(customSegment));

    // 5. Edit full transaksi: ubah qty item 2 -> 3 dan lunasi status DP -> Lunas
    const updateRes = await api(`/transactions/${createdTrxId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        pelanggan_tipe: customSegment,
        nama_pelanggan_anonim: 'Kolektor Komunitas Uji (Lunas)',
        metode_bayar: customMethod,
        status_bayar: 'lunas',
        tanggal: '2026-11-28',
        tanggal_bayar: '2026-11-29',
        items: [{ product_id: targetProduct.id, qty: 3, harga_satuan: unitPrice }],
      },
    });
    assert.equal(updateRes.status, 200);
    const updatedTrx = updateRes.json.data.transaction;
    assert.equal(updatedTrx.total, unitPrice * 3);
    assert.equal(updatedTrx.status_bayar, 'lunas');
    assert.equal(Number(updatedTrx.nominal_dibayar), unitPrice * 3);
    assert.equal(Number(updatedTrx.sisa_tagihan), 0);
    assert.equal(updatedTrx.tanggal_jatuh_tempo, null);

    // Pastikan stok produk berkurang tepat 3 unit dari stok awal
    const prodMidRes = await api(`/products/${targetProduct.id}`, { token: ownerToken });
    assert.equal(prodMidRes.status, 200);
    assert.equal(Number(prodMidRes.json.data.product.stok_tersedia), Math.max(0, initialStock - 3));
  } finally {
    if (createdTrxId) {
      await api(`/transactions/${createdTrxId}`, { method: 'DELETE', token: ownerToken }).catch(() => {});
      // Pastikan stok kembali presisi ke nilai awal apabila stok awal sempat < 3
      await query('UPDATE products SET stok_tersedia = $1 WHERE id = $2', [initialStock, targetProduct.id]).catch(
        () => {},
      );
    }
  }
});

test('17. Audit HPP: validasi NS <= NP, product_id PUT resep, sinkronisasi snapshot HPP saat WMA berubah & proteksi POS', async () => {
  const moriId = '33333333-3333-4333-8333-333333333301';
  const prodId = '22222222-2222-4222-8222-222222222201';
  const recipeId = '66666666-6666-4666-8666-666666666601';

  // 1. Validasi NS > NP pada POST /hpp/calculate harus ditolak 400
  const invalidCalc = await api('/hpp/calculate', {
    method: 'POST',
    token: ownerToken,
    body: {
      nilai_perolehan: 100000,
      nilai_sisa: 250000,
      umur_pakai: 100,
      alokasi_alat: 1,
      items: [{ material_id: moriId, pemakaian_qty: 2.5, susut_persen: 4, jumlah_celup: 1 }],
    },
  });
  assert.equal(invalidCalc.status, 400);
  assert.equal(invalidCalc.json.code, 'VALIDATION_ERROR');

  // 2. PUT /hpp/recipes/:id dengan product_id fiktif harus ditolak 404 NOT_FOUND
  const curRecipeRes = await api(`/hpp/recipes/${recipeId}`, { token: ownerToken });
  assert.equal(curRecipeRes.status, 200);
  const curRecipe = curRecipeRes.json.data.recipe;
  const fakeProdPut = await api(`/hpp/recipes/${recipeId}`, {
    method: 'PUT',
    token: ownerToken,
    body: {
      product_id: '00000000-0000-0000-0000-000000000000',
      nama_resep: curRecipe.nama_resep,
      yield_qty: curRecipe.yield_qty,
      m_target: curRecipe.m_target,
      m_canting: curRecipe.m_canting,
      u_canting: curRecipe.u_canting,
      u_warna: curRecipe.u_warna,
      u_lorod: curRecipe.u_lorod,
      biaya_energi: curRecipe.biaya_energi,
      biaya_kemasan: curRecipe.biaya_kemasan,
      nilai_perolehan: curRecipe.nilai_perolehan,
      nilai_sisa: curRecipe.nilai_sisa,
      umur_pakai: curRecipe.umur_pakai,
      alokasi_alat: curRecipe.alokasi_alat,
      items: curRecipe.items.map((it) => ({
        material_id: it.material_id,
        pemakaian_qty: it.pemakaian_qty,
        susut_persen: it.susut_persen,
        jumlah_celup: it.jumlah_celup,
      })),
    },
  });
  assert.equal(fakeProdPut.status, 404);
  assert.equal(fakeProdPut.json.code, 'NOT_FOUND');

  // 2b. Ubah product_id resep via PUT /hpp/recipes/:id dan pastikan tersimpan persisten lalu kembalikan ke semula
  // Produk seed sudah punya resep sendiri (unique product_id), jadi pindah resep memakai produk sementara.
  const recipeProdRes17 = await api('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_produk: `UJI-RCP17-${crypto.randomBytes(3).toString('hex')}`,
      nama: 'Produk Uji Pindah Resep 17',
      kategori: 'Kain Batik Tulis',
      harga_katalog: 700000,
      satuan: 'pcs',
      stok_tersedia: 1,
      data_origin: 'ASLI',
    },
  });
  assert.equal(recipeProdRes17.status, 201);
  const secondProdId = recipeProdRes17.json.data.product.id;
  const recipeItemsPayload = curRecipe.items.map((it) => ({
    material_id: it.material_id,
    pemakaian_qty: it.pemakaian_qty,
    susut_persen: it.susut_persen,
    jumlah_celup: it.jumlah_celup,
  }));
  const recipeBasePayload = {
    nama_resep: curRecipe.nama_resep,
    yield_qty: curRecipe.yield_qty,
    m_target: curRecipe.m_target,
    m_canting: curRecipe.m_canting,
    u_canting: curRecipe.u_canting,
    u_warna: curRecipe.u_warna,
    u_lorod: curRecipe.u_lorod,
    biaya_energi: curRecipe.biaya_energi,
    biaya_kemasan: curRecipe.biaya_kemasan,
    nilai_perolehan: curRecipe.nilai_perolehan,
    nilai_sisa: curRecipe.nilai_sisa,
    umur_pakai: curRecipe.umur_pakai,
    alokasi_alat: curRecipe.alokasi_alat,
    items: recipeItemsPayload,
  };
  try {
    const switchProdRes = await api(`/hpp/recipes/${recipeId}`, {
      method: 'PUT',
      token: ownerToken,
      body: { ...recipeBasePayload, product_id: secondProdId },
    });
    assert.equal(switchProdRes.status, 200);
    assert.equal(switchProdRes.json.data.recipe.product_id, secondProdId);

    const verifySwitchRes = await api(`/hpp/recipes/${recipeId}`, { token: ownerToken });
    assert.equal(verifySwitchRes.status, 200);
    assert.equal(verifySwitchRes.json.data.recipe.product_id, secondProdId);
  } finally {
    await api(`/hpp/recipes/${recipeId}`, {
      method: 'PUT',
      token: ownerToken,
      body: { ...recipeBasePayload, product_id: prodId },
    }).catch(() => {});
    await query('DELETE FROM products WHERE id = $1', [secondProdId]).catch(() => {});
  }

  // 3. Sinkronisasi otomatis WMA bahan baku -> hpp_recipes.hpp_unit_snapshot -> products -> proteksi POS
  const [matBeforeRes, prodBeforeRes] = await Promise.all([
    api(`/materials/${moriId}`, { token: ownerToken }),
    api(`/products/${prodId}`, { token: ownerToken }),
  ]);
  assert.equal(matBeforeRes.status, 200);
  assert.equal(prodBeforeRes.status, 200);
  const origWma = Number(matBeforeRes.json.data.material.harga_rata_rata_tertimbang);
  const origStock = Number(matBeforeRes.json.data.material.stok_saat_ini);
  const origProdHpp = Number(prodBeforeRes.json.data.product.hpp_unit_snapshot);

  let createdPriceId = null;
  try {
    // Tambah riwayat harga Kain Mori sangat tinggi agar WMA & HPP naik signifikan
    const priceRes = await api(`/materials/${moriId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: {
        harga_per_satuan: origWma * 5,
        qty_beli: 100,
        sumber: 'manual',
        data_origin: 'ASLI',
      },
    });
    assert.equal(priceRes.status, 201);
    const listPrices = await api(`/materials/${moriId}`, { token: ownerToken });
    const recentPrices = listPrices.json.data.material.recent_prices || [];
    createdPriceId =
      recentPrices.find(
        (p) => Number(p.harga_per_satuan) === origWma * 5 && Number(p.qty_beli) === 100,
      )?.id || recentPrices[0]?.id;
    assert.ok(createdPriceId);

    const newWma = Number(priceRes.json.data.wma_baru);
    assert.ok(newWma > origWma);

    const prodAfterRes = await api(`/products/${prodId}`, { token: ownerToken });
    assert.equal(prodAfterRes.status, 200);
    const newProdHpp = Number(prodAfterRes.json.data.product.hpp_unit_snapshot);
    assert.ok(newProdHpp > origProdHpp, 'Snapshot HPP produk harus ikut naik saat WMA bahan naik');

    // Harga jual tepat di tengah antara HPP lama dan HPP baru harus diblokir POS (below_hpp_warning)
    const midPrice = Math.round((origProdHpp + newProdHpp) / 2);
    const posBlocked = await api('/transactions', {
      method: 'POST',
      token: cashierToken,
      body: {
        pelanggan_tipe: 'B2C',
        nama_pelanggan_anonim: 'Uji Sinkronisasi HPP WMA',
        metode_bayar: 'tunai',
        status_bayar: 'lunas',
        confirm_below_hpp: false,
        items: [{ product_id: prodId, qty: 1, harga_satuan: midPrice }],
      },
    });
    assert.equal(posBlocked.status, 400);
    assert.equal(posBlocked.json.data.below_hpp_warning, true);
  } finally {
    if (createdPriceId) {
      await api(`/prices/${createdPriceId}`, { method: 'DELETE', token: ownerToken }).catch(() => {});
      await query('UPDATE materials SET stok_saat_ini = $1 WHERE id = $2', [origStock, moriId]).catch(() => {});
    }
  }

  // Pastikan HPP produk dan WMA kembali tepat ke nilai awal setelah riwayat harga uji dihapus
  const [matRestoredRes, prodRestoredRes] = await Promise.all([
    api(`/materials/${moriId}`, { token: ownerToken }),
    api(`/products/${prodId}`, { token: ownerToken }),
  ]);
  assert.equal(Number(matRestoredRes.json.data.material.harga_rata_rata_tertimbang), origWma);
  assert.equal(Number(prodRestoredRes.json.data.product.hpp_unit_snapshot), origProdHpp);
});

// =============================================================================
// T-F1-03 — AC-01 Login, AC-02 Sesi 401/Revocation, CSRF, AC-08 RBAC
// Akun & sesi uji dibuat/dihapus per test (idempoten, tanpa kredensial produksi).
// =============================================================================

test('18. AC-01.1 — Login owner: envelope OK, cookie HttpOnly/SameSite=Strict, csrf_token di body, tanpa field token', async () => {
  resetLoginRateLimit();
  const res = await loginSession(ephemeralOwner.email, ephemeralOwner.password);

  assert.equal(res.status, 201);
  assert.equal(res.json.status, 'success');
  assert.equal(res.json.code, 'OK');
  assert.match(String(res.json.meta?.request_id || ''), /^[0-9a-f-]{36}$/);
  assert.match(String(res.json.meta?.timestamp || ''), /\+07:00$/);
  assert.equal(res.json.data.user.role, 'owner');
  assert.equal(res.json.data.user.email, ephemeralOwner.email);
  assert.match(res.json.data.csrf_token, /^[a-f0-9]{64}$/);
  // Token sesi tidak boleh ada di body (C-02: hanya cookie HttpOnly).
  assert.equal(Object.prototype.hasOwnProperty.call(res.json.data, 'token'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(res.json.data.user, 'token'), false);

  const sessionCookie = res.setCookies.find((item) => item.startsWith('azrya_session='));
  assert.ok(sessionCookie, 'Set-Cookie azrya_session wajib dikirim saat login');
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Strict/i);
  const csrfCookie = res.setCookies.find((item) => item.startsWith('azrya_csrf='));
  assert.ok(csrfCookie, 'Set-Cookie azrya_csrf wajib dikirim untuk double-submit');

  // Cookie sesi dipakai otomatis: GET /auth/me mengembalikan profil + csrf_token baru.
  const me = await rawApi('/auth/me', { cookie: res.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.user.role, 'owner');
  assert.match(me.json.data.csrf_token, /^[a-f0-9]{64}$/);
});

test('19. AC-01.2 — Login kasir: cookie + csrf_token dan role cashier', async () => {
  resetLoginRateLimit();
  const res = await loginSession(ephemeralCashier.email, ephemeralCashier.password);

  assert.equal(res.status, 201);
  assert.equal(res.json.code, 'OK');
  assert.equal(res.json.data.user.role, 'cashier');
  assert.match(res.json.data.csrf_token, /^[a-f0-9]{64}$/);
  assert.ok(res.setCookies.some((item) => item.startsWith('azrya_session=') && /HttpOnly/i.test(item)));

  // Kasir tetap bisa membaca sesinya sendiri.
  const me = await rawApi('/auth/me', { cookie: res.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.user.role, 'cashier');
});

test('20. AC-01.3 & AC-02.2 — kredensial salah vs email tak terdaftar identik; login 401 tidak memicu logout global', async () => {
  resetLoginRateLimit();
  const active = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  assert.equal(active.status, 201);

  const wrongPassword = await rawApi('/auth/login', {
    method: 'POST',
    body: { email: ephemeralOwner.email, password: 'SalahTotal123!' },
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.json.code, 'UNAUTHORIZED');

  const unknownEmail = await rawApi('/auth/login', {
    method: 'POST',
    body: {
      email: `tidak.ada.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`,
      password: 'SalahTotal123!',
    },
  });
  assert.equal(unknownEmail.status, 401);
  assert.equal(unknownEmail.json.code, 'UNAUTHORIZED');

  // Anti user-enumeration: pesan & bentuk respons identik, tanpa petunjuk email terdaftar (SEMUA error 401 generik).
  assert.equal(unknownEmail.json.message, wrongPassword.json.message);
  assert.equal(unknownEmail.json.data, undefined);
  assert.doesNotMatch(String(unknownEmail.json.message), /tidak terdaftar|belum terdaftar|not found|unknown/i);

  // AC-02.2: 401 dari /auth/login tidak menerbitkan cookie sesi baru dan tidak mematikan sesi yang sudah aktif,
  // sehingga frontend tidak perlu (dan tidak boleh) memicu logout global / redirect loop.
  assert.equal(wrongPassword.setCookies.length, 0);
  const stillValid = await rawApi('/auth/me', { cookie: active.cookie });
  assert.equal(stillValid.status, 200);
  assert.equal(stillValid.json.data.user.role, 'owner');

  resetLoginRateLimit();
});



test('21. CSRF — mutasi tanpa / dengan X-CSRF-Token salah ditolak 403, token valid 2xx', async () => {
  resetLoginRateLimit();
  const user = await createUserFixture({ role: 'cashier', nama: 'Akun Uji CSRF' });
  const session = await loginSession(user.email, user.password);
  assert.equal(session.status, 201);

  const withoutHeader = await rawApi('/auth/logout', { method: 'POST', cookie: session.cookie });
  assert.equal(withoutHeader.status, 403);
  assert.equal(withoutHeader.json.code, 'FORBIDDEN');

  const wrongHeader = await rawApi('/auth/logout', {
    method: 'POST',
    cookie: session.cookie,
    csrf: 'a'.repeat(64),
  });
  assert.equal(wrongHeader.status, 403);
  assert.equal(wrongHeader.json.code, 'FORBIDDEN');

  // Token salah tidak boleh menghapus sesi; cookie masih valid untuk mutasi berikutnya.
  const stillValid = await rawApi('/auth/me', { cookie: session.cookie });
  assert.equal(stillValid.status, 200);

  const validHeader = await rawApi('/auth/logout', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
  });
  assert.equal(validHeader.status, 200);
  assert.equal(validHeader.json.code, 'OK');
});

test('22. AC-02.1 — logout mencabut sesi: cookie lama langsung 401 (token_version naik)', async () => {
  resetLoginRateLimit();
  const user = await createUserFixture({ role: 'owner', nama: 'Akun Uji Revoke' });
  const session = await loginSession(user.email, user.password);
  assert.equal(session.status, 201);

  const before = await rawApi('/auth/me', { cookie: session.cookie });
  assert.equal(before.status, 200);

  const loggedOut = await rawApi('/auth/logout', {
    method: 'POST',
    cookie: session.cookie,
    csrf: session.csrf,
  });
  assert.equal(loggedOut.status, 200);
  // Cookie sesi dibersihkan oleh server (Set-Cookie dengan nilai kosong).
  assert.ok(
    loggedOut.setCookies.some((item) => /^azrya_session=($|;)/.test(item)),
    'Logout wajib mengirim Set-Cookie penghapus azrya_session',
  );

  // Cookie lama yang dikirim ulang harus ditolak 401 (token_version di DB sudah naik).
  const replayed = await rawApi('/auth/me', { cookie: session.cookie });
  assert.equal(replayed.status, 401);
  assert.equal(replayed.json.code, 'UNAUTHORIZED');
  assert.equal(replayed.json.data, undefined);

  // Login baru setelah revoke tetap berhasil.
  const relogin = await loginSession(user.email, user.password);
  assert.equal(relogin.status, 201);
  resetLoginRateLimit();
});

test('23. AC-08.3 — anonim ditolak 401 pada seluruh endpoint terlindungi', async () => {
  for (const endpoint of ['/auth/me', '/products', '/dashboard/summary']) {
    const anon = await rawApi(endpoint);
    assert.equal(anon.status, 401, `Anonim seharusnya 401 pada ${endpoint}`);
    assert.equal(anon.json.code, 'UNAUTHORIZED');
    // Tidak ada data bisnis yang bocor pada respons 401.
    assert.equal(anon.json.data, undefined);
  }
});

test('24. AC-08.2 — kasir ditolak 403 pada aksi owner-only tanpa mengubah data', async () => {
  resetLoginRateLimit();
  const productCountBefore = Number((await query('SELECT COUNT(*)::int AS c FROM products')).rows[0].c);
  const seededExpense = (await query('SELECT id FROM expenses ORDER BY kode_pengeluaran LIMIT 1')).rows[0];
  assert.ok(seededExpense, 'Fixture seed expense wajib tersedia');

  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  assert.equal(cashier.status, 201);

  const attempts = [
    ['GET', '/dashboard/summary', undefined],
    [
      'POST',
      '/products',
      {
        kode_produk: `UJI-RBAC-${crypto.randomBytes(3).toString('hex')}`,
        nama: 'Produk Uji RBAC Kasir',
        kategori: 'Kain Batik Tulis',
        harga_katalog: 100000,
        satuan: 'pcs',
        stok_tersedia: 1,
        data_origin: 'ASLI',
      },
    ],
    ['DELETE', `/expenses/${seededExpense.id}`, undefined],
  ];

  for (const [method, endpoint, body] of attempts) {
    const denied = await rawApi(endpoint, {
      method,
      cookie: cashier.cookie,
      csrf: cashier.csrf,
      body,
    });
    assert.equal(denied.status, 403, `Kasir seharusnya 403 pada ${method} ${endpoint}`);
    assert.equal(denied.json.code, 'FORBIDDEN');
  }

  // Tanpa efek data: jumlah produk tidak bertambah dan expense seed masih ada.
  const productCountAfter = Number((await query('SELECT COUNT(*)::int AS c FROM products')).rows[0].c);
  assert.equal(productCountAfter, productCountBefore);
  const expenseStillExists = await query('SELECT id FROM expenses WHERE id = $1', [seededExpense.id]);
  assert.equal(expenseStillExists.rowCount, 1);
  resetLoginRateLimit();
});

// =============================================================================
// T-F2-05 — kamus 18 tabel (UC-M10 + migrasi 007), AC-07 (hapus dependensi), AC-09 (foto/S3)
// =============================================================================

const REQUIRED_TABLES = [
  'users', 'products', 'materials', 'material_prices', 'expenses',
  'hpp_recipes', 'hpp_recipe_items', 'transactions', 'transaction_items',
  'ocr_logs', 'ai_insights', 'forecasts', 'chat_logs', 'audit_logs', 'idempotency_keys',
];

test('25. UC-M10 & RBAC Master — kamus 18 tabel untuk owner/kasir, kasir hanya baca', async () => {
  const ownerDict = await api('/dictionary', { token: ownerToken });
  assert.equal(ownerDict.status, 200);
  assert.equal(ownerDict.json.code, 'OK');
  assert.equal(ownerDict.json.data.tables.length, 18);
  assert.equal(ownerDict.json.data.db_client, 'postgres');
  const names = ownerDict.json.data.tables.map((table) => table.nama_tabel);
  for (const required of REQUIRED_TABLES) {
    assert.ok(names.includes(required), `tabel ${required} tidak ada di kamus data`);
  }
  const usersRow = ownerDict.json.data.tables.find((table) => table.nama_tabel === 'users');
  assert.ok(usersRow.jumlah_baris >= 1, 'jumlah baris users harus aktual dari PostgreSQL');
  assert.ok(ownerDict.json.data.tables.every((table) => typeof table.deskripsi === 'string' && table.deskripsi.length > 0));

  const cashierDict = await api('/dictionary', { token: cashierToken });
  assert.equal(cashierDict.status, 200);
  assert.equal(cashierDict.json.data.tables.length, 18);

  const anonDict = await api('/dictionary');
  assert.equal(anonDict.status, 401);
  assert.equal(anonDict.json.code, 'UNAUTHORIZED');

  for (const path of ['/products?page=1&limit=5', '/materials?page=1&limit=5']) {
    const res = await api(path, { token: cashierToken });
    assert.equal(res.status, 200, `${path} harus 200 untuk kasir`);
  }

  const deniedCreate = await api('/products', {
    method: 'POST', token: cashierToken,
    body: { kode_produk: 'KSR-F205', nama: 'Kasir Tidak Boleh', kategori: 'Selendang', harga_katalog: 1000 },
  });
  assert.equal(deniedCreate.status, 403);

  const deniedUpdate = await api(`/materials/${'33333333-3333-4333-8333-333333333301'}`, {
    method: 'PUT', token: cashierToken, body: { nama: 'Diubah Kasir' },
  });
  assert.equal(deniedUpdate.status, 403);

  const deniedDelete = await api(`/products/${'22222222-2222-4222-8222-222222222201'}`, {
    method: 'DELETE', token: cashierToken,
  });
  assert.equal(deniedDelete.status, 403);

  const cashierUploadForm = new FormData();
  cashierUploadForm.append('image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), 'kasir.png');
  const deniedUpload = await api('/products/upload-image', {
    method: 'POST', token: cashierToken, formData: cashierUploadForm,
  });
  assert.equal(deniedUpload.status, 403);
});

test('26. AC-07.1 & AC-07.2 — hapus produk/bahan yang masih dipakai -> 409 tanpa kehilangan data', async () => {
  const productId = '22222222-2222-4222-8222-222222222201';
  const materialId = '33333333-3333-4333-8333-333333333301';

  const delProduct = await api(`/products/${productId}`, { method: 'DELETE', token: ownerToken });
  assert.equal(delProduct.status, 409);
  assert.equal(delProduct.json.code, 'CONFLICT');
  assert.equal(delProduct.json.data.dependency, 'transaction_items');
  assert.ok(Number(delProduct.json.data.count) >= 1, '409 harus menyebut jumlah transaksi terkait');

  const productStill = await api(`/products/${productId}`, { token: ownerToken });
  assert.equal(productStill.status, 200, 'produk harus tetap ada setelah 409');
  assert.equal(productStill.json.data.product.id, productId);

  const delMaterial = await api(`/materials/${materialId}`, { method: 'DELETE', token: ownerToken });
  assert.equal(delMaterial.status, 409);
  assert.equal(delMaterial.json.code, 'CONFLICT');
  assert.equal(delMaterial.json.data.dependency, 'hpp_recipe_items');
  assert.ok(Array.isArray(delMaterial.json.data.recipes) && delMaterial.json.data.recipes.length >= 1);

  const materialStill = await api(`/materials/${materialId}`, { token: ownerToken });
  assert.equal(materialStill.status, 200, 'bahan harus tetap ada setelah 409');
  assert.equal(materialStill.json.data.material.id, materialId);
});


test('27. AC-09.1–AC-09.6 — foto produk: validasi, thumbnail/EXIF, cache, storage/redis down, hapus foto', async () => {
  const sharp = require('sharp');
  const cacheService = require('../src/services/cache.service');
  const envConfig = require('../src/config/env');
  const originalInvalidate = cacheService.invalidatePattern;
  const invalidations = [];
  cacheService.invalidatePattern = async (pattern) => {
    invalidations.push(pattern);
    return 0;
  };

  let createdProductId = null;
  let createdNoPhotoProductId = null;
  const uploadedFiles = [];

  // Windows dapat menahan handle berkas sebentar (sharp/unlink); tunggu sampai benar-benar hilang.
  const waitForDeleted = async (filePath, timeoutMs = 2500) => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      if (!fs.existsSync(filePath)) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return !fs.existsSync(filePath);
  };

  try {
    // AC-09.3 — berkas teks berekstensi .jpg ditolak karena magic bytes tidak cocok.
    const fakeForm = new FormData();
    fakeForm.append('image', new Blob([Buffer.from('ini teks, bukan gambar')], { type: 'image/jpeg' }), 'palsu.jpg');
    const fake = await api('/products/upload-image', { method: 'POST', token: ownerToken, formData: fakeForm });
    assert.ok([415, 400].includes(fake.status), `file palsu harus 415/400, bukan ${fake.status}`);
    assert.ok(['UNSUPPORTED_MEDIA_TYPE', 'VALIDATION_ERROR'].includes(fake.json.code));

    // AC-09.2 — 4 MB ditolak 413 FILE_TOO_LARGE.
    const bigForm = new FormData();
    bigForm.append(
      'image',
      new Blob([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(4 * 1024 * 1024, 7)])], { type: 'image/jpeg' }),
      'besar.jpg',
    );
    const big = await api('/products/upload-image', { method: 'POST', token: ownerToken, formData: bigForm });
    assert.equal(big.status, 413);
    assert.equal(big.json.code, 'FILE_TOO_LARGE');

    // AC-09.1 — JPG valid ≤ 1 MB: 201 + image_key/image_url + thumbnail 400x400 + EXIF hilang.
    const jpg = await sharp({ create: { width: 800, height: 800, channels: 3, background: { r: 120, g: 60, b: 30 } } })
      .jpeg({ quality: 80 })
      .toBuffer();
    assert.ok(jpg.length <= 1024 * 1024, 'berkas uji harus ≤ 1 MB');
    const form = new FormData();
    form.append('image', new Blob([jpg], { type: 'image/jpeg' }), 'produk.jpg');
    const uploaded = await api('/products/upload-image', { method: 'POST', token: ownerToken, formData: form });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.json));
    const { image_key: imageKey, image_url: imageUrl, mime_type: mimeType, size_bytes: sizeBytes } = uploaded.json.data;
    assert.match(imageKey, /^products\/[0-9a-f-]{36}\.webp$/);
    assert.match(imageUrl, /\/products\/thumb\/[0-9a-f-]{36}\.webp$/);
    assert.equal(mimeType, 'image/webp');
    assert.ok(sizeBytes > 0);

    const imageId = imageKey.replace(/^products\//, '').replace(/\.webp$/, '');
    const imagePath = path.resolve(__dirname, '..', 'uploads', 'products', `${imageId}.webp`);
    const thumbPath = path.resolve(__dirname, '..', 'uploads', 'products', 'thumb', `${imageId}.webp`);
    uploadedFiles.push(imagePath, thumbPath);
    assert.ok(fs.existsSync(imagePath), 'object gambar harus tersimpan');
    assert.ok(fs.existsSync(thumbPath), 'thumbnail harus tersimpan');
    const thumbMeta = await sharp(fs.readFileSync(thumbPath)).metadata();
    assert.equal(thumbMeta.width, 400);
    assert.equal(thumbMeta.height, 400);
    // Baca dari buffer (bukan path) agar tidak menahan handle berkas saat dihapus di Windows.
    const imageMeta = await sharp(fs.readFileSync(imagePath)).metadata();
    assert.equal(imageMeta.exif, undefined, 'EXIF harus hilang setelah diproses');

    // Simpan produk memakai foto tsb -> cache products:list:* terinvalidasi.
    invalidations.length = 0;
    const created = await api('/products', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_produk: `UJI-F205-${crypto.randomBytes(3).toString('hex')}`,
        nama: 'Produk Uji Foto T-F2-05',
        kategori: 'Selendang',
        harga_katalog: 123000,
        satuan: 'pcs',
        stok_tersedia: 1,
        image_url: imageUrl,
      },
    });
    assert.equal(created.status, 201);
    createdProductId = created.json.data.product.id;
    assert.equal(created.json.data.product.image_key, imageKey);
    assert.ok(invalidations.includes('products:list:*'), 'cache products:list:* harus diinvalidasi setelah simpan');


    // AC-09.5 — Redis tidak siap: daftar produk tetap 200 dari PostgreSQL (cache dilewati).
    const list = await api('/products?page=1&limit=5', { token: ownerToken });
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.json.data.products) && list.json.data.products.length >= 1);

    // AC-09.6 — hapus foto: object di disk hilang, image_key null, katalog memakai fallback SVG.
    const cleared = await api(`/products/${createdProductId}`, {
      method: 'PUT', token: ownerToken, body: { image_url: null },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.json.data.product.image_key, null);
    assert.equal(cleared.json.data.product.image_url, '/products/sekar-jagad.svg');
    assert.ok(await waitForDeleted(imagePath), 'object gambar harus dihapus');
    assert.ok(await waitForDeleted(thumbPath), 'thumbnail harus dihapus');

    // AC-09.4 — object storage down: upload 503 STORAGE_ERROR, produk tanpa foto tetap tersimpan.
    const originalDriver = envConfig.storage.driver;
    envConfig.storage.driver = 's3';
    try {
      const downForm = new FormData();
      downForm.append('image', new Blob([jpg], { type: 'image/jpeg' }), 'down.jpg');
      const down = await api('/products/upload-image', { method: 'POST', token: ownerToken, formData: downForm });
      assert.equal(down.status, 503);
      assert.equal(down.json.code, 'STORAGE_ERROR');
    } finally {
      envConfig.storage.driver = originalDriver;
    }

    const noPhoto = await api('/products', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_produk: `UJI-F205B-${crypto.randomBytes(3).toString('hex')}`,
        nama: 'Produk Uji Tanpa Foto T-F2-05',
        kategori: 'Tas Etnik',
        harga_katalog: 100000,
      },
    });
    assert.equal(noPhoto.status, 201, 'simpan produk tanpa foto baru harus tetap berhasil');
    createdNoPhotoProductId = noPhoto.json.data.product.id;
    assert.equal(noPhoto.json.data.product.image_key, null);
  } finally {
    cacheService.invalidatePattern = originalInvalidate;
    for (const productId of [createdProductId, createdNoPhotoProductId]) {
      if (productId) {
        await query('DELETE FROM hpp_recipe_items WHERE recipe_id IN (SELECT id FROM hpp_recipes WHERE product_id = $1)', [productId]).catch(() => {});
        await query('DELETE FROM hpp_recipes WHERE product_id = $1', [productId]).catch(() => {});
        await query('DELETE FROM products WHERE id = $1', [productId]).catch(() => {});
      }
    }
    for (const filePath of uploadedFiles) {
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch (_) {
          // handle Windows (EPERM/EBUSY) — artefak uji, bukan data pengguna
        }
      }
    }
  }
});


// =============================================================================
// T-F3-04 — AC-05 (Kalkulator HPP & Resep HPP: preview, simpan, 409, validasi,
// update/hapus resep, invalidasi cache products:list, RBAC HPP)
// =============================================================================

const AC05_MORI = '33333333-3333-4333-8333-333333333301';
const AC05_LILIN = '33333333-3333-4333-8333-333333333302';

const AC05_BASE_PAYLOAD = {
  yield_qty: 1,
  m_target: 0.45,
  m_canting: 2,
  u_canting: 120000,
  u_warna: 90000,
  u_lorod: 50000,
  biaya_energi: 60000,
  biaya_kemasan: 30000,
  nilai_perolehan: 900000,
  nilai_sisa: 90000,
  umur_pakai: 150,
  alokasi_alat: 1,
  items: [
    { material_id: AC05_MORI, pemakaian_qty: 2, susut_persen: 4, jumlah_celup: 1 },
    { material_id: AC05_LILIN, pemakaian_qty: 0.5, susut_persen: 5, jumlah_celup: 1 },
  ],
};

async function createAc05Product(label) {
  const res = await api('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_produk: `UJI-AC05-${crypto.randomBytes(3).toString('hex')}`,
      nama: `Produk Uji AC-05 ${label}`,
      kategori: 'Selendang',
      harga_katalog: 300000,
      satuan: 'pcs',
      stok_tersedia: 2,
      data_origin: 'ASLI',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.data.product;
}

async function purgeAc05Product(productId) {
  if (!productId) return;
  await query('DELETE FROM hpp_recipe_items WHERE recipe_id IN (SELECT id FROM hpp_recipes WHERE product_id = $1)', [productId]).catch(() => {});
  await query('DELETE FROM hpp_recipes WHERE product_id = $1', [productId]).catch(() => {});
  await query('DELETE FROM products WHERE id = $1', [productId]).catch(() => {});
}

test('28. AC-05 (UC-H01) — preview HPP: 200 envelope §2.1 + breakdown bb/tkl/bop tanpa menulis resep', async () => {
  const recipesBefore = Number((await query('SELECT COUNT(*)::int AS c FROM hpp_recipes')).rows[0].c);

  const res = await api('/hpp/calculate', { method: 'POST', token: ownerToken, body: AC05_BASE_PAYLOAD });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.status, 'success');
  assert.equal(res.json.code, 'OK');
  assert.ok(res.json.meta?.request_id, 'meta.request_id wajib ada');
  assert.ok(res.json.meta?.timestamp, 'meta.timestamp wajib ada');

  const data = res.json.data;
  assert.ok(Number(data.hpp_unit) > 0, 'hpp_unit harus > 0');
  assert.ok(Number(data.harga_saran) > Number(data.hpp_unit), 'harga_saran harus di atas hpp_unit');
  for (const key of ['bb', 'tkl', 'bop']) {
    assert.equal(typeof data.breakdown[key], 'number', `breakdown.${key} harus angka`);
    assert.ok(data.breakdown[key] > 0, `breakdown.${key} harus > 0`);
  }
  assert.equal(Number(data.breakdown.hpp_unit), Number(data.hpp_unit));

  const recipesAfter = Number((await query('SELECT COUNT(*)::int AS c FROM hpp_recipes')).rows[0].c);
  assert.equal(recipesAfter, recipesBefore, 'preview tidak boleh membuat baris hpp_recipes');
});


test('29. AC-05.1 & AC-05.2 — simpan resep: snapshot produk, item, invalidasi cache, duplikat 409', async () => {
  const cacheService = require('../src/services/cache.service');
  const originalInvalidate = cacheService.invalidatePattern;
  const patterns = [];
  cacheService.invalidatePattern = async (pattern) => {
    patterns.push(pattern);
    return 1;
  };

  let productId = null;
  let recipeId = null;
  try {
    const product = await createAc05Product('Simpan');
    productId = product.id;
    assert.equal(product.hpp_unit_snapshot, null, 'produk baru belum punya snapshot HPP');

    patterns.length = 0;
    const saved = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: { ...AC05_BASE_PAYLOAD, product_id: productId, nama_resep: 'Resep Uji AC-05 Simpan' },
    });
    assert.equal(saved.status, 201, JSON.stringify(saved.json));
    assert.equal(saved.json.code, 'OK');
    recipeId = saved.json.data.recipe.id;
    assert.equal(saved.json.data.recipe.items.length, 2, 'dua item resep tersimpan');
    assert.ok(Number(saved.json.data.breakdown.hpp_unit) > 0);

    const itemRows = await query('SELECT COUNT(*)::int AS c FROM hpp_recipe_items WHERE recipe_id = $1', [recipeId]);
    assert.equal(Number(itemRows.rows[0].c), 2, 'hpp_recipe_items harus tersimpan');

    const expectedHpp = Number(saved.json.data.breakdown.hpp_unit);
    const expectedSaran = Number(saved.json.data.breakdown.harga_saran);

    const detail = await api(`/products/${productId}`, { token: ownerToken });
    assert.equal(detail.status, 200);
    assert.equal(Number(detail.json.data.product.hpp_unit_snapshot), expectedHpp, 'snapshot HPP produk harus terisi');
    assert.equal(Number(detail.json.data.product.harga_saran_snapshot), expectedSaran, 'snapshot harga saran harus terisi');

    const list = await api('/products?page=1&limit=200', { token: ownerToken });
    assert.equal(list.status, 200);
    const listed = list.json.data.products.find((item) => item.id === productId);
    assert.ok(listed, 'produk uji harus tampil di daftar produk');
    assert.equal(Number(listed.hpp_unit_snapshot), expectedHpp, 'daftar produk harus memakai snapshot terbaru');

    assert.ok(patterns.includes('products:list:*'), 'cache products:list:* wajib diinvalidasi setelah commit');

    const duplicate = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: { ...AC05_BASE_PAYLOAD, product_id: productId, nama_resep: 'Resep Uji AC-05 Duplikat' },
    });
    assert.equal(duplicate.status, 409, 'produk dengan resep harus ditolak 409');
    assert.equal(duplicate.json.code, 'CONFLICT');
    assert.match(String(duplicate.json.message), /resep/i);
    assert.ok(duplicate.json.meta?.request_id, 'envelope error §2.1 tetap lengkap');

    const dupCount = await query('SELECT COUNT(*)::int AS c FROM hpp_recipes WHERE product_id = $1', [productId]);
    assert.equal(Number(dupCount.rows[0].c), 1, 'tidak boleh ada resep duplikat untuk satu produk');
  } finally {
    cacheService.invalidatePattern = originalInvalidate;
    await purgeAc05Product(productId);
  }
});


test('30. AC-05.3 + UC-H03/H04 + RBAC — validasi 400 field-level, update/hapus resep, kasir 403', async () => {
  const seedRecipeId = '66666666-6666-4666-8666-666666666601';
  let productId = null;
  let recipeId = null;

  try {
    // AC-05.3 — NS > NP ditolak pada hitung & simpan
    const nsGtNpCalc = await api('/hpp/calculate', {
      method: 'POST',
      token: ownerToken,
      body: { ...AC05_BASE_PAYLOAD, nilai_perolehan: 100000, nilai_sisa: 250000 },
    });
    assert.equal(nsGtNpCalc.status, 400);
    assert.equal(nsGtNpCalc.json.code, 'VALIDATION_ERROR');
    assert.equal(nsGtNpCalc.json.errors[0].field, 'nilai_sisa');
    assert.ok(String(nsGtNpCalc.json.errors[0].message).length > 0);

    const badMargin = await api('/hpp/calculate', {
      method: 'POST',
      token: ownerToken,
      body: { ...AC05_BASE_PAYLOAD, m_target: 0.96 },
    });
    assert.equal(badMargin.status, 400);
    assert.equal(badMargin.json.errors[0].field, 'm_target');

    const product = await createAc05Product('Validasi');
    productId = product.id;

    const nsGtNpSave = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: {
        ...AC05_BASE_PAYLOAD,
        product_id: productId,
        nama_resep: 'Resep NS > NP',
        nilai_perolehan: 100000,
        nilai_sisa: 250000,
      },
    });
    assert.equal(nsGtNpSave.status, 400);
    assert.equal(nsGtNpSave.json.errors[0].field, 'nilai_sisa');

    const missingMaterial = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: {
        ...AC05_BASE_PAYLOAD,
        product_id: productId,
        nama_resep: 'Resep Tanpa Material',
        items: [{ pemakaian_qty: 1, susut_persen: 0, jumlah_celup: 1 }],
      },
    });
    assert.equal(missingMaterial.status, 400);
    assert.match(String(missingMaterial.json.errors?.[0]?.field || ''), /^items/);

    const noRecipeRows = await query('SELECT COUNT(*)::int AS c FROM hpp_recipes WHERE product_id = $1', [productId]);
    assert.equal(Number(noRecipeRows.rows[0].c), 0, 'kegagalan validasi tidak boleh menyimpan resep');

    // UC-H02 → UC-H03: simpan lalu ubah resep & snapshot
    const created = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: { ...AC05_BASE_PAYLOAD, product_id: productId, nama_resep: 'Resep Uji AC-05 Update' },
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    recipeId = created.json.data.recipe.id;
    const hppBefore = Number(created.json.data.breakdown.hpp_unit);

    const updated = await api(`/hpp/recipes/${recipeId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        ...AC05_BASE_PAYLOAD,
        product_id: productId,
        nama_resep: 'Resep Uji AC-05 Update (revisi)',
        u_warna: 250000,
        yield_qty: 2,
        items: [{ material_id: AC05_MORI, pemakaian_qty: 3, susut_persen: 2, jumlah_celup: 1 }],
      },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.json));
    const hppAfter = Number(updated.json.data.breakdown.hpp_unit);
    assert.notEqual(hppAfter, hppBefore, 'HPP harus berubah setelah parameter/resep diubah');

    const itemRowsAfterUpdate = await query('SELECT COUNT(*)::int AS c FROM hpp_recipe_items WHERE recipe_id = $1', [recipeId]);
    assert.equal(Number(itemRowsAfterUpdate.rows[0].c), 1, 'item resep harus diganti sesuai payload baru');

    const productDetail = await api(`/products/${productId}`, { token: ownerToken });
    assert.equal(Number(productDetail.json.data.product.hpp_unit_snapshot), hppAfter, 'snapshot produk mengikuti resep terbaru');


    // RBAC HPP — kasir hanya boleh membaca
    const cashierList = await api('/hpp/recipes', { token: cashierToken });
    assert.equal(cashierList.status, 200, 'kasir boleh melihat daftar resep');

    const deniedCalculate = await api('/hpp/calculate', { method: 'POST', token: cashierToken, body: AC05_BASE_PAYLOAD });
    assert.equal(deniedCalculate.status, 403);
    assert.equal(deniedCalculate.json.code, 'FORBIDDEN');

    const deniedCreate = await api('/hpp/recipes', {
      method: 'POST',
      token: cashierToken,
      body: { ...AC05_BASE_PAYLOAD, product_id: productId, nama_resep: 'Kasir Tidak Boleh' },
    });
    assert.equal(deniedCreate.status, 403);

    const deniedUpdate = await api(`/hpp/recipes/${seedRecipeId}`, {
      method: 'PUT',
      token: cashierToken,
      body: { ...AC05_BASE_PAYLOAD, product_id: '22222222-2222-4222-8222-222222222201', nama_resep: 'Kasir Tidak Boleh' },
    });
    assert.equal(deniedUpdate.status, 403);

    const deniedDelete = await api(`/hpp/recipes/${seedRecipeId}`, { method: 'DELETE', token: cashierToken });
    assert.equal(deniedDelete.status, 403);
    const seedRecipeStill = await query('SELECT id FROM hpp_recipes WHERE id = $1', [seedRecipeId]);
    assert.equal(seedRecipeStill.rowCount, 1, 'kasir tidak boleh menghapus resep');

    // UC-H04 — hapus resep: item ikut hilang, snapshot historis produk dipertahankan
    const removed = await api(`/hpp/recipes/${recipeId}`, { method: 'DELETE', token: ownerToken });
    assert.equal(removed.status, 200);
    assert.equal(removed.json.data.deleted_id, recipeId);
    recipeId = null;

    const recipeGone = await query('SELECT id FROM hpp_recipes WHERE id = $1', [removed.json.data.deleted_id]);
    assert.equal(recipeGone.rowCount, 0, 'resep harus terhapus');
    const itemsGone = await query('SELECT COUNT(*)::int AS c FROM hpp_recipe_items WHERE recipe_id = $1', [
      removed.json.data.deleted_id,
    ]);
    assert.equal(Number(itemsGone.rows[0].c), 0, 'hpp_recipe_items harus ikut terhapus');

    const productAfterDelete = await api(`/products/${productId}`, { token: ownerToken });
    assert.equal(
      Number(productAfterDelete.json.data.product.hpp_unit_snapshot),
      hppAfter,
      'snapshot terakhir tetap historis setelah resep dihapus',
    );
  } finally {
    if (recipeId) {
      await query('DELETE FROM hpp_recipe_items WHERE recipe_id = $1', [recipeId]).catch(() => {});
      await query('DELETE FROM hpp_recipes WHERE id = $1', [recipeId]).catch(() => {});
    }
    await purgeAc05Product(productId);
  }
});


test('31. AC-03.1 & AC-03.2 — checkout lunas sukses (2 item) lalu blokir qty > stok', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const prodA = await createProductFixture({ nama: 'Kain Uji AC03 A', harga: 500000, stok: 10, hpp: 300000 });
  const prodB = await createProductFixture({ nama: 'Kain Uji AC03 B', harga: 400000, stok: 5, hpp: 250000 });
  const createdIds = [];
  try {
    const res = await api('/transactions', {
      method: 'POST',
      token: owner.csrf,
      body: posPayload({
        items: [
          { product_id: prodA.id, qty: 2, harga_satuan: 600000 },
          { product_id: prodB.id, qty: 1, harga_satuan: 450000 },
        ],
      }),
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.status, 'success');
    assert.equal(res.json.code, 'OK');
    assert.ok(res.json.meta.request_id && res.json.meta.timestamp, 'meta §2.1 wajib ada');
    const trx = res.json.data.transaction;
    createdIds.push(trx.id);
    assert.match(trx.kode_transaksi, /^TRX-\d{4}-[0-9A-F]{6,}$/);
    assert.equal(await productStock(prodA.id), 8, 'stok A berkurang tepat 2');
    assert.equal(await productStock(prodB.id), 4, 'stok B berkurang tepat 1');

    const snap = await query(
      'SELECT hpp_snapshot FROM transaction_items WHERE transaction_id = $1 ORDER BY hpp_snapshot DESC',
      [trx.id],
    );
    assert.equal(snap.rowCount, 2);
    assert.equal(Number(snap.rows[0].hpp_snapshot), 300000);
    assert.equal(Number(snap.rows[1].hpp_snapshot), 250000);

    const before = await query('SELECT COUNT(*)::int AS c FROM transactions');
    const blocked = await api('/transactions', {
      method: 'POST',
      token: owner.csrf,
      body: posPayload({ items: [{ product_id: prodA.id, qty: 99, harga_satuan: 600000 }] }),
    });
    assert.equal(blocked.status, 400);
    assert.equal(blocked.json.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(blocked.json.errors), 'errors[] wajib ada');
    assert.equal(blocked.json.errors[0].field, 'items');
    assert.match(blocked.json.message, /tersedia 8, diminta 99/);
    assert.equal(await productStock(prodA.id), 8, 'stok tidak boleh berubah saat ditolak');
    const after = await query('SELECT COUNT(*)::int AS c FROM transactions');
    assert.equal(after.rows[0].c, before.rows[0].c, 'tidak ada transaksi tersimpan saat ditolak');
  } finally {
    await cleanupTransactions(createdIds);
  }
});


test('32. AC-03.3 & AC-03.4 — guard below-HPP, validasi DP, dan jatuh tempo wajib', async () => {
  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  const prod = await createProductFixture({ nama: 'Kain Uji AC03 C', harga: 500000, stok: 10, hpp: 300000 });
  const createdIds = [];
  try {
    const blocked = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 250000 }] }),
    });
    assert.equal(blocked.status, 400);
    assert.equal(blocked.json.code, 'VALIDATION_ERROR');
    assert.equal(blocked.json.data.below_hpp_warning, true);
    assert.ok(Array.isArray(blocked.json.errors), 'errors[] dihadirkan');

    const warned = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 250000 }], extra: { confirm_below_hpp: true } }),
    });
    assert.equal(warned.status, 201);
    assert.equal(warned.json.data.warning.below_hpp, true);
    createdIds.push(warned.json.data.transaction.id);
    assert.equal(await productStock(prod.id), 9);

    const dpZero = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 500000 }], status: 'dp', nominal: 0, dueDate: '2026-12-31' }),
    });
    assert.equal(dpZero.status, 400);
    assert.equal(dpZero.json.code, 'VALIDATION_ERROR');

    const dpOver = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 500000 }], status: 'dp', nominal: 500001, dueDate: '2026-12-31' }),
    });
    assert.equal(dpOver.status, 400);
    assert.equal(dpOver.json.code, 'VALIDATION_ERROR');

    const dpNoDue = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 500000 }], status: 'dp', nominal: 200000 }),
    });
    assert.equal(dpNoDue.status, 400);
    assert.equal(dpNoDue.json.code, 'VALIDATION_ERROR');
    assert.ok(
      dpNoDue.json.errors.some((row) => row.field === 'tanggal_jatuh_tempo'),
      'errors[] harus menyorot tanggal_jatuh_tempo',
    );

    const dpOk = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 500000 }], status: 'dp', nominal: 200000, dueDate: '2027-01-31' }),
    });
    assert.equal(dpOk.status, 201);
    const dpTrx = dpOk.json.data.transaction;
    createdIds.push(dpTrx.id);
    assert.equal(Number(dpTrx.sisa_tagihan), 300000);
    assert.equal(dpTrx.tanggal_jatuh_tempo, '2027-01-31');
    assert.equal(Number(dpTrx.nominal_dibayar), 200000);
  } finally {
    await cleanupTransactions(createdIds);
  }
});


test('33. AC-03.5 & T-F4-03 — idempotensi double-submit + pagination/sort riwayat', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const prod = await createProductFixture({ nama: 'Kain Uji AC03 D', harga: 150000, stok: 3, hpp: 100000 });
  const key = crypto.randomUUID();
  const createdIds = [];
  try {
    const body = posPayload({ items: [{ product_id: prod.id, qty: 2, harga_satuan: 150000 }] });
    const first = await api('/transactions', {
      method: 'POST',
      token: owner.csrf,
      headers: { 'Idempotency-Key': key },
      body,
    });
    assert.equal(first.status, 201);
    const trxId = first.json.data.transaction.id;
    createdIds.push(trxId);
    assert.equal(await productStock(prod.id), 1, 'stok berkurang 1×');

    const replay = await api('/transactions', {
      method: 'POST',
      token: owner.csrf,
      headers: { 'Idempotency-Key': key },
      body,
    });
    assert.equal(replay.status, 201);
    assert.equal(String(replay.headers.get('idempotency-replayed')).toLowerCase(), 'true');
    assert.equal(replay.json.data.transaction.id, trxId, 'respons kedua identik');
    assert.equal(await productStock(prod.id), 1, 'stok tidak berkurang dua kali');
    const count = await query('SELECT COUNT(*)::int AS c FROM transaction_items WHERE transaction_id = $1', [trxId]);
    assert.equal(count.rows[0].c, 1);

    const mismatch = await api('/transactions', {
      method: 'POST',
      token: owner.csrf,
      headers: { 'Idempotency-Key': key },
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 150000 }] }),
    });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.json.code, 'CONFLICT');

    const list = await api('/transactions?page=1&limit=10&sort=-tanggal', { token: owner.csrf });
    assert.equal(list.status, 200);
    const page = list.json.meta.pagination;
    assert.equal(page.page, 1);
    assert.equal(page.limit, 10);
    assert.ok(page.total >= 1);
    assert.equal(page.total_pages, Math.ceil(page.total / page.limit));
    assert.ok(list.json.data.transactions.length <= 10);

    const badSort = await api('/transactions?sort=drop_table', { token: owner.csrf });
    assert.equal(badSort.status, 400);
    assert.equal(badSort.json.code, 'VALIDATION_ERROR');
    assert.equal(badSort.json.errors[0].field, 'sort');

    const badLimit = await api('/transactions?limit=500', { token: owner.csrf });
    assert.equal(badLimit.status, 400);
    assert.equal(badLimit.json.errors[0].field, 'limit');
  } finally {
    await cleanupTransactions(createdIds);
    await query('DELETE FROM idempotency_keys WHERE key = $1', [key]).catch(() => {});
  }
});


test('34. H-01/H-02 & AC-07.3 — ownership 24 jam, RBAC hapus, restore stok, audit_logs', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  const prod = await createProductFixture({ nama: 'Kain Uji AC03 E', harga: 200000, stok: 10, hpp: 120000 });
  const createdIds = [];
  try {
    const ownerTrx = await api('/transactions', {
      method: 'POST',
      token: owner.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 2, harga_satuan: 250000 }] }),
    });
    assert.equal(ownerTrx.status, 201);
    const ownerTrxId = ownerTrx.json.data.transaction.id;
    createdIds.push(ownerTrxId);

    const editForeign = await api(`/transactions/${ownerTrxId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { nama_pelanggan_anonim: 'Coba Edit Milik Owner', items: [{ product_id: prod.id, qty: 2, harga_satuan: 250000 }] },
    });
    assert.equal(editForeign.status, 403);
    assert.equal(editForeign.json.code, 'FORBIDDEN');

    const statusForeign = await api(`/transactions/${ownerTrxId}/status`, {
      method: 'PATCH',
      token: cashier.csrf,
      body: { status_bayar: 'lunas' },
    });
    assert.equal(statusForeign.status, 403);

    const cashierTrx = await api('/transactions', {
      method: 'POST',
      token: cashier.csrf,
      body: posPayload({ items: [{ product_id: prod.id, qty: 1, harga_satuan: 250000 }] }),
    });
    assert.equal(cashierTrx.status, 201);
    const cashierTrxId = cashierTrx.json.data.transaction.id;
    const cashierKode = cashierTrx.json.data.transaction.kode_transaksi;
    createdIds.push(cashierTrxId);
    assert.equal(await productStock(prod.id), 7);

    const selfEdit = await api(`/transactions/${cashierTrxId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { nama_pelanggan_anonim: 'Kasir Edit Sendiri', items: [{ product_id: prod.id, qty: 1, harga_satuan: 250000 }] },
    });
    assert.equal(selfEdit.status, 200);
    const selfStatus = await api(`/transactions/${cashierTrxId}/status`, {
      method: 'PATCH',
      token: cashier.csrf,
      body: { status_bayar: 'lunas' },
    });
    assert.equal(selfStatus.status, 200);

    await query("UPDATE transactions SET created_at = NOW() - INTERVAL '25 hours' WHERE id = $1", [cashierTrxId]);
    const staleEdit = await api(`/transactions/${cashierTrxId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { nama_pelanggan_anonim: 'Lewat 24 Jam', items: [{ product_id: prod.id, qty: 1, harga_satuan: 250000 }] },
    });
    assert.equal(staleEdit.status, 403);

    const cashierDelete = await api(`/transactions/${cashierTrxId}`, { method: 'DELETE', token: cashier.csrf });
    assert.equal(cashierDelete.status, 403);
    assert.equal(cashierDelete.json.code, 'FORBIDDEN');
    const stillThere = await query('SELECT COUNT(*)::int AS c FROM transactions WHERE id = $1', [cashierTrxId]);
    assert.equal(stillThere.rows[0].c, 1);
    assert.equal(await productStock(prod.id), 7, 'stok utuh saat hapus ditolak');

    const stockBefore = await productStock(prod.id);
    const ownerDelete = await api(`/transactions/${cashierTrxId}`, { method: 'DELETE', token: owner.csrf });
    assert.equal(ownerDelete.status, 200);
    assert.equal(await productStock(prod.id), stockBefore + 1, 'stok item dikembalikan');

    const search = await api(`/transactions?q=${encodeURIComponent(cashierKode)}`, { token: owner.csrf });
    assert.equal(search.status, 200);
    assert.equal(search.json.data.transactions.length, 0, 'transaksi hilang dari riwayat');

    const audit = await query(
      "SELECT actor_id, action, entity_type, entity_id, before_json, after_json, ip FROM audit_logs WHERE entity_id = $1 AND action = 'transaction.delete' ORDER BY created_at DESC LIMIT 1",
      [cashierTrxId],
    );
    assert.equal(audit.rowCount, 1, 'audit_logs wajib mencatat penghapusan');
    const row = audit.rows[0];
    assert.equal(row.actor_id, ephemeralOwner.id);
    assert.equal(row.entity_type, 'transaction');
    assert.equal(row.entity_id, cashierTrxId);
    assert.ok(row.before_json && row.before_json.kode_transaksi === cashierKode, 'before_json memuat snapshot');
    const serialized = JSON.stringify({ before: row.before_json, after: row.after_json });
    assert.ok(!/password|token|cookie|secret/i.test(serialized), 'audit tidak boleh memuat kredensial');
  } finally {
    await cleanupTransactions(createdIds);
  }
});

test('35. AC-04.1 â€” OCR low-confidence tersimpan perlu_verifikasi + stok/WMA atomik + ocr_logs tertaut', async () => {
  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const material = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-1 ${suffix}`,
    stok: 5,
    wma: 10000,
  });
  const ocrLogId = await createOcrLogFixture({ confidence: 45, perluVerifikasi: true });
  let expenseId = null;
  try {
    const res = await api('/expenses', {
      method: 'POST',
      token: cashier.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-1 ${suffix}`,
        sumber: 'ocr',
        statusVerifikasi: 'perlu_verifikasi',
        ocrLogId,
        items: [{ nama_bahan: material.nama, qty: 5, satuan: 'meter', harga_satuan: 20000 }],
      }),
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    expenseId = res.json.data.expense.id;
    assert.equal(
      res.json.data.expense.status_verifikasi,
      'perlu_verifikasi',
      'baris low-confidence tanpa koreksi tetap perlu verifikasi',
    );

    const state = await expenseMaterialState(material.id);
    assert.equal(state.stok, 10, 'stok bertambah tepat satu kali');
    assert.equal(state.wma, 20000, 'WMA dihitung ulang dari riwayat pembelian');

    const link = await query(
      'SELECT expense_id, perlu_verifikasi, koreksi_pengguna FROM ocr_logs WHERE id = $1',
      [ocrLogId],
    );
    assert.equal(link.rows[0].expense_id, expenseId, 'ocr_logs tertaut ke pengeluaran');
    assert.equal(link.rows[0].perlu_verifikasi, true);
    assert.equal(link.rows[0].koreksi_pengguna, null, 'tanpa koreksi lengkap');

    const audit = await query(
      "SELECT actor_id, before_json, after_json FROM audit_logs WHERE entity_type = 'expense' AND entity_id = $1 AND action = 'expense.create'",
      [expenseId],
    );
    assert.equal(audit.rowCount, 1, 'audit create tercatat');
    assert.equal(audit.rows[0].actor_id, ephemeralCashier.id);
    assert.equal(audit.rows[0].before_json, null);
    assert.equal(audit.rows[0].after_json.status_verifikasi, 'perlu_verifikasi');
  } finally {
    await cleanupAc04Artifacts({
      expenseIds: [expenseId],
      ocrLogIds: [ocrLogId],
      materialIds: [material.id],
    });
  }
});

test('36. AC-04.2 â€” Semua baris terkonfirmasi / input manual tersimpan terverifikasi', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const confirmedMat = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-2 ${suffix}`,
    stok: 2,
    wma: 5000,
  });
  const manualMat = await createExpenseMaterialFixture({
    nama: `Pewarna Uji AC04-2 ${suffix}`,
    stok: 1,
    wma: 3000,
    kategori: 'pewarna',
  });
  const ocrLogId = await createOcrLogFixture({ confidence: 52, perluVerifikasi: true });
  const expenseIds = [];
  try {
    const confirmed = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-2 ${suffix}`,
        statusVerifikasi: 'terverifikasi',
        ocrLogId,
        koreksiPengguna: {
          items: [
            { nama_bahan: confirmedMat.nama, qty: 2, satuan: 'meter', harga_satuan: 9000 },
          ],
        },
        items: [{ nama_bahan: confirmedMat.nama, qty: 2, satuan: 'meter', harga_satuan: 9000 }],
      }),
    });
    assert.equal(confirmed.status, 201, JSON.stringify(confirmed.json));
    expenseIds.push(confirmed.json.data.expense.id);
    assert.equal(confirmed.json.data.expense.status_verifikasi, 'terverifikasi');

    const confirmedState = await expenseMaterialState(confirmedMat.id);
    assert.equal(confirmedState.stok, 4);
    assert.equal(confirmedState.wma, 9000);

    const confirmedLog = await query(
      'SELECT expense_id, perlu_verifikasi, koreksi_pengguna FROM ocr_logs WHERE id = $1',
      [ocrLogId],
    );
    assert.equal(confirmedLog.rows[0].expense_id, expenseIds[0]);
    assert.equal(confirmedLog.rows[0].perlu_verifikasi, false);
    assert.ok(confirmedLog.rows[0].koreksi_pengguna, 'koreksi pengguna tersimpan');

    const manual = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-2 Manual ${suffix}`,
        sumber: 'manual',
        items: [{ nama_bahan: manualMat.nama, qty: 1, satuan: 'kg', harga_satuan: 4000 }],
      }),
    });
    assert.equal(manual.status, 201, JSON.stringify(manual.json));
    expenseIds.push(manual.json.data.expense.id);
    assert.equal(
      manual.json.data.expense.status_verifikasi,
      'terverifikasi',
      'input manual valid langsung terverifikasi',
    );
  } finally {
    await cleanupAc04Artifacts({
      expenseIds,
      ocrLogIds: [ocrLogId],
      materialIds: [confirmedMat.id, manualMat.id],
    });
  }
});

test('37. AC-04.3 â€” Approve owner: PUT terverifikasi, hilang dari filter perlu, audit tercatat', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const material = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-3 ${suffix}`,
    stok: 1,
    wma: 12000,
  });
  const ocrLogId = await createOcrLogFixture({ confidence: 48, perluVerifikasi: true });
  let expenseId = null;
  try {
    const created = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-3 ${suffix}`,
        statusVerifikasi: 'perlu_verifikasi',
        ocrLogId,
        items: [{ nama_bahan: material.nama, qty: 1, satuan: 'meter', harga_satuan: 12000 }],
      }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    expenseId = created.json.data.expense.id;
    const kode = created.json.data.expense.kode_pengeluaran;
    assert.equal(created.json.data.expense.status_verifikasi, 'perlu_verifikasi');

    const beforeFilter = await api(
      `/expenses?status_verifikasi=perlu_verifikasi&q=${encodeURIComponent(kode)}`,
      { token: owner.csrf },
    );
    assert.equal(beforeFilter.status, 200);
    assert.ok(beforeFilter.json.data.expenses.some((exp) => exp.id === expenseId));

    const approved = await api(`/expenses/${expenseId}`, {
      method: 'PUT',
      token: owner.csrf,
      body: { status_verifikasi: 'terverifikasi' },
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    assert.equal(approved.json.data.expense.status_verifikasi, 'terverifikasi');

    const afterFilter = await api(
      `/expenses?status_verifikasi=perlu_verifikasi&q=${encodeURIComponent(kode)}`,
      { token: owner.csrf },
    );
    assert.equal(afterFilter.status, 200);
    assert.ok(!afterFilter.json.data.expenses.some((exp) => exp.id === expenseId));

    const log = await query('SELECT perlu_verifikasi FROM ocr_logs WHERE id = $1', [ocrLogId]);
    assert.equal(log.rows[0].perlu_verifikasi, false, 'flag ocr_logs ikut diperbarui');

    const audit = await query(
      "SELECT actor_id, before_json, after_json FROM audit_logs WHERE entity_type = 'expense' AND entity_id = $1 AND action = 'expense.approve'",
      [expenseId],
    );
    assert.equal(audit.rowCount, 1, 'audit approve tercatat');
    assert.equal(audit.rows[0].actor_id, ephemeralOwner.id);
    assert.equal(audit.rows[0].before_json.status_verifikasi, 'perlu_verifikasi');
    assert.equal(audit.rows[0].after_json.status_verifikasi, 'terverifikasi');
  } finally {
    await cleanupAc04Artifacts({
      expenseIds: [expenseId],
      ocrLogIds: [ocrLogId],
      materialIds: [material.id],
    });
  }
});

test('38. AC-04.4 â€” Kasir ditolak 403 saat Approve dan Hapus pengeluaran', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const cashierMat = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-4 Kasir ${suffix}`,
    stok: 1,
    wma: 8000,
  });
  const ownerMat = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-4 Owner ${suffix}`,
    stok: 1,
    wma: 8000,
  });
  const cashierLog = await createOcrLogFixture({ confidence: 40, perluVerifikasi: true });
  const ownerLog = await createOcrLogFixture({ confidence: 40, perluVerifikasi: true });
  const expenseIds = [];
  try {
    const cashierOwn = await api('/expenses', {
      method: 'POST',
      token: cashier.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-4 Kasir ${suffix}`,
        statusVerifikasi: 'perlu_verifikasi',
        ocrLogId: cashierLog,
        items: [{ nama_bahan: cashierMat.nama, qty: 1, satuan: 'meter', harga_satuan: 8000 }],
      }),
    });
    assert.equal(cashierOwn.status, 201, JSON.stringify(cashierOwn.json));
    const cashierExpenseId = cashierOwn.json.data.expense.id;
    expenseIds.push(cashierExpenseId);

    const cashierApprove = await api(`/expenses/${cashierExpenseId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { status_verifikasi: 'terverifikasi' },
    });
    assert.equal(cashierApprove.status, 403, 'kasir tidak boleh approve');
    assert.equal(cashierApprove.json.code, 'FORBIDDEN');
    const stillPending = await query('SELECT status_verifikasi FROM expenses WHERE id = $1', [cashierExpenseId]);
    assert.equal(stillPending.rows[0].status_verifikasi, 'perlu_verifikasi', 'status tidak berubah');
    const approveAudit = await query(
      "SELECT COUNT(*)::int AS c FROM audit_logs WHERE entity_id = $1 AND action = 'expense.approve'",
      [cashierExpenseId],
    );
    assert.equal(approveAudit.rows[0].c, 0, 'tidak ada audit approve dari kasir');

    const ownerExpense = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-4 Owner ${suffix}`,
        statusVerifikasi: 'perlu_verifikasi',
        ocrLogId: ownerLog,
        items: [{ nama_bahan: ownerMat.nama, qty: 1, satuan: 'meter', harga_satuan: 8000 }],
      }),
    });
    assert.equal(ownerExpense.status, 201, JSON.stringify(ownerExpense.json));
    const ownerExpenseId = ownerExpense.json.data.expense.id;
    expenseIds.push(ownerExpenseId);

    const deleteForeign = await api(`/expenses/${ownerExpenseId}`, {
      method: 'DELETE',
      token: cashier.csrf,
    });
    assert.equal(deleteForeign.status, 403);
    assert.equal(deleteForeign.json.code, 'FORBIDDEN');
    const ownerStill = await query('SELECT COUNT(*)::int AS c FROM expenses WHERE id = $1', [ownerExpenseId]);
    assert.equal(ownerStill.rows[0].c, 1, 'data owner tetap ada');

    const deleteOwn = await api(`/expenses/${cashierExpenseId}`, {
      method: 'DELETE',
      token: cashier.csrf,
    });
    assert.equal(deleteOwn.status, 403, 'kasir tidak boleh hapus meski miliknya');
    const cashierStill = await query('SELECT COUNT(*)::int AS c FROM expenses WHERE id = $1', [cashierExpenseId]);
    assert.equal(cashierStill.rows[0].c, 1);
  } finally {
    await cleanupAc04Artifacts({
      expenseIds,
      ocrLogIds: [cashierLog, ownerLog],
      materialIds: [cashierMat.id, ownerMat.id],
    });
  }
});

test('39. AC-04 â€” Ownership 24 jam & idempotensi POST /expenses (tanpa duplikasi stok/WMA)', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const cashierMat = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-5 Kasir ${suffix}`,
    stok: 2,
    wma: 10000,
  });
  const ownerMat = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-5 Owner ${suffix}`,
    stok: 2,
    wma: 10000,
  });
  const idemMat = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-5 Idem ${suffix}`,
    stok: 1,
    wma: 5000,
  });
  const idempotencyKey = crypto.randomUUID();
  const expenseIds = [];
  try {
    const cashierOwn = await api('/expenses', {
      method: 'POST',
      token: cashier.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-5 Kasir ${suffix}`,
        sumber: 'manual',
        items: [{ nama_bahan: cashierMat.nama, qty: 1, satuan: 'meter', harga_satuan: 10000 }],
      }),
    });
    assert.equal(cashierOwn.status, 201, JSON.stringify(cashierOwn.json));
    const cashierExpenseId = cashierOwn.json.data.expense.id;
    expenseIds.push(cashierExpenseId);
    assert.equal(cashierOwn.json.data.expense.status_verifikasi, 'terverifikasi');

    const selfEdit = await api(`/expenses/${cashierExpenseId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { toko: `Toko Uji AC04-5 Kasir Edit ${suffix}` },
    });
    assert.equal(selfEdit.status, 200, 'kasir boleh edit miliknya <= 24 jam');
    assert.equal(selfEdit.json.data.expense.toko, `Toko Uji AC04-5 Kasir Edit ${suffix}`);

    const ownerOwn = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-5 Owner ${suffix}`,
        sumber: 'manual',
        items: [{ nama_bahan: ownerMat.nama, qty: 1, satuan: 'meter', harga_satuan: 10000 }],
      }),
    });
    assert.equal(ownerOwn.status, 201, JSON.stringify(ownerOwn.json));
    const ownerExpenseId = ownerOwn.json.data.expense.id;
    expenseIds.push(ownerExpenseId);

    const foreignEdit = await api(`/expenses/${ownerExpenseId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { toko: `Coba Edit Milik Owner ${suffix}` },
    });
    assert.equal(foreignEdit.status, 403, 'kasir tidak boleh edit milik owner');
    assert.equal(foreignEdit.json.code, 'FORBIDDEN');

    await query("UPDATE expenses SET created_at = NOW() - INTERVAL '25 hours' WHERE id = $1", [cashierExpenseId]);
    const staleEdit = await api(`/expenses/${cashierExpenseId}`, {
      method: 'PUT',
      token: cashier.csrf,
      body: { toko: `Lewat 24 Jam ${suffix}` },
    });
    assert.equal(staleEdit.status, 403, 'kasir tidak boleh edit pengeluaran > 24 jam');
    assert.equal(staleEdit.json.code, 'FORBIDDEN');

    const idemBody = buildExpensePayload({
      toko: `Toko Uji AC04-5 Idem ${suffix}`,
      sumber: 'manual',
      items: [{ nama_bahan: idemMat.nama, qty: 2, satuan: 'meter', harga_satuan: 15000 }],
    });
    const first = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: idemBody,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    assert.equal(first.status, 201, JSON.stringify(first.json));
    const idemExpenseId = first.json.data.expense.id;
    expenseIds.push(idemExpenseId);
    const stateAfterFirst = await expenseMaterialState(idemMat.id);
    assert.equal(stateAfterFirst.stok, 3);
    assert.equal(stateAfterFirst.wma, 15000);

    const replay = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: idemBody,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    assert.equal(replay.status, 201, 'replay mengembalikan status pertama');
    assert.equal(replay.headers.get('idempotency-replayed'), 'true');
    assert.equal(replay.json.data.expense.id, idemExpenseId, 'tidak membuat pengeluaran baru');

    const stateAfterReplay = await expenseMaterialState(idemMat.id);
    assert.deepEqual(stateAfterReplay, stateAfterFirst, 'stok/WMA tidak berubah pada replay');
    const count = await query('SELECT COUNT(*)::int AS c FROM expenses WHERE id = $1', [idemExpenseId]);
    assert.equal(count.rows[0].c, 1);
  } finally {
    await cleanupAc04Artifacts({
      expenseIds,
      idempotencyKeys: [idempotencyKey],
      materialIds: [cashierMat.id, ownerMat.id, idemMat.id],
    });
  }
});

test('40. AC-04.5 â€” AI nonaktif: scan fallback 200 lalu simpan pengeluaran tetap 201', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const material = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-5 Fallback ${suffix}`,
    stok: 1,
    wma: 1000,
  });
  const originalComputeEnabled = env.computeEnabled;
  let expenseId = null;
  let ocrLogId = null;
  try {
    env.computeEnabled = false;
    const form = new FormData();
    form.append('file', new Blob([makeSamplePng()], { type: 'image/png' }), 'nota-contoh-ac04.png');
    const scan = await api('/expenses/scan', { method: 'POST', token: owner.csrf, formData: form });
    assert.equal(scan.status, 200, JSON.stringify(scan.json));
    assert.equal(scan.json.data.is_fallback, true, 'mode draf fallback');
    assert.equal(scan.json.data.code, 'OCR_LOW_CONFIDENCE');
    assert.ok(Array.isArray(scan.json.data.items) && scan.json.data.items.length >= 1);
    ocrLogId = scan.json.data.ocr_log_id;
    assert.ok(ocrLogId, 'ocr_log_id draf fallback tersedia');

    const saved = await api('/expenses', {
      method: 'POST',
      token: owner.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-5 Fallback ${suffix}`,
        sumber: 'ocr',
        statusVerifikasi: 'terverifikasi',
        ocrLogId,
        items: [{ nama_bahan: material.nama, qty: 1, satuan: 'meter', harga_satuan: 1000 }],
      }),
    });
    assert.equal(saved.status, 201, JSON.stringify(saved.json));
    expenseId = saved.json.data.expense.id;
    assert.equal(saved.json.data.expense.status_verifikasi, 'terverifikasi');

    const state = await expenseMaterialState(material.id);
    assert.equal(state.stok, 2, 'penyimpanan lanjutan tetap memperbarui stok');
    assert.equal(state.wma, 1000);
  } finally {
    env.computeEnabled = originalComputeEnabled;
    await cleanupAc04Artifacts({
      expenseIds: [expenseId],
      ocrLogIds: [ocrLogId],
      materialIds: [material.id],
    });
  }
});

test('41. UC-E08 â€” Bukti nota privat: upload, akses berbasis ownership, presigned <=300 dtk, hapus owner', async () => {
  const owner = await loginSession(ephemeralOwner.email, ephemeralOwner.password);
  const cashier = await loginSession(ephemeralCashier.email, ephemeralCashier.password);
  const otherCashier = await createUserFixture({ role: 'cashier', nama: 'Kasir Lain AC-04' });
  const other = await loginSession(otherCashier.email, otherCashier.password);
  const suffix = crypto.randomBytes(3).toString('hex');
  const material = await createExpenseMaterialFixture({
    nama: `Kain Uji AC04-6 Bukti ${suffix}`,
    stok: 1,
    wma: 5000,
  });
  let expenseId = null;
  let deletedExpenseId = null;
  let buktiKey = null;
  try {
    const created = await api('/expenses', {
      method: 'POST',
      token: cashier.csrf,
      body: buildExpensePayload({
        toko: `Toko Uji AC04-6 Bukti ${suffix}`,
        sumber: 'manual',
        items: [{ nama_bahan: material.nama, qty: 1, satuan: 'meter', harga_satuan: 5000 }],
      }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    expenseId = created.json.data.expense.id;

    const uploaded = await uploadReceipt(expenseId, makeSamplePng(), owner.csrf, {
      filename: 'bukti-ac04.png',
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.json));
    buktiKey = uploaded.json.data.bukti_key;
    assert.match(buktiKey, /^receipts\/[0-9a-f-]+\.webp$/);
    assert.equal(uploaded.json.data.mime_type, 'image/webp');
    assert.ok(uploaded.json.data.size_bytes > 0);
    assert.equal(uploaded.json.data.expires_in_seconds, 300);
    assert.ok(fs.existsSync(receiptFilePath(buktiKey)), 'object privat tersimpan di luar /uploads');

    const tooBig = await uploadReceipt(expenseId, Buffer.alloc(6 * 1024 * 1024, 0xff), owner.csrf, {
      filename: 'bukti-besar.png',
    });
    assert.equal(tooBig.status, 413);
    assert.equal(tooBig.json.code, 'FILE_TOO_LARGE');

    const fake = await uploadReceipt(expenseId, Buffer.from('ini teks bukan gambar'), owner.csrf, {
      filename: 'bukti-palsu.png',
    });
    assert.equal(fake.status, 415);
    assert.equal(fake.json.code, 'UNSUPPORTED_MEDIA_TYPE');

    const anonymous = await fetchBytes(`/expenses/${expenseId}/receipt`);
    assert.equal(anonymous.status, 401, 'anonim tidak boleh melihat bukti');

    const foreign = await fetchBytes(`/expenses/${expenseId}/receipt`, { token: other.csrf });
    assert.equal(foreign.status, 403, 'kasir bukan pembuat ditolak');
    assert.equal(foreign.json.code, 'FORBIDDEN');

    const creatorView = await fetchBytes(`/expenses/${expenseId}/receipt`, { token: cashier.csrf });
    assert.equal(creatorView.status, 200);
    assert.match(String(creatorView.headers.get('cache-control') || ''), /no-store, private/i);
    assert.match(String(creatorView.headers.get('content-type') || ''), /image\/webp/i);
    assert.ok(creatorView.buffer.length > 0);

    const ownerView = await fetchBytes(`/expenses/${expenseId}/receipt`, { token: owner.csrf });
    assert.equal(ownerView.status, 200);

    // URL presigned <= 300 dtk: signing offline dengan konfigurasi S3 dummy (tanpa kredensial asli).
    const originalDriver = env.storage.driver;
    const originalS3 = { ...env.storage.s3 };
    try {
      env.storage.driver = 's3';
      Object.assign(env.storage.s3, {
        endpoint: 'https://s3.example.invalid',
        region: 'us-east-1',
        bucket: 'ac04-test-bucket',
        accessKeyId: 'ac04-test-access-key',
        secretAccessKey: 'ac04-test-secret-key',
        forcePathStyle: true,
      });
      const presigned = await storage.getPresignedReceiptUrl(buktiKey, 9999);
      assert.ok(presigned, 'presigned URL terbentuk');
      assert.match(String(presigned), /X-Amz-Expires=300/, 'TTL presigned dibatasi 300 detik');
    } finally {
      env.storage.driver = originalDriver;
      Object.assign(env.storage.s3, originalS3);
    }

    const stateBeforeDelete = await expenseMaterialState(material.id);
    assert.equal(stateBeforeDelete.stok, 2);

    const deleted = await api(`/expenses/${expenseId}`, { method: 'DELETE', token: owner.csrf });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.json));
    const deletedId = expenseId;
    deletedExpenseId = deletedId;
    expenseId = null;
    assert.ok(!fs.existsSync(receiptFilePath(buktiKey)), 'object bukti ikut dihapus setelah commit');

    const stateAfterDelete = await expenseMaterialState(material.id);
    assert.equal(stateAfterDelete.stok, 1, 'stok dikembalikan');
    assert.equal(stateAfterDelete.wma, stateBeforeDelete.wma, 'WMA terakhir yang sah dipertahankan');

    const audit = await query(
      "SELECT actor_id, before_json, after_json FROM audit_logs WHERE entity_type = 'expense' AND entity_id = $1 AND action = 'expense.delete'",
      [deletedId],
    );
    assert.equal(audit.rowCount, 1, 'audit hapus tercatat');
    assert.equal(audit.rows[0].actor_id, ephemeralOwner.id);
    assert.equal(audit.rows[0].after_json, null);
    assert.ok(audit.rows[0].before_json, 'snapshot sebelum hapus tersedia');
  } finally {
    await cleanupAc04Artifacts({
      expenseIds: [expenseId, deletedExpenseId].filter(Boolean),
      materialIds: [material.id],
      receiptKeys: [buktiKey],
    });
  }
});

function buildImportWorkbook(matrixOrSheets) {
  const workbook = XLSX.utils.book_new();
  const sheets = Array.isArray(matrixOrSheets[0]?.[0]) ? matrixOrSheets : [matrixOrSheets];
  sheets.forEach((matrix, index) => {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(matrix),
      `Sheet${index + 1}`,
    );
  });
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

async function uploadImport(token, buffer, filename = 'impor.xlsx') {
  const form = new FormData();
  form.append(
    'file',
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
  return api('/dashboard/upload-data', { method: 'POST', token, formData: form });
}

test('42. H-05 impor tabular batas keras, PII, audit-logs paginasi, health minimal', async () => {
  const importerA = await createUserFixture({ role: 'owner', nama: 'Owner Impor Batas A' });
  const importerB = await createUserFixture({ role: 'owner', nama: 'Owner Impor Batas B' });
  const ownerA = await loginSession(importerA.email, importerA.password);
  const ownerB = await loginSession(importerB.email, importerB.password);

  try {
    const health = await api('/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { status: 'ok' });

    // File bukan XLSX/CSV (PNG) ditolak 415, bukan 500.
    const pngRes = await uploadImport(
      ownerA.csrf,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
      'nota.png',
    );
    assert.equal(pngRes.status, 415);
    assert.equal(pngRes.json.code, 'UNSUPPORTED_MEDIA_TYPE');

    // > 10.000 baris ditolak 422 sebelum insert.
    const manyRows = [['tanggal', 'total']];
    for (let i = 0; i < 10_001; i += 1) {
      manyRows.push(['2026-11-01', 1000 + i]);
    }
    const tooManyRows = await uploadImport(ownerA.csrf, buildImportWorkbook(manyRows), 'besar.xlsx');
    assert.equal(tooManyRows.status, 422);
    assert.equal(tooManyRows.json.code, 'VALIDATION_ERROR');
    assert.match(String(tooManyRows.json.errors?.[0]?.message || ''), /10\.000/);

    // > 30 kolom ditolak 422.
    const manyColumns = [Array.from({ length: 31 }, (_, i) => `kolom_${i + 1}`), [1, 2, 3]];
    const tooManyColumns = await uploadImport(ownerA.csrf, buildImportWorkbook(manyColumns), 'kolom.xlsx');
    assert.equal(tooManyColumns.status, 422);
    assert.equal(tooManyColumns.json.code, 'VALIDATION_ERROR');
    assert.match(String(tooManyColumns.json.errors?.[0]?.message || ''), /30/);

    // > 1 sheet ditolak 422 (akun kedua agar kuota impor 3/jam akun pertama tidak habis).
    const twoSheets = [
      [['tanggal', 'total'], ['2026-11-01', 1000]],
      [['tanggal', 'total'], ['2026-11-02', 2000]],
    ];
    const multiSheet = await uploadImport(ownerB.csrf, buildImportWorkbook(twoSheets), 'dua-sheet.xlsx');
    assert.equal(multiSheet.status, 422);
    assert.equal(multiSheet.json.code, 'VALIDATION_ERROR');
    assert.match(String(multiSheet.json.errors?.[0]?.message || ''), /1 sheet/);

    // Impor valid: PII dibuang, baris invalid masuk skipped, hasil 201.
    const kode = `UJI-IMP-${crypto.randomBytes(3).toString('hex')}`;
    const validMatrix = [
      ['tanggal', 'total', 'NIK', 'no_hp', 'nama_pelanggan_anonim', 'kode_transaksi'],
      ['2026-11-01', 'Rp 1.250.000', '3201234567890001', '081234567890', 'Budi 081234567899', kode],
      ['2026-13-99', '1000', '3201', '0812', 'Invalid Date', `${kode}-2`],
      ['2026-11-02', '0', '3201', '0812', 'Total Nol', `${kode}-3`],
    ];
    const valid = await uploadImport(ownerB.csrf, buildImportWorkbook(validMatrix), 'valid.xlsx');
    assert.equal(valid.status, 201, JSON.stringify(valid.json));
    assert.equal(valid.json.data.inserted_rows, 1);
    assert.equal(valid.json.data.skipped_rows, 2);
    assert.equal(valid.json.data.dropped_sensitive_fields, 6, '2 kolom PII x 3 baris');

    const inserted = await query('SELECT * FROM transactions WHERE kode_transaksi = $1', [kode]);
    assert.equal(inserted.rowCount, 1);
    assert.equal(inserted.rows[0].nama_pelanggan_anonim.includes('081234567899'), false);

    const audit = await api('/audit-logs?entity_type=dashboard&action=dashboard.import&page=1&limit=5', {
      token: ownerB.csrf,
    });
    assert.equal(audit.status, 200);
    assert.equal(audit.json.meta.pagination.page, 1);
    assert.equal(audit.json.meta.pagination.limit, 5);
    assert.ok(audit.json.data.audit_logs.length >= 1);
    const importLog = audit.json.data.audit_logs.find(
      (row) => row.actor_id === importerB.id && row.action === 'dashboard.import',
    );
    assert.ok(importLog, 'audit dashboard.import tercatat');
    assert.equal(importLog.after_json.inserted_rows, 1);
    assert.ok(!JSON.stringify(importLog).match(/password|token|secret/i));
  } finally {
    await query('DELETE FROM transactions WHERE created_by = $1', [importerB.id]).catch(() => {});
    await query('DELETE FROM transactions WHERE created_by = $1', [importerA.id]).catch(() => {});
    await query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [
      [importerA.id, importerB.id],
    ]).catch(() => {});
  }
});


// ---------------------------------------------------------------------------
// T-F6-04: AC-06 (Impor XLSX & batas H-05) + AC-08 (AI/Dashboard/Audit owner-only)
// Semua skenario memakai sesi Cookie + X-CSRF-Token dan membersihkan artefak di finally.
// ---------------------------------------------------------------------------

async function cleanupImportArtifacts(userIds) {
  const ids = userIds.filter(Boolean);
  if (!ids.length) return;
  await query('DELETE FROM transactions WHERE created_by = ANY($1::uuid[])', [ids]).catch(() => {});
  await query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [ids]).catch(() => {});
}

function assertRedactedSecrets(node) {
  if (Array.isArray(node)) {
    node.forEach(assertRedactedSecrets);
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (/password|token|secret|cookie|authorization|csrf|credential/i.test(key)) {
        assert.ok(
          value === '[REDACTED]' || value === null || value === undefined || value === '',
          `Kunci sensitif "${key}" wajib redacted, mendapat: ${typeof value}`,
        );
      }
      assertRedactedSecrets(value);
    }
  }
}

function assertNoCredentialValue(node) {
  const text = JSON.stringify(node) || '';
  assert.ok(!/\$2[aby]\$/.test(text), 'Tidak boleh memuat bcrypt hash');
  assert.ok(
    !/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/.test(text),
    'Tidak boleh memuat JWT/token',
  );
}

function ac06Matrix(rows) {
  return [['tanggal', 'total'], ...rows];
}

test('43. AC-06.1 Impor valid owner: 201, N baris, kode IMP-, masuk summary & audit', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner AC-06.1' });
  const session = await loginSession(owner.email, owner.password);
  const rows = [
    ['2026-11-01', '150000'],
    ['2026-11-02', '150000'],
    ['2026-11-03', '150000'],
  ];

  try {
    const before = await api('/dashboard/summary', { token: session.csrf });
    assert.equal(before.status, 200);

    const res = await uploadImport(
      session.csrf,
      buildImportWorkbook(ac06Matrix(rows)),
      'ac061.xlsx',
    );
    assert.equal(res.status, 201);
    assert.equal(res.json.status, 'success');
    assert.equal(res.json.code, 'OK');
    assert.ok(res.json.meta?.request_id, 'envelope meta.request_id wajib ada');
    assert.equal(res.json.data.inserted_rows, rows.length);
    assert.equal(res.json.data.skipped_rows, 0);
    assert.ok(res.json.data.dropped_sensitive_fields >= 0);

    const saved = await query(
      "SELECT kode_transaksi, total FROM transactions WHERE created_by = $1 AND kode_transaksi LIKE 'IMP-%' ORDER BY created_at",
      [owner.id],
    );
    assert.equal(saved.rowCount, rows.length);
    for (const row of saved.rows) {
      assert.match(row.kode_transaksi, /^IMP-/);
      assert.equal(Number(row.total), 150000);
    }

    const after = await api('/dashboard/summary', { token: session.csrf });
    assert.equal(after.status, 200);
    const delta =
      Number(after.json.data.kpi.omzet) - Number(before.json.data.kpi.omzet);
    assert.ok(
      delta >= rows.length * 150000,
      `Omzet summary harus bertambah minimal ${rows.length * 150000}, delta=${delta}`,
    );

    const audit = await api(
      '/audit-logs?entity_type=dashboard&action=dashboard.import&page=1&limit=10',
      { token: session.csrf },
    );
    assert.equal(audit.status, 200);
    const log = audit.json.data.audit_logs.find(
      (row) => row.actor_id === owner.id && row.action === 'dashboard.import',
    );
    assert.ok(log, 'audit dashboard.import tercatat');
    assert.equal(log.after_json.inserted_rows, rows.length);
  } finally {
    await cleanupImportArtifacts([owner.id]);
  }
});

test('44. AC-06.2 Berkas .png ditolak 415/400 dengan panduan, bukan 500', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner AC-06.2' });
  const session = await loginSession(owner.email, owner.password);
  const pngBuffer = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  try {
    const res = await uploadImport(session.csrf, pngBuffer, 'nota.png');
    assert.ok([400, 415].includes(res.status), `status tidak terduga: ${res.status}`);
    assert.notEqual(res.status, 500);
    assert.equal(res.json.status, 'error');
    assert.ok(
      ['UNSUPPORTED_MEDIA_TYPE', 'VALIDATION_ERROR'].includes(res.json.code),
      `kode tidak terduga: ${res.json.code}`,
    );
    const guidance = `${res.json.message || ''} ${JSON.stringify(res.json.errors || [])}`;
    assert.match(guidance, /xlsx|csv|format|berkas/i);
  } finally {
    await cleanupImportArtifacts([owner.id]);
  }
});

test('45. AC-06.3 Sanitasi PII: kolom NIK & no_hp dibuang sebelum simpan', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner AC-06.3' });
  const session = await loginSession(owner.email, owner.password);
  const nik = '3201234567890003';
  const phone = '081234567891';
  const matrix = [
    ['tanggal', 'total', 'NIK', 'no_hp', 'nama_pelanggan_anonim'],
    ['2026-11-01', '175000', nik, phone, `Budi ${phone}`],
    ['2026-11-02', '175000', nik, phone, `Siti ${phone}`],
  ];

  try {
    const res = await uploadImport(session.csrf, buildImportWorkbook(matrix), 'ac063.xlsx');
    assert.equal(res.status, 201);
    assert.ok(
      res.json.data.dropped_sensitive_fields >= 2,
      `dropped_sensitive_fields=${res.json.data.dropped_sensitive_fields}`,
    );

    const saved = await query('SELECT * FROM transactions WHERE created_by = $1', [owner.id]);
    assert.equal(saved.rowCount, 2);
    for (const row of saved.rows) {
      const text = JSON.stringify(row);
      assert.ok(!text.includes(nik), 'NIK tidak boleh tersimpan di transactions');
      assert.ok(!text.includes(phone), 'no_hp tidak boleh tersimpan di transactions');
    }

    const audit = await query(
      'SELECT before_json, after_json FROM audit_logs WHERE actor_id = $1',
      [owner.id],
    );
    for (const log of audit.rows) {
      const text = JSON.stringify([log.before_json, log.after_json]);
      assert.ok(!text.includes(nik), 'NIK tidak boleh masuk audit_logs');
      assert.ok(!text.includes(phone), 'no_hp tidak boleh masuk audit_logs');
    }
  } finally {
    await cleanupImportArtifacts([owner.id]);
  }
});

test('46. H-05 Batas anti-DoS: >10.000 baris ditolak 422 dengan cepat', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner H-05 AC-06' });
  const session = await loginSession(owner.email, owner.password);
  const rows = [];
  for (let i = 0; i < 10_001; i += 1) rows.push(['2026-11-01', String(1000 + i)]);
  const startedAt = Date.now();

  try {
    const res = await uploadImport(
      session.csrf,
      buildImportWorkbook(ac06Matrix(rows)),
      'besar-ac06.xlsx',
    );
    assert.equal(res.status, 422);
    assert.equal(res.json.code, 'VALIDATION_ERROR');
    const message = `${res.json.message || ''} ${JSON.stringify(res.json.errors || [])}`;
    assert.match(message, /10\.000|baris/i);
    assert.ok(Date.now() - startedAt < 30_000, 'penolakan batas harus cepat, tanpa crash');
  } finally {
    await cleanupImportArtifacts([owner.id]);
  }
});

const AC08_OWNER_ENDPOINTS = [
  ['GET', '/dashboard/summary'],
  ['POST', '/dashboard/upload-data'],
  ['POST', '/forecasts/run'],
  ['GET', '/forecasts'],
  ['POST', '/ai/insights/generate'],
  ['GET', '/ai/insights'],
  ['POST', '/ai/chat'],
  ['GET', '/ai/chat/history'],
  ['GET', '/audit-logs'],
];

test('47. AC-08 RBAC: kasir 403 & anonim 401 pada seluruh endpoint owner-only', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner AC-08 RBAC' });
  const cashier = await createUserFixture({ role: 'cashier', nama: 'Cashier AC-08 RBAC' });
  const ownerSession = await loginSession(owner.email, owner.password);
  const cashierSession = await loginSession(cashier.email, cashier.password);

  for (const [method, endpoint] of AC08_OWNER_ENDPOINTS) {
    const cashierRes = await api(endpoint, { method, token: cashierSession.csrf });
    assert.equal(cashierRes.status, 403, `${method} ${endpoint} kasir harus 403`);
    assert.equal(cashierRes.json.code, 'FORBIDDEN', `${method} ${endpoint} kode kasir`);

    const anonRes = await api(endpoint, { method });
    assert.equal(anonRes.status, 401, `${method} ${endpoint} anonim harus 401`);
    assert.equal(anonRes.json.code, 'UNAUTHORIZED', `${method} ${endpoint} kode anonim`);
  }
});

test('48. AC-08 Owner audit-logs: paginasi valid & tanpa kredensial', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner Audit AC-08' });
  const session = await loginSession(owner.email, owner.password);

  const res = await api('/audit-logs?page=1&limit=5', { token: session.csrf });
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'success');
  const pagination = res.json.meta.pagination;
  assert.ok(pagination.page >= 1);
  assert.ok(pagination.limit >= 1);
  assert.ok(pagination.total >= 0);
  assert.ok(pagination.total_pages >= 0);
  assert.ok(Array.isArray(res.json.data.audit_logs));

  for (const log of res.json.data.audit_logs) {
    assertRedactedSecrets(log.before_json);
    assertRedactedSecrets(log.after_json);
    assertNoCredentialValue([log.before_json, log.after_json]);
  }
});

test('49. AC-08 COMPUTE_ENABLED=false: forecast/advisor/impor fallback & health minimal', async () => {
  const owner = await createUserFixture({ role: 'owner', nama: 'Owner Fallback AC-08' });
  const session = await loginSession(owner.email, owner.password);
  const originalComputeEnabled = env.computeEnabled;
  const tag = `AC08-${Date.now()}`;
  const chatQuestion = `Berapa HPP batik tulis untuk ${tag}?`;

  try {
    env.computeEnabled = false;

    const forecast = await api('/forecasts/run', {
      method: 'POST',
      token: session.csrf,
      body: { periode: tag, data_origin: 'ASLI', lead_time_hari: 3 },
    });
    assert.equal(forecast.status, 201);
    assert.ok(forecast.json.data.forecasts.length >= 2);
    assert.equal(forecast.json.data.forecasts[0].model_version, 'ridge-seasonal-fallback');

    const insight = await api('/ai/insights/generate', {
      method: 'POST',
      token: session.csrf,
      body: { periode: tag, data_origin: 'ASLI' },
    });
    assert.equal(insight.status, 201);
    assert.equal(insight.json.data.insight.is_fallback, true);

    const chat = await api('/ai/chat', {
      method: 'POST',
      token: session.csrf,
      body: { pertanyaan: chatQuestion },
    });
    assert.equal(chat.status, 201);
    assert.ok(String(chat.json.data.chat_log.jawaban || '').length > 0);

    const imported = await uploadImport(
      session.csrf,
      buildImportWorkbook(ac06Matrix([['2026-11-01', '99000']])),
      'fallback-ac08.xlsx',
    );
    assert.equal(imported.status, 201);
    assert.equal(imported.json.data.inserted_rows, 1);

    const health = await api('/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');
    assert.equal(
      JSON.stringify(health.json).toLowerCase().includes('postgres'),
      false,
      'health publik tidak boleh membocorkan engine DB',
    );
  } finally {
    env.computeEnabled = originalComputeEnabled;
    await query('DELETE FROM forecasts WHERE periode = $1', [tag]).catch(() => {});
    await query('DELETE FROM ai_insights WHERE periode = $1', [tag]).catch(() => {});
    await query('DELETE FROM chat_logs WHERE pertanyaan = $1', [chatQuestion]).catch(() => {});
    await cleanupImportArtifacts([owner.id]);
  }
});



test('50. ENV-03 must_change_password: flag login, blokir fitur, ganti sandi wajib', async () => {
  const user = await createUserFixture({ role: 'owner', nama: 'Owner Must Change' });
  try {
    await query('UPDATE users SET must_change_password = TRUE WHERE id = $1', [user.id]);
    const session = await loginSession(user.email, user.password);
    assert.equal(session.status, 201);
    assert.equal(session.json.data.user.must_change_password, true);

    const blocked = await api('/products', { token: session.csrf });
    assert.equal(blocked.status, 403, 'fitur bisnis harus diblokir sampai sandi diganti');
    assert.equal(blocked.json.data.must_change_password, true, 'FE butuh penanda untuk membuka modal ganti sandi');

    const newPassword = `${user.password}Baru1!`;
    const change = await api('/auth/password', {
      method: 'POST',
      token: session.csrf,
      body: { current_password: user.password, new_password: newPassword },
    });
    assert.equal(change.status, 200, JSON.stringify(change.json));

    const relogin = await loginSession(user.email, newPassword);
    assert.equal(relogin.status, 201);
    assert.equal(relogin.json.data.user.must_change_password, false);
    const allowed = await api('/products', { token: relogin.csrf });
    assert.equal(allowed.status, 200, 'setelah ganti sandi fitur bisnis harus terbuka');
  } finally {
    await query('DELETE FROM audit_logs WHERE entity_type = $1 AND entity_id = $2', ['users', user.id]).catch(() => {});
    await query('DELETE FROM users WHERE id = $1', [user.id]).catch(() => {});
  }
});

test('51. L-04 idle timeout: token tanpa aktivitas > jendela ditolak 401', async (t) => {
  if (!securityRedis || securityRedis.status !== 'ready') {
    t.skip('securityRedis tidak siap');
    return;
  }
  const user = await createUserFixture({ role: 'owner', nama: 'Owner Idle Probe' });
  try {
    const oldIat = Math.floor(Date.now() / 1000) - 3600; // > 30 menit (owner)
    const token = jwt.sign(
      {
        sub: user.id,
        id: user.id,
        role: 'owner',
        tv: 0,
        jti: crypto.randomUUID(),
        iat: oldIat,
        iss: 'azrya-batik-api',
        aud: 'azrya-batik-web',
      },
      env.jwtSecret,
      { algorithm: 'HS256', expiresIn: '2h' },
    );
    const res = await rawApi('/auth/me', { cookie: `${SESSION_COOKIE_NAME}=${token}` });
    assert.equal(res.status, 401, 'token idle melewati jendela harus 401');
    assert.equal(res.json.code, 'UNAUTHORIZED');
  } finally {
    await query('DELETE FROM users WHERE id = $1', [user.id]).catch(() => {});
  }
});



// DEF-02 (TC-040b): tanggal kalender mustahil ditolak 400 di POST & PUT /expenses; valid tetap diterima.
test('DEF-02: validasi kalender ketat pada tanggal pengeluaran (400) & tanggal valid tetap diterima', async () => {
  const baseBody = {
    toko: 'Toko Sumber Malam Probolinggo',
    kategori: 'bahan_baku',
    total: 150000,
    sumber: 'manual',
    items: [{ nama_bahan: 'Lilin Malam Klowong', qty: 2, satuan: 'kg', harga_satuan: 75000 }],
  };

  const invalidDates = ['2026-02-31', '2026-02-29', '2026-04-31', '2026-13-01', '2026-02-31T10:00:00+07:00'];
  for (const tanggal of invalidDates) {
    const res = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: { ...baseBody, tanggal },
    });
    assert.equal(res.status, 400, `${tanggal} harus ditolak 400, aktual ${res.status}: ${res.text}`);
    assert.equal(res.json.code, 'VALIDATION_ERROR');
    assert.ok(
      (res.json.errors || []).some((row) => row.field === 'tanggal'),
      `errors[] harus menyorot field tanggal untuk ${tanggal}`,
    );
  }

  // Tanggal valid (termasuk kabisat & ISO datetime) tetap diterima.
  const validDates = ['2026-12-17', '2024-02-29', '2026-12-17T14:30:00+07:00'];
  const createdIds = [];
  try {
    for (const tanggal of validDates) {
      const res = await api('/expenses', {
        method: 'POST',
        token: ownerToken,
        body: { ...baseBody, tanggal },
      });
      assert.equal(res.status, 201, `${tanggal} harus diterima 201, aktual ${res.status}: ${res.text}`);
      createdIds.push(res.json.data.expense.id);
    }

    // PUT /expenses/:id juga harus menolak tanggal mustahil.
    const putRes = await api(`/expenses/${createdIds[0]}`, {
      method: 'PUT',
      token: ownerToken,
      body: { tanggal: '2026-02-31' },
    });
    assert.equal(putRes.status, 400, putRes.text);
    assert.equal(putRes.json.code, 'VALIDATION_ERROR');
    assert.ok((putRes.json.errors || []).some((row) => row.field === 'tanggal'));

    // PUT dengan tanggal valid tetap diterima.
    const putOk = await api(`/expenses/${createdIds[0]}`, {
      method: 'PUT',
      token: ownerToken,
      body: { tanggal: '2026-11-30' },
    });
    assert.equal(putOk.status, 200, putOk.text);
  } finally {
    for (const id of createdIds) {
      await query('DELETE FROM material_prices WHERE expense_id = $1', [id]).catch(() => {});
      await query('DELETE FROM ocr_logs WHERE expense_id = $1', [id]).catch(() => {});
      await query('DELETE FROM audit_logs WHERE entity_id = $1', [id]).catch(() => {});
      await query('DELETE FROM expenses WHERE id = $1', [id]).catch(() => {});
    }
    await query(`DELETE FROM materials WHERE nama = 'Lilin Malam Klowong' AND kode_bahan LIKE 'MAT-AUTO-%'`).catch(() => {});
  }
});

