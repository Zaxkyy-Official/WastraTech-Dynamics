const Joi = require('joi');
const { isStrictDateOrDateTime } = require('../utils/dateWib');

const INVALID_MESSAGE = 'Tanggal bukan tanggal kalender yang valid (contoh: 2026-02-31 tidak ada).';

function strictDateRule(value, helpers) {
  const original = helpers.original === undefined ? value : helpers.original;
  if (!isStrictDateOrDateTime(original)) return helpers.error('date.strict');
  return value;
}

/**
 * DEF-02: `Joi.date().iso()` merollover 2026-02-31 menjadi 2026-03-03.
 * Custom rule memeriksa string asli (`helpers.original`) agar tanggal mustahil ditolak 400.
 */
function strictDateField({ required = false } = {}) {
  const base = Joi.date().iso().custom(strictDateRule, 'validasi kalender ketat').messages({
    'date.strict': INVALID_MESSAGE,
    'date.format': 'Format tanggal harus YYYY-MM-DD atau ISO 8601 lengkap.',
  });
  return required ? base.required() : base;
}

module.exports = { strictDateField, INVALID_MESSAGE };
