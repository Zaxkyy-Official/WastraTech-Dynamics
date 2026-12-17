const Redis = require('ioredis');
const env = require('./env');

// Dua logical DB terpisah: cache di DB REDIS_URL, security di DB+1 (atau REDIS_SECURITY_URL).
// Server produksi wajib `maxmemory-policy noeviction` agar counter keamanan tidak tergusur;
// instance terpisah direkomendasikan bila cache butuh `allkeys-lru` (SEC-Q2 / CACHE-02).
const CONNECT_TIMEOUT_MS = 500;
const COMMAND_TIMEOUT_MS = 300;
const LOG_THROTTLE_MS = 30 * 1000;
const lastLogAt = new Map();

function withDbIndex(redisUrl, offset) {
  const url = new URL(redisUrl);
  const baseDb = Number(url.pathname.replace(/^\//, '') || 0);
  url.pathname = `/${baseDb + offset}`;
  return url.toString();
}

// Log hanya kode error, tanpa URL/kredensial Redis.
function logConnectionIssue(scope, err) {
  const now = Date.now();
  if (now - (lastLogAt.get(scope) || 0) < LOG_THROTTLE_MS) return;
  lastLogAt.set(scope, now);
  const code = err && err.code ? String(err.code) : 'UNAVAILABLE';
  console.error(JSON.stringify({ level: 'error', scope: `redis:${scope}`, message: 'koneksi Redis gagal', code }));
}

function createClient(scope, url) {
  if (!url) return null;
  let client;
  try {
    client = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: COMMAND_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
      // Berhenti mencoba setelah beberapa kali agar proses tidak menggantung; fallback tetap aktif.
      retryStrategy: (times) => (times > 5 ? null : Math.min(times * 250, 2000)),
    });
  } catch (err) {
    logConnectionIssue(scope, err);
    return null;
  }
  client.on('error', (err) => logConnectionIssue(scope, err));
  client.connect().catch(() => {});
  return client;
}

function buildCacheUrl() {
  if (!env.redisUrl) return null;
  return withDbIndex(env.redisUrl, 0);
}

function buildSecurityUrl() {
  const dedicated = String(process.env.REDIS_SECURITY_URL || '').trim();
  if (dedicated) return dedicated;
  if (!env.redisUrl) return null;
  return withDbIndex(env.redisUrl, 1);
}

const cacheRedis = createClient('cache', buildCacheUrl());
const securityRedis = createClient('security', buildSecurityUrl());

// Produksi tidak boleh mengandalkan fallback in-memory murni untuk kontrol keamanan.
if (env.nodeEnv === 'production' && !securityRedis) {
  throw new Error('REDIS_URL wajib diisi pada NODE_ENV=production (rate limit fail-closed).');
}

function isRedisReady(client) {
  return Boolean(client) && client.status === 'ready';
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('redis-timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Jalankan perintah hanya bila koneksi siap; null berarti pemanggil memakai fallback.
async function runRedis(client, fn, timeoutMs = COMMAND_TIMEOUT_MS) {
  if (!isRedisReady(client)) return null;
  try {
    return await withTimeout(fn(client), timeoutMs);
  } catch (_) {
    return null;
  }
}

async function closeRedis() {
  await Promise.all(
    [cacheRedis, securityRedis]
      .filter(Boolean)
      .map((client) => client.quit().catch(() => client.disconnect())),
  );
}

module.exports = {
  cacheRedis,
  securityRedis,
  isRedisReady,
  runRedis,
  withTimeout,
  closeRedis,
};
