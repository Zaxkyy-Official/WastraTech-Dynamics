#!/usr/bin/env node
/**
 * Menghasilkan backend/openapi.generated.json dari seluruh validator Joi di src/validators.
 * Jalankan: node backend/scripts/generate-openapi.js [--check]
 */
const fs = require('fs');
const path = require('path');
const Joi = require('joi');
const joiToSwaggerModule = require('joi-to-swagger');

const toSwagger = joiToSwaggerModule.default?.default || joiToSwaggerModule.default || joiToSwaggerModule.swagger;
const BACKEND_DIR = path.resolve(__dirname, '..');
const VALIDATORS_DIR = path.join(BACKEND_DIR, 'src', 'validators');
const OUTPUT_FILE = path.join(BACKEND_DIR, 'openapi.generated.json');

const API_CODES = [
  'OK', 'VALIDATION_ERROR', 'UNAUTHORIZED', 'ACCOUNT_INACTIVE', 'FORBIDDEN',
  'NOT_FOUND', 'CONFLICT', 'FILE_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'RATE_LIMITED',
  'AI_TIMEOUT', 'AI_QUOTA_EXCEEDED', 'AI_UNAVAILABLE', 'OCR_LOW_CONFIDENCE',
  'STORAGE_ERROR', 'INTERNAL_ERROR',
];

const metaSchema = Joi.object({
  request_id: Joi.string().required(),
  timestamp: Joi.string().required(),
  pagination: Joi.object({
    page: Joi.number().integer().min(1).required(),
    limit: Joi.number().integer().min(1).required(),
    total: Joi.number().integer().min(0).required(),
    total_pages: Joi.number().integer().min(0).required(),
  }),
});

const commonSchemas = {
  FieldError: Joi.object({
    field: Joi.string().required(),
    message: Joi.string().required(),
  }),
  PageMeta: metaSchema,
  ApiError: Joi.object({
    status: Joi.string().valid('error').required(),
    code: Joi.string().valid(...API_CODES.filter((code) => code !== 'OK')).required(),
    message: Joi.string().required(),
    errors: Joi.array().items({
      field: Joi.string().required(),
      message: Joi.string().required(),
    }),
    meta: metaSchema.required(),
  }),
  ApiSuccess: Joi.object({
    status: Joi.string().valid('success').required(),
    code: Joi.string().valid('OK').required(),
    message: Joi.string().required(),
    data: Joi.any().allow(null),
    meta: metaSchema.required(),
  }),
};

function loadValidatorSchemas() {
  const loaded = {};
  for (const file of fs.readdirSync(VALIDATORS_DIR).filter((name) => name.endsWith('.js')).sort()) {
    const exported = require(path.join(VALIDATORS_DIR, file));
    for (const [name, schema] of Object.entries(exported)) {
      if (Joi.isSchema(schema)) loaded[name] = schema;
    }
  }
  return loaded;
}

const validatorSchemas = loadValidatorSchemas();

// Katalog rute: hanya metadata + referensi nama schema Joi; bukan definisi schema domain.
const routes = [
  ['get', '/health', 'Cek kesehatan backend dan database aktif.', { auth: false }],
  ['get', '/health/ai', 'Cek keterjangkauan layanan AI compute.', { auth: false }],
  ['get', '/health/streamlit', 'Cek keterjangkauan dashboard Streamlit.', { auth: false }],
  ['post', '/auth/login', 'Masuk dan memperoleh token JWT sesuai peran.', { schema: 'loginSchema', auth: false, status: 200 }],
  ['get', '/auth/me', 'Profil pengguna pada sesi aktif.'],
  ['post', '/auth/password', 'Ganti kata sandi sendiri: verifikasi sandi lama, cabut seluruh sesi lama.', { schema: 'changePasswordSchema', status: 200, codes: [429] }],
  ['get', '/dashboard/summary', 'Ringkasan KPI finansial, tren, dan insight bisnis.'],
  ['post', '/dashboard/upload-data', 'Impor transaksi historis dari berkas XLSX/CSV.', { form: 'file', status: 201 }],
  ['get', '/products', 'Daftar katalog produk beserta snapshot HPP.'],
  ['post', '/products', 'Tambah produk baru ke katalog.', { schema: 'createProductSchema', status: 201 }],
  ['post', '/products/upload-image', 'Unggah foto produk (JPG/PNG/WEBP maks 3 MB).', { form: 'image', status: 201, codes: [413, 415, 503] }],
  ['get', '/products/{id}', 'Detail satu produk katalog.'],
  ['put', '/products/{id}', 'Perbarui data produk katalog.', { schema: 'updateProductSchema' }],
  ['delete', '/products/{id}', 'Hapus produk katalog.'],
  ['get', '/materials', 'Daftar bahan baku, stok, dan WMA aktif.'],
  ['get', '/materials/alerts', 'Notifikasi stok menipis/habis dari view v_material_stock_alerts (owner-only).'],
  ['post', '/materials', 'Tambah master bahan baku.', { schema: 'createMaterialSchema', status: 201 }],
  ['get', '/materials/{id}', 'Detail bahan baku dan riwayat harga.'],
  ['put', '/materials/{id}', 'Perbarui data bahan baku.', { schema: 'updateMaterialSchema' }],
  ['delete', '/materials/{id}', 'Hapus master bahan baku.'],
  ['get', '/materials/{id}/prices', 'Riwayat harga satu bahan baku.'],
  ['post', '/materials/{id}/prices', 'Catat riwayat harga bahan dan hitung WMA.', { schema: 'addPriceSchema', status: 201 }],
  ['get', '/prices', 'Riwayat harga bahan (filter material_id).'],
  ['get', '/prices/{id}', 'Detail satu entri riwayat harga.'],
  ['put', '/prices/{id}', 'Perbarui entri riwayat harga bahan.', { schema: 'updatePriceSchema' }],
  ['delete', '/prices/{id}', 'Hapus entri riwayat harga bahan.'],
  ['get', '/hpp/recipes', 'Daftar resep HPP beserta komposisi bahan.'],
  ['post', '/hpp/recipes', 'Simpan resep HPP baru.', { schema: 'saveRecipeSchema', status: 201 }],
  ['get', '/hpp/recipes/{id}', 'Detail satu resep HPP.'],
  ['put', '/hpp/recipes/{id}', 'Perbarui resep HPP.', { schema: 'saveRecipeSchema' }],
  ['delete', '/hpp/recipes/{id}', 'Hapus resep HPP.'],
  ['post', '/hpp/calculate', 'Simulasi kalkulasi HPP tanpa menyimpan.', { schema: 'calculateHppSchema' }],
  ['get', '/transactions', 'Riwayat transaksi POS.'],
  ['post', '/transactions', 'Simpan transaksi POS.', { schema: 'createTransactionSchema', status: 201 }],
  ['get', '/transactions/{id}', 'Detail transaksi POS.'],
  ['put', '/transactions/{id}', 'Perbarui transaksi POS.', { schema: 'updateTransactionSchema' }],
  ['delete', '/transactions/{id}', 'Hapus transaksi POS dan kembalikan stok.'],
  ['put', '/transactions/{id}/status', 'Perbarui status pembayaran.', { schema: 'updateTransactionStatusSchema' }],
  ['patch', '/transactions/{id}/status', 'Perbarui status pembayaran (PATCH).', { schema: 'updateTransactionStatusSchema' }],
  ['get', '/transactions/{id}/returns', 'Riwayat dokumen retur satu transaksi (owner & kasir).'],
  ['post', '/transactions/{id}/returns', 'Catat retur penjualan parsial (owner-only); stok dipulihkan.', { schema: 'createReturnSchema', status: 201, codes: [409] }],
  ['get', '/transactions/{id}/payments', 'Riwayat pembayaran cicilan piutang (owner & kasir).'],
  ['post', '/transactions/{id}/payments', 'Catat pembayaran cicilan piutang (owner & kasir, idempoten).', { schema: 'createPaymentSchema', status: 201, codes: [409] }],
  ['get', '/expenses', 'Riwayat pengeluaran beserta filter.', { query: 'listExpensesQuerySchema' }],
  ['post', '/expenses', 'Simpan pengeluaran manual/hasil OCR.', { schema: 'createExpenseSchema', status: 201 }],
  ['get', '/expenses/{id}', 'Detail satu pengeluaran.'],
  ['put', '/expenses/{id}', 'Perbarui pengeluaran dan WMA bahan.', { schema: 'updateExpenseSchema' }],
  ['delete', '/expenses/{id}', 'Hapus pengeluaran dan sesuaikan stok/WMA.'],
  ['post', '/expenses/scan', 'Pindai foto nota via layanan AI.', { form: 'file', status: 201, codes: [413, 415, 503] }],
  ['get', '/forecasts', 'Riwayat forecast kebutuhan stok.'],
  ['post', '/forecasts/run', 'Jalankan model forecast stok.', { schema: 'runForecastSchema', status: 201, codes: [429, 503] }],
  ['get', '/ai/insights', 'Riwayat ringkasan AI Advisor.'],
  ['post', '/ai/insights/generate', 'Hasilkan ringkasan mingguan AI.', { schema: 'weeklyInsightSchema', status: 201, codes: [429, 503] }],
  ['post', '/ai/chat', 'Tanya jawab Asisten Keuangan RAG.', { schema: 'chatSchema', status: 201, codes: [429, 503] }],
  ['get', '/ai/chat/history', 'Riwayat percakapan Asisten Keuangan.'],
  ['get', '/dictionary', 'Kamus data tabel dan jumlah baris.'],
  ['get', '/users', 'Daftar akun pengguna (owner-only) dengan filter q/role/is_active.', { query: 'listUsersQuerySchema' }],
  ['post', '/users', 'Tambah akun pengguna baru (owner-only), wajib ganti sandi saat login pertama.', { schema: 'createUserSchema', status: 201, codes: [409] }],
  ['put', '/users/{id}', 'Ubah nama/role pengguna; perubahan role mencabut sesi aktif.', { schema: 'updateUserSchema' }],
  ['patch', '/users/{id}/status', 'Aktifkan/nonaktifkan akun; nonaktif mencabut sesi aktif.', { schema: 'updateUserStatusSchema' }],
  ['post', '/users/{id}/reset-password', 'Reset kata sandi akun oleh Pemilik; sesi lama dicabut.', { schema: 'resetPasswordSchema' }],
  ['delete', '/users/{id}', 'Hapus akun pengguna permanen (owner-only, anti self-delete & jaga pemilik aktif terakhir).'],
];

const ERROR_CODES = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'FILE_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'AI_UNAVAILABLE / STORAGE_ERROR',
};

function errorResponse(status) {
  return {
    description: `${status} ${ERROR_CODES[status]}`,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
  };
}

function successResponse(status, description) {
  return {
    description,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiSuccess' } } },
  };
}

function queryParameters(schemaName) {
  const converted = toSwagger(validatorSchemas[schemaName]).swagger;
  const required = new Set(converted.required || []);
  return Object.entries(converted.properties || {}).map(([name, property]) => ({
    name,
    in: 'query',
    required: required.has(name),
    schema: property,
  }));
}

function tagFor(routePath) {
  return routePath.split('/').filter(Boolean)[0] || 'root';
}

function buildOperation([method, routePath, summary, options = {}]) {
  const responses = {};
  const successStatus = options.status || (method === 'post' ? 201 : 200);
  responses[successStatus] = successResponse(successStatus, summary);
  for (const status of [400, 401, 403, 404, 409, 500, ...(options.codes || [])]) {
    responses[status] = errorResponse(status);
  }

  const operation = {
    tags: [tagFor(routePath)],
    summary,
    operationId: `${method}_${routePath.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`,
    parameters: [...routePath.matchAll(/\{([^}]+)\}/g)].map((match) => ({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    })),
    responses,
  };

  if (options.query) operation.parameters.push(...queryParameters(options.query));
  if (options.schema) {
    operation.requestBody = {
      required: true,
      content: { 'application/json': { schema: { $ref: `#/components/schemas/${options.schema}` } } },
    };
  }
  if (options.form) {
    operation.requestBody = {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            required: [options.form],
            properties: { [options.form]: { type: 'string', format: 'binary' } },
          },
        },
      },
    };
  }
  if (options.auth !== false) operation.security = [{ bearerAuth: [] }];
  return operation;
}

const paths = {};
for (const route of [...routes].sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1].localeCompare(b[1])))) {
  paths[route[1]] = paths[route[1]] || {};
  paths[route[1]][route[0]] = buildOperation(route);
}

const schemas = {};
const allSchemas = { ...validatorSchemas, ...commonSchemas };
for (const name of Object.keys(allSchemas).sort()) {
  schemas[name] = toSwagger(allSchemas[name]).swagger;
}

const tags = [...new Set(routes.map((route) => tagFor(route[1])))].sort();
const spec = {
  openapi: '3.0.3',
  info: {
    title: 'Azrya Batik ERP REST API',
    version: '1.0.0',
    description:
      'REST API /api/v1/ Azrya Batik (WastraTech Dynamics). Dibangkitkan dari validator Joi.',
  },
  servers: [{ url: '/api/v1', description: 'API v1 Base Path' }],
  tags: tags.map((name) => ({ name })),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas,
  },
  security: [{ bearerAuth: [] }],
  paths,
};

const serialized = `${JSON.stringify(spec, null, 2)}\n`;
if (process.argv.includes('--check')) {
  const current = fs.existsSync(OUTPUT_FILE) ? fs.readFileSync(OUTPUT_FILE, 'utf8') : '';
  if (current !== serialized) {
    console.error('OpenAPI tidak sinkron dengan validator Joi. Jalankan: npm run openapi:generate');
    process.exit(1);
  }
  console.log('OpenAPI sinkron dengan validator Joi.');
} else {
  fs.writeFileSync(OUTPUT_FILE, serialized);
  console.log(`OpenAPI ditulis ke ${path.relative(process.cwd(), OUTPUT_FILE)} (${Object.keys(schemas).length} schema, ${Object.keys(paths).length} path).`);
}
