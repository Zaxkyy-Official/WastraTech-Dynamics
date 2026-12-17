const Joi = require('joi');

const CATEGORIES = ['Kain Batik Tulis', 'Seragam Instansi / ASN', 'Selendang', 'Tas Etnik'];
// Cermin whitelist ORDER BY di repositories/product.repo.js (K9).
const PRODUCT_SORT_FIELDS = ['kode_produk', 'nama', 'kategori', 'harga_katalog', 'stok_tersedia', 'created_at', 'updated_at'];
const STOK_FILTERS = ['habis', 'tersedia'];

const IMAGE_KEY_FORBIDDEN = Joi.any().forbidden().messages({
  'any.unknown': 'image_key hanya diisi sistem lewat endpoint unggah gambar, bukan dari payload klien.',
});

const sortSchema = Joi.string()
  .trim()
  .custom((value, helpers) => {
    const unknown = String(value)
      .split(',')
      .map((token) => token.trim().replace(/^-/, ''))
      .filter(Boolean)
      .find((token) => !PRODUCT_SORT_FIELDS.includes(token));
    return unknown ? helpers.error('any.invalid', { unknown }) : value;
  })
  .messages({
    'any.invalid': `Kolom sort "{{#unknown}}" tidak dikenal. Gunakan: ${PRODUCT_SORT_FIELDS.join(', ')}.`,
  });

const createProductSchema = Joi.object({
  kode_produk: Joi.string().trim().min(2).max(40).required(),
  nama: Joi.string().trim().min(2).max(160).required(),
  kategori: Joi.string().valid(...CATEGORIES).required(),
  harga_katalog: Joi.number().greater(0).required().messages({
    'number.greater': 'Harga katalog harus lebih dari Rp0.',
  }),
  satuan: Joi.string().trim().min(1).max(30).default('pcs'),
  stok_tersedia: Joi.number().min(0).default(0),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
  image_url: Joi.string().trim().max(2000).allow('', null).default(null),
  image_key: IMAGE_KEY_FORBIDDEN,
});

const updateProductSchema = Joi.object({
  kode_produk: Joi.string().trim().min(2).max(40),
  nama: Joi.string().trim().min(2).max(160),
  kategori: Joi.string().valid(...CATEGORIES),
  harga_katalog: Joi.number().greater(0).messages({
    'number.greater': 'Harga katalog harus lebih dari Rp0.',
  }),
  satuan: Joi.string().trim().min(1).max(30),
  stok_tersedia: Joi.number().min(0),
  image_url: Joi.string().trim().max(2000).allow('', null),
  image_key: IMAGE_KEY_FORBIDDEN,
}).min(1);

const listProductsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(50),
  sort: sortSchema,
  kategori: Joi.string().trim().max(60),
  q: Joi.string().trim().max(160),
  stok: Joi.string().valid(...STOK_FILTERS),
});

module.exports = {
  CATEGORIES,
  PRODUCT_SORT_FIELDS,
  createProductSchema,
  updateProductSchema,
  listProductsQuerySchema,
};
