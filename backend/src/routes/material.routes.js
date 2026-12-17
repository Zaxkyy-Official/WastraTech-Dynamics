const express = require('express');
const materialController = require('../controllers/material.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  createMaterialSchema,
  updateMaterialSchema,
  addPriceSchema,
  updatePriceSchema,
  listMaterialsQuerySchema,
  listPricesQuerySchema,
} = require('../validators/material.validator');

// Alias lama (deprecated) sudah dihapus pada T-F8A-03 (ARC-03); hanya kanonik yang dilayani.
const router = express.Router();

// K9/K10: filter & sort liar ditolak 400, bukan diabaikan (stripUnknown dimatikan untuk query).
const listQuery = (schema) => validate(schema, 'query', { stripUnknown: false });

// --- Kanonik: /materials ------------------------------------------------------
router.get('/alerts', authenticate, requireRole('owner'), materialController.stockAlerts);
router.get('/', authenticate, listQuery(listMaterialsQuerySchema), materialController.list);
router.post('/', authenticate, requireRole('owner'), validate(createMaterialSchema), materialController.create);
router.get('/:id/prices', authenticate, listQuery(listPricesQuerySchema), materialController.listPrices);
router.post('/:id/prices', authenticate, requireRole('owner'), validate(addPriceSchema), materialController.addPrice);

router.get('/:id', authenticate, materialController.detail);
router.put('/:id', authenticate, requireRole('owner'), validate(updateMaterialSchema), materialController.update);
router.delete('/:id', authenticate, requireRole('owner'), materialController.remove);

// --- Kanonik: /prices/:id -----------------------------------------------------
const materialPriceRouter = express.Router();
materialPriceRouter.get('/', authenticate, listQuery(listPricesQuerySchema), materialController.listPrices);
materialPriceRouter.get('/:id', authenticate, materialController.detailPrice);
materialPriceRouter.put('/:id', authenticate, requireRole('owner'), validate(updatePriceSchema), materialController.updatePrice);
materialPriceRouter.delete('/:id', authenticate, requireRole('owner'), materialController.removePrice);

module.exports = {
  materialRouter: router,
  materialPriceRouter,
};
