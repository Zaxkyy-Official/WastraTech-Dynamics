const express = require('express');
const hppController = require('../controllers/hpp.controller');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { calculateHppSchema, saveRecipeSchema } = require('../validators/hpp.validator');

const router = express.Router();

router.get('/recipes', authenticate, hppController.listRecipes);
router.get('/recipes/:id', authenticate, hppController.detailRecipe);
router.post('/calculate', authenticate, requireRole('owner'), validate(calculateHppSchema), hppController.calculate);
router.post('/recipes', authenticate, requireRole('owner'), validate(saveRecipeSchema), hppController.createRecipe);
router.put('/recipes/:id', authenticate, requireRole('owner'), validate(saveRecipeSchema), hppController.updateRecipe);
router.delete('/recipes/:id', authenticate, requireRole('owner'), hppController.removeRecipe);

module.exports = router;
