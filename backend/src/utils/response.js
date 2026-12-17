const { API_CODES } = require('../constants/apiCodes');
const { AppError } = require('../errors/AppError');

const SENSITIVE_KEY = /(authorization|cookie|password|token|secret|isi_nota|nota|receipt|ocr_text)/i;

// ISO 8601 dengan offset WIB (+07:00), sesuai API_CONTRACT K5.
function wibTimestamp(date = new Date()) {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().replace('Z', '+07:00');
}

function buildMeta(res, extraMeta = null) {
  const meta = {
    request_id: res?.locals?.requestId || null,
    timestamp: wibTimestamp(),
  };
  if (extraMeta && extraMeta.pagination) meta.pagination = extraMeta.pagination;
  return meta;
}

function sendSuccess(res, data, message = 'Permintaan berhasil diproses.', statusCode = 200, code = 'OK', extraMeta = null) {
  if (res.locals) res.locals.apiCode = code;
  return res.status(statusCode).json({
    status: 'success',
    code,
    message,
    data: data === undefined ? null : data,
    meta: buildMeta(res, extraMeta),
  });
}

function sendError(res, message, code = 'INTERNAL_ERROR', statusCode = 500, options = {}) {
  const { errors = null, data = null } = options || {};
  if (res.locals) res.locals.apiCode = code;
  const body = { status: 'error', code, message, meta: buildMeta(res) };
  if (Array.isArray(errors) && errors.length > 0) body.errors = errors;
  // Data tambahan non-sensitif (mis. below_hpp_warning) tetap tersedia untuk FE.
  if (data !== null && data !== undefined) body.data = data;
  return res.status(statusCode).json(body);
}

// Redaksi rekursif untuk payload yang dicatat ke log (M-05).
function redactSensitive(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redactSensitive(item, depth + 1));
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [key, raw] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactSensitive(raw, depth + 1);
  }
  return out;
}

module.exports = {
  sendSuccess,
  sendError,
  AppError,
  wibTimestamp,
  redactSensitive,
  API_CODES,
};

