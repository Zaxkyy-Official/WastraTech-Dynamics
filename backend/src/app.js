const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/env');
const swaggerSpec = require('./config/swagger');
const { sendSuccess, redactSensitive } = require('./utils/response');
const { runWithRequestContext } = require('./clients/computeClient');
const { authenticate, requireRole } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { csrfProtection } = require('./middleware/csrf');

const authRoutes = require('./routes/auth.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const productRoutes = require('./routes/product.routes');
const { materialRouter, materialPriceRouter } = require('./routes/material.routes');
const hppRoutes = require('./routes/hpp.routes');
const transactionRoutes = require('./routes/transaction.routes');
const expenseRoutes = require('./routes/expense.routes');
const { forecastRouter, aiRouter } = require('./routes/ai.routes');
const auditController = require('./controllers/audit.controller');
const dictionaryController = require('./controllers/dictionary.controller');
const userRoutes = require('./routes/user.routes');

const app = express();
app.set('trust proxy', 1);

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const STATUS_CODES = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'FILE_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'STORAGE_ERROR',
};

// request_id untuk tracing + log JSON terstruktur (K14/M-05).
app.use((req, res, next) => {
  const incoming = String(req.headers['x-request-id'] || '').trim();
  const requestId = REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const code = res.locals.apiCode
      || (res.statusCode < 400 ? 'OK' : STATUS_CODES[res.statusCode] || 'INTERNAL_ERROR');
    const record = {
      request_id: requestId,
      code,
      route: `${req.method} ${req.path}`,
      actor_id: req.user?.id || null,
      duration_ms: Math.round(durationMs * 1000) / 1000,
    };
    if (res.statusCode >= 400) {
      record.headers = redactSensitive(req.headers);
    }
    console.log(JSON.stringify(record));
  });
  // Teruskan request_id aktif ke panggilan compute (X-Request-ID), tanpa mengubah signature service.
  return runWithRequestContext(requestId, next);
});

const uploadsRoot = path.resolve(__dirname, '../uploads');
fs.mkdirSync(path.join(uploadsRoot, 'products'), { recursive: true });

// Izinkan frontend di origin terpisah memuat berkas gambar unggahan produk
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin(origin, cb) {
      // Tanpa Origin (same-origin/curl) selalu boleh.
      if (!origin) return cb(null, true);
      const configured = env.corsOrigin;
      // L-03: produksi hanya exact allowlist; larang wildcard & localhost.
      if (env.nodeEnv === 'production') {
        if (configured.includes('*')) return cb(null, false);
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return cb(null, false);
        return cb(null, configured.includes(origin));
      }
      const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin || '');
      if (isLocalOrigin || configured.includes(origin) || configured.includes('*')) {
        return cb(null, true);
      }
      // Origin asing cukup ditolak CORS (tanpa header); CSRF middleware mengembalikan 403 untuk mutasi.
      return cb(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
// API privat tidak boleh di-cache proxy/CDN (M-06) dan harus Vary: Cookie.
app.use('/api/v1', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Vary', 'Cookie');
  next();
});
app.use('/api/v1', csrfProtection);
app.use('/uploads', express.static(uploadsRoot));
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// L-01: health publik minimal, tanpa engine DB/versi library/URL internal.
app.get('/api/v1/health', (_req, res) => res.status(200).json({ status: 'ok' }));

app.get('/api/v1/health/ai', async (_req, res) => {
  const candidates = [env.aiServiceUrl];
  if (env.aiServiceUrl.includes('127.0.0.1')) {
    candidates.push(env.aiServiceUrl.replace('127.0.0.1', 'localhost'));
  } else if (env.aiServiceUrl.includes('localhost')) {
    candidates.push(env.aiServiceUrl.replace('localhost', '127.0.0.1'));
  }

  let reachable = false;
  let activeUrl = env.aiServiceUrl;
  let geminiConfigured = false;

  for (const base of [...new Set(candidates)]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const resp = await fetch(`${base}/health`, { method: 'GET', signal: controller.signal });
      if (resp.ok) {
        const json = await resp.json().catch(() => ({}));
        reachable = true;
        activeUrl = base;
        geminiConfigured = Boolean(json?.gemini_configured);
        break;
      }
    } catch (_) {
      // Coba kandidat loopback berikutnya bila host pertama belum aktif
    } finally {
      clearTimeout(timer);
    }
  }

  return sendSuccess(
    res,
    {
      reachable,
      url: activeUrl,
      ocr_endpoint: '/internal/v1/ocr',
      gemini_configured: geminiConfigured,
      checked_at: new Date().toISOString(),
    },
    reachable
      ? 'Layanan AI OCR FastAPI aktif dan siap memproses nota.'
      : 'Layanan AI OCR FastAPI belum aktif. Mode draf fallback dan Input Manual tetap tersedia.',
  );
});

app.get('/api/v1/health/streamlit', authenticate, requireRole('owner'), async (_req, res) => {
  const probeUrls = [`${env.streamlitUrl}/_stcore/health`, env.streamlitUrl];
  let reachable = false;
  for (const targetUrl of probeUrls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const resp = await fetch(targetUrl, { method: 'GET', signal: controller.signal });
      if (resp.ok || resp.status < 500) {
        reachable = true;
        break;
      }
    } catch (_) {
      // Coba endpoint fallback berikutnya jika Streamlit belum aktif
    } finally {
      clearTimeout(timer);
    }
  }
  return sendSuccess(
    res,
    {
      reachable,
      url: env.streamlitUrl,
      checked_at: new Date().toISOString(),
    },
    reachable
      ? 'Layanan analitik lanjutan Streamlit aktif.'
      : 'Layanan analitik lanjutan Streamlit belum berjalan. Gunakan ringkasan analitik in-app.',
  );
});

// L-05: Swagger UI publik hanya di dev. Di produksi butuh flag + auth owner.
if (env.nodeEnv === 'production') {
  if (env.enableSwaggerDocs) {
    app.use('/api/v1/docs', authenticate, requireRole('owner'), swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  }
} else {
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/materials', materialRouter);
// Alias deprecated dihapus (T-F8A-03, ARC-03): hanya endpoint kanonik yang dilayani.
app.use('/api/v1/prices', materialPriceRouter);
app.use('/api/v1/hpp', hppRoutes);
app.use('/api/v1/transactions', transactionRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/forecasts', forecastRouter);
app.use('/api/v1/ai', aiRouter);
app.use('/api/v1/users', userRoutes);
app.get('/api/v1/audit-logs', authenticate, requireRole('owner'), auditController.list);
app.get('/api/v1/dictionary', authenticate, dictionaryController.getDictionary);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
