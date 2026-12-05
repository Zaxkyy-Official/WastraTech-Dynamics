const hppService = require('../services/hpp.service');
const { sendSuccess } = require('../utils/response');

async function listRecipes(req, res, next) {
  try {
    const recipes = await hppService.listRecipes();
    return sendSuccess(res, { recipes }, 'Daftar resep HPP berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function detailRecipe(req, res, next) {
  try {
    const recipe = await hppService.getRecipeById(req.params.id);
    return sendSuccess(res, { recipe }, 'Detail resep HPP berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function calculate(req, res, next) {
  try {
    const breakdown = await hppService.previewHppCalculation(req.body);
    return sendSuccess(res, { breakdown }, 'Kalkulasi HPP dinamis berhasil dihitung.');
  } catch (err) {
    return next(err);
  }
}

async function createRecipe(req, res, next) {
  try {
    const data = await hppService.saveRecipe(req.body);
    return sendSuccess(res, data, 'Resep HPP baru berhasil disimpan.', 201);
  } catch (err) {
    return next(err);
  }
}

async function updateRecipe(req, res, next) {
  try {
    const data = await hppService.updateRecipe(req.params.id, req.body);
    return sendSuccess(res, data, 'Resep HPP berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function removeRecipe(req, res, next) {
  try {
    const result = await hppService.deleteRecipe(req.params.id);
    return sendSuccess(
      res,
      result,
      `Resep HPP "${result.nama_resep}" berhasil dihapus dari database.`,
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { listRecipes, detailRecipe, calculate, createRecipe, updateRecipe, removeRecipe };
