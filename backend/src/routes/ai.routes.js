const express = require('express');
const aiController = require('../controllers/ai.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  runForecastSchema,
  weeklyInsightSchema,
  chatSchema,
} = require('../validators/ai.validator');

const forecastRouter = express.Router();
forecastRouter.get('/', authenticate, aiController.listForecasts);
forecastRouter.post('/run', authenticate, requireRole('owner'), validate(runForecastSchema), aiController.runForecast);

const aiRouter = express.Router();
aiRouter.get('/insights', authenticate, aiController.listInsights);
aiRouter.post('/insights/generate', authenticate, requireRole('owner'), validate(weeklyInsightSchema), aiController.generateInsight);
aiRouter.get('/chat/history', authenticate, aiController.listChatHistory);
aiRouter.post('/chat', authenticate, validate(chatSchema), aiController.chat);

module.exports = {
  forecastRouter,
  aiRouter,
};
