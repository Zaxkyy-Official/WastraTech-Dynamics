const express = require('express');
const materialController = require('../controllers/material.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  createMaterialSchema,
  updateMaterialSchema,
  addPriceSchema,
  updatePriceSchema,
} = require('../validators/material.validator');

const router = express.Router();

router.get('/', authenticate, materialController.list);
router.get('/prices', authenticate, materialController.listPrices);
router.get('/prices/:priceId', authenticate, materialController.detailPrice);
router.put('/prices/:priceId', authenticate, requireRole('owner'), validate(updatePriceSchema), materialController.updatePrice);
router.delete('/prices/:priceId', authenticate, requireRole('owner'), materialController.removePrice);
router.get('/:id', authenticate, materialController.detail);
router.post('/', authenticate, requireRole('owner'), validate(createMaterialSchema), materialController.create);
router.put('/:id', authenticate, requireRole('owner'), validate(updateMaterialSchema), materialController.update);
router.delete('/:id', authenticate, requireRole('owner'), materialController.remove);
router.post('/:id/prices', authenticate, requireRole('owner'), validate(addPriceSchema), materialController.addPrice);

const materialPriceRouter = express.Router();
materialPriceRouter.get('/', authenticate, materialController.listPrices);
materialPriceRouter.get('/:id', authenticate, materialController.detailPrice);
materialPriceRouter.put('/:id', authenticate, requireRole('owner'), validate(updatePriceSchema), materialController.updatePrice);
materialPriceRouter.delete('/:id', authenticate, requireRole('owner'), materialController.removePrice);

module.exports = {
  materialRouter: router,
  materialPriceRouter,
};
