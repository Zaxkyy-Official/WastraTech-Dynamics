const express = require('express');
const aiController = require('../controllers/ai.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { aiGenerateRateLimiter, chatRateLimiter } = require('../middleware/rateLimit');
const {
  runForecastSchema,
  weeklyInsightSchema,
  chatSchema,
} = require('../validators/ai.validator');

const forecastRouter = express.Router();
forecastRouter.get('/', authenticate, requireRole('owner'), aiController.listForecasts);
forecastRouter.post(
  '/run',
  authenticate,
  requireRole('owner'),
  aiGenerateRateLimiter,
  validate(runForecastSchema),
  aiController.runForecast,
);

const aiRouter = express.Router();
aiRouter.get('/insights', authenticate, requireRole('owner'), aiController.listInsights);
aiRouter.post(
  '/insights/generate',
  authenticate,
  requireRole('owner'),
  aiGenerateRateLimiter,
  validate(weeklyInsightSchema),
  aiController.generateInsight,
);
aiRouter.get('/chat/history', authenticate, requireRole('owner'), aiController.listChatHistory);
aiRouter.post(
  '/chat',
  authenticate,
  requireRole('owner'),
  chatRateLimiter,
  validate(chatSchema),
  aiController.chat,
);

module.exports = {
  forecastRouter,
  aiRouter,
};
