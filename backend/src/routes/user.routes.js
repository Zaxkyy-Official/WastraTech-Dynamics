const express = require('express');
const userController = require('../controllers/user.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserStatusSchema,
} = require('../validators/user.validator');

const router = express.Router();

// RBAC mutlak owner-only (UC-F01): kasir wajib ditolak 403; mutasi butuh CSRF (global middleware).
router.get('/', authenticate, requireRole('owner'), validate(listUsersQuerySchema, 'query', { stripUnknown: false }), userController.list);
router.post('/', authenticate, requireRole('owner'), validate(createUserSchema), userController.create);
router.put('/:id', authenticate, requireRole('owner'), validate(updateUserSchema), userController.update);
router.patch('/:id/status', authenticate, requireRole('owner'), validate(updateUserStatusSchema), userController.updateStatus);
router.post('/:id/reset-password', authenticate, requireRole('owner'), validate(resetPasswordSchema), userController.resetPassword);
router.delete('/:id', authenticate, requireRole('owner'), userController.remove);

module.exports = router;
