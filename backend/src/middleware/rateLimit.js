const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('../utils/response');
const { securityRedis, isRedisReady, runRedis } = require('../config/redis');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const REDIS_TIMEOUT_MS = 200;
const MEMORY_MAX_KEYS = 5000;

// INCR + PEXPIRE atomik: window tetap, aman untuk multi-instance.
const SCRIPT_HIT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {c, redis.call('PTTL', KEYS[1])}
`;

function hashId(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 24);
}

// Fallback in-memory per instance: hanya dipakai saat securityRedis tidak siap (fail-closed).
const memoryHits = new Map();

function pruneMemory(now) {
  if (memoryHits.size <= MEMORY_MAX_KEYS) return;
  for (const [key, bucket] of memoryHits) {
    if (bucket.resetAt <= now) memoryHits.delete(key);
  }
}

function memoryHit(key, windowMs) {
  const now = Date.now();
  let bucket = memoryHits.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    memoryHits.set(key, bucket);
  }
  bucket.count += 1;
  pruneMemory(now);
  return { count: bucket.count, pttl: bucket.resetAt - now };
}

function memoryClear(key) {
  memoryHits.delete(key);
}

function memoryClearPrefix(prefix) {
  for (const key of memoryHits.keys()) {
    if (key.startsWith(prefix)) memoryHits.delete(key);
  }
}

async function hit(key, windowMs) {
  const fromRedis = await runRedis(
    securityRedis,
    (client) => client.eval(SCRIPT_HIT, 1, key, windowMs),
    REDIS_TIMEOUT_MS,
  );
  if (Array.isArray(fromRedis)) {
    return { count: Number(fromRedis[0]), pttl: Number(fromRedis[1]) };
  }
  // Redis gagal/timeout: tetap hitung secara ketat di memori (fail-closed, bukan fail-open).
  return memoryHit(key, windowMs);
}

function clearCounter(key) {
  if (!isRedisReady(securityRedis)) {
    memoryClear(key);
    return;
  }
  runRedis(securityRedis, (client) => client.del(key), REDIS_TIMEOUT_MS)
    .then((result) => {
      if (result === null) memoryClear(key);
    })
    .catch(() => memoryClear(key));
}

function setRateHeaders(res, { limit, remaining, resetSeconds }) {
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining)));
  res.setHeader('X-RateLimit-Reset', String(Math.max(0, Math.ceil(resetSeconds))));
}

function rejectRateLimited(res, next, { limit, retryAfterSeconds, message }) {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  setRateHeaders(res, { limit, remaining: 0, resetSeconds: retryAfterSeconds });
  return next(
    new AppError(message, 'RATE_LIMITED', 429, { retry_after_seconds: retryAfterSeconds }),
  );
}

function createFixedWindowLimiter({ name, windowMs, max, message, identify }) {
  return (req, res, next) => {
    const identity = identify ? identify(req) : req.user?.id || req.ip || 'unknown';
    const key = `security:ratelimit:${name}:${hashId(identity)}`;
    hit(key, windowMs)
      .then(({ count, pttl }) => {
        const retryAfterSeconds = Math.max(1, Math.ceil(pttl / 1000));
        if (count > max) {
          return rejectRateLimited(res, next, { limit: max, retryAfterSeconds, message });
        }
        setRateHeaders(res, { limit: max, remaining: max - count, resetSeconds: retryAfterSeconds });
        return next();
      })
      .catch(() =>
        // Kegagalan tak terduga pada kontrol keamanan tetap menolak sementara.
        rejectRateLimited(res, next, {
          limit: max,
          retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
          message,
        }),
      );
  };
}

// Reset sinkron untuk test/ops: epoch baru membuat hitungan lama tidak terpakai.
let loginEpoch = 0;
const LOGIN_KEY_PREFIX = 'security:login';

function resetLoginRateLimit() {
  loginEpoch += 1;
  memoryClearPrefix(`${LOGIN_KEY_PREFIX}:`);
}

function createLoginRateLimiter({
  windowMs = env.loginRateLimit.windowMs,
  maxAttempts = env.loginRateLimit.maxAttempts,
  maxPerIp = env.loginRateLimit.maxPerIp,
} = {}) {
  return (req, res, next) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const email = String(req.body?.email || '').trim().toLowerCase() || 'anonymous';
    const accountKey = `${LOGIN_KEY_PREFIX}:${loginEpoch}:account:${hashId(email)}`;
    const ipKey = `${LOGIN_KEY_PREFIX}:${loginEpoch}:ip:${hashId(clientIp)}`;

    Promise.all([hit(accountKey, windowMs), hit(ipKey, windowMs)])
      .then(([account, ipState]) => {
        const accountBlocked = account.count > maxAttempts;
        const ipBlocked = ipState.count > maxPerIp;
        if (accountBlocked || ipBlocked) {
          const pttl = Math.max(accountBlocked ? account.pttl : 0, ipBlocked ? ipState.pttl : 0);
          return rejectRateLimited(res, next, {
            limit: maxAttempts,
            retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
            message: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.',
          });
        }
        setRateHeaders(res, {
          limit: maxAttempts,
          remaining: maxAttempts - account.count,
          resetSeconds: account.pttl,
        });

        // Login sukses mengembalikan kuota akun; hitungan IP tetap berjalan.
        res.on('finish', () => {
          if (res.statusCode === 200) clearCounter(accountKey);
        });
        return next();
      })
      .catch(() =>
        rejectRateLimited(res, next, {
          limit: maxAttempts,
          retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
          message: 'Layanan pembatas login sedang tidak tersedia. Coba lagi beberapa saat lagi.',
        }),
      );
  };
}

const loginRateLimiter = createLoginRateLimiter();

const accountIdentity = (req) => `user:${req.user?.id || 'anonymous'}`;

const ocrRateLimiter = createFixedWindowLimiter({
  name: 'ocr',
  windowMs: MINUTE,
  max: 10,
  message: 'Batas pemindaian OCR tercapai (10 per menit). Coba lagi sebentar lagi.',
  identify: accountIdentity,
});

const aiGenerateRateLimiter = createFixedWindowLimiter({
  name: 'ai-generate',
  windowMs: MINUTE,
  max: 5,
  message: 'Batas pembuatan insight AI tercapai (5 per menit). Coba lagi sebentar lagi.',
  identify: accountIdentity,
});

const chatRateLimiter = createFixedWindowLimiter({
  name: 'ai-chat',
  windowMs: MINUTE,
  max: 20,
  message: 'Batas pertanyaan chat AI tercapai (20 per menit). Coba lagi sebentar lagi.',
  identify: accountIdentity,
});

const importRateLimiter = createFixedWindowLimiter({
  name: 'import',
  windowMs: HOUR,
  max: 3,
  message: 'Batas impor data tercapai (3 per jam). Coba lagi nanti.',
  identify: accountIdentity,
});

const uploadRateLimiter = createFixedWindowLimiter({
  name: 'upload',
  windowMs: HOUR,
  max: 20,
  message: 'Batas unggah berkas tercapai (20 per jam). Coba lagi nanti.',
  identify: accountIdentity,
});

module.exports = {
  createLoginRateLimiter,
  createFixedWindowLimiter,
  loginRateLimiter,
  ocrRateLimiter,
  aiGenerateRateLimiter,
  chatRateLimiter,
  importRateLimiter,
  uploadRateLimiter,
  resetLoginRateLimit,
};

