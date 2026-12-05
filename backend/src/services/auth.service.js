const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const userRepo = require('../repositories/user.repo');
const { AppError } = require('../utils/response');

// Hash dummy dinamis agar waktu verifikasi tetap konsisten saat email tidak ditemukan (mencegah timing user enumeration)
const DUMMY_BCRYPT_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10);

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
      'Email atau kata sandi tidak sesuai. Periksa kembali kata sandi Anda.',
      'UNAUTHORIZED',
      401,
    );
  }

  if (!user.is_active) {
    throw new AppError(
      'Akun Anda sedang dinonaktifkan. Hubungi Pemilik Azrya Batik untuk mengaktifkan kembali.',
      'ACCOUNT_INACTIVE',
      403,
    );
  }

  const payload = {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
  };
  const token = jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
    algorithm: 'HS256',
  });

  return {
    token,
    user: payload,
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
  return {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
    is_active: user.is_active,
  };
}

module.exports = {
  login,
  getProfile,
};
