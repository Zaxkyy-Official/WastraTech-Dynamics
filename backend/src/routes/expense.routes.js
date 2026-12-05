const express = require('express');
const multer = require('multer');
const expenseController = require('../controllers/expense.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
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

router.get('/', authenticate, validate(listExpensesQuerySchema, 'query'), expenseController.list);
router.post('/scan', authenticate, upload.single('file'), expenseController.scanOcr);
router.post('/scan-ocr', authenticate, upload.single('file'), expenseController.scanOcr);
router.get('/:id', authenticate, expenseController.detail);
router.post('/', authenticate, validate(createExpenseSchema), expenseController.create);
router.put('/:id', authenticate, validate(updateExpenseSchema), expenseController.update);
router.delete('/:id', authenticate, requireRole('owner'), expenseController.remove);

module.exports = router;
