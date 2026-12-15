const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const axios = require('axios');
const env = require('../config/env');
const { AppError } = require('../utils/response');

const requestContext = new AsyncLocalStorage();
const INTERNAL_PREFIX = '/internal/v1';
const DEFAULT_TIMEOUT_MS = 15000;
const TIMEOUT_BY_OPERATION = {
  ocr: 15000,
  forecast: 15000,
  insights: 15000,
  chat: 10000,
  wrangle: 30000,
};
const RETRY_DELAY_MS = 250;

function isEnabled() {
  return env.computeEnabled !== false;
}

function runWithRequestContext(requestId, fn) {
  return requestContext.run({ requestId }, fn);
}

function currentRequestId() {
  return requestContext.getStore()?.requestId || null;
}

function resolveTimeout(path, timeoutMs) {
  if (Number(timeoutMs) > 0) return Number(timeoutMs);
  const operation = String(path).split('/').filter(Boolean).pop();
  return TIMEOUT_BY_OPERATION[operation] || DEFAULT_TIMEOUT_MS;
}

function mapError(err) {
  if (err instanceof AppError) return err;
  let mapped;
  if (['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(err?.code) || err?.name === 'AbortError') {
    mapped = new AppError('Layanan AI melewati batas waktu tunggu.', 'AI_TIMEOUT', 504);
    mapped.retryable = true;
    return mapped;
  }
  const status = err?.response?.status;
  switch (status) {
    case 422:
      mapped = new AppError('Permintaan ke layanan AI tidak valid.', 'VALIDATION_ERROR', 400);
      break;
    case 401:
      mapped = new AppError('Layanan AI tidak tersedia saat ini.', 'AI_UNAVAILABLE', 503);
      break;
    case 502:
    case 503:
      mapped = new AppError('Layanan AI tidak tersedia saat ini.', 'AI_UNAVAILABLE', 503);
      mapped.retryable = true;
      break;
    case 504:
      mapped = new AppError('Layanan AI melewati batas waktu tunggu.', 'AI_TIMEOUT', 504);
      mapped.retryable = true;
      break;
    case 429:
      mapped = new AppError('Kuota layanan AI sedang penuh.', 'AI_QUOTA_EXCEEDED', 429);
      break;
    case 500:
      mapped = new AppError('Terjadi kendala internal pada layanan AI.', 'INTERNAL_ERROR', 500);
      break;
    default:
      mapped = new AppError('Layanan AI tidak tersedia saat ini.', 'AI_UNAVAILABLE', 503);
      // Tanpa respons HTTP (koneksi gagal) dianggap gangguan sementara dan boleh retry.
      if (!status) mapped.retryable = true;
  }
  return mapped;
}

function shouldRetry(error) {
  return error.retryable === true;
}

function buildHeaders(requestId) {
  const headers = {
    'X-Request-ID': requestId || currentRequestId() || crypto.randomUUID(),
  };
  if (env.internalApiToken) headers['X-Internal-Token'] = env.internalApiToken;
  return headers;
}

async function sendOnce(method, path, data, { requestId, timeoutMs, multipart = false } = {}) {
  if (!isEnabled()) {
    throw new AppError('Layanan AI dinonaktifkan oleh konfigurasi.', 'AI_UNAVAILABLE', 503);
  }
  if (!env.aiServiceUrl) {
    throw new AppError('Layanan AI belum dikonfigurasi.', 'AI_UNAVAILABLE', 503);
  }
  const headers = buildHeaders(requestId);
  if (!multipart) headers['Content-Type'] = 'application/json';

  const response = await axios({
    method,
    url: `${env.aiServiceUrl}${INTERNAL_PREFIX}${path}`,
    data,
    headers,
    timeout: resolveTimeout(path, timeoutMs),
    maxBodyLength: 6 * 1024 * 1024,
    validateStatus: (status) => status >= 200 && status < 300,
  });
  return response.data;
}

async function request(method, path, data, { requestId, timeoutMs, idempotent = false, multipart = false } = {}) {
  try {
    return await sendOnce(method, path, data, { requestId, timeoutMs, multipart });
  } catch (rawErr) {
    let err = mapError(rawErr);
    // Retry 1x hanya untuk operasi idempoten (analisis/prediksi), bukan OCR/mutasi.
    if (idempotent && shouldRetry(err)) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      try {
        return await sendOnce(method, path, data, { requestId, timeoutMs, multipart });
      } catch (retryErr) {
        err = mapError(retryErr);
      }
    }
    throw err;
  }
}

function post(path, payload, options = {}) {
  return request('post', path, payload, options);
}

function get(path, options = {}) {
  return request('get', path, undefined, options);
}

function postMultipart(path, { buffer, mimetype, filename = 'nota.png' }, options = {}) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), filename);
  return request('post', path, form, { ...options, multipart: true, idempotent: false });
}

// OCR non-idempoten terhadap kuota Gemini: satu percobaan, tanpa retry (API_CONTRACT §8.2).
function scanReceipt(fileBuffer, filename = 'nota.png', mimeType = 'image/png', requestId = null) {
  return postMultipart(
    '/ocr',
    { buffer: fileBuffer, mimetype: mimeType, filename },
    { timeoutMs: TIMEOUT_BY_OPERATION.ocr, requestId },
  );
}

// Analisis/prediksi idempoten: boleh retry 1x (backoff 250 ms) untuk 5xx/timeout.
function runForecast(payload, options = {}) {
  return post('/forecast', payload, {
    timeoutMs: TIMEOUT_BY_OPERATION.forecast,
    idempotent: true,
    ...options,
  });
}

function generateInsight(payload, options = {}) {
  return post('/insights', payload, {
    timeoutMs: TIMEOUT_BY_OPERATION.insights,
    idempotent: true,
    ...options,
  });
}

function chat(payload, options = {}) {
  return post('/chat', payload, {
    timeoutMs: TIMEOUT_BY_OPERATION.chat,
    idempotent: true,
    ...options,
  });
}

// Wrangle non-idempoten relatif mahal (CPU-bound): tanpa retry (API_CONTRACT §8.2).
function wrangle(payload, options = {}) {
  return post('/wrangle', payload, {
    timeoutMs: TIMEOUT_BY_OPERATION.wrangle,
    idempotent: false,
    ...options,
  });
}

function getInternalHealth(options = {}) {
  return get('/health', { timeoutMs: 3000, idempotent: true, ...options });
}

module.exports = {
  isEnabled,
  post,
  get,
  postMultipart,
  scanReceipt,
  runForecast,
  generateInsight,
  chat,
  wrangle,
  getInternalHealth,
  runWithRequestContext,
  currentRequestId,
  mapError,
};
