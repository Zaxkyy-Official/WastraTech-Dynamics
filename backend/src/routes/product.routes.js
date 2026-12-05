const express = require('express');
const multer = require('multer');
const productController = require('../controllers/product.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { createProductSchema, updateProductSchema } = require('../validators/product.validator');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
});

router.get('/', authenticate, productController.list);
router.get('/:id', authenticate, productController.detail);
router.post('/upload-image', authenticate, requireRole('owner'), upload.single('image'), productController.uploadImage);
router.post('/', authenticate, requireRole('owner'), validate(createProductSchema), productController.create);
router.put('/:id', authenticate, requireRole('owner'), validate(updateProductSchema), productController.update);
router.delete('/:id', authenticate, requireRole('owner'), productController.remove);

module.exports = router;
