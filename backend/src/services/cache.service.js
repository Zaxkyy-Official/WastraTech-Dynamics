const crypto = require('crypto');
const { cacheRedis, isRedisReady, runRedis } = require('../config/redis');

const CACHE_TIMEOUT_MS = 200;
const ALLOWED_PREFIXES = ['products:list:', 'img:meta:', 'materials:alerts:'];
const SCAN_BATCH = 100;
const SCAN_MAX_ROUNDS = 50;

function isAllowedKey(key) {
  return typeof key === 'string' && ALLOWED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function normalizePart(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 64)
    .replace(/[^a-z0-9_.-]/g, '_');
}

function hashParts(parts) {
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
}

// CACHE-01: key data privat selalu membawa userId/role; param hanya whitelist.
const cacheKeys = {
  productsList({ role, userId, filters = {} } = {}) {
    const whitelist = ['kategori', 'q', 'page', 'limit', 'sort', 'stok'];
    const picked = {};
    for (const field of whitelist) {
      if (filters[field] !== undefined && filters[field] !== null && filters[field] !== '') {
        picked[field] = normalizePart(filters[field]);
      }
    }
    return `products:list:${normalizePart(role || 'public')}:${normalizePart(userId || 'all')}:${hashParts(picked)}`;
  },
  imgMeta(imageKey) {
    return `img:meta:${normalizePart(imageKey)}`;
  },
  materialAlertsOwner() {
    return 'materials:alerts:owner';
  },
};

function withJitter(ttlSeconds) {
  const base = Number(ttlSeconds) || 60;
  return Math.max(1, Math.round(base * (0.8 + Math.random() * 0.4)));
}

// CACHE-05: single-flight — permintaan konkuren untuk key sama berbagi 1 loader (1 query DB).
const inflight = new Map();

async function getOrSet(key, ttlSeconds, loader) {
  const dedupeKey = `${key}|${ttlSeconds}`;
  const existing = inflight.get(dedupeKey);
  if (existing) return existing;

  const promise = (async () => {
    // Cache key di luar whitelist tidak pernah di-cache, tapi tetap dilayani dari loader.
    if (!isAllowedKey(key) || !isRedisReady(cacheRedis)) {
      return loader();
    }
    try {
      const cached = await runRedis(cacheRedis, (client) => client.get(key), CACHE_TIMEOUT_MS);
      if (cached !== null && cached !== undefined) {
        return JSON.parse(cached);
      }
    } catch (_) {
      return loader();
    }

    const value = await loader();
    try {
      await runRedis(
        cacheRedis,
        (client) => client.set(key, JSON.stringify(value), 'EX', withJitter(ttlSeconds)),
        CACHE_TIMEOUT_MS,
      );
    } catch (_) {
      // Set cache gagal tidak boleh menggagalkan respons.
    }
    return value;
  })();

  inflight.set(dedupeKey, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(dedupeKey);
  }
}

async function del(key) {
  if (!isAllowedKey(key) || !isRedisReady(cacheRedis)) return false;
  const result = await runRedis(cacheRedis, (client) => client.del(key), CACHE_TIMEOUT_MS);
  return result !== null;
}

// TTL eksak (tanpa jitter) untuk metadata object, mis. `img:meta:<key>` 24 jam.
async function set(key, value, ttlSeconds) {
  if (!isAllowedKey(key) || !isRedisReady(cacheRedis)) return false;
  try {
    const ttl = Math.max(1, Number(ttlSeconds) || 60);
    const result = await runRedis(
      cacheRedis,
      (client) => client.set(key, JSON.stringify(value), 'EX', ttl),
      CACHE_TIMEOUT_MS,
    );
    return result !== null;
  } catch (_) {
    return false; // cache opsional: gagal menulis tidak boleh menggagalkan permintaan
  }
}

// SCAN berbatas round (bukan KEYS) agar invalidasi tidak membekukan Redis.
async function invalidatePattern(pattern) {
  if (!isAllowedKey(pattern) || !isRedisReady(cacheRedis)) return 0;
  let cursor = '0';
  let deleted = 0;
  for (let round = 0; round < SCAN_MAX_ROUNDS; round += 1) {
    const reply = await runRedis(
      cacheRedis,
      (client) => client.scan(cursor, 'MATCH', pattern, 'COUNT', SCAN_BATCH),
      CACHE_TIMEOUT_MS,
    );
    if (!Array.isArray(reply)) break;
    cursor = String(reply[0]);
    const keys = Array.isArray(reply[1]) ? reply[1] : [];
    if (keys.length > 0) {
      const removed = await runRedis(cacheRedis, (client) => client.del(...keys), CACHE_TIMEOUT_MS);
      if (removed !== null) deleted += Number(removed);
    }
    if (cursor === '0') break;
  }
  return deleted;
}

module.exports = {
  getOrSet,
  set,
  del,
  invalidatePattern,
  cacheKeys,
  ALLOWED_PREFIXES,
};
