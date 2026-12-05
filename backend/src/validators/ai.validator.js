const Joi = require('joi');

const runForecastSchema = Joi.object({
  periode: Joi.string().trim().min(2).max(40).default('14 Hari Mendatang'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('SINTETIS'),
  lead_time_hari: Joi.number().integer().min(1).max(30).default(3),
});

const weeklyInsightSchema = Joi.object({
  periode: Joi.string().trim().min(2).max(40).default('Minggu Berjalan'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS', 'SEMUA').default('ASLI'),
});

const chatSchema = Joi.object({
  pertanyaan: Joi.string().trim().min(2).max(1000).required(),
});

module.exports = {
  runForecastSchema,
  weeklyInsightSchema,
  chatSchema,
};
