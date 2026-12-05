const env = require('../config/env');
const { AppError } = require('../utils/response');

const accountAttempts = new Map();
const ipAttempts = new Map();

function pruneAndCount(bucketMap, key, now, windowMs) {
  const cutoff = now - windowMs;
  const list = (bucketMap.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length === 0) {
    bucketMap.delete(key);
  } else {
    bucketMap.set(key, list);
  }
  return list;
}

function recordTimestamp(bucketMap, key, now, windowMs) {
  const active = pruneAndCount(bucketMap, key, now, windowMs);
  active.push(now);
  bucketMap.set(key, active);
  if (bucketMap.size > 5000) {
    for (const [k, v] of bucketMap.entries()) {
      if (v.every((ts) => ts <= now - windowMs)) {
        bucketMap.delete(k);
      }
    }
  }
}

function createLoginRateLimiter({
  windowMs = env.loginRateLimit.windowMs,
  maxAttempts = env.loginRateLimit.maxAttempts,
  maxPerIp = env.loginRateLimit.maxPerIp,
} = {}) {
  return (req, res, next) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const emailKey = String(req.body?.email || '').trim().toLowerCase();
    const acctKey = `${clientIp}:${emailKey || 'anonymous'}`;

    const acctList = pruneAndCount(accountAttempts, acctKey, now, windowMs);
    const ipList = pruneAndCount(ipAttempts, clientIp, now, windowMs);

    if (acctList.length >= maxAttempts || ipList.length >= maxPerIp) {
      const oldest = Math.min(
        acctList.length >= maxAttempts ? acctList[0] : now,
        ipList.length >= maxPerIp ? ipList[0] : now,
      );
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(maxAttempts));
      res.setHeader('X-RateLimit-Remaining', '0');
      return next(
        new AppError(
          'Terlalu banyak percobaan masuk yang gagal. Tunggu beberapa menit lalu coba lagi.',
          'RATE_LIMITED',
          429,
          { retry_after_seconds: retryAfterSeconds },
        ),
      );
    }

    const remaining = Math.max(0, maxAttempts - acctList.length);
    res.setHeader('X-RateLimit-Limit', String(maxAttempts));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    res.on('finish', () => {
      const finishTime = Date.now();
      if (res.statusCode === 200) {
        accountAttempts.delete(acctKey);
        return;
      }
      if (res.statusCode === 401 || res.statusCode === 403) {
        recordTimestamp(accountAttempts, acctKey, finishTime, windowMs);
        recordTimestamp(ipAttempts, clientIp, finishTime, windowMs);
      }
    });

    return next();
  };
}

function resetLoginRateLimit() {
  accountAttempts.clear();
  ipAttempts.clear();
}

const loginRateLimiter = createLoginRateLimiter();

module.exports = {
  createLoginRateLimiter,
  loginRateLimiter,
  resetLoginRateLimit,
};
