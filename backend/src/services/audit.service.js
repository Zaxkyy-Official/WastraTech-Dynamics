const crypto = require('crypto');
const { query, parseJsonSafe } = require('../config/db');

// Kunci yang tidak boleh pernah masuk before_json/after_json (H-02, M-05).
const SENSITIVE_KEY = /(password|passwd|token|secret|cookie|authorization|csrf|credential|session)/i;
const MAX_DEPTH = 6;
const MAX_ARRAY_ITEMS = 100;
const AUDIT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeValue(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > MAX_DEPTH) return '[TRUNCATED]';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [key, raw] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : sanitizeValue(raw, depth + 1);
  }
  return out;
}

function normalizeIp(ip) {
  const raw = String(ip || '').trim();
  if (!raw) return null;
  const cleaned = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return /^[0-9a-fA-F:.]{2,45}$/.test(cleaned) ? cleaned : null;
}

function collectRefIdsFromJson(value, productIds, materialIds, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 5) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRefIdsFromJson(item, productIds, materialIds, depth + 1);
    }
    return;
  }
  for (const [key, raw] of Object.entries(value)) {
    if (key === 'product_id' && typeof raw === 'string' && UUID_RE.test(raw)) {
      productIds.add(raw);
    } else if (key === 'material_id' && typeof raw === 'string' && UUID_RE.test(raw)) {
      materialIds.add(raw);
    } else if (raw && typeof raw === 'object') {
      collectRefIdsFromJson(raw, productIds, materialIds, depth + 1);
    }
  }
}

function pickJsonCode(before, after, keys) {
  for (const key of keys) {
    const afterVal = after && typeof after === 'object' ? after[key] : null;
    if (typeof afterVal === 'string' && afterVal.trim()) return afterVal.trim();
    const beforeVal = before && typeof before === 'object' ? before[key] : null;
    if (typeof beforeVal === 'string' && beforeVal.trim()) return beforeVal.trim();
  }
  return null;
}

async function resolveBatchReferences(parsedRows) {
  const productIds = new Set();
  const materialIds = new Set();
  const transactionIds = new Set();
  const expenseIds = new Set();
  const userIds = new Set();

  for (const row of parsedRows) {
    collectRefIdsFromJson(row.before_json, productIds, materialIds);
    collectRefIdsFromJson(row.after_json, productIds, materialIds);

    const eid = typeof row.entity_id === 'string' && UUID_RE.test(row.entity_id) ? row.entity_id : null;
    if (!eid) continue;

    if (row.entity_type === 'product') {
      productIds.add(eid);
    } else if (row.entity_type === 'material') {
      materialIds.add(eid);
    } else if (row.entity_type === 'transaction') {
      if (!pickJsonCode(row.before_json, row.after_json, ['kode_transaksi'])) {
        transactionIds.add(eid);
      }
    } else if (row.entity_type === 'expense') {
      if (!pickJsonCode(row.before_json, row.after_json, ['kode_pengeluaran'])) {
        expenseIds.add(eid);
      }
    } else if (row.entity_type === 'user' || row.entity_type === 'users') {
      if (!pickJsonCode(row.before_json, row.after_json, ['nama', 'email'])) {
        userIds.add(eid);
      }
    }
  }

  const [prodRes, matRes, trxRes, expRes, usrRes] = await Promise.all([
    productIds.size > 0
      ? query('SELECT id, nama, kode_produk FROM products WHERE id = ANY($1::uuid[])', [[...productIds]])
      : Promise.resolve({ rows: [] }),
    materialIds.size > 0
      ? query('SELECT id, nama, kode_bahan FROM materials WHERE id = ANY($1::uuid[])', [[...materialIds]])
      : Promise.resolve({ rows: [] }),
    transactionIds.size > 0
      ? query('SELECT id, kode_transaksi FROM transactions WHERE id = ANY($1::uuid[])', [[...transactionIds]])
      : Promise.resolve({ rows: [] }),
    expenseIds.size > 0
      ? query('SELECT id, kode_pengeluaran FROM expenses WHERE id = ANY($1::uuid[])', [[...expenseIds]])
      : Promise.resolve({ rows: [] }),
    userIds.size > 0
      ? query('SELECT id, nama, email FROM users WHERE id = ANY($1::uuid[])', [[...userIds]])
      : Promise.resolve({ rows: [] }),
  ]);

  const products = {};
  const productCodes = new Map();
  for (const r of prodRes.rows) {
    products[r.id] = r.nama;
    productCodes.set(r.id, r.kode_produk || r.nama);
  }

  const materials = {};
  const materialCodes = new Map();
  for (const r of matRes.rows) {
    materials[r.id] = r.nama;
    materialCodes.set(r.id, r.kode_bahan || r.nama);
  }

  const trxCodes = new Map(trxRes.rows.map((r) => [r.id, r.kode_transaksi]));
  const expCodes = new Map(expRes.rows.map((r) => [r.id, r.kode_pengeluaran]));
  const userLabels = new Map(usrRes.rows.map((r) => [r.id, r.nama || r.email]));

  return {
    resolvedRefs: { products, materials },
    resolveEntityCode(row) {
      const b = row.before_json;
      const a = row.after_json;
      const eid = row.entity_id;
      if (row.entity_type === 'transaction') {
        return pickJsonCode(b, a, ['kode_transaksi', 'kode_retur']) || trxCodes.get(eid) || null;
      }
      if (row.entity_type === 'expense') {
        return pickJsonCode(b, a, ['kode_pengeluaran']) || expCodes.get(eid) || null;
      }
      if (row.entity_type === 'product') {
        return pickJsonCode(b, a, ['kode_produk', 'nama']) || productCodes.get(eid) || null;
      }
      if (row.entity_type === 'material') {
        return pickJsonCode(b, a, ['kode_bahan', 'nama']) || materialCodes.get(eid) || null;
      }
      if (row.entity_type === 'user' || row.entity_type === 'users') {
        return pickJsonCode(b, a, ['nama', 'email']) || userLabels.get(eid) || null;
      }
      if (row.entity_type === 'dashboard') {
        const origin = pickJsonCode(b, a, ['data_origin']);
        return pickJsonCode(b, a, ['batch_code', 'kode_impor']) || (origin ? `Impor ${origin}` : null);
      }
      return pickJsonCode(b, a, ['kode', 'nama']) || null;
    },
  };
}

async function listAuditLogs({
  page,
  limit,
  entity_type,
  action,
  actor_id,
  start_date,
  end_date,
} = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 50));
  const clauses = [];
  const params = [];

  if (entity_type) {
    const cleanedEntity = String(entity_type).trim().slice(0, 60);
    if (cleanedEntity === 'user' || cleanedEntity === 'users') {
      clauses.push("a.entity_type IN ('user', 'users')");
    } else {
      params.push(cleanedEntity);
      clauses.push(`a.entity_type = $${params.length}`);
    }
  }
  if (action) {
    const cleanedAction = String(action).trim().slice(0, 80);
    if (cleanedAction.includes('.')) {
      params.push(cleanedAction);
      clauses.push(`a.action = $${params.length}`);
    } else {
      params.push(cleanedAction);
      const exactIdx = params.length;
      params.push(`%.${cleanedAction}`);
      const suffixIdx = params.length;
      clauses.push(`(a.action = $${exactIdx} OR a.action LIKE $${suffixIdx})`);
    }
  }
  if (actor_id) {
    const cleanedActor = String(actor_id).trim().slice(0, 64);
    if (cleanedActor.toLowerCase() === 'system' || cleanedActor.toLowerCase() === 'null') {
      clauses.push('a.actor_id IS NULL');
    } else {
      params.push(cleanedActor);
      clauses.push(`a.actor_id::text = $${params.length}`);
    }
  }
  const start = String(start_date || '').trim();
  if (AUDIT_DATE_RE.test(start)) {
    const startBound = new Date(`${start}T00:00:00+07:00`);
    if (!Number.isNaN(startBound.getTime())) {
      params.push(startBound);
      clauses.push(`a.created_at >= $${params.length}`);
    }
  }
  const end = String(end_date || '').trim();
  if (AUDIT_DATE_RE.test(end)) {
    const endBound = new Date(`${end}T00:00:00+07:00`);
    if (!Number.isNaN(endBound.getTime())) {
      endBound.setUTCDate(endBound.getUTCDate() + 1);
      params.push(endBound);
      clauses.push(`a.created_at < $${params.length}`);
    }
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const offset = (safePage - 1) * safeLimit;
  const listParams = [...params, safeLimit, offset];
  const [listResult, countResult, actorsResult] = await Promise.all([
    query(
      `SELECT a.id, a.actor_id, u.nama AS actor_name, u.email AS actor_email, u.role AS actor_role,
              a.action, a.entity_type, a.entity_id, a.before_json, a.after_json, a.ip, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       ${whereSql}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams,
    ),
    query(`SELECT COUNT(*)::int AS total FROM audit_logs a ${whereSql}`, params),
    query('SELECT id, nama, email, role FROM users ORDER BY nama ASC'),
  ]);

  const parsedRows = listResult.rows.map((row) => ({
    ...row,
    actor_name: row.actor_name || null,
    actor_email: row.actor_email || null,
    actor_role: row.actor_role || null,
    before_json: parseJsonSafe(row.before_json, null),
    after_json: parseJsonSafe(row.after_json, null),
  }));

  const { resolvedRefs, resolveEntityCode } = await resolveBatchReferences(parsedRows);

  const items = parsedRows.map((row) => ({
    ...row,
    entity_code: resolveEntityCode(row),
    resolved_refs: resolvedRefs,
  }));

  return {
    items,
    resolvedRefs,
    actors: actorsResult.rows.map((u) => ({
      id: u.id,
      nama: u.nama,
      email: u.email,
      role: u.role,
    })),
    page: safePage,
    limit: safeLimit,
    total: Number(countResult.rows[0]?.total || 0),
  };
}

/**
 * Tulis satu baris audit append-only. Kirim `tx` agar ikut atomik dalam withTransaction.
 * Reusable untuk transaksi (Fase 4), pengeluaran (Fase 5), dan master/AI (Fase 6).
 */
async function writeAuditLog(entry, tx = null) {
  const {
    actorId = null,
    action,
    entityType,
    entityId = null,
    before = null,
    after = null,
    ip = null,
  } = entry || {};

  if (!action || !entityType) {
    throw new Error('writeAuditLog membutuhkan action dan entityType.');
  }

  const exec = tx && typeof tx.query === 'function' ? tx : { query };
  const id = crypto.randomUUID();

  await exec.query(
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, before_json, after_json, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      actorId,
      action,
      entityType,
      entityId,
      before === null ? null : JSON.stringify(sanitizeValue(before)),
      after === null ? null : JSON.stringify(sanitizeValue(after)),
      normalizeIp(ip),
    ],
  );

  return id;
}

module.exports = {
  writeAuditLog,
  listAuditLogs,
  sanitizeValue,
  normalizeIp,
};
