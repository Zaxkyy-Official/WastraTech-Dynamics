const express = require('express');
const multer = require('multer');
const expenseController = require('../controllers/expense.controller');
const expenseRepo = require('../repositories/expense.repo');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { requireOwnership } = require('../middleware/ownership');
const { ocrRateLimiter, uploadRateLimiter } = require('../middleware/rateLimit');
const idempotency = require('../middleware/idempotency');
const {
  createExpenseSchema,
  updateExpenseSchema,
  listExpensesQuerySchema,
} = require('../validators/expense.validator');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// H-01: kasir hanya boleh mengubah pengeluaran miliknya dalam 24 jam; owner lolos.
const expenseOwnership = requireOwnership({
  loadEntity: (id) => expenseRepo.findExpenseForOwnership(id),
  entityLabel: 'Pengeluaran',
  actionLabel: 'mengubah pengeluaran',
});

router.get(
  '/',
  authenticate,
  validate(listExpensesQuerySchema, 'query', { stripUnknown: false }),
  expenseController.list,
);
// Urutan: authenticate -> CSRF (global /api/v1) -> ocrRateLimiter -> multer -> controller.
router.post('/scan', authenticate, ocrRateLimiter, upload.single('file'), expenseController.scanOcr);
// UC-E08: bukti nota privat; urutan authenticate -> CSRF (global) -> uploadRateLimiter -> multer.
router.post(
  '/:id/receipt',
  authenticate,
  uploadRateLimiter,
  upload.single('file'),
  expenseController.uploadReceipt,
);
router.get('/:id/receipt', authenticate, expenseController.receipt);
router.get('/:id', authenticate, expenseController.detail);
router.post('/', authenticate, validate(createExpenseSchema), idempotency(), expenseController.create);
router.put(
  '/:id',
  authenticate,
  expenseOwnership,
  validate(updateExpenseSchema),
  expenseController.update,
);
router.delete('/:id', authenticate, requireRole('owner'), expenseController.remove);

module.exports = router;
