#!/usr/bin/env node
/**
 * Pembanding kontrak 4 sisi (API_CONTRACT §7 G7):
 *   Joi (backend/src/validators) <-> OpenAPI publik <-> Pydantic (/internal/openapi.json)
 *   <-> TypeScript (frontend/src/types/api.ts).
 * Keluar dengan kode non-zero bila ada selisih nama field, daftar 15 ApiCode (+ OK),
 * atau enum domain (Role, PaymentStatus, StockStatus, 4 kategori produk, 3 target forecast).
 * Tidak menyentuh database; aman dijalankan di CI.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const Joi = require('joi');

const ROOT = path.resolve(__dirname, '..', '..');
const VALIDATORS_DIR = path.join(ROOT, 'backend', 'src', 'validators');
const OPENAPI_PUBLIC = path.join(ROOT, 'backend', 'openapi.generated.json');
const TS_TYPES = path.join(ROOT, 'frontend', 'src', 'types', 'api.ts');
const AI_SERVICE = path.join(ROOT, 'ai-service');

const API_CODES = [
  'OK', 'VALIDATION_ERROR', 'UNAUTHORIZED', 'ACCOUNT_INACTIVE', 'FORBIDDEN',
  'NOT_FOUND', 'CONFLICT', 'FILE_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'RATE_LIMITED',
  'AI_TIMEOUT', 'AI_QUOTA_EXCEEDED', 'AI_UNAVAILABLE', 'OCR_LOW_CONFIDENCE',
  'STORAGE_ERROR', 'INTERNAL_ERROR',
];
const ERROR_API_CODES = API_CODES.filter((code) => code !== 'OK');

const DOMAIN_ENUMS = {
  Role: ['owner', 'cashier'],
  PaymentStatus: ['lunas', 'dp', 'belum_bayar'],
  StockStatus: ['Aman', 'Stok Menipis', 'Habis'],
  KategoriProduk: ['Kain Batik Tulis', 'Seragam Instansi / ASN', 'Selendang', 'Tas Etnik'],
  ForecastTarget: ['kain_mori_meter', 'lilin_malam_kg', 'penjualan_mingguan'],
};

const failures = [];
function check(condition, label) {
  if (!condition) failures.push(label);
}
function sorted(list) {
  return [...new Set(list)].sort();
}

// --- 1) Joi ----------------------------------------------------------------
function loadJoiSchemas() {
  const loaded = {};
  for (const file of fs.readdirSync(VALIDATORS_DIR).filter((name) => name.endsWith('.js')).sort()) {
    const exported = require(path.join(VALIDATORS_DIR, file));
    for (const [name, schema] of Object.entries(exported)) {
      if (Joi.isSchema(schema)) loaded[name] = schema;
    }
  }
  return loaded;
}
function hasField(schema, field) {
  const described = schema && schema.describe();
  return Boolean(described && described.keys && described.keys[field]);
}

// --- 2) OpenAPI publik ------------------------------------------------------
const publicSpec = JSON.parse(fs.readFileSync(OPENAPI_PUBLIC, 'utf8'));
const publicSchemas = publicSpec.components.schemas;

function publicErrorCodes() {
  const node = publicSchemas.ApiError?.properties?.code;
  return sorted(node && node.enum ? node.enum : []);
}
function publicEnum(schemaName, property) {
  const node = publicSchemas[schemaName]?.properties?.[property];
  return node && node.enum ? node.enum : null;
}

// --- 3) Pydantic (OpenAPI internal FastAPI) ---------------------------------
function internalSpec() {
  const script = 'import json; from app.main import app; print(json.dumps(app.openapi()))';
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const raw = execFileSync(python, ['-c', script], { cwd: AI_SERVICE, encoding: 'utf8' });
  return JSON.parse(raw);
}

const pydantic = internalSpec();
const pydanticSchemas = pydantic.components?.schemas || {};

// --- 4) TypeScript ----------------------------------------------------------
const tsSource = fs.readFileSync(TS_TYPES, 'utf8');
function tsUnion(alias) {
  const match = tsSource.match(new RegExp(`export type ${alias}\\s*=\\s*([^;]+);`));
  if (!match) return null;
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}
function tsApiCode() {
  const match = tsSource.match(/export type ApiCode\s*=\s*([\s\S]*?);/);
  if (!match) return null;
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

function main() {
  const joi = loadJoiSchemas();

  // A. ApiCode: daftar resmi <-> OpenAPI <-> TypeScript.
  check(API_CODES.length === 16, 'ApiCode resmi harus berisi 15 kode + OK');
  check(
    JSON.stringify(publicErrorCodes()) === JSON.stringify(sorted(ERROR_API_CODES)),
    'OpenAPI ApiError.code tidak sama dengan 15 ApiCode resmi'
  );
  check(
    JSON.stringify(sorted(tsApiCode() || [])) === JSON.stringify(sorted(API_CODES)),
    'TS ApiCode tidak sama dengan daftar resmi'
  );
  // FastAPI memakai 422 native; 401 (token) & 429/503/504 (upstream) dipetakan di layanan AI.
  check(
    ['503', '429', '504'].every((status) =>
      fs.readFileSync(path.join(AI_SERVICE, 'app', 'api', 'v1', 'upstream.py'), 'utf8').includes(status)
    ),
    'Kontrak pemetaan error internal 429/503/504 hilang dari upstream.py'
  );
  check(
    fs.readFileSync(path.join(AI_SERVICE, 'app', 'core', 'security.py'), 'utf8').includes('401'),
    'Kontrak 401 token internal hilang dari security.py'
  );

  // B. Enum domain di tiap sisi.
  check(JSON.stringify(sorted(tsUnion('Role') || [])) === JSON.stringify(sorted(DOMAIN_ENUMS.Role)), 'TS Role drift');
  check(
    JSON.stringify(sorted(tsUnion('PaymentStatus') || [])) === JSON.stringify(sorted(DOMAIN_ENUMS.PaymentStatus)),
    'TS PaymentStatus drift'
  );
  check(
    JSON.stringify(sorted(tsUnion('StockStatus') || [])) === JSON.stringify(sorted(DOMAIN_ENUMS.StockStatus)),
    'TS StockStatus drift'
  );
  const publicKategori =
    publicEnum('createProductSchema', 'kategori') || publicEnum('updateProductSchema', 'kategori') || [];
  check(
    JSON.stringify(sorted(publicKategori)) === JSON.stringify(sorted(DOMAIN_ENUMS.KategoriProduk)),
    'OpenAPI kategori produk drift'
  );
  const pydanticTarget = JSON.stringify(pydanticSchemas.ForecastHistorySeries || {});
  check(
    DOMAIN_ENUMS.ForecastTarget.every((target) => pydanticTarget.includes(target)),
    'Pydantic target forecast drift'
  );

  // C. Nama field request kunci: Joi <-> OpenAPI <-> Pydantic.
  for (const field of ['email', 'password']) {
    check(hasField(joi.loginSchema, field), `Joi loginSchema kehilangan field ${field}`);
  }
  for (const field of ['tanggal', 'items']) {
    check(hasField(joi.createTransactionSchema, field), `Joi createTransactionSchema kehilangan ${field}`);
  }
  check(hasField(joi.chatSchema, 'pertanyaan'), 'Joi chatSchema kehilangan pertanyaan');
  check(Boolean(pydanticSchemas.InternalChatRequest?.properties?.pertanyaan), 'Pydantic InternalChatRequest kehilangan pertanyaan');
  check(Boolean(pydanticSchemas.InternalChatResponse?.properties?.jawaban), 'Pydantic InternalChatResponse kehilangan jawaban');
  check(Boolean(pydanticSchemas.WrangleRequest?.properties?.rows), 'Pydantic WrangleRequest kehilangan rows');
  check(Boolean(pydanticSchemas.HealthResponse?.properties?.status), 'Pydantic HealthResponse kehilangan status');

  // D. Kelengkapan path internal FastAPI.
  const internalPaths = Object.keys(pydantic.paths || {});
  for (const expected of [
    '/internal/v1/health', '/internal/v1/ocr', '/internal/v1/forecast',
    '/internal/v1/insights', '/internal/v1/chat', '/internal/v1/wrangle',
  ]) {
    check(internalPaths.includes(expected), `OpenAPI internal kehilangan path ${expected}`);
  }

  if (failures.length > 0) {
    console.error(`[contract] GAGAL: ${failures.length} selisih ditemukan.`);
    for (const item of failures) console.error(` - ${item}`);
    process.exit(1);
  }
  console.log('[contract] 4 sisi sinkron: Joi, OpenAPI publik, Pydantic, TypeScript.');
}

main();

