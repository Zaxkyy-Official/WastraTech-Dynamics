const express = require('express');
const transactionController = require('../controllers/transaction.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { requireOwnership } = require('../middleware/ownership');
const idempotency = require('../middleware/idempotency');
const transactionRepo = require('../repositories/transaction.repo');
const {
  createTransactionSchema,
  updateTransactionStatusSchema,
  updateTransactionSchema,
  listTransactionsQuerySchema,
  createReturnSchema,
  createPaymentSchema,
} = require('../validators/transaction.validator');

const router = express.Router();

// H-01: kasir hanya boleh mengubah transaksi miliknya dalam 24 jam; owner lolos.
const transactionOwnership = requireOwnership({
  loadEntity: (id) => transactionRepo.findTransactionById(id),
  entityLabel: 'Transaksi',
  actionLabel: 'mengubah transaksi',
});

router.get(
  '/',
  authenticate,
  validate(listTransactionsQuerySchema, 'query', { stripUnknown: false }),
  transactionController.list,
);
router.get('/:id', authenticate, transactionController.detail);
router.post('/', authenticate, validate(createTransactionSchema), idempotency(), transactionController.create);
router.put(
  '/:id',
  authenticate,
  transactionOwnership,
  validate(updateTransactionSchema),
  transactionController.update,
);
router.patch(
  '/:id/status',
  authenticate,
  transactionOwnership,
  validate(updateTransactionStatusSchema),
  transactionController.updateStatus,
);
router.put(
  '/:id/status',
  authenticate,
  transactionOwnership,
  validate(updateTransactionStatusSchema),
  transactionController.updateStatus,
);
router.delete('/:id', authenticate, requireRole('owner'), transactionController.remove);

// UC-F03: retur owner-only; riwayat retur dapat dilihat owner & kasir (matriks §2).
router.get('/:id/returns', authenticate, transactionController.listReturns);
router.post(
  '/:id/returns',
  authenticate,
  requireRole('owner'),
  validate(createReturnSchema),
  transactionController.createReturn,
);

// UC-F04: cicilan piutang — owner & kasir (matriks §2), CSRF global + idempotensi K11.
router.get('/:id/payments', authenticate, transactionController.listPayments);
router.post(
  '/:id/payments',
  authenticate,
  validate(createPaymentSchema),
  idempotency(),
  transactionController.createPayment,
);

module.exports = router;
