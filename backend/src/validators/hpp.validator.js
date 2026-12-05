const Joi = require('joi');

const recipeItemSchema = Joi.object({
  material_id: Joi.string().uuid().allow(null, ''),
  nama: Joi.string().trim().max(160).optional(),
  pemakaian_qty: Joi.number().min(0).required(),
  susut_persen: Joi.number().min(0).max(99.99).default(0),
  jumlah_celup: Joi.number().integer().min(1).default(1),
  harga_wma_override: Joi.number().min(0).optional(),
});

const hppPayloadFields = {
  product_id: Joi.string().uuid().optional(),
  nama_resep: Joi.string().trim().min(2).max(160).optional(),
  yield_qty: Joi.number().positive().default(1),
  m_target: Joi.number().min(0).max(0.95).default(0.4),
  m_canting: Joi.number().min(0).default(0),
  u_canting: Joi.number().min(0).default(0),
  u_warna: Joi.number().min(0).default(0),
  u_lorod: Joi.number().min(0).default(0),
  biaya_energi: Joi.number().min(0).default(0),
  biaya_kemasan: Joi.number().min(0).default(0),
  nilai_perolehan: Joi.number().min(0).default(0),
  nilai_sisa: Joi.number().min(0).default(0),
  umur_pakai: Joi.number().positive().default(1),
  alokasi_alat: Joi.number().min(0).default(0),
  items: Joi.array().items(recipeItemSchema).min(1).required(),
};

function validateToolValues(value, helpers) {
  if (Number(value.nilai_sisa || 0) > Number(value.nilai_perolehan || 0)) {
    return helpers.message('Nilai sisa (NS) tidak boleh melebihi nilai perolehan alat (NP).');
  }
  return value;
}

const calculateHppSchema = Joi.object(hppPayloadFields).custom(
  validateToolValues,
  'validasi nilai penyusutan alat',
);

const saveRecipeSchema = Joi.object({
  ...hppPayloadFields,
  product_id: Joi.string().uuid().required(),
  nama_resep: Joi.string().trim().min(2).max(160).required(),
}).custom(validateToolValues, 'validasi nilai penyusutan alat');

module.exports = {
  calculateHppSchema,
  saveRecipeSchema,
};
