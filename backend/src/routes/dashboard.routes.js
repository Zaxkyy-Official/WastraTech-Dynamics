const express = require('express');
const multer = require('multer');
const dashboardController = require('../controllers/dashboard.controller');
const { authenticate, requireRole } = require('../middleware/auth');
const { importRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.get('/summary', authenticate, requireRole('owner'), dashboardController.summary);
router.post(
  '/upload-data',
  authenticate,
  requireRole('owner'),
  importRateLimiter,
  upload.single('file'),
  dashboardController.uploadData,
);

module.exports = router;
