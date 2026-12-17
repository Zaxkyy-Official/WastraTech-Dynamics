const { AppError } = require('../utils/response');

const OWNERSHIP_WINDOW_MS = 24 * 60 * 60 * 1000;

const OWNERSHIP_MESSAGE =
  'Transaksi ini bukan milik Anda atau sudah melewati batas 24 jam. Perubahan hanya dapat dilakukan oleh Pemilik (alur approve Pemilik).';

const OWNERSHIP_RECOVERY = 'Minta Pemilik mengubah data melalui menu Laporan/POS, atau buat transaksi baru.';

/**
 * Middleware ownership/BOLA (H-01), reusable untuk transaksi & pengeluaran.
 * owner: lolos langsung. cashier: wajib created_by === user.id dan umur <= 24 jam.
 */
function requireOwnership({ loadEntity, entityLabel = 'Data', actionLabel = 'mengubah' }) {
  if (typeof loadEntity !== 'function') {
    throw new Error('requireOwnership membutuhkan loadEntity(id).');
  }

  return async function ownershipMiddleware(req, _res, next) {
    try {
      if (!req.user) {
        return next(
          new AppError(
            'Sesi login tidak ditemukan atau telah kedaluwarsa. Silakan masuk kembali.',
            'UNAUTHORIZED',
            401,
          ),
        );
      }

      if (req.user.role === 'owner') return next();

      if (req.user.role !== 'cashier') {
        return next(new AppError(OWNERSHIP_MESSAGE, 'FORBIDDEN', 403));
      }

      const entity = await loadEntity(req.params.id);
      if (!entity) {
        return next(new AppError(`${entityLabel} tidak ditemukan.`, 'NOT_FOUND', 404));
      }

      const isOwnerOfEntity = Boolean(entity.created_by) && entity.created_by === req.user.id;
      const createdAt = entity.created_at ? new Date(entity.created_at).getTime() : NaN;
      const ageMs = Number.isFinite(createdAt) ? Date.now() - createdAt : Number.POSITIVE_INFINITY;
      const withinWindow = ageMs >= 0 && ageMs <= OWNERSHIP_WINDOW_MS;

      if (!isOwnerOfEntity || !withinWindow) {
        return next(
          new AppError(OWNERSHIP_MESSAGE, 'FORBIDDEN', 403, {
            ownership: {
              entity: entityLabel.toLowerCase(),
              entity_id: entity.id,
              is_entity_owner: isOwnerOfEntity,
              within_24_hours: withinWindow,
              window_hours: OWNERSHIP_WINDOW_MS / (60 * 60 * 1000),
              action: actionLabel,
              recovery: OWNERSHIP_RECOVERY,
            },
          }),
        );
      }

      req.ownedEntity = entity;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  requireOwnership,
  OWNERSHIP_WINDOW_MS,
  OWNERSHIP_MESSAGE,
  OWNERSHIP_RECOVERY,
};
