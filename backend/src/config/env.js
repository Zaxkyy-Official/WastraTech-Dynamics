const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = String(process.env.JWT_SECRET || '').trim();

if (nodeEnv === 'production' && rawJwtSecret.length < 32) {
  throw new Error('JWT_SECRET wajib diisi minimal 32 karakter pada lingkungan produksi.');
}

// Gunakan secret acak sementara di dev/test bila .env belum menyetel JWT_SECRET agar tidak ada secret statis di repositori
const resolvedJwtSecret = rawJwtSecret || crypto.randomBytes(48).toString('hex');

const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  dbClient: (process.env.DB_CLIENT || 'mysql').toLowerCase(),
  mysql: {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'azrya_batik_db',
  },
  postgres: {
    connectionString: process.env.DATABASE_URL || '',
    ssl: String(process.env.PG_SSL || 'true').toLowerCase() === 'true',
  },
  jwtSecret: resolvedJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  loginRateLimit: {
    windowMs: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    maxAttempts: Number(process.env.LOGIN_RATE_LIMIT_MAX || 10),
    maxPerIp: Number(process.env.LOGIN_RATE_LIMIT_IP_MAX || 30),
  },
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, ''),
  aiTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 15000),
  streamlitUrl: (process.env.STREAMLIT_URL || 'http://127.0.0.1:8501').replace(/\/$/, ''),
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
};

if (!['mysql', 'postgres'].includes(env.dbClient)) {
  throw new Error(`DB_CLIENT tidak valid: "${env.dbClient}". Gunakan "mysql" atau "postgres".`);
}

module.exports = env;
