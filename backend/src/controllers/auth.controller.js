const authService = require('../services/auth.service');
const { sendSuccess } = require('../utils/response');

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body.email, req.body.password);
    return sendSuccess(res, result, 'Berhasil masuk ke workspace Azrya Batik.');
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.getProfile(req.user.id);
    return sendSuccess(res, { user }, 'Profil sesi pengguna aktif.');
  } catch (err) {
    return next(err);
  }
}

module.exports = { login, me };
