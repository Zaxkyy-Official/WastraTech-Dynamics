const crypto = require('crypto');
const { query } = require('../config/db');
const { AppError } = require('../utils/response');

const KEY_MAX_LENGTH = 120;
const KEY_HEADER = 'Idempotency-Key';
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/;
const CLEANUP_INTERVAL_MS = 60 * 1000;
const TTL_SQL = "NOW() + INTERVAL '24 hours'";

let lastCleanupAt = 0;

function invalidKeyError(detail) {
  return new AppError(
    `Header ${KEY_HEADER} tidak valid. Gunakan UUID v4 atau 8–120 karakter alfanumerik (titik, titik dua, garis bawah, strip).`,
    'VALIDATION_ERROR',
    400,
    null,
    [{ field: KEY_HEADER, message: detail || 'Format kunci idempotensi tidak valid.' }],
  );
}

function normalizeKey(rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) throw invalidKeyError('Kunci idempotensi tidak boleh kosong.');
  if (key.length > KEY_MAX_LENGTH) throw invalidKeyError(`Maksimal ${KEY_MAX_LENGTH} karakter.`);
  if (!UUID_V4_PATTERN.test(key) && !SAFE_KEY_PATTERN.test(key)) {
    throw invalidKeyError('Gunakan UUID v4 atau karakter alfanumerik aman tanpa spasi/slash.');
  }
  return key;
}

// JSON kanonik (key objek diurutkan) agar hash deterministik untuk body yang sama.
function canonicalize(value) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return value;
  const sorted = {};
  for (const key of Object.keys(value).sort()) sorted[key] = canonicalize(value[key]);
  return sorted;
}

// Header (Cookie/Authorization/X-CSRF-Token) sengaja tidak ikut di-hash maupun disimpan.
function buildRequestHash(req) {
  const payload = {
    method: String(req.method || '').toUpperCase(),
    path: `${req.baseUrl || ''}${req.path || ''}`,
    body: canonicalize(req.body === undefined ? null : req.body),
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

async function cleanupExpiredKeys() {
  const now = Date.now();
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  lastCleanupAt = now;
  await query('DELETE FROM idempotency_keys WHERE expires_at < NOW()').catch(() => {});
}

async function insertProcessingRow(userId, key, requestHash) {
  const { rows } = await query(
    `INSERT INTO idempotency_keys (user_id, key, request_hash, status, expires_at)
     VALUES ($1, $2, $3, 'processing', ${TTL_SQL})
     ON CONFLICT (user_id, key) DO NOTHING
     RETURNING id`,
    [userId, key, requestHash],
  );
  return rows[0] || null;
}

async function findExistingRow(userId, key) {
  const { rows } = await query(
    `SELECT id, request_hash, status, response_status, response_json, expires_at
     FROM idempotency_keys
     WHERE user_id = $1 AND key = $2
     LIMIT 1`,
    [userId, key],
  );
  return rows[0] || null;
}

async function deleteRowById(id) {
  await query('DELETE FROM idempotency_keys WHERE id = $1', [id]).catch(() => {});
}

async function completeRow(id, responseStatus, responseBody) {
  await query(
    `UPDATE idempotency_keys
     SET status = 'completed', response_status = $1, response_json = $2
     WHERE id = $3`,
    [responseStatus, JSON.stringify(responseBody === undefined ? null : responseBody), id],
  );
}

function conflictError(message, data) {
  return new AppError(message, 'CONFLICT', 409, data);
}

/**
 * Idempotensi POST (K11): klien boleh mengirim header `Idempotency-Key`.
 * Tanpa header → perilaku lama (kompatibel). Dengan header → satu baris idempotency_keys
 * per (user_id, key) via constraint UNIQUE, aman untuk request duplikat bersamaan.
 */
function idempotency() {
  return async function idempotencyMiddleware(req, res, next) {
    const rawKey = req.headers[KEY_HEADER.toLowerCase()];

    // Tanpa header → kompatibilitas penuh untuk klien/test lama.
    if (rawKey === undefined || rawKey === null) return next();

    try {
      const key = normalizeKey(rawKey);
      const userId = req.user?.id || null;
      const requestHash = buildRequestHash(req);

      void cleanupExpiredKeys();

      let inserted = await insertProcessingRow(userId, key, requestHash);
      let existing = null;

      if (!inserted) {
        existing = await findExistingRow(userId, key);

        // Entri kedaluwarsa (> 24 jam): buang lalu klaim ulang dengan aman.
        if (existing && new Date(existing.expires_at).getTime() < Date.now()) {
          await query('DELETE FROM idempotency_keys WHERE id = $1 AND expires_at < NOW()', [existing.id]);
          inserted = await insertProcessingRow(userId, key, requestHash);
          existing = inserted ? null : await findExistingRow(userId, key);
        }
      }

      if (!inserted && existing) {
        if (existing.request_hash !== requestHash) {
          throw conflictError(
            'Kunci idempotensi yang sama sudah dipakai untuk payload berbeda. Gunakan kunci baru untuk permintaan baru.',
            { reason: 'payload_mismatch', idempotency_key: key },
          );
        }
        if (existing.status === 'completed') {
          res.setHeader('Idempotency-Replayed', 'true');
          res.setHeader('Idempotency-Key', key);
          return res.status(Number(existing.response_status) || 200).json(existing.response_json);
        }
        throw conflictError(
          'Permintaan dengan kunci ini masih diproses. Tunggu sebentar lalu ulangi.',
          { reason: 'in_progress', idempotency_key: key },
        );
      }

      if (!inserted) {
        throw conflictError('Permintaan dengan kunci ini masih diproses. Tunggu sebentar lalu ulangi.', {
          reason: 'in_progress',
          idempotency_key: key,
        });
      }

      const rowId = inserted.id;
      const originalJson = res.json.bind(res);
      let settled = false;

      res.json = (body) => {
        const status = res.statusCode;
        const isSuccess = status >= 200 && status < 300;
        settled = true;
        if (isSuccess) {
          // Simpan respons lebih dulu agar request duplikat berikutnya melihat 'completed'.
          completeRow(rowId, status, body)
            .catch(() => {})
            .finally(() => originalJson(body));
        } else {
          // 4xx/5xx: lepaskan kunci agar klien dapat memperbaiki lalu mengirim ulang.
          deleteRowById(rowId).finally(() => originalJson(body));
        }
        return res;
      };

      res.on('close', () => {
        // Request terputus sebelum respons selesai → jangan tinggalkan status 'processing'.
        if (!settled && !res.writableEnded) void deleteRowById(rowId);
      });

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = idempotency;
module.exports.idempotency = idempotency;
module.exports.buildRequestHash = buildRequestHash;
module.exports.normalizeKey = normalizeKey;

