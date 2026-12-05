const Joi = require('joi');

const CATEGORIES = ['Kain Batik Tulis', 'Seragam Instansi / ASN', 'Selendang', 'Tas Etnik'];

const createProductSchema = Joi.object({
  kode_produk: Joi.string().trim().min(2).max(40).required(),
  nama: Joi.string().trim().min(2).max(160).required(),
  kategori: Joi.string().valid(...CATEGORIES).required(),
  harga_katalog: Joi.number().min(0).required(),
  satuan: Joi.string().trim().min(1).max(30).default('pcs'),
  stok_tersedia: Joi.number().min(0).default(0),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
  image_url: Joi.string().trim().max(2000).allow('', null).default('/products/sekar-jagad.svg'),
});

const updateProductSchema = Joi.object({
  kode_produk: Joi.string().trim().min(2).max(40),
  nama: Joi.string().trim().min(2).max(160),
  kategori: Joi.string().valid(...CATEGORIES),
  harga_katalog: Joi.number().min(0),
  satuan: Joi.string().trim().min(1).max(30),
  stok_tersedia: Joi.number().min(0),
  image_url: Joi.string().trim().max(2000).allow('', null),
}).min(1);

module.exports = { createProductSchema, updateProductSchema };
