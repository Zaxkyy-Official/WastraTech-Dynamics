const express = require('express');
const transactionController = require('../controllers/transaction.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  createTransactionSchema,
  updateTransactionStatusSchema,
  updateTransactionSchema,
} = require('../validators/transaction.validator');

const router = express.Router();

router.get('/', authenticate, transactionController.list);
router.get('/:id', authenticate, transactionController.detail);
router.post('/', authenticate, validate(createTransactionSchema), transactionController.create);
router.put('/:id', authenticate, validate(updateTransactionSchema), transactionController.update);
router.patch('/:id/status', authenticate, validate(updateTransactionStatusSchema), transactionController.updateStatus);
router.put('/:id/status', authenticate, validate(updateTransactionStatusSchema), transactionController.updateStatus);
router.delete('/:id', authenticate, requireRole('owner'), transactionController.remove);

module.exports = router;
