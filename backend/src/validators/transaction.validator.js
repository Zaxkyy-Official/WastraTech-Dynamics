const Joi = require('joi');
const { strictDateField } = require('./dateField');

const transactionItemSchema = Joi.object({
  product_id: Joi.string().uuid().required(),
  qty: Joi.number().positive().required(),
  harga_satuan: Joi.number().min(0).required(),
});

// DEF-02: alternatif string kosong/null tetap diizinkan, tetapi isi tanggal wajib kalender valid.
const optionalDateTimeField = Joi.alternatives()
  .try(
    strictDateField().allow(''),
    Joi.string().trim().allow('').valid(''),
  )
  .optional()
  .allow(null);

const optionalDateOnlyField = Joi.alternatives()
  .try(Joi.string().trim().pattern(/^\d{4}-\d{2}-\d{2}$/), Joi.string().trim().allow(''))
  .optional()
  .allow(null);

const DUE_DATE_REQUIRED_MESSAGE = 'Tanggal jatuh tempo wajib diisi untuk status DP atau Belum Bayar.';

// Â§10.5: tanggal_jatuh_tempo wajib saat status_bayar = dp | belum_bayar.
const dueDateField = () =>
  Joi.when('status_bayar', {
    is: Joi.exist().valid('dp', 'belum_bayar'),
    then: Joi.string()
      .trim()
      .pattern(/^\d{4}-\d{2}-\d{2}$/)
      .required()
      .messages({
        'any.required': DUE_DATE_REQUIRED_MESSAGE,
        'string.empty': DUE_DATE_REQUIRED_MESSAGE,
        'string.pattern.base': 'Format tanggal jatuh tempo harus YYYY-MM-DD.',
      }),
    otherwise: optionalDateOnlyField,
  });

const createTransactionSchema = Joi.object({
  tanggal: strictDateField().optional(),
  pelanggan_tipe: Joi.string().trim().min(2).max(60).required(),
  nama_pelanggan_anonim: Joi.string().trim().min(2).max(120).required(),
  metode_bayar: Joi.string().trim().min(2).max(60).required(),
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar').required(),
  nominal_dibayar: Joi.number().min(0).optional().allow(null),
  tanggal_bayar: optionalDateTimeField,
  tanggal_jatuh_tempo: dueDateField(),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS').default('ASLI'),
  confirm_below_hpp: Joi.boolean().default(false),
  items: Joi.array().items(transactionItemSchema).min(1).required(),
});

const updateTransactionStatusSchema = Joi.object({
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar').required(),
  nominal_dibayar: Joi.number().min(0).optional().allow(null),
  tanggal_bayar: optionalDateTimeField,
  tanggal_jatuh_tempo: dueDateField(),
});

const updateTransactionSchema = Joi.object({
  tanggal: strictDateField(),
  pelanggan_tipe: Joi.string().trim().min(2).max(60),
  nama_pelanggan_anonim: Joi.string().trim().min(2).max(120),
  metode_bayar: Joi.string().trim().min(2).max(60),
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar'),
  nominal_dibayar: Joi.number().min(0).optional().allow(null),
  tanggal_bayar: optionalDateTimeField,
  tanggal_jatuh_tempo: dueDateField(),
  confirm_below_hpp: Joi.boolean().default(false),
  items: Joi.array().items(transactionItemSchema).min(1).optional(),
}).min(1);

const LIST_SORT_FIELDS = ['tanggal', 'total', 'created_at', 'sisa_tagihan'];
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const listSortSchema = Joi.string()
  .trim()
  .custom((value, helpers) => {
    const tokens = String(value)
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
    if (tokens.length === 0) return helpers.error('any.invalid', { unknown: value });
    const unknown = tokens
      .map((token) => token.replace(/^-/, ''))
      .find((token) => !LIST_SORT_FIELDS.includes(token));
    return unknown ? helpers.error('any.invalid', { unknown }) : value;
  })
  .messages({
    'any.invalid': `Kolom sort "{{#unknown}}" tidak dikenal. Gunakan: ${LIST_SORT_FIELDS.join(', ')}.`,
  });

const dateOnlyQueryField = Joi.string()
  .trim()
  .pattern(DATE_ONLY_PATTERN)
  .custom((value, helpers) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    const isRealDate =
      !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    return isRealDate ? value : helpers.error('date.invalid');
  })
  .messages({
    'string.pattern.base': 'Format tanggal harus YYYY-MM-DD.',
    'date.invalid': 'Tanggal tidak valid (contoh bulan 13 tidak dikenal).',
  });

const listTransactionsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    'number.min': 'page minimal 1.',
    'number.integer': 'page harus bilangan bulat.',
  }),
  limit: Joi.number().integer().min(1).max(200).default(50).messages({
    'number.max': 'limit maksimal 200.',
    'number.min': 'limit minimal 1.',
    'number.integer': 'limit harus bilangan bulat.',
  }),
  sort: listSortSchema.default('-tanggal'),
  status_bayar: Joi.string().valid('lunas', 'dp', 'belum_bayar', 'SEMUA'),
  data_origin: Joi.string().valid('ASLI', 'SINTETIS', 'SEMUA'),
  pelanggan_tipe: Joi.string().trim().max(60),
  start_date: dateOnlyQueryField,
  end_date: dateOnlyQueryField,
  q: Joi.string().trim().max(120),
});

const createReturnSchema = Joi.object({
  alasan: Joi.string().trim().min(3).max(255).required(),
  items: Joi.array()
    .items(
      Joi.object({
        transaction_item_id: Joi.string().uuid().required(),
        qty_retur: Joi.number().positive().required(),
      }),
    )
    .min(1)
    .required(),
});

const createPaymentSchema = Joi.object({
  nominal: Joi.number().positive().precision(2).required(),
  metode_bayar: Joi.string().trim().min(2).max(60).required(),
  tanggal_bayar: optionalDateTimeField,
  catatan: Joi.string().trim().max(255).allow('', null).optional(),
});

module.exports = {
  createTransactionSchema,
  updateTransactionStatusSchema,
  updateTransactionSchema,
  listTransactionsQuerySchema,
  LIST_SORT_FIELDS,
  createReturnSchema,
  createPaymentSchema,
};

