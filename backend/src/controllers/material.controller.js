const materialService = require('../services/material.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    const materials = await materialService.getMaterials();
    return sendSuccess(res, { materials }, 'Daftar bahan baku berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const material = await materialService.createMaterial(req.body);
    return sendSuccess(res, { material }, 'Bahan baku baru berhasil ditambahkan.', 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const material = await materialService.updateMaterial(req.params.id, req.body);
    return sendSuccess(res, { material }, 'Data bahan baku berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function listPrices(req, res, next) {
  try {
    const prices = await materialService.getMaterialPrices(req.query);
    return sendSuccess(res, { prices }, 'Riwayat harga bahan baku berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function detailPrice(req, res, next) {
  try {
    const priceId = req.params.priceId || req.params.id;
    const price = await materialService.getMaterialPriceById(priceId);
    return sendSuccess(res, { price }, 'Detail riwayat harga bahan berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function addPrice(req, res, next) {
  try {
    const result = await materialService.addMaterialPrice(req.params.id, req.body);
    return sendSuccess(res, result, 'Riwayat harga tersimpan dan harga rata-rata tertimbang (WMA) diperbarui.', 201);
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const material = await materialService.getMaterialById(req.params.id);
    return sendSuccess(res, { material }, 'Detail bahan baku berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await materialService.deleteMaterial(req.params.id);
    return sendSuccess(res, result, `Bahan baku "${result.nama}" berhasil dihapus.`);
  } catch (err) {
    return next(err);
  }
}

async function updatePrice(req, res, next) {
  try {
    const priceId = req.params.priceId || req.params.id;
    const result = await materialService.updateMaterialPrice(priceId, req.body);
    return sendSuccess(
      res,
      result,
      `Riwayat harga diperbarui dan WMA "${result.material_nama}" dihitung ulang.`,
    );
  } catch (err) {
    return next(err);
  }
}

async function removePrice(req, res, next) {
  try {
    const priceId = req.params.priceId || req.params.id;
    const result = await materialService.deleteMaterialPrice(priceId);
    const msg = result.wma_recalculated
      ? `Riwayat harga dihapus dan WMA "${result.material_nama}" diperbarui.`
      : `Riwayat harga dihapus dari daftar.`;
    return sendSuccess(res, result, msg);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  detail,
  create,
  update,
  remove,
  listPrices,
  detailPrice,
  addPrice,
  updatePrice,
  removePrice,
};
