const express = require('express');
const authController = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { loginRateLimiter, createFixedWindowLimiter } = require('../middleware/rateLimit');
const { loginSchema, changePasswordSchema } = require('../validators/auth.validator');

const router = express.Router();

const passwordChangeRateLimiter = createFixedWindowLimiter({
  name: 'auth-password',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Terlalu banyak percobaan ganti kata sandi. Tunggu 15 menit lalu coba lagi.',
  identify: (req) => `user:${req.user?.id || req.ip}`,
});

router.post('/login', loginRateLimiter, validate(loginSchema), authController.login);
router.get('/me', authenticate, authController.me);
router.post('/logout', authenticate, authController.logout);
router.post(
  '/password',
  authenticate,
  passwordChangeRateLimiter,
  validate(changePasswordSchema),
  authController.changePassword,
);

module.exports = router;
