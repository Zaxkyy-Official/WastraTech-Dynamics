const userService = require('../services/user.service');
const { sendSuccess } = require('../utils/response');

function paginationMeta({ page, limit, total }) {
  return { page, limit, total, total_pages: limit > 0 ? Math.ceil(total / limit) : 0 };
}

function actorContext(req) {
  return { actorId: req.user?.id, ip: req.ip };
}

async function list(req, res, next) {
  try {
    const filters = req.validatedQuery || req.query;
    const { items, page, limit, total } = await userService.listUsers(filters);
    return sendSuccess(
      res,
      { users: items },
      'Daftar pengguna berhasil dimuat.',
      200,
      'OK',
      { pagination: paginationMeta({ page, limit, total }) },
    );
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const user = await userService.createUser(req.body, actorContext(req));
    return sendSuccess(res, { user }, 'Akun pengguna baru berhasil ditambahkan.', 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const user = await userService.updateUser(req.params.id, req.body, actorContext(req));
    return sendSuccess(res, { user }, 'Data pengguna berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const user = await userService.updateUserStatus(
      req.params.id,
      Boolean(req.body.is_active),
      actorContext(req),
    );
    return sendSuccess(
      res,
      { user },
      user.is_active ? 'Akun berhasil diaktifkan.' : 'Akun berhasil dinonaktifkan.',
    );
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const user = await userService.resetUserPassword(req.params.id, req.body.password, actorContext(req));
    return sendSuccess(res, { user }, 'Kata sandi berhasil direset. Akun wajib mengganti sandi saat login berikutnya.');
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await userService.deleteUser(req.params.id, actorContext(req));
    return sendSuccess(res, deleted, `Akun ${deleted.nama} berhasil dihapus permanen.`);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, create, update, updateStatus, resetPassword, remove };
