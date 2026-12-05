const Joi = require('joi');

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
  tanggal: Joi.date().iso().optional(),
  sumber: Joi.string().trim().lowercase().valid('manual', 'ocr', 'seed').default('manual'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
});

const updatePriceSchema = Joi.object({
  material_id: Joi.string().uuid(),
  tanggal: Joi.date().iso(),
  harga_per_satuan: Joi.number().min(0),
  qty_beli: Joi.number().positive(),
  sumber: Joi.string().trim().lowercase().valid('manual', 'ocr', 'seed'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS'),
}).min(1);

module.exports = {
  createMaterialSchema,
  updateMaterialSchema,
  addPriceSchema,
  updatePriceSchema,
};
