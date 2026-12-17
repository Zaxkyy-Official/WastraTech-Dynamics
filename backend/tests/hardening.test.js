/**
 * Hardening P1 tests (T-F8A-01): CACHE-05 single-flight, M-06 no-store, L-03 CORS produksi.
 * Tidak butuh database.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const env = require('../src/config/env');
const { closePools } = require('../src/config/db');
const { closeRedis } = require('../src/config/redis');
const cacheService = require('../src/services/cache.service');

let server;
let baseUrl;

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
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

test('CACHE-05: single-flight mendedupe loader konkuren (1 query)', async () => {
  let calls = 0;
  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 40));
    return { ok: true };
  };
  // Key non-whitelist (Redis dilewati) tetap memakai jalur single-flight.
  const [a, b, c] = await Promise.all([
    cacheService.getOrSet('testsingle:1', 60, loader),
    cacheService.getOrSet('testsingle:1', 60, loader),
    cacheService.getOrSet('testsingle:1', 60, loader),
  ]);
  assert.deepEqual(a, { ok: true });
  assert.deepEqual(b, { ok: true });
  assert.deepEqual(c, { ok: true });
  assert.equal(calls, 1, 'loader harus dipanggil sekali untuk permintaan konkuren key sama');
});

// Filter stok wajib ikut jadi bagian key, jika tidak "Habis" dan "Tersedia" berbagi cache yang sama.
test('CACHE-01: key productsList membedakan filter stok', () => {
  const base = { role: 'owner', userId: 'u-1' };
  const habis = cacheService.cacheKeys.productsList({ ...base, filters: { page: 1, limit: 20, sort: 'nama', stok: 'habis' } });
  const tersedia = cacheService.cacheKeys.productsList({ ...base, filters: { page: 1, limit: 20, sort: 'nama', stok: 'tersedia' } });
  const tanpaFilter = cacheService.cacheKeys.productsList({ ...base, filters: { page: 1, limit: 20, sort: 'nama' } });
  assert.notEqual(habis, tersedia, 'stok=habis dan stok=tersedia tidak boleh memakai key sama');
  assert.notEqual(habis, tanpaFilter, 'stok=habis dan tanpa filter tidak boleh memakai key sama');
});

test('M-06: respons /api/v1 mengirim Cache-Control no-store & Vary: Cookie', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.match(String(res.headers.get('cache-control')), /no-store/);
  assert.match(String(res.headers.get('cache-control')), /private/);
  assert.match(String(res.headers.get('vary')), /Cookie/i);
});

test('L-03: CORS produksi menolak localhost/wildcard, menerima origin resmi', async () => {
  const original = { nodeEnv: env.nodeEnv, corsOrigin: env.corsOrigin };
  try {
    env.nodeEnv = 'production';
    env.corsOrigin = ['https://app.azrya.example'];

    const deniedLocal = await fetch(`${baseUrl}/health`, { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(deniedLocal.headers.get('access-control-allow-origin'), null, 'localhost harus ditolak di produksi');

    const allowed = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://app.azrya.example' } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://app.azrya.example');

    const wildcard = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(wildcard.headers.get('access-control-allow-origin'), null, 'origin asing harus ditolak');
  } finally {
    env.nodeEnv = original.nodeEnv;
    env.corsOrigin = original.corsOrigin;
  }
});
