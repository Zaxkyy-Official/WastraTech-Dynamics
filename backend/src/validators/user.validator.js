const Joi = require('joi');

const ROLES = ['owner', 'cashier'];
// .local adalah TLD resmi untuk jaringan internal; Joi email default menolaknya, jadi pakai domain publik.
const EMAIL_DOMAIN = 'example.com';

const createUserSchema = Joi.object({
  nama: Joi.string().trim().min(2).max(120).required(),
  email: Joi.string().trim().lowercase().email().max(160).required(),
  role: Joi.string().valid(...ROLES).required(),
  password: Joi.string().min(10).max(128).required(),
});

const updateUserSchema = Joi.object({
  nama: Joi.string().trim().min(2).max(120),
  role: Joi.string().valid(...ROLES),
}).min(1);

const listUsersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(50),
  q: Joi.string().trim().max(160).allow('').default(''),
  role: Joi.string().valid(...ROLES),
  is_active: Joi.string().valid('true', 'false'),
});

const resetPasswordSchema = Joi.object({
  password: Joi.string().min(10).max(128).required(),
});

const updateUserStatusSchema = Joi.object({
  is_active: Joi.boolean().required(),
});

module.exports = {
  ROLES,
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserStatusSchema,
};
