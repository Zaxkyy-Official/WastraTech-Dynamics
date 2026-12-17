const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { withTransaction } = require('../config/db');
const userRepo = require('../repositories/user.repo');
const auditService = require('./audit.service');
const cacheService = require('./cache.service');
const { AppError } = require('../utils/response');

const TOKEN_ISSUER = 'azrya-batik-api';
const TOKEN_AUDIENCE = 'azrya-batik-web';
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const PASSWORD_BCRYPT_COST = 12;

// Hash dummy dinamis agar waktu verifikasi tetap konsisten saat email tidak ditemukan (mencegah timing user enumeration)
const DUMMY_BCRYPT_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10);

function publicUser(user) {
  return {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
    is_active: user.is_active,
    must_change_password: Boolean(user.must_change_password),
  };
}

function createCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

async function login(email, password) {
  const user = await userRepo.findByEmail(email);
  if (!user) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    throw new AppError(
      'Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda.',
      'UNAUTHORIZED',
      401,
    );
  }

  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    throw new AppError(
      'Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda.',
      'UNAUTHORIZED',
      401,
    );
  }

  if (!user.is_active) {
    throw new AppError(
      'Akun Anda sedang dinonaktifkan. Hubungi Pemilik Azrya Batik untuk pengaktifan kembali.',
      'ACCOUNT_INACTIVE',
      403,
    );
  }

  const payload = {
    sub: user.id,
    id: user.id,
    role: user.role,
    tv: Number(user.token_version || 0),
    jti: crypto.randomUUID(),
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
  };
  const token = jwt.sign(payload, env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: env.jwtExpiresIn,
  });

  return {
    token,
    csrfToken: createCsrfToken(),
    user: publicUser(user),
  };
}

async function getProfile(userId) {
  const user = await userRepo.findById(userId);
  if (!user || !user.is_active) {
    throw new AppError(
      'Sesi tidak aktif atau akun telah dinonaktifkan. Silakan masuk kembali.',
      'UNAUTHORIZED',
      401,
    );
  }
  return publicUser(user);
}

async function logout(userId) {
  const tokenVersion = await userRepo.incrementTokenVersion(userId);
  if (tokenVersion === null) {
    throw new AppError('Sesi tidak ditemukan. Silakan masuk kembali.', 'UNAUTHORIZED', 401);
  }
  // CACHE-04: invalidasi cache data privat setelah commit (logout).
  await cacheService.invalidatePattern('products:list:*').catch(() => 0);
  return { token_version: tokenVersion };
}

// ENV-03 & UC-F02: ganti sandi mandiri/awal. Naikkan token_version atomik + audit → sesi lama dicabut.
async function changePassword(
  userId,
  { currentPassword, newPassword, confirmPassword },
  { ip } = {},
) {
  const user = await userRepo.findByIdWithHash(userId);
  if (!user || !user.is_active) {
    throw new AppError(
      'Sesi tidak aktif atau akun dinonaktifkan. Silakan masuk kembali.',
      'UNAUTHORIZED',
      401,
    );
  }
  if (confirmPassword !== undefined && confirmPassword !== newPassword) {
    throw new AppError(
      'Konfirmasi kata sandi tidak cocok.',
      'VALIDATION_ERROR',
      400,
      null,
      [{ field: 'confirm_password', message: 'Konfirmasi kata sandi tidak cocok.' }],
    );
  }
  const valid = await bcrypt.compare(String(currentPassword), user.password_hash);
  if (!valid) {
    throw new AppError(
      'Kata sandi lama tidak sesuai.',
      'UNAUTHORIZED',
      401,
      { current_password_invalid: true },
    );
  }
  if (newPassword === currentPassword) {
    throw new AppError(
      'Kata sandi baru tidak boleh sama dengan kata sandi lama.',
      'VALIDATION_ERROR',
      400,
      null,
      [{ field: 'new_password', message: 'Kata sandi baru tidak boleh sama dengan kata sandi lama.' }],
    );
  }
  const passwordHash = await bcrypt.hash(String(newPassword), PASSWORD_BCRYPT_COST);
  await withTransaction(async (tx) => {
    const tokenVersion = await userRepo.updatePassword(userId, passwordHash, tx);
    if (tokenVersion === null) {
      throw new AppError('Akun tidak ditemukan.', 'NOT_FOUND', 404);
    }
    await auditService.writeAuditLog(
      {
        actorId: userId,
        action: 'auth.password_change',
        entityType: 'users',
        entityId: userId,
        after: {
          change_type: 'self_service',
          forced_first_change: Boolean(user.must_change_password),
          all_devices_signed_out: true,
        },
        ip,
      },
      tx,
    );
  });
  // CACHE-04: invalidasi cache data privat setelah ganti sandi (sesi dicabut).
  await cacheService.invalidatePattern('products:list:*').catch(() => 0);
  return { must_change_password: false, relogin_required: true };
}

module.exports = {
  login,
  getProfile,
  logout,
  changePassword,
  createCsrfToken,
  publicUser,
  TOKEN_ISSUER,
  TOKEN_AUDIENCE,
  SESSION_TTL_SECONDS,
};

