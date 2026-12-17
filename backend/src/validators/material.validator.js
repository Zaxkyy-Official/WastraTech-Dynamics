const Joi = require('joi');
const { strictDateField } = require('./dateField');

// Cermin whitelist ORDER BY di repositories/material.repo.js (K9).
const MATERIAL_SORT_FIELDS = ['kode_bahan', 'nama', 'kategori_bahan', 'stok_saat_ini', 'harga_rata_rata_tertimbang', 'created_at', 'updated_at'];
const MATERIAL_STOK_FILTERS = ['habis', 'menipis', 'aman'];
const PRICE_SORT_FIELDS = ['tanggal', 'harga_per_satuan', 'qty_beli', 'created_at'];

function buildSortSchema(allowed) {
  return Joi.string()
    .trim()
    .custom((value, helpers) => {
      const unknown = String(value)
        .split(',')
        .map((token) => token.trim().replace(/^-/, ''))
        .filter(Boolean)
        .find((token) => !allowed.includes(token));
      return unknown ? helpers.error('any.invalid', { unknown }) : value;
    })
    .messages({
      'any.invalid': `Kolom sort "{{#unknown}}" tidak dikenal. Gunakan: ${allowed.join(', ')}.`,
    });
}

const createMaterialSchema = Joi.object({
  kode_bahan: Joi.string().trim().min(2).max(40).required(),
  nama: Joi.string().trim().min(2).max(160).required(),
  kategori_bahan: Joi.string().trim().min(2).max(60).required(),
  satuan: Joi.string().trim().min(1).max(30).required(),
  stok_saat_ini: Joi.number().min(0).default(0),
  stok_minimum: Joi.number().min(0).default(0),
  harga_rata_rata_tertimbang: Joi.number().min(0).default(0),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
});

const updateMaterialSchema = Joi.object({
  kode_bahan: Joi.string().trim().min(2).max(40),
  nama: Joi.string().trim().min(2).max(160),
  kategori_bahan: Joi.string().trim().min(2).max(60),
  satuan: Joi.string().trim().min(1).max(30),
  stok_saat_ini: Joi.number().min(0),
  stok_minimum: Joi.number().min(0),
  harga_rata_rata_tertimbang: Joi.number().min(0),
}).min(1);

const addPriceSchema = Joi.object({
  harga_per_satuan: Joi.number().min(0).required(),
  qty_beli: Joi.number().positive().required(),
  tanggal: strictDateField().optional(),
  sumber: Joi.string().trim().lowercase().valid('manual', 'ocr', 'seed').default('manual'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
});

const updatePriceSchema = Joi.object({
  material_id: Joi.string().uuid(),
  tanggal: strictDateField(),
  harga_per_satuan: Joi.number().min(0),
  qty_beli: Joi.number().positive(),
  sumber: Joi.string().trim().lowercase().valid('manual', 'ocr', 'seed'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS'),
}).min(1);

module.exports = {
  MATERIAL_SORT_FIELDS,
  createMaterialSchema,
  updateMaterialSchema,
  addPriceSchema,
  updatePriceSchema,
  listMaterialsQuerySchema: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(200).default(50),
    sort: buildSortSchema(MATERIAL_SORT_FIELDS),
    kategori_bahan: Joi.string().trim().max(60),
    q: Joi.string().trim().max(160),
    stok: Joi.string().valid(...MATERIAL_STOK_FILTERS),
  }),
  listPricesQuerySchema: Joi.object({
    material_id: Joi.string().uuid(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(200).default(50),
    sort: buildSortSchema(PRICE_SORT_FIELDS),
  }),
};
