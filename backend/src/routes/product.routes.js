const express = require('express');
const multer = require('multer');
const productController = require('../controllers/product.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { uploadRateLimiter } = require('../middleware/rateLimit');
const { createProductSchema, updateProductSchema, listProductsQuerySchema } = require('../validators/product.validator');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 + 1 },
});

// K9/K10: filter & sort liar ditolak 400, bukan diabaikan (stripUnknown dimatikan untuk query).
router.get(
  '/',
  authenticate,
  validate(listProductsQuerySchema, 'query', { stripUnknown: false }),
  productController.list,
);
router.get('/:id', authenticate, productController.detail);
// Upload: auth + owner + CSRF (global) + rate limit 20/jam/akun sebelum body multipart diparse.
router.post(
  '/upload-image',
  authenticate,
  requireRole('owner'),
  uploadRateLimiter,
  upload.single('image'),
  productController.uploadImage,
);
router.post('/', authenticate, requireRole('owner'), validate(createProductSchema), productController.create);
router.put('/:id', authenticate, requireRole('owner'), validate(updateProductSchema), productController.update);
router.delete('/:id', authenticate, requireRole('owner'), productController.remove);

module.exports = router;
