const jwt = require('jsonwebtoken');
const env = require('../config/env');
const userRepo = require('../repositories/user.repo');
const { AppError } = require('../utils/response');
const { TOKEN_ISSUER, TOKEN_AUDIENCE } = require('../services/auth.service');
const { SESSION_COOKIE_NAME } = require('./csrf');
const { securityRedis, isRedisReady, runRedis } = require('../config/redis');

// L-04: idle timeout per peran; batas absolut tetap JWT 12 jam.
const IDLE_SECONDS = { owner: 30 * 60, cashier: 2 * 60 * 60 };

async function enforceIdleTimeout(decoded, role) {
  const jti = decoded?.jti;
  if (!jti || !isRedisReady(securityRedis)) return null; // Redis down: jangan kunci semua pengguna
  const windowSec = IDLE_SECONDS[role] || IDLE_SECONDS.cashier;
  const key = `security:idle:${jti}`;
  const lastSeen = await runRedis(securityRedis, (client) => client.get(key), 200);
  if (lastSeen === null) {
    const ageSec = Math.max(0, Math.floor(Date.now() / 1000) - Number(decoded.iat || 0));
    if (ageSec > windowSec) {
      return new AppError(
        'Sesi terkunci karena tidak ada aktivitas. Silakan masuk kembali.',
        'UNAUTHORIZED',
        401,
      );
    }
  }
  await runRedis(securityRedis, (client) => client.set(key, '1', 'EX', windowSec), 200);
  return null;
}

function extractSessionToken(req) {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), source: 'bearer' };
  }
  return { token: null, source: null };
}

async function authenticate(req, _res, next) {
  const { token, source } = extractSessionToken(req);
  if (!token) {
    return next(
      new AppError(
        'Sesi login tidak ditemukan atau telah kedaluwarsa. Silakan masuk kembali.',
        'UNAUTHORIZED',
        401,
      ),
    );
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
  } catch (err) {
    const message =
      err?.name === 'TokenExpiredError'
        ? 'Sesi login Anda telah kedaluwarsa. Silakan masuk kembali.'
        : 'Token sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.';
    return next(new AppError(message, 'UNAUTHORIZED', 401));
  }

  try {
    const dbUser = await userRepo.findById(decoded.sub || decoded.id);
    if (!dbUser || !dbUser.is_active) {
      return next(
        new AppError(
          'Akun tidak aktif atau sesi tidak lagi valid. Silakan masuk kembali.',
          'UNAUTHORIZED',
          401,
        ),
      );
    }
    if (Number(decoded.tv) !== Number(dbUser.token_version)) {
      return next(
        new AppError('Sesi sudah tidak berlaku. Silakan masuk kembali.', 'UNAUTHORIZED', 401),
      );
    }

    const idleError = await enforceIdleTimeout(decoded, dbUser.role);
    if (idleError) return next(idleError);
    req.user = {
      id: dbUser.id,
      nama: dbUser.nama,
      email: dbUser.email,
      role: dbUser.role,
      must_change_password: Boolean(dbUser.must_change_password),
    };
    req.authSource = source;

    // ENV-03: akun dengan sandi awal wajib mengganti sandi sebelum akses fitur bisnis.
    if (req.user.must_change_password) {
      const path = String(req.originalUrl || '').split('?')[0];
      const allowed = path.startsWith('/api/v1/auth') || path.startsWith('/api/v1/health');
      if (!allowed) {
        return next(
          new AppError(
            'Wajib mengganti kata sandi awal sebelum mengakses fitur. Buka halaman ganti kata sandi.',
            'FORBIDDEN',
            403,
            { must_change_password: true },
          ),
        );
      }
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          'Akses ditolak. Fitur ini hanya tersedia untuk Pemilik Azrya Batik.',
          'FORBIDDEN',
          403,
        ),
      );
    }
    return next();
  };
}

module.exports = {
  authenticate,
  requireRole,
};

