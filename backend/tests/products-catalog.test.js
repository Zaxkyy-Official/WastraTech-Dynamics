/**
 * Suite integrasi & kontrak UC-M04 / UC-M07 / UC-M11 / AC-09:
 * Penambahan Produk pada Katalog (TC-PRD-01 s.d. TC-PRD-15).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const envConfig = require('../src/config/env');
const cacheService = require('../src/services/cache.service');
const { closePools, query } = require('../src/config/db');
const { closeRedis } = require('../src/config/redis');
const { resetLoginRateLimit } = require('../src/middleware/rateLimit');

let server;
let baseUrl;
let ownerId;
let ownerName;
let ownerCookie;
let ownerCsrf;
let cashierCookie;
let cashierCsrf;

const createdUserIds = [];
const createdProductIds = [];
const createdFilePaths = [];

async function api(
  pathUrl,
  { method = 'GET', cookie, csrf, body, formData, headers: extraHeaders = {} } = {},
) {
  const headers = { ...extraHeaders };
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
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

function trackImageKey(imageKey) {
  if (!imageKey) return;
  const uuid = imageKey.replace(/^products\//, '').replace(/\.webp$/, '');
  const mainPath = path.resolve(__dirname, '..', 'uploads', 'products', `${uuid}.webp`);
  const thumbPath = path.resolve(__dirname, '..', 'uploads', 'products', 'thumb', `${uuid}.webp`);
  createdFilePaths.push(mainPath, thumbPath);
  return { mainPath, thumbPath };
}

async function makeExactSizedJpeg(targetBytes) {
  const base = await sharp({
    create: { width: 120, height: 120, channels: 3, background: { r: 120, g: 60, b: 30 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
  if (base.length >= targetBytes) return base.subarray(0, targetBytes);
  const chunks = [base.subarray(0, 2)];
  let remaining = targetBytes - base.length;
  while (remaining > 0) {
    let payloadLen = Math.min(remaining - 4, 65533);
    if (remaining - (payloadLen + 4) > 0 && remaining - (payloadLen + 4) < 4) {
      payloadLen -= 4;
    }
    const seg = Buffer.alloc(payloadLen + 4);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg.writeUInt16BE(payloadLen + 2, 2);
    chunks.push(seg);
    remaining -= seg.length;
  }
  chunks.push(base.subarray(2));
  return Buffer.concat(chunks);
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
  createdUserIds.push(ownerId, cashierId);

  ownerName = 'Ibu Anik Pemilik Katalog';
  const ownerEmail = `prd.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  const cashierEmail = `prd.cashier.${crypto.randomBytes(4).toString('hex')}@example.com`;

  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, ownerName, ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [cashierId, 'Kasir Uji Katalog', cashierEmail, await bcrypt.hash(cashierPassword, 10), 'cashier'],
  );

  const ownerSession = await login(ownerEmail, ownerPassword);
  assert.equal(ownerSession.status, 201);
  ownerCookie = ownerSession.cookie;
  ownerCsrf = ownerSession.csrf;

  const cashierSession = await login(cashierEmail, cashierPassword);
  assert.equal(cashierSession.status, 201);
  cashierCookie = cashierSession.cookie;
  cashierCsrf = cashierSession.csrf;
});

test.after(async () => {
  if (createdProductIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE entity_type = $1 AND entity_id = ANY($2::uuid[])', [
      'product',
      createdProductIds,
    ]).catch(() => {});
    await query('DELETE FROM products WHERE id = ANY($1::uuid[])', [createdProductIds]).catch(() => {});
  }
  if (createdUserIds.length > 0) {
    await query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [createdUserIds]).catch(
      () => {},
    );
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]).catch(() => {});
  }
  for (const filePath of createdFilePaths) {
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // abaikan bila sudah terhapus
      }
    }
  }
  await closePools();
  await closeRedis();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('TC-PRD-01: Tambah produk valid dengan foto JPG <= 3 MB -> 201, WEBP bebas EXIF + thumb 400x400 + tampil di list', async () => {
  const jpg = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 90, g: 45, b: 20 } },
  })
    .jpeg({ quality: 82 })
    .toBuffer();

  const form = new FormData();
  form.append('image', new Blob([jpg], { type: 'image/jpeg' }), 'mega-mendung.jpg');
  const uploaded = await api('/products/upload-image', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    formData: form,
  });
  assert.equal(uploaded.status, 201, uploaded.text);
  const { image_key: imageKey, image_url: imageUrl, mime_type: mimeType } = uploaded.json.data;
  assert.equal(mimeType, 'image/webp');
  assert.match(imageKey, /^products\/[0-9a-f-]{36}\.webp$/);
  assert.match(imageUrl, /\/products\/thumb\/[0-9a-f-]{36}\.webp$/);

  const { mainPath, thumbPath } = trackImageKey(imageKey);
  assert.ok(fs.existsSync(mainPath), 'object utama harus tersimpan di disk');
  assert.ok(fs.existsSync(thumbPath), 'thumbnail harus tersimpan di disk');
  const thumbMeta = await sharp(fs.readFileSync(thumbPath)).metadata();
  assert.equal(thumbMeta.width, 400);
  assert.equal(thumbMeta.height, 400);
  const mainMeta = await sharp(fs.readFileSync(mainPath)).metadata();
  assert.equal(mainMeta.exif, undefined, 'EXIF harus dibersihkan');

  const kode = `UJI-PRD01-${crypto.randomBytes(3).toString('hex')}`;
  const created = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: kode,
      nama: 'Batik Tulis Mega Mendung Cirebon',
      kategori: 'Kain Batik Tulis',
      satuan: 'lembar',
      harga_katalog: 1850000,
      stok_tersedia: 10,
      image_url: imageUrl,
    },
  });
  assert.equal(created.status, 201, created.text);
  const prod = created.json.data.product;
  createdProductIds.push(prod.id);
  assert.equal(prod.kode_produk, kode);
  assert.equal(prod.image_key, imageKey);
  assert.equal(prod.image_url, imageUrl);

  const listed = await api(`/products?q=${encodeURIComponent(kode)}`, { cookie: ownerCookie });
  assert.equal(listed.status, 200);
  assert.ok(listed.json.data.products.some((p) => p.id === prod.id));
});

test('TC-PRD-02 & TC-PRD-03: Tambah produk tanpa foto -> image_key null, image_url null, dan hpp_unit_snapshot null (HPP estimasi)', async () => {
  const kode = `UJI-PRD02-${crypto.randomBytes(3).toString('hex')}`;
  const res = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: kode,
      nama: 'Selendang Sutra Motif Buketan',
      kategori: 'Selendang',
      satuan: 'pcs',
      harga_katalog: 680000,
      stok_tersedia: 15,
    },
  });
  assert.equal(res.status, 201, res.text);
  const prod = res.json.data.product;
  createdProductIds.push(prod.id);
  assert.equal(prod.image_key, null);
  assert.equal(prod.image_url, null);
  assert.equal(prod.hpp_unit_snapshot, null);
  assert.equal(prod.harga_saran_snapshot, null);
});

test('TC-PRD-04: Field wajib kosong ditolak 400 VALIDATION_ERROR beserta daftar errors[]', async () => {
  const res = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: '',
      nama: '',
      kategori: 'Kategori Liar',
    },
  });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.json.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(res.json.errors) && res.json.errors.length > 0);
});

test('TC-PRD-05: Boundary harga_katalog = 0 dan negatif ditolak 400 VALIDATION_ERROR', async () => {
  for (const badPrice of [0, -50000]) {
    const res = await api('/products', {
      method: 'POST',
      cookie: ownerCookie,
      csrf: ownerCsrf,
      body: {
        kode_produk: `UJI-PRC-${crypto.randomBytes(3).toString('hex')}`,
        nama: 'Kain Batik Cap Parang',
        kategori: 'Kain Batik Tulis',
        harga_katalog: badPrice,
        stok_tersedia: 5,
      },
    });
    assert.equal(res.status, 400, `harga_katalog ${badPrice} wajib ditolak 400`);
    assert.equal(res.json.code, 'VALIDATION_ERROR');
  }
});

test('TC-PRD-06: Boundary stok_tersedia = -1 ditolak 400, sedangkan stok_tersedia = 0 valid 201', async () => {
  const badStock = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: `UJI-STK-NEG-${crypto.randomBytes(3).toString('hex')}`,
      nama: 'Tas Etnik Kulit Batik',
      kategori: 'Tas Etnik',
      harga_katalog: 420000,
      stok_tersedia: -1,
    },
  });
  assert.equal(badStock.status, 400);
  assert.equal(badStock.json.code, 'VALIDATION_ERROR');

  const zeroStock = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: `UJI-STK-0-${crypto.randomBytes(3).toString('hex')}`,
      nama: 'Tas Etnik Kulit Batik Stok Habis',
      kategori: 'Tas Etnik',
      harga_katalog: 420000,
      stok_tersedia: 0,
    },
  });
  assert.equal(zeroStock.status, 201, zeroStock.text);
  createdProductIds.push(zeroStock.json.data.product.id);
  assert.equal(zeroStock.json.data.product.stok_tersedia, 0);
});

test('TC-PRD-07 & TC-PRD-09: Batas ukuran tepat 3 MB valid, > 3 MB -> 413 FILE_TOO_LARGE, teks palsu .jpg -> 415', async () => {
  // TC-PRD-09: File teks palsu berekstensi .jpg ditolak 415 magic bytes
  const fakeForm = new FormData();
  fakeForm.append(
    'image',
    new Blob([Buffer.from('<?php echo "bukan gambar"; ?>')], { type: 'image/jpeg' }),
    'palsu.jpg',
  );
  const fakeRes = await api('/products/upload-image', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    formData: fakeForm,
  });
  assert.equal(fakeRes.status, 415, fakeRes.text);
  assert.equal(fakeRes.json.code, 'UNSUPPORTED_MEDIA_TYPE');

  // TC-PRD-07: > 3 MB (3.1 MB dan 4 MB) ditolak 413 FILE_TOO_LARGE
  for (const oversized of [Math.round(3.1 * 1024 * 1024), 4 * 1024 * 1024]) {
    const overForm = new FormData();
    overForm.append(
      'image',
      new Blob([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(oversized - 3, 7)])], {
        type: 'image/jpeg',
      }),
      `oversize-${oversized}.jpg`,
    );
    const overRes = await api('/products/upload-image', {
      method: 'POST',
      cookie: ownerCookie,
      csrf: ownerCsrf,
      formData: overForm,
    });
    assert.equal(overRes.status, 413, `ukuran ${oversized} bytes wajib 413`);
    assert.equal(overRes.json.code, 'FILE_TOO_LARGE');
  }

  // TC-PRD-07: Tepat 3 MB (3 * 1024 * 1024 bytes) valid 201 Created
  const exact3Mb = await makeExactSizedJpeg(3 * 1024 * 1024);
  assert.equal(exact3Mb.length, 3 * 1024 * 1024);
  const exactForm = new FormData();
  exactForm.append('image', new Blob([exact3Mb], { type: 'image/jpeg' }), 'tepat-3mb.jpg');
  const exactRes = await api('/products/upload-image', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    formData: exactForm,
  });
  assert.equal(exactRes.status, 201, exactRes.text);
  trackImageKey(exactRes.json.data.image_key);
});

test('TC-PRD-08: Duplikat kode_produk (case-insensitive) ditolak 409 CONFLICT', async () => {
  const baseCode = `UJI-DUP-${crypto.randomBytes(3).toString('hex')}`.toUpperCase();
  const first = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: baseCode,
      nama: 'Seragam Batik ASN Awal',
      kategori: 'Seragam Instansi / ASN',
      harga_katalog: 415000,
      stok_tersedia: 8,
    },
  });
  assert.equal(first.status, 201, first.text);
  createdProductIds.push(first.json.data.product.id);

  const dup = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: baseCode.toLowerCase(),
      nama: 'Seragam Batik ASN Duplikat',
      kategori: 'Seragam Instansi / ASN',
      harga_katalog: 425000,
      stok_tersedia: 5,
    },
  });
  assert.equal(dup.status, 409, dup.text);
  assert.equal(dup.json.code, 'CONFLICT');
  assert.match(dup.json.message, /sudah terdaftar/i);
});

test('TC-PRD-10 & TC-PRD-11: Resiliensi Object Storage down (503 + fallback tanpa foto) & Redis down (tetap 201 & 200)', async () => {
  // TC-PRD-10: Object Storage down -> 503 STORAGE_ERROR, simpan tanpa foto tetap 201
  const originalDriver = envConfig.storage.driver;
  const originalEndpoint = envConfig.storage.s3.endpoint;
  envConfig.storage.driver = 's3';
  envConfig.storage.s3.endpoint = 'http://127.0.0.1:1';
  try {
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const imgForm = new FormData();
    imgForm.append('image', new Blob([tinyPng], { type: 'image/png' }), 'lasem.png');
    const downRes = await api('/products/upload-image', {
      method: 'POST',
      cookie: ownerCookie,
      csrf: ownerCsrf,
      formData: imgForm,
    });
    assert.equal(downRes.status, 503, downRes.text);
    assert.equal(downRes.json.code, 'STORAGE_ERROR');
    assert.ok(!downRes.text.includes('127.0.0.1:1'), 'endpoint internal S3 tidak boleh bocor');
  } finally {
    envConfig.storage.driver = originalDriver;
    envConfig.storage.s3.endpoint = originalEndpoint;
  }

  // TC-PRD-11: Redis cache error/mati -> fail-open, POST /products 201 dan GET /products 200
  const originalInvalidate = cacheService.invalidatePattern;
  const originalGetOrSet = cacheService.getOrSet;
  cacheService.invalidatePattern = () => Promise.reject(new Error('REDIS_DOWN'));
  cacheService.getOrSet = async (_key, _ttl, loader) => loader();
  try {
    const kode = `UJI-REDIS-${crypto.randomBytes(3).toString('hex')}`;
    const created = await api('/products', {
      method: 'POST',
      cookie: ownerCookie,
      csrf: ownerCsrf,
      body: {
        kode_produk: kode,
        nama: 'Selendang Batik Sogan Tanpa Cache',
        kategori: 'Selendang',
        harga_katalog: 590000,
        stok_tersedia: 6,
      },
    });
    assert.equal(created.status, 201, created.text);
    createdProductIds.push(created.json.data.product.id);

    const read = await api(`/products?q=${encodeURIComponent(kode)}`, { cookie: ownerCookie });
    assert.equal(read.status, 200);
    assert.ok(read.json.data.products.some((p) => p.kode_produk === kode));
  } finally {
    cacheService.invalidatePattern = originalInvalidate;
    cacheService.getOrSet = originalGetOrSet;
  }
});

test('TC-PRD-12: Request konkuren kode_produk sama hanya menciptakan tepat 1 baris produk', async () => {
  const raceCode = `UJI-RACE-${crypto.randomBytes(3).toString('hex')}`;
  const payload = {
    kode_produk: raceCode,
    nama: 'Seragam Batik Korpri / ASN',
    kategori: 'Seragam Instansi / ASN',
    harga_katalog: 415000,
    stok_tersedia: 40,
  };

  const [r1, r2] = await Promise.all([
    api('/products', { method: 'POST', cookie: ownerCookie, csrf: ownerCsrf, body: payload }),
    api('/products', { method: 'POST', cookie: ownerCookie, csrf: ownerCsrf, body: payload }),
  ]);

  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409], `diharapkan [201, 409], dapat ${JSON.stringify(statuses)}`);

  const created = r1.status === 201 ? r1 : r2;
  createdProductIds.push(created.json.data.product.id);

  const countRes = await query('SELECT COUNT(*)::int AS c FROM products WHERE kode_produk = $1', [
    raceCode,
  ]);
  assert.equal(countRes.rows[0].c, 1);
});

test('TC-PRD-13 & TC-PRD-14: RBAC Kasir (403), Anonim (401), tanpa CSRF (403), dan injeksi image_key (400)', async () => {
  // TC-PRD-13: Kasir ditolak 403 pada create & upload-image
  const cashierCreate = await api('/products', {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    body: {
      kode_produk: 'UJI-KSR-01',
      nama: 'Ditolak Kasir',
      kategori: 'Selendang',
      harga_katalog: 200000,
    },
  });
  assert.equal(cashierCreate.status, 403);
  assert.equal(cashierCreate.json.code, 'FORBIDDEN');

  const cashierForm = new FormData();
  cashierForm.append('image', new Blob([Buffer.from('abc')], { type: 'image/jpeg' }), 'a.jpg');
  const cashierUpload = await api('/products/upload-image', {
    method: 'POST',
    cookie: cashierCookie,
    csrf: cashierCsrf,
    formData: cashierForm,
  });
  assert.equal(cashierUpload.status, 403);
  assert.equal(cashierUpload.json.code, 'FORBIDDEN');

  // TC-PRD-14a: Anonim -> 401 UNAUTHORIZED
  const anonRes = await api('/products', {
    method: 'POST',
    body: {
      kode_produk: 'UJI-ANON-01',
      nama: 'Ditolak Anonim',
      kategori: 'Selendang',
      harga_katalog: 200000,
    },
  });
  assert.equal(anonRes.status, 401);
  assert.equal(anonRes.json.code, 'UNAUTHORIZED');

  // TC-PRD-14b: Tanpa X-CSRF-Token -> 403 FORBIDDEN
  const noCsrfRes = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    body: {
      kode_produk: 'UJI-NOCSRF-01',
      nama: 'Ditolak Tanpa CSRF',
      kategori: 'Selendang',
      harga_katalog: 200000,
    },
  });
  assert.equal(noCsrfRes.status, 403);
  assert.equal(noCsrfRes.json.code, 'FORBIDDEN');

  // TC-PRD-14c: Injeksi image_key -> 400 VALIDATION_ERROR
  const injectKeyRes = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: 'UJI-INJ-01',
      nama: 'Injeksi Image Key',
      kategori: 'Selendang',
      harga_katalog: 200000,
      image_key: 'products/../../etc/passwd',
    },
  });
  assert.equal(injectKeyRes.status, 400);
  assert.equal(injectKeyRes.json.code, 'VALIDATION_ERROR');
});

test('TC-PRD-15: Tambah produk tercatat di audit_logs & GET /audit-logs menampilkan nama Pemilik (bukan Sistem)', async () => {
  const kode = `UJI-AUD-${crypto.randomBytes(3).toString('hex')}`;
  const created = await api('/products', {
    method: 'POST',
    cookie: ownerCookie,
    csrf: ownerCsrf,
    body: {
      kode_produk: kode,
      nama: 'Batik Tulis Sido Mukti',
      kategori: 'Kain Batik Tulis',
      satuan: 'lembar',
      harga_katalog: 1850000,
      stok_tersedia: 7,
    },
  });
  assert.equal(created.status, 201, created.text);
  const prod = created.json.data.product;
  createdProductIds.push(prod.id);

  const auditRes = await api('/audit-logs?entity_type=product&action=product.create&limit=20', {
    cookie: ownerCookie,
  });
  assert.equal(auditRes.status, 200, auditRes.text);
  const entry = auditRes.json.data.audit_logs.find((log) => log.entity_id === prod.id);
  assert.ok(entry, 'entri audit product.create harus ditemukan');
  assert.equal(entry.action, 'product.create');
  assert.equal(entry.entity_type, 'product');
  assert.equal(entry.actor_id, ownerId);
  assert.equal(entry.actor_name, ownerName);
  assert.equal(entry.actor_role, 'owner');
  assert.equal(entry.entity_code, kode);
  assert.equal(entry.after_json?.kode_produk, kode);
  assert.equal(entry.after_json?.harga_katalog, 1850000);
});
