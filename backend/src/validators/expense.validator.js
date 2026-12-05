const Joi = require('joi');

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validateCalendarDate(value, helpers) {
  if (!value) return value;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return helpers.error('any.invalid');
  }
  return value;
}

const expenseItemSchema = Joi.object({
  material_id: Joi.string().uuid().allow(null, '').optional(),
  nama_bahan: Joi.string().trim().max(160),
  nama_item: Joi.string().trim().max(160),
  kategori_bahan: Joi.string().trim().max(60).allow('', null).optional(),
  auto_register_material: Joi.boolean().default(true),
  qty: Joi.number().positive().required(),
  satuan: Joi.string().trim().max(30).required(),
  harga_satuan: Joi.number().min(0).required(),
}).or('nama_bahan', 'nama_item');

const createExpenseSchema = Joi.object({
  tanggal: Joi.date().iso().optional(),
  toko: Joi.string().trim().min(2).max(160).required(),
  kategori: Joi.string().trim().min(2).max(60).required(),
  total: Joi.number().min(0).required(),
  sumber: Joi.string().valid('manual', 'ocr').default('manual'),
  status_verifikasi: Joi.string().valid('terverifikasi', 'perlu_verifikasi').default('terverifikasi'),
  bukti_url: Joi.string().trim().max(255).allow('', null).default(null),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
  ocr_log_id: Joi.string().uuid().allow(null, '').optional(),
  koreksi_pengguna: Joi.object().unknown(true).allow(null).optional(),
  items: Joi.array().items(expenseItemSchema).default([]),
});

const updateExpenseSchema = Joi.object({
  tanggal: Joi.date().iso(),
  toko: Joi.string().trim().min(2).max(160),
  kategori: Joi.string().trim().min(2).max(60),
  total: Joi.number().min(0),
  status_verifikasi: Joi.string().valid('terverifikasi', 'perlu_verifikasi'),
  items: Joi.array().items(expenseItemSchema),
}).min(1);

const listExpensesQuerySchema = Joi.object({
  q: Joi.string().trim().max(120).allow('').optional(),
  search: Joi.string().trim().max(120).allow('').optional(),
  sumber: Joi.string().trim().lowercase().valid('semua', 'all', 'ocr', 'manual', '').optional(),
  status_verifikasi: Joi.string()
    .trim()
    .lowercase()
    .valid('semua', 'all', 'terverifikasi', 'perlu_verifikasi', '')
    .optional(),
  kategori: Joi.string().trim().max(60).allow('').optional(),
  start_date: Joi.string()
    .trim()
    .pattern(ISO_DATE_PATTERN)
    .custom(validateCalendarDate, 'validasi tanggal kalender')
    .allow('')
    .optional()
    .messages({
      'string.pattern.base': 'start_date harus berformat YYYY-MM-DD.',
      'any.invalid': 'start_date bukan tanggal kalender yang valid.',
    }),
  end_date: Joi.string()
    .trim()
    .pattern(ISO_DATE_PATTERN)
    .custom(validateCalendarDate, 'validasi tanggal kalender')
    .allow('')
    .optional()
    .messages({
      'string.pattern.base': 'end_date harus berformat YYYY-MM-DD.',
      'any.invalid': 'end_date bukan tanggal kalender yang valid.',
    }),
  data_origin: Joi.string().trim().uppercase().valid('ASLI', 'SINTETIS', 'SEMUA', '').optional(),
  limit: Joi.number().integer().min(1).max(500).optional(),
});

module.exports = { createExpenseSchema, updateExpenseSchema, listExpensesQuerySchema };
