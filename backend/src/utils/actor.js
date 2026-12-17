// Normalisasi konteks aktor permintaan (mendukung objek konteks atau userId string lama).

function normalizeActor(ctx, { defaultRole } = {}) {
  const withRole = defaultRole !== undefined;
  if (!ctx) {
    return withRole ? { actorId: null, role: defaultRole, ip: null } : { actorId: null, ip: null };
  }
  if (typeof ctx === 'string') {
    return withRole ? { actorId: ctx, role: defaultRole, ip: null } : { actorId: ctx, ip: null };
  }
  if (withRole) {
    return {
      actorId: ctx.actorId || null,
      role: ctx.role || defaultRole,
      ip: ctx.ip || null,
    };
  }
  return { actorId: ctx.actorId || null, ip: ctx.ip || null };
}

module.exports = {
  normalizeActor,
};
