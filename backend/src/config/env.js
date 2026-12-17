const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
const Joi = require('joi');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Daftar origin CORS: hanya http(s) tanpa wildcard, path, query, atau fragment (SECURITY L-03).
const originsSchema = Joi.string().custom((value, helpers) => {
  const items = String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const isValid = (item) => {
    try {
      const url = new URL(item);
      return ['http:', 'https:'].includes(url.protocol) && url.pathname === '/' && !url.search && !url.hash;
    } catch (_) {
      return false;
    }
  };
  if (!items.length || !items.every(isValid)) {
    return helpers.error('any.invalid');
  }
  return items.join(',');
}, 'origin list');

const isProd = (schema) =>
  Joi.when('NODE_ENV', {
    is: 'production',
    then: schema.required(),
    otherwise: Joi.string().trim().allow('').optional(),
  });

// Nilai S3 hanya bermakna bila STORAGE_DRIVER=s3; selain itu diabaikan.
const s3Field = (schema) =>
  Joi.when('STORAGE_DRIVER', {
    is: 's3',
    then: schema.required(),
    otherwise: Joi.any().allow('', null).optional(),
  });

const s3Optional = (schema) =>
  Joi.when('STORAGE_DRIVER', {
    is: 's3',
    then: schema.allow('').optional(),
    otherwise: Joi.any().allow('', null).optional(),
  });

const schema = Joi.object({
  PORT: Joi.number().integer().min(1).max(65535).default(4000),
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),

  DATABASE_URL: Joi.string()
    .trim()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),
  PG_SSL: Joi.boolean().default(false),
  PG_POOL_MAX: Joi.number().integer().min(1).max(100).default(10),

  JWT_SECRET: isProd(Joi.string().trim().min(32)),
  JWT_EXPIRES_IN: Joi.string()
    .pattern(/^\d+(ms|s|m|h|d)$/)
    .default('12h'),

  CORS_ORIGIN: originsSchema.default('http://localhost:5173,http://127.0.0.1:5173'),

  COMPUTE_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('http://127.0.0.1:8000'),
  AI_SERVICE_URL: Joi.string().uri({ scheme: ['http', 'https'] }).optional(),
  COMPUTE_ENABLED: Joi.boolean().default(true),
  ENABLE_SWAGGER_DOCS: Joi.boolean().default(false),
  INTERNAL_API_TOKEN: isProd(Joi.string().trim().min(16)),
  AI_REQUEST_TIMEOUT_MS: Joi.number().integer().min(1000).max(120000).default(15000),
  STREAMLIT_URL: Joi.string().uri({ scheme: ['http', 'https'] }).default('http://127.0.0.1:8501'),

  REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).allow('').optional(),

  STORAGE_DRIVER: Joi.string().valid('local', 's3').default('local'),
  S3_ENDPOINT: s3Field(Joi.string().uri({ scheme: ['http', 'https'] })),
  S3_REGION: s3Field(Joi.string().trim().min(3)),
  S3_BUCKET: s3Field(Joi.string().trim().min(3)),
  S3_ACCESS_KEY_ID: s3Field(Joi.string().trim().min(8)),
  S3_SECRET_ACCESS_KEY: s3Field(Joi.string().trim().min(8)),
  S3_FORCE_PATH_STYLE: Joi.boolean().default(true),
  S3_PUBLIC_BASE_URL: s3Optional(Joi.string().uri({ scheme: ['http', 'https'] })),

  LOGIN_RATE_LIMIT_WINDOW_MS: Joi.number().integer().min(1000).default(15 * 60 * 1000),
  LOGIN_RATE_LIMIT_MAX: Joi.number().integer().min(1).default(10),
  LOGIN_RATE_LIMIT_IP_MAX: Joi.number().integer().min(1).default(30),
});

// Env kosong diperlakukan sebagai tidak diisi agar default Joi berlaku.
const raw = Object.fromEntries(
  Object.entries(process.env).map(([key, val]) => [key, val === '' ? undefined : val]),
);
if (!raw.COMPUTE_SERVICE_URL && raw.AI_SERVICE_URL) {
  raw.COMPUTE_SERVICE_URL = raw.AI_SERVICE_URL;
}

const { error, value: config } = schema.validate(raw, { abortEarly: false, allowUnknown: true });

// Fail-fast: pesan hanya menyebut nama variabel, tidak pernah nilainya.
if (error) {
  const names = [...new Set(error.details.map((detail) => detail.path.join('.')))];
  throw new Error(
    `Konfigurasi environment tidak valid atau hilang: ${names.join(', ')}. Lihat backend/.env.example.`,
  );
}

// ENV-03: produksi menolak sandi seed default lemah.
if (config.NODE_ENV === 'production') {
  const weak = new Set(['123456', 'password', 'azrya2026', 'admin', '12345678', 'changeme']);
  const weakSeeds = ['SEED_OWNER_PASSWORD', 'SEED_CASHIER_PASSWORD'].filter((name) => {
    const value = String(process.env[name] || '').trim().toLowerCase();
    return value && weak.has(value);
  });
  if (weakSeeds.length > 0) {
    throw new Error(
      `Konfigurasi environment tidak valid: ${weakSeeds.join(', ')} memakai sandi seed default lemah.`,
    );
  }
}

const env = {
  port: config.PORT,
  nodeEnv: config.NODE_ENV,
  dbClient: 'postgres',
  postgres: {
    connectionString: config.DATABASE_URL,
    ssl: config.PG_SSL,
    poolMax: config.PG_POOL_MAX,
  },
  // Dev memakai secret acak per-start; produksi wajib JWT_SECRET >= 32 karakter (divalidasi di atas).
  jwtSecret: config.JWT_SECRET || crypto.randomBytes(48).toString('hex'),
  jwtExpiresIn: config.JWT_EXPIRES_IN,
  loginRateLimit: {
    windowMs: config.LOGIN_RATE_LIMIT_WINDOW_MS,
    maxAttempts: config.LOGIN_RATE_LIMIT_MAX,
    maxPerIp: config.LOGIN_RATE_LIMIT_IP_MAX,
  },
  aiServiceUrl: config.COMPUTE_SERVICE_URL.replace(/\/$/, ''),
  aiTimeoutMs: config.AI_REQUEST_TIMEOUT_MS,
  computeEnabled: config.COMPUTE_ENABLED,
  enableSwaggerDocs: config.ENABLE_SWAGGER_DOCS,
  internalApiToken: config.INTERNAL_API_TOKEN || '',
  redisUrl: config.REDIS_URL || null,
  streamlitUrl: config.STREAMLIT_URL.replace(/\/$/, ''),
  corsOrigin: config.CORS_ORIGIN.split(','),
  storage: {
    driver: config.STORAGE_DRIVER,
    s3: {
      endpoint: config.S3_ENDPOINT || null,
      region: config.S3_REGION || null,
      bucket: config.S3_BUCKET || null,
      accessKeyId: config.S3_ACCESS_KEY_ID || null,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY || null,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      publicBaseUrl: config.S3_PUBLIC_BASE_URL || null,
    },
  },
};

// Status validasi saja; tidak ada nilai secret yang dicetak.
console.log(
  `[env] Konfigurasi tervalidasi: NODE_ENV=${env.nodeEnv}, STORAGE_DRIVER=${env.storage.driver}, COMPUTE_ENABLED=${env.computeEnabled}`,
);

module.exports = env;
