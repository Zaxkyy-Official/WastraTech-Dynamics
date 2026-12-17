const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { withTransaction } = require('../config/db');
const userRepo = require('../repositories/user.repo');
const auditService = require('./audit.service');
const cacheService = require('./cache.service');
const { AppError } = require('../utils/response');

const BCRYPT_COST = 12;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// UC-F01: service owner-only; anti self-lockout & pencabutan sesi seketika (token_version).
async function listUsers(query) {
  return userRepo.listUsersPage(query);
}

async function createUser(payload, { actorId, ip }) {
  const email = String(payload.email).trim().toLowerCase();
  const duplicate = await userRepo.findByEmail(email);
  if (duplicate) {
    throw new AppError('Email ini sudah terdaftar. Gunakan email lain.', 'CONFLICT', 409);
  }
  const passwordHash = await bcrypt.hash(payload.password, BCRYPT_COST);
  const created = await userRepo.createUser({
    id: crypto.randomUUID(),
    nama: payload.nama,
    email,
    role: payload.role,
    passwordHash,
  }).catch((err) => {
    // Balapan dengan constraint unik uq_users_email_lower tetap 409, bukan 500.
    if (err && err.code === '23505') {
      throw new AppError('Email ini sudah terdaftar. Gunakan email lain.', 'CONFLICT', 409);
    }
    throw err;
  });
  await auditService.writeAuditLog({
    actorId,
    action: 'user.create',
    entityType: 'users',
    entityId: created.id,
    after: { id: created.id, nama: created.nama, email: created.email, role: created.role },
    ip,
  });
  return created;
}

async function requireFoundUser(id) {
  const user = await userRepo.findById(id);
  if (!user) {
    throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return user;
}

function assertNotSelf(actorId, targetId, message) {
  if (String(actorId) === String(targetId)) {
    throw new AppError(message, 'VALIDATION_ERROR', 400);
  }
}

async function updateUser(id, payload, { actorId, ip }) {
  const before = await requireFoundUser(id);
  if (payload.role) {
    assertNotSelf(actorId, id, 'Anda tidak dapat mengubah role akun Anda sendiri.');
  }
  const updated = await userRepo.updateUser(id, payload);
  if (!updated) {
    throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND', 404);
  }
  await auditService.writeAuditLog({
    actorId,
    action: 'user.update',
    entityType: 'users',
    entityId: id,
    before: { nama: before.nama, role: before.role },
    after: { nama: updated.nama, role: updated.role },
    ip,
  });
  return userRepo.findById(id);
}

async function updateUserStatus(id, isActive, { actorId, ip }) {
  const before = await requireFoundUser(id);
  if (!isActive) {
    assertNotSelf(actorId, id, 'Anda tidak dapat menonaktifkan akun Anda sendiri.');
  }
  const updated = await userRepo.updateUserStatus(id, isActive);
  if (!updated) {
    throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND', 404);
  }
  // Nonaktif: token_version sudah naik di SQL → sesi aktif ditolak 401 pada request berikutnya.
  await cacheService.invalidatePattern('products:list:*').catch(() => 0);
  await auditService.writeAuditLog({
    actorId,
    action: 'user.status_change',
    entityType: 'users',
    entityId: id,
    before: { is_active: before.is_active },
    after: { is_active: updated.is_active },
    ip,
  });
  return userRepo.findById(id);
}

async function resetUserPassword(id, newPassword, { actorId, ip }) {
  await requireFoundUser(id);
  const passwordHash = await bcrypt.hash(String(newPassword), BCRYPT_COST);
  const updated = await userRepo.resetUserPassword(id, passwordHash);
  if (!updated) {
    throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND', 404);
  }
  await auditService.writeAuditLog({
    actorId,
    action: 'user.reset_password',
    entityType: 'users',
    entityId: id,
    after: { password_changed: true },
    ip,
  });
  return userRepo.findById(id);
}

async function deleteUser(id, { actorId, ip }) {
  if (!UUID_RE.test(String(id || ''))) {
    throw new AppError('ID pengguna tidak valid.', 'VALIDATION_ERROR', 400);
  }
  assertNotSelf(actorId, id, 'Anda tidak dapat menghapus akun Anda sendiri.');

  const deleted = await withTransaction(async (tx) => {
    const target = await userRepo.findByIdForUpdate(id, tx);
    if (!target) {
      throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND', 404);
    }
    if (target.role === 'owner' && target.is_active) {
      const activeOwners = await userRepo.countActiveOwnersForUpdate(tx);
      if (activeOwners <= 1) {
        throw new AppError(
          'Tidak dapat menghapus satu-satunya Pemilik aktif di sistem.',
          'VALIDATION_ERROR',
          400,
        );
      }
    }

    const removed = await userRepo.deleteUser(id, tx);
    if (!removed) {
      throw new AppError('Pengguna tidak ditemukan.', 'NOT_FOUND', 404);
    }

    await auditService.writeAuditLog(
      {
        actorId,
        action: 'user.delete',
        entityType: 'users',
        entityId: id,
        before: {
          id: target.id,
          nama: target.nama,
          email: target.email,
          role: target.role,
          is_active: target.is_active,
        },
        after: null,
        ip,
      },
      tx,
    );

    return removed;
  });

  await cacheService.invalidatePattern('products:list:*').catch(() => 0);
  return {
    deleted_id: deleted.id,
    nama: deleted.nama,
    email: deleted.email,
  };
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
  deleteUser,
};
