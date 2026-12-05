const express = require('express');
const multer = require('multer');
const dashboardController = require('../controllers/dashboard.controller');
const { authenticate, requireRole } = require('../middleware/auth');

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
  upload.single('file'),
  dashboardController.uploadData,
);

module.exports = router;
