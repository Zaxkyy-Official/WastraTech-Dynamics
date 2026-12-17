/**
 * Contract test 4 sisi (T-F7-01, API_CONTRACT §7 G1-G7).
 * - Snapshot 10 endpoint publik kunci + 5 endpoint internal FastAPI.
 * - Verifikasi sinkronisasi Joi <-> OpenAPI publik <-> Pydantic <-> TypeScript.
 * Mandiri (tidak butuh DB/Redis): server Express dijalankan in-process; respons yang
 * butuh data diuji pada lapisan kontrak (401/400/415/422) yang deterministik.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const XLSX = require('xlsx');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { closePools } = require('../src/config/db');
const { closeRedis } = require('../src/config/redis');

const OFFICIAL_CODES = [
  'OK', 'VALIDATION_ERROR', 'UNAUTHORIZED', 'ACCOUNT_INACTIVE', 'FORBIDDEN',
  'NOT_FOUND', 'CONFLICT', 'FILE_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'RATE_LIMITED',
  'AI_TIMEOUT', 'AI_QUOTA_EXCEEDED', 'AI_UNAVAILABLE', 'OCR_LOW_CONFIDENCE',
  'STORAGE_ERROR', 'INTERNAL_ERROR',
];

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(resolve);
  });
  await closeRedis().catch(() => {});
  await closePools();
});

const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function api(pathUrl, { method = 'GET', body, formData } = {}) {
  const headers = {};
  let payload = body;
  if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, { method, headers, body: formData || payload });
  const json = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, json };
}

function assertEnvelope(json, label) {
  assert.ok(json && typeof json === 'object', `${label}: body harus objek JSON`);
  assert.ok(['success', 'error'].includes(json.status), `${label}: status envelope tidak valid`);
  assert.equal(typeof json.code, 'string', `${label}: code wajib string`);
  assert.ok(OFFICIAL_CODES.includes(json.code), `${label}: code "${json.code}" di luar 15 ApiCode resmi`);
  assert.equal(typeof json.message, 'string', `${label}: message wajib string`);
  assert.ok(json.meta && typeof json.meta.request_id === 'string' && json.meta.request_id, `${label}: meta.request_id hilang`);
  assert.equal(typeof json.meta.timestamp, 'string', `${label}: meta.timestamp hilang`);
  if (json.status === 'success') {
    assert.equal(json.code, 'OK', `${label}: sukses wajib code OK`);
    assert.ok('data' in json, `${label}: sukses wajib punya data`);
  } else {
    assert.notEqual(json.code, 'OK', `${label}: error tidak boleh code OK`);
    if ([400, 422].includes(json.status)) {
      assert.ok(Array.isArray(json.errors), `${label}: 400/422 wajib errors[]`);
      for (const item of json.errors) {
        assert.equal(typeof item.field, 'string');
        assert.equal(typeof item.message, 'string');
      }
    }
  }
}

test('G1-G4 Snapshot 10 endpoint publik: envelope, ApiCode, errors[field]', async () => {
  // 1. POST /auth/login (+ error 401)
  const login = await api('/auth/login', {
    method: 'POST',
    body: { email: 'tidak.ada@azryabatik.local', password: 'SalahSekali123!' },
  });
  assert.equal(login.status, 401);
  assertEnvelope(login.json, 'auth/login');

  // 2. GET /auth/me (anonim -> 401)
  const me = await api('/auth/me');
  assert.equal(me.status, 401);
  assertEnvelope(me.json, 'auth/me');

  // 3 & 9 & 10. Endpoint ber-auth: anonim wajib 401 berenvelope.
  for (const [method, endpoint] of [
    ['GET', '/products'],
    ['GET', '/materials'],
    ['GET', '/transactions'],
    ['GET', '/dashboard/summary'],
    ['GET', '/audit-logs'],
  ]) {
    const res = await api(endpoint, { method });
    assert.equal(res.status, 401, `${method} ${endpoint} anonim harus 401`);
    assertEnvelope(res.json, `${method} ${endpoint}`);
    assert.equal(res.json.code, 'UNAUTHORIZED');
  }

  // 4. POST /products/upload-image: tanpa berkas -> 400 berenvelope.
  const upload = await api('/products/upload-image', { method: 'POST', formData: new FormData() });
  assert.ok([400, 401].includes(upload.status));
  assertEnvelope(upload.json, 'products/upload-image');

  // 5. POST /materials/:id/prices: id tidak valid -> 400/401 berenvelope.
  const price = await api('/materials/bukan-uuid/prices', {
    method: 'POST',
    body: { harga_per_satuan: 1000, qty_beli: 1 },
  });
  assert.ok([400, 401].includes(price.status));
  assertEnvelope(price.json, 'materials/:id/prices');

  // 6. POST /hpp/calculate & /hpp/recipes: payload salah -> 400 (validate) atau 401.
  for (const endpoint of ['/hpp/calculate', '/hpp/recipes']) {
    const res = await api(endpoint, { method: 'POST', body: { m_target: 'x' } });
    assert.ok([400, 401].includes(res.status), `${endpoint} status ${res.status}`);
    assertEnvelope(res.json, endpoint);
  }

  // 7. POST /transactions: payload kosong -> 400/401 berenvelope.
  const trx = await api('/transactions', { method: 'POST', body: {} });
  assert.ok([400, 401].includes(trx.status));
  assertEnvelope(trx.json, 'transactions');

  // 8. POST /expenses/scan: tanpa berkas -> 400/401; POST /expenses kosong -> 400/401.
  const scan = await api('/expenses/scan', { method: 'POST', formData: new FormData() });
  assert.ok([400, 401].includes(scan.status));
  assertEnvelope(scan.json, 'expenses/scan');
  const expense = await api('/expenses', { method: 'POST', body: {} });
  assert.ok([400, 401].includes(expense.status));
  assertEnvelope(expense.json, 'expenses');

  // 9. POST /dashboard/upload-data: XLSX tanpa kolom valid -> 400/401 berenvelope.
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['foo'], ['bar']]), 'Sheet1');
  const xlsxBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const importForm = new FormData();
  importForm.append(
    'file',
    new Blob([xlsxBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'kontrak.xlsx',
  );
  const importRes = await api('/dashboard/upload-data', { method: 'POST', formData: importForm });
  assert.ok([400, 401].includes(importRes.status));
  assertEnvelope(importRes.json, 'dashboard/upload-data');

  // 10. GET /health: health publik sengaja minimal (L-01), tanpa metadata internal.
  const health = await api('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.json, { status: 'ok' });
});

function internalOpenApi() {
  const script = 'import json; from app.main import app; print(json.dumps(app.openapi()))';
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const raw = execFileSync(python, ['-c', script], {
    cwd: path.resolve(__dirname, '../../ai-service'),
    encoding: 'utf8',
  });
  return JSON.parse(raw);
}

test('G5-G6 Snapshot 5 endpoint internal FastAPI + health: skema request/response & error', () => {
  const spec = internalOpenApi();
  const schemas = spec.components.schemas;

  const contracts = [
    ['/internal/v1/ocr', 'post', 'OcrResponse', ['toko', 'tanggal', 'kategori', 'total', 'items', 'confidence', 'perlu_verifikasi', 'model_config_used', 'is_fallback']],
    ['/internal/v1/forecast', 'post', 'InternalForecastResponse', ['forecasts']],
    ['/internal/v1/insights', 'post', 'InsightResponse', ['isi_json', 'is_fallback', 'status']],
    ['/internal/v1/chat', 'post', 'InternalChatResponse', ['jawaban', 'intent', 'sumber_rag', 'ditolak_luar_konteks']],
    ['/internal/v1/wrangle', 'post', 'WrangleResponse', ['normalized_rows', 'skipped', 'stats']],
    ['/internal/v1/health', 'get', 'HealthResponse', ['status', 'gemini_configured', 'version']],
  ];

  for (const [endpoint, method, schemaName, fields] of contracts) {
    const operation = spec.paths[endpoint]?.[method];
    assert.ok(operation, `Endpoint ${method.toUpperCase()} ${endpoint} hilang dari OpenAPI internal`);

    // Respons 200 merujuk ke skema Pydantic yang diharapkan.
    const okSchema =
      operation.responses?.['200']?.content?.['application/json']?.schema?.$ref || '';
    assert.ok(
      okSchema.endsWith(`/${schemaName}`),
      `${endpoint} response harus ${schemaName}, dapat ${okSchema}`,
    );

    // Field wajib ada di skema Pydantic.
    for (const field of fields) {
      assert.ok(schemas[schemaName]?.properties?.[field], `${schemaName} kehilangan field ${field}`);
    }
  }

  // Pemetaan error internal: 504/429/503 di upstream.py, 401 dari middleware token internal, 422 native.
  assert.ok(spec.paths['/internal/v1/ocr'].post.responses['422'], 'OCR harus mendokumentasikan 422');
  const upstream = require('fs').readFileSync(
    path.resolve(__dirname, '../../ai-service/app/api/v1/upstream.py'),
    'utf8',
  );
  for (const status of ['504', '429', '503']) {
    assert.match(upstream, new RegExp(status), `upstream.py harus memetakan ${status}`);
  }
  const securitySource = require('fs').readFileSync(
    path.resolve(__dirname, '../../ai-service/app/core/security.py'),
    'utf8',
  );
  assert.match(securitySource, /401/, 'security.py harus menolak token invalid dengan 401');

  // Request body wajib memakai skema Pydantic yang benar.
  assert.ok(
    JSON.stringify(spec.paths['/internal/v1/chat'].post.requestBody).includes('InternalChatRequest'),
    'chat request harus InternalChatRequest',
  );
  assert.ok(
    JSON.stringify(spec.paths['/internal/v1/wrangle'].post.requestBody).includes('WrangleRequest'),
    'wrangle request harus WrangleRequest',
  );
});

test('G7 Sinkronisasi 4 sisi: Joi <-> OpenAPI publik <-> Pydantic <-> TypeScript', () => {
  const output = execFileSync(
    process.execPath,
    [path.resolve(__dirname, '../scripts/contract-check.js')],
    { encoding: 'utf8' },
  );
  assert.match(output, /4 sisi sinkron/);
});

test('G7 OpenAPI publik tersimpan sinkron dengan validator Joi (openapi:check)', () => {
  const output = execFileSync(
    process.execPath,
    [path.resolve(__dirname, '../scripts/generate-openapi.js'), '--check'],
    { encoding: 'utf8' },
  );
  assert.match(output, /sinkron/i);
});


