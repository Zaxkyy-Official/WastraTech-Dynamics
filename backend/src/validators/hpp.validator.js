const Joi = require('joi');

const MATERIAL_ID_MESSAGE = 'Setiap bahan pada resep harus memilih bahan baku terdaftar.';

function itemFields({ requireMaterial }) {
  return {
    material_id: requireMaterial
      ? Joi.string().uuid().required().messages({
          'any.required': MATERIAL_ID_MESSAGE,
          'string.guid': MATERIAL_ID_MESSAGE,
          'string.empty': MATERIAL_ID_MESSAGE,
        })
      : Joi.string().uuid().allow(null, ''),
    nama: Joi.string().trim().max(160).optional(),
    pemakaian_qty: Joi.number().min(0).required(),
    susut_persen: Joi.number()
      .min(0)
      .max(99.99)
      .default(0)
      .messages({ 'number.max': 'Susut bahan harus di antara 0 dan 99,99%.' }),
    jumlah_celup: Joi.number()
      .integer()
      .min(1)
      .default(1)
      .messages({ 'number.min': 'Jumlah celup minimal 1.', 'number.integer': 'Jumlah celup harus bilangan bulat.' }),
    harga_wma_override: Joi.number().min(0).optional(),
  };
}

const previewItemSchema = Joi.object(itemFields({ requireMaterial: false }));
const recipeItemSchema = Joi.object(itemFields({ requireMaterial: true }));

const costFields = {
  yield_qty: Joi.number().positive().default(1).messages({
    'number.positive': 'Yield harus lebih besar dari 0.',
  }),
  m_target: Joi.number().min(0).max(0.95).default(0.4).messages({
    'number.max': 'Margin target harus di antara 0 dan 0,95.',
    'number.min': 'Margin target harus di antara 0 dan 0,95.',
  }),
  m_canting: Joi.number().min(0).default(0),
  u_canting: Joi.number().min(0).default(0),
  u_warna: Joi.number().min(0).default(0),
  u_lorod: Joi.number().min(0).default(0),
  biaya_energi: Joi.number().min(0).default(0),
  biaya_kemasan: Joi.number().min(0).default(0),
  nilai_perolehan: Joi.number().min(0).default(0),
  nilai_sisa: Joi.number()
    .min(0)
    .default(0)
    .custom((value, helpers) => {
      const nilaiPerolehan = Number(helpers.state.ancestors[0]?.nilai_perolehan ?? 0);
      if (Number(value) > nilaiPerolehan) return helpers.error('any.invalid');
      return value;
    })
    .messages({
      'any.invalid': 'Nilai sisa (NS) tidak boleh melebihi nilai perolehan alat (NP).',
    }),
  umur_pakai: Joi.number().positive().default(1).messages({
    'number.positive': 'Umur pakai alat harus lebih besar dari 0.',
  }),
  alokasi_alat: Joi.number().min(0).default(0),
};

const calculateHppSchema = Joi.object({
  product_id: Joi.string().uuid().optional(),
  nama_resep: Joi.string().trim().min(2).max(160).optional(),
  ...costFields,
  items: Joi.array()
    .items(previewItemSchema)
    .min(1)
    .required()
    .messages({ 'array.min': 'Minimal 1 bahan pada perhitungan HPP.' }),
});

const saveRecipeSchema = Joi.object({
  product_id: Joi.string().uuid().required().messages({
    'any.required': 'Produk tujuan wajib dipilih.',
    'string.guid': 'Produk tujuan tidak valid.',
  }),
  nama_resep: Joi.string().trim().min(2).max(160).required().messages({
    'string.min': 'Nama resep harus 2–160 karakter.',
    'string.max': 'Nama resep harus 2–160 karakter.',
    'any.required': 'Nama resep wajib diisi.',
  }),
  ...costFields,
  items: Joi.array()
    .items(recipeItemSchema)
    .min(1)
    .required()
    .messages({ 'array.min': 'Minimal 1 bahan pada resep.' }),
});

module.exports = {
  calculateHppSchema,
  saveRecipeSchema,
  previewItemSchema,
  recipeItemSchema,
};
