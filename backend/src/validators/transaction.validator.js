const Joi = require('joi');

const transactionItemSchema = Joi.object({
  product_id: Joi.string().uuid().required(),
  qty: Joi.number().positive().required(),
  harga_satuan: Joi.number().min(0).required(),
});

const optionalDateTimeField = Joi.alternatives()
  .try(Joi.date().iso(), Joi.string().trim().allow(''))
  .optional()
  .allow(null);

const optionalDateOnlyField = Joi.alternatives()
  .try(Joi.string().trim().pattern(/^\d{4}-\d{2}-\d{2}$/), Joi.string().trim().allow(''))
  .optional()
  .allow(null);

const createTransactionSchema = Joi.object({
  tanggal: Joi.date().iso().optional(),
  pelanggan_tipe: Joi.string().trim().min(2).max(60).required(),
  nama_pelanggan_anonim: Joi.string().trim().min(2).max(120).required(),
  metode_bayar: Joi.string().trim().min(2).max(60).required(),
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar').required(),
  nominal_dibayar: Joi.number().min(0).optional().allow(null),
  tanggal_bayar: optionalDateTimeField,
  tanggal_jatuh_tempo: optionalDateOnlyField,
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
  confirm_below_hpp: Joi.boolean().default(false),
  items: Joi.array().items(transactionItemSchema).min(1).required(),
});

const updateTransactionStatusSchema = Joi.object({
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar').required(),
  nominal_dibayar: Joi.number().min(0).optional().allow(null),
  tanggal_bayar: optionalDateTimeField,
  tanggal_jatuh_tempo: optionalDateOnlyField,
});

const updateTransactionSchema = Joi.object({
  tanggal: Joi.date().iso(),
  pelanggan_tipe: Joi.string().trim().min(2).max(60),
  nama_pelanggan_anonim: Joi.string().trim().min(2).max(120),
  metode_bayar: Joi.string().trim().min(2).max(60),
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar'),
  nominal_dibayar: Joi.number().min(0).optional().allow(null),
  tanggal_bayar: optionalDateTimeField,
  tanggal_jatuh_tempo: optionalDateOnlyField,
  confirm_below_hpp: Joi.boolean().default(false),
  items: Joi.array().items(transactionItemSchema).min(1).optional(),
}).min(1);

module.exports = {
  createTransactionSchema,
  updateTransactionStatusSchema,
  updateTransactionSchema,
};
