const aiService = require('../services/ai.service');
const { sendSuccess } = require('../utils/response');

async function listForecasts(req, res, next) {
  try {
    const forecasts = await aiService.listForecasts(req.query);
    return sendSuccess(res, { forecasts }, 'Data forecast kebutuhan stok berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function runForecast(req, res, next) {
  try {
    const forecasts = await aiService.runForecast(req.body);
    return sendSuccess(res, { forecasts }, 'Model forecast stok berhasil dijalankan ulang.', 201);
  } catch (err) {
    return next(err);
  }
}

async function listInsights(req, res, next) {
  try {
    const insights = await aiService.listInsights();
    return sendSuccess(res, { insights }, 'Riwayat ringkasan AI Advisor berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function generateInsight(req, res, next) {
  try {
    const insight = await aiService.generateWeeklyInsight(req.body);
    return sendSuccess(res, { insight }, 'Ringkasan mingguan advisor berhasil dibuat.', 201);
  } catch (err) {
    return next(err);
  }
}

async function listChatHistory(req, res, next) {
  try {
    const logs = await aiService.listChatHistory(req.user.id);
    return sendSuccess(res, { chat_logs: logs }, 'Riwayat percakapan Asisten Keuangan berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function chat(req, res, next) {
  try {
    const log = await aiService.askFinancialAssistant(req.body.pertanyaan, req.user.id);
    return sendSuccess(res, { chat_log: log }, 'Jawaban Asisten Keuangan berhasil dibuat.', 201);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listForecasts,
  runForecast,
  listInsights,
  generateInsight,
  listChatHistory,
  chat,
};
