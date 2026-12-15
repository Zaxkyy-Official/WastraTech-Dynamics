const Joi = require('joi');

const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(160).required().messages({
    'string.email': 'Format email tidak valid.',
    'string.empty': 'Email wajib diisi.',
    'any.required': 'Email wajib diisi.',
  }),
  password: Joi.string().min(6).max(128).required().messages({
    'string.min': 'Kata sandi minimal 6 karakter.',
    'string.max': 'Kata sandi maksimal 128 karakter.',
    'string.empty': 'Kata sandi wajib diisi.',
    'any.required': 'Kata sandi wajib diisi.',
  }),
});

const changePasswordSchema = Joi.object({
  current_password: Joi.string().min(1).max(128).required().messages({
    'string.max': 'Kata sandi maksimal 128 karakter.',
    'string.empty': 'Kata sandi lama wajib diisi.',
    'any.required': 'Kata sandi lama wajib diisi.',
  }),
  new_password: Joi.string().min(10).max(128).required().messages({
    'string.min': 'Kata sandi minimal 10 karakter.',
    'string.max': 'Kata sandi maksimal 128 karakter.',
    'string.empty': 'Kata sandi baru wajib diisi.',
    'any.required': 'Kata sandi baru wajib diisi.',
  }),
  confirm_password: Joi.string().max(128).optional().messages({
    'string.max': 'Kata sandi maksimal 128 karakter.',
  }),
});

module.exports = { loginSchema, changePasswordSchema };
