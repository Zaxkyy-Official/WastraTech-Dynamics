const crypto = require('crypto');
const hppRepo = require('../repositories/hpp.repo');
const materialRepo = require('../repositories/material.repo');
const productRepo = require('../repositories/product.repo');
const cache = require('./cache.service');
const { calculateHpp } = require('../utils/hppCalculator');
const { AppError } = require('../utils/response');

const DUPLICATE_RECIPE_MESSAGE =
  'Produk ini sudah terhubung ke resep lain. Pilih produk lain atau perbarui resep yang ada.';

// CACHE-04: invalidasi setelah COMMIT, fail-open bila Redis mati (simpan resep tetap sukses).
async function invalidateProductsListCache() {
  try {
    const removed = await cache.invalidatePattern('products:list:*');
    return Number(removed || 0);
  } catch (_) {
    return 0;
  }
}

async function resolveItemsWithWma(items) {
  const allMaterials = await materialRepo.listMaterials();
  const byId = new Map(allMaterials.map((m) => [m.id, m]));

  return items.map((item) => {
    const mat = item.material_id ? byId.get(item.material_id) : null;
    if (item.material_id && !mat) {
      throw new AppError(`Bahan baku dengan ID ${item.material_id} tidak ditemukan.`, 'NOT_FOUND', 404);
    }
    const wmaPrice =
      item.harga_wma_override !== undefined
        ? Number(item.harga_wma_override)
        : Number(mat?.harga_rata_rata_tertimbang || 0);

    return {
      material_id: mat ? mat.id : null,
      nama: mat ? mat.nama : item.nama || 'Bahan Tambahan',
      satuan: mat ? mat.satuan : 'unit',
      pemakaian_qty: Number(item.pemakaian_qty),
      susut_persen: Number(item.susut_persen ?? 0),
      jumlah_celup: Number(item.jumlah_celup ?? 1),
      harga_wma: wmaPrice,
    };
  });
}

async function listRecipes() {
  return hppRepo.listRecipes();
}

async function previewHppCalculation(payload) {
  const resolvedItems = await resolveItemsWithWma(payload.items);
  try {
    const calc = calculateHpp({
      ...payload,
      items: resolvedItems,
    });
    // Kontrak §3.7: `{ hpp_unit, harga_saran, breakdown: { bb, tkl, bop } }` (breakdown tetap memuat rincian lengkap).
    return {
      hpp_unit: calc.hpp_unit,
      harga_saran: calc.harga_saran,
      breakdown: calc,
    };
  } catch (err) {
    throw new AppError(err.message, 'VALIDATION_ERROR', 400);
  }
}

async function saveRecipe(payload) {
  const product = await productRepo.findProductById(payload.product_id);
  if (!product) {
    throw new AppError('Produk tujuan untuk resep HPP tidak ditemukan.', 'NOT_FOUND', 404);
  }

  // 1 produk = 1 resep (cegah 409 dari constraint, sekaligus pesan yang mengarahkan ke UC-H03).
  const existingRecipe = await hppRepo.findRecipeByProductId(payload.product_id);
  if (existingRecipe) {
    throw new AppError(DUPLICATE_RECIPE_MESSAGE, 'CONFLICT', 409, {
      dependency: 'hpp_recipes',
      recipe_id: existingRecipe.id,
    });
  }

  const resolvedItems = await resolveItemsWithWma(payload.items);
  if (resolvedItems.some((it) => !it.material_id)) {
    throw new AppError('Setiap bahan pada resep yang disimpan harus terhubung ke master bahan baku.', 'VALIDATION_ERROR', 400);
  }

  let calc;
  try {
    calc = calculateHpp({
      ...payload,
      items: resolvedItems,
    });
  } catch (err) {
    throw new AppError(err.message, 'VALIDATION_ERROR', 400);
  }

  const recipeId = crypto.randomUUID();
  const recipePayload = {
    id: recipeId,
    product_id: payload.product_id,
    nama_resep: payload.nama_resep,
    yield_qty: payload.yield_qty,
    m_target: payload.m_target,
    m_canting: payload.m_canting,
    u_canting: payload.u_canting,
    u_warna: payload.u_warna,
    u_lorod: payload.u_lorod,
    biaya_energi: payload.biaya_energi,
    biaya_kemasan: payload.biaya_kemasan,
    nilai_perolehan: payload.nilai_perolehan,
    nilai_sisa: payload.nilai_sisa,
    umur_pakai: payload.umur_pakai,
    alokasi_alat: payload.alokasi_alat,
    hpp_unit_snapshot: calc.hpp_unit,
    harga_saran_snapshot: calc.harga_saran,
  };

  const itemRows = resolvedItems.map((it) => ({
    id: crypto.randomUUID(),
    material_id: it.material_id,
    pemakaian_qty: it.pemakaian_qty,
    susut_persen: it.susut_persen,
    jumlah_celup: it.jumlah_celup,
  }));

  try {
    const saved = await hppRepo.createRecipe(recipePayload, itemRows);
    await invalidateProductsListCache();
    return { recipe: saved, breakdown: calc };
  } catch (err) {
    if (err && (err.errno === 1062 || err.code === 'ER_DUP_ENTRY' || err.code === '23505')) {
      throw new AppError(DUPLICATE_RECIPE_MESSAGE, 'CONFLICT', 409);
    }
    throw err;
  }
}

async function updateRecipe(id, payload) {
  const existing = await hppRepo.findRecipeById(id);
  if (!existing) {
    throw new AppError('Resep HPP tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const product = await productRepo.findProductById(payload.product_id);
  if (!product) {
    throw new AppError('Produk tujuan untuk resep HPP tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const conflictingRecipe = await hppRepo.findRecipeByProductId(payload.product_id);
  if (conflictingRecipe && conflictingRecipe.id !== id) {
    throw new AppError(DUPLICATE_RECIPE_MESSAGE, 'CONFLICT', 409, {
      dependency: 'hpp_recipes',
      recipe_id: conflictingRecipe.id,
    });
  }
  const resolvedItems = await resolveItemsWithWma(payload.items);
  if (resolvedItems.some((it) => !it.material_id)) {
    throw new AppError('Setiap bahan pada resep harus memilih bahan baku terdaftar.', 'VALIDATION_ERROR', 400);
  }

  let calc;
  try {
    calc = calculateHpp({ ...payload, items: resolvedItems });
  } catch (err) {
    throw new AppError(err.message, 'VALIDATION_ERROR', 400);
  }
  const recipePayload = {
    product_id: payload.product_id,
    nama_resep: payload.nama_resep,
    yield_qty: payload.yield_qty,
    m_target: payload.m_target,
    m_canting: payload.m_canting,
    u_canting: payload.u_canting,
    u_warna: payload.u_warna,
    u_lorod: payload.u_lorod,
    biaya_energi: payload.biaya_energi,
    biaya_kemasan: payload.biaya_kemasan,
    nilai_perolehan: payload.nilai_perolehan,
    nilai_sisa: payload.nilai_sisa,
    umur_pakai: payload.umur_pakai,
    alokasi_alat: payload.alokasi_alat,
    hpp_unit_snapshot: calc.hpp_unit,
    harga_saran_snapshot: calc.harga_saran,
  };
  const itemRows = resolvedItems.map((it) => ({
    id: crypto.randomUUID(),
    material_id: it.material_id,
    pemakaian_qty: it.pemakaian_qty,
    susut_persen: it.susut_persen,
    jumlah_celup: it.jumlah_celup,
  }));

  try {
    const updated = await hppRepo.updateRecipe(id, recipePayload, itemRows);
    await invalidateProductsListCache();
    return { recipe: updated, breakdown: calc };
  } catch (err) {
    if (err && (err.errno === 1062 || err.code === 'ER_DUP_ENTRY' || err.code === '23505')) {
      throw new AppError(DUPLICATE_RECIPE_MESSAGE, 'CONFLICT', 409);
    }
    throw err;
  }
}

async function getRecipeById(id) {
  const existing = await hppRepo.findRecipeById(id);
  if (!existing) {
    throw new AppError('Resep HPP tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return existing;
}

async function deleteRecipe(id) {
  const existing = await hppRepo.findRecipeById(id);
  if (!existing) {
    throw new AppError('Resep HPP tidak ditemukan.', 'NOT_FOUND', 404);
  }
  await hppRepo.deleteRecipeAtomic(id);
  await invalidateProductsListCache();
  return {
    deleted_id: id,
    nama_resep: existing.nama_resep,
    product_id: existing.product_id,
    product_nama: existing.product_nama,
  };
}

module.exports = {
  listRecipes,
  getRecipeById,
  previewHppCalculation,
  saveRecipe,
  updateRecipe,
  deleteRecipe,
};
