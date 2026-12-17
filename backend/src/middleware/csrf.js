const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('../utils/response');

const SESSION_COOKIE_NAME = 'azrya_session';
const CSRF_COOKIE_NAME = 'azrya_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function isAllowedOrigin(origin) {
  if (!origin) return true; // Klien non-browser (curl/test) tetap diamankan double-submit.
  if (LOCAL_ORIGIN_RE.test(origin)) return true;
  return env.corsOrigin.includes(origin);
}

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.method === 'POST' && /\/auth\/login\/?$/.test(req.path)) return next();

  // CSRF hanya relevan untuk sesi cookie. Bearer eksplisit (masa transisi T-F1-02) tidak ambient.
  if (!req.cookies || !req.cookies[SESSION_COOKIE_NAME]) return next();

  const headerToken = req.headers['x-csrf-token'];
  const cookieToken = req.cookies[CSRF_COOKIE_NAME];
  if (!constantTimeEqual(headerToken, cookieToken)) {
    return next(
      new AppError(
        'Permintaan ditolak karena token keamanan tidak valid. Muat ulang halaman lalu coba lagi.',
        'FORBIDDEN',
        403,
      ),
    );
  }

  if (!isAllowedOrigin(req.headers.origin)) {
    return next(
      new AppError('Permintaan ditolak karena asal permintaan tidak diizinkan.', 'FORBIDDEN', 403),
    );
  }

  return next();
}

module.exports = {
  csrfProtection,
  isAllowedOrigin,
  constantTimeEqual,
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
};
