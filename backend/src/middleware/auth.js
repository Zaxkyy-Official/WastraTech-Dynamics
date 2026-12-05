const jwt = require('jsonwebtoken');
const env = require('../config/env');
const userRepo = require('../repositories/user.repo');
const { AppError } = require('../utils/response');

async function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(
      new AppError(
        'Sesi login tidak ditemukan atau telah kedaluwarsa. Silakan masuk kembali.',
        'UNAUTHORIZED',
        401,
      ),
    );
  }

  const token = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    const message =
      err?.name === 'TokenExpiredError'
        ? 'Sesi login Anda telah kedaluwarsa. Silakan masuk kembali.'
        : 'Token sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.';
    return next(new AppError(message, 'UNAUTHORIZED', 401));
  }

  try {
    const dbUser = await userRepo.findById(decoded.id);
    if (!dbUser || !dbUser.is_active) {
      return next(
        new AppError(
          'Akun tidak aktif atau sesi tidak lagi valid. Silakan masuk kembali.',
          'UNAUTHORIZED',
          401,
        ),
      );
    }
    req.user = {
      id: dbUser.id,
      nama: dbUser.nama,
      email: dbUser.email,
      role: dbUser.role,
    };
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
