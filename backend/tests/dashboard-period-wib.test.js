/**
 * Test integrasi filter periode WIB pada GET /api/v1/dashboard/summary:
 * - Memastikan transaksi & pengeluaran pada jam 00:00–06:59 WIB (tanggal UTC masih hari sebelumnya)
 *   terhitung pada tanggal WIB yang benar dan tidak bocor ke hari sebelumnya.
 * - Memastikan start_date > end_date ditukar otomatis di backend.
 * - Memastikan tanggal kalender tidak valid (mis. 2026-02-31) tidak menyebabkan 500.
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
let ownerId;
let uniqueSegment;
const fixtureTrxIds = [];
const fixtureExpIds = [];

async function api(pathUrl, { cookie } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${pathUrl}`, { headers });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });

  ownerId = crypto.randomUUID();
  const ownerPassword = `own.${crypto.randomBytes(8).toString('hex')}Aa9!`;
  const ownerEmail = `wib.owner.${crypto.randomBytes(4).toString('hex')}@example.com`;
  uniqueSegment = `WIB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)',
    [ownerId, 'Owner Uji WIB', ownerEmail, await bcrypt.hash(ownerPassword, 10), 'owner'],
  );

  resetLoginRateLimit();
  const loginRes = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  });
  assert.equal(loginRes.status, 201);
  const setCookies = typeof loginRes.headers.getSetCookie === 'function' ? loginRes.headers.getSetCookie() : [];
  ownerCookie = setCookies.map((item) => item.split(';')[0]).join('; ');

  // Transaksi A: 2026-04-10 01:30 WIB (= 2026-04-09 18:30 UTC)
  const trxA = crypto.randomUUID();
  // Transaksi B: 2026-04-10 23:45 WIB (= 2026-04-10 16:45 UTC)
  const trxB = crypto.randomUUID();
  fixtureTrxIds.push(trxA, trxB);

  const insertTrxSql = `
    INSERT INTO transactions (
      id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim,
      total, total_hpp, laba_kotor, metode_bayar, status_bayar,
      nominal_dibayar, sisa_tagihan, tanggal_bayar, data_origin, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'transfer','lunas',$6,0,$3,'ASLI',$9)`;

  await query(insertTrxSql, [
    trxA,
    `TRX-WIB-A-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    '2026-04-10T01:30:00+07:00',
    uniqueSegment,
    'Pelanggan Dini Hari WIB',
    1000000,
    500000,
    500000,
    ownerId,
  ]);
  await query(insertTrxSql, [
    trxB,
    `TRX-WIB-B-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    '2026-04-10T23:45:00+07:00',
    uniqueSegment,
    'Pelanggan Malam WIB',
    2500000,
    1200000,
    1300000,
    ownerId,
  ]);

  // Pengeluaran operasional pada 2026-04-10 02:15 WIB (= 2026-04-09 19:15 UTC)
  const expId = crypto.randomUUID();
  fixtureExpIds.push(expId);
  await query(
    `INSERT INTO expenses (
       id, kode_pengeluaran, tanggal, toko, kategori, total,
       sumber, status_verifikasi, data_origin, created_by
     ) VALUES ($1,$2,$3,'Toko Uji WIB','operasional',350000,'manual','terverifikasi','ASLI',$4)`,
    [
      expId,
      `EXP-WIB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      '2026-04-10T02:15:00+07:00',
      ownerId,
    ],
  );
});

test.after(async () => {
  if (fixtureTrxIds.length > 0) {
    await query('DELETE FROM transactions WHERE id = ANY($1::uuid[])', [fixtureTrxIds]).catch(() => {});
  }
  if (fixtureExpIds.length > 0) {
    await query('DELETE FROM expenses WHERE id = ANY($1::uuid[])', [fixtureExpIds]).catch(() => {});
  }
  if (ownerId) {
    await query('DELETE FROM users WHERE id = $1', [ownerId]).catch(() => {});
  }
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

test('WIB boundary: transaksi 01:30 WIB & 23:45 WIB masuk 2026-04-10 dan tidak bocor ke 2026-04-09 / 2026-04-11', async () => {
  const onDay = await api(
    `/dashboard/summary?data_origin=ASLI&segmen=${encodeURIComponent(uniqueSegment)}&start_date=2026-04-10&end_date=2026-04-10`,
    { cookie: ownerCookie },
  );
  assert.equal(onDay.status, 200, onDay.text);
  assert.equal(onDay.json.data.kpi.jumlah_transaksi, 2);
  assert.equal(onDay.json.data.kpi.omzet, 3500000);
  assert.ok(onDay.json.data.kpi.biaya_operasional >= 350000);

  const prevDay = await api(
    `/dashboard/summary?data_origin=ASLI&segmen=${encodeURIComponent(uniqueSegment)}&start_date=2026-04-09&end_date=2026-04-09`,
    { cookie: ownerCookie },
  );
  assert.equal(prevDay.status, 200);
  assert.equal(prevDay.json.data.kpi.jumlah_transaksi, 0);
  assert.equal(prevDay.json.data.kpi.omzet, 0);

  const nextDay = await api(
    `/dashboard/summary?data_origin=ASLI&segmen=${encodeURIComponent(uniqueSegment)}&start_date=2026-04-11&end_date=2026-04-11`,
    { cookie: ownerCookie },
  );
  assert.equal(nextDay.status, 200);
  assert.equal(nextDay.json.data.kpi.jumlah_transaksi, 0);
  assert.equal(nextDay.json.data.kpi.omzet, 0);
});

test('Reversed start_date > end_date ditukar otomatis dan tanggal kalender tidak valid tidak memicu 500', async () => {
  const swapped = await api(
    `/dashboard/summary?data_origin=ASLI&segmen=${encodeURIComponent(uniqueSegment)}&start_date=2026-04-15&end_date=2026-04-05`,
    { cookie: ownerCookie },
  );
  assert.equal(swapped.status, 200);
  assert.equal(swapped.json.data.kpi.jumlah_transaksi, 2);
  assert.equal(swapped.json.data.kpi.omzet, 3500000);

  const invalidDate = await api(
    `/dashboard/summary?data_origin=ASLI&start_date=2026-02-31&end_date=2026-02-31`,
    { cookie: ownerCookie },
  );
  assert.equal(invalidDate.status, 200);
});
