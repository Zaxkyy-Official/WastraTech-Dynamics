const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/env');
const { checkHealth } = require('./config/db');
const swaggerSpec = require('./config/swagger');
const { sendSuccess } = require('./utils/response');
const { authenticate, requireRole } = require('./middleware/auth');
const validate = require('./middleware/validate');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { runForecastSchema, weeklyInsightSchema, chatSchema } = require('./validators/ai.validator');

const authRoutes = require('./routes/auth.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const productRoutes = require('./routes/product.routes');
const { materialRouter, materialPriceRouter } = require('./routes/material.routes');
const hppRoutes = require('./routes/hpp.routes');
const transactionRoutes = require('./routes/transaction.routes');
const expenseRoutes = require('./routes/expense.routes');
const { forecastRouter, aiRouter } = require('./routes/ai.routes');
const aiController = require('./controllers/ai.controller');
const dictionaryController = require('./controllers/dictionary.controller');

const app = express();
app.set('trust proxy', 1);
const uploadsRoot = path.resolve(__dirname, '../uploads');
fs.mkdirSync(path.join(uploadsRoot, 'products'), { recursive: true });

// Izinkan frontend di origin terpisah memuat berkas gambar unggahan produk
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin(origin, cb) {
      const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin || '');
      if (!origin || isLocalOrigin || env.corsOrigin.includes(origin) || env.corsOrigin.includes('*')) {
        return cb(null, true);
      }
      return cb(new Error('Origin tidak diizinkan oleh kebijakan CORS Azrya Batik.'), false);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(uploadsRoot));
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

app.get('/api/v1/health', async (_req, res, next) => {
  try {
    const dbStatus = await checkHealth();
    return sendSuccess(
      res,
      {
        service: 'azrya-batik-backend',
        ...dbStatus,
        timestamp: new Date().toISOString(),
      },
      'Layanan backend dan database aktif.',
    );
  } catch (err) {
    return next(err);
  }
});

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
      ocr_endpoint: '/ocr/receipt',
      gemini_configured: geminiConfigured,
      checked_at: new Date().toISOString(),
    },
    reachable
      ? 'Layanan AI OCR FastAPI aktif dan siap memproses nota.'
      : 'Layanan AI OCR FastAPI belum aktif. Mode draf fallback dan Input Manual tetap tersedia.',
  );
});

app.get('/api/v1/health/streamlit', async (_req, res) => {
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

app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/materials', materialRouter);
app.use('/api/v1/material-prices', materialPriceRouter);
app.use('/api/v1/hpp', hppRoutes);
app.use('/api/v1/transactions', transactionRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/forecasts', forecastRouter);
app.use('/api/v1/ai', aiRouter);
// Alias rute kanonik AI, RAG Chat, dan Forecast Stok
app.get('/api/v1/insights/weekly', authenticate, aiController.listInsights);
app.post('/api/v1/insights/weekly', authenticate, requireRole('owner'), validate(weeklyInsightSchema), aiController.generateInsight);
app.post('/api/v1/chat', authenticate, validate(chatSchema), aiController.chat);
app.post('/api/v1/forecast/stock', authenticate, requireRole('owner'), validate(runForecastSchema), aiController.runForecast);
app.get('/api/v1/dictionary', authenticate, dictionaryController.getDictionary);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
