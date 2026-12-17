const authService = require('../services/auth.service');
const { sendSuccess } = require('../utils/response');
const env = require('../config/env');
const { SESSION_COOKIE_NAME, CSRF_COOKIE_NAME } = require('../middleware/csrf');

const SECURE_COOKIE = env.nodeEnv === 'production';
const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'strict',
  secure: SECURE_COOKIE,
  path: '/',
};

function setSessionCookies(res, sessionToken, csrfToken) {
  const maxAge = authService.SESSION_TTL_SECONDS * 1000;
  res.cookie(SESSION_COOKIE_NAME, sessionToken, { ...BASE_COOKIE_OPTIONS, maxAge });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, { ...BASE_COOKIE_OPTIONS, maxAge });
}

function clearSessionCookies(res) {
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.clearCookie(CSRF_COOKIE_NAME, BASE_COOKIE_OPTIONS);
}

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body.email, req.body.password);
    setSessionCookies(res, result.token, result.csrfToken);
    return sendSuccess(
      res,
      { user: result.user, csrf_token: result.csrfToken },
      'Berhasil masuk ke workspace Azrya Batik.',
      201,
    );
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.getProfile(req.user.id);
    const existing = String(req.cookies?.[CSRF_COOKIE_NAME] || '');
    const csrfToken = /^[a-f0-9]{64}$/.test(existing) ? existing : authService.createCsrfToken();
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: authService.SESSION_TTL_SECONDS * 1000,
    });
    return sendSuccess(res, { user, csrf_token: csrfToken }, 'Profil sesi pengguna aktif.');
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    await authService.logout(req.user.id);
    clearSessionCookies(res);
    return sendSuccess(res, null, 'Anda telah keluar dari sesi ini.');
  } catch (err) {
    return next(err);
  }
}

// ENV-03 & UC-F02: ganti sandi mandiri/wajib pertama; sesi dicabut setelah berhasil.
async function changePassword(req, res, next) {
  try {
    const result = await authService.changePassword(
      req.user.id,
      {
        currentPassword: req.body.current_password,
        newPassword: req.body.new_password,
        confirmPassword: req.body.confirm_password,
      },
      { ip: req.ip },
    );
    clearSessionCookies(res);
    return sendSuccess(
      res,
      result,
      'Kata sandi berhasil diperbarui. Silakan masuk kembali dengan kata sandi baru.',
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { login, me, logout, changePassword };

