const crypto = require('crypto');
const { withTransaction } = require('../config/db');
const materialRepo = require('../repositories/material.repo');
const hppRepo = require('../repositories/hpp.repo');
const { computeWmaPrice } = require('../utils/hppCalculator');
const { AppError } = require('../utils/response');

async function getMaterials() {
  return materialRepo.listMaterials();
}

async function getMaterialById(id) {
  const existing = await materialRepo.findMaterialById(id);
  if (!existing) {
    throw new AppError('Data bahan baku tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const [linkedRecipes, recentPrices] = await Promise.all([
    materialRepo.findMaterialLinkedRecipes(id),
    materialRepo.listMaterialPrices({ material_id: id }),
  ]);
  return {
    ...existing,
    linked_recipes: linkedRecipes,
    recent_prices: recentPrices.slice(0, 10),
  };
}

async function createMaterial(payload) {
  const all = await materialRepo.listMaterials();
  if (all.some((m) => m.kode_bahan.toLowerCase() === payload.kode_bahan.toLowerCase())) {
    throw new AppError(
      `Kode bahan "${payload.kode_bahan}" sudah ada. Gunakan kode bahan yang berbeda.`,
      'VALIDATION_ERROR',
      400,
    );
  }
  return materialRepo.createMaterial({
    id: crypto.randomUUID(),
    ...payload,
  });
}

async function updateMaterial(id, fields) {
  const existing = await materialRepo.findMaterialById(id);
  if (!existing) {
    throw new AppError('Data bahan baku tidak ditemukan.', 'NOT_FOUND', 404);
  }
  if (
    fields.kode_bahan !== undefined &&
    fields.kode_bahan.toLowerCase() !== String(existing.kode_bahan || '').toLowerCase()
  ) {
    const all = await materialRepo.listMaterials();
    if (
      all.some(
        (m) => m.id !== id && m.kode_bahan.toLowerCase() === fields.kode_bahan.toLowerCase(),
      )
    ) {
      throw new AppError(
        `Kode bahan "${fields.kode_bahan}" sudah digunakan bahan baku lain.`,
        'VALIDATION_ERROR',
        400,
      );
    }
  }
  try {
    const updated = await materialRepo.updateMaterial(id, fields);
    if (fields.harga_rata_rata_tertimbang !== undefined) {
      await hppRepo.syncRecipeSnapshotsForMaterials(null, [id]);
    }
    return updated;
  } catch (err) {
    if (err && (err.errno === 1062 || err.code === 'ER_DUP_ENTRY' || err.code === '23505')) {
      throw new AppError(
        `Kode bahan "${fields.kode_bahan}" sudah digunakan bahan baku lain.`,
        'VALIDATION_ERROR',
        400,
      );
    }
    throw err;
  }
}

async function getMaterialPriceById(priceId) {
  const found = await materialRepo.findMaterialPriceById(priceId);
  if (!found) {
    throw new AppError('Riwayat harga bahan tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return found;
}

async function getMaterialPrices(query) {
  return materialRepo.listMaterialPrices(query);
}

async function addMaterialPrice(materialId, payload) {
  const existing = await materialRepo.findMaterialById(materialId);
  if (!existing) {
    throw new AppError('Bahan baku tujuan tidak ditemukan.', 'NOT_FOUND', 404);
  }

  let updatedMaterial = null;
  await withTransaction(async (tx) => {
    await materialRepo.insertMaterialPrice(tx, {
      id: crypto.randomUUID(),
      material_id: materialId,
      expense_id: null,
      tanggal: payload.tanggal ? new Date(payload.tanggal) : new Date(),
      harga_per_satuan: payload.harga_per_satuan,
      qty_beli: payload.qty_beli,
      sumber: payload.sumber || 'manual',
      data_origin: payload.data_origin || 'ASLI',
    });

    const history = await materialRepo.getMaterialPurchaseHistory(tx, materialId);
    const newWma = computeWmaPrice(history);
    const newStock = Number(existing.stok_saat_ini) + Number(payload.qty_beli);

    await tx.query(
      'UPDATE materials SET harga_rata_rata_tertimbang = ?, stok_saat_ini = ? WHERE id = ?',
      [newWma, newStock, materialId],
    );
    await hppRepo.syncRecipeSnapshotsForMaterials(tx, [materialId]);
  });

  updatedMaterial = await materialRepo.findMaterialById(materialId);
  return {
    material: updatedMaterial,
    wma_baru: updatedMaterial.harga_rata_rata_tertimbang,
  };
}

async function deleteMaterial(id) {
  const existing = await materialRepo.findMaterialById(id);
  if (!existing) {
    throw new AppError('Data bahan baku tidak ditemukan.', 'NOT_FOUND', 404);
  }

  const linkedRecipes = await materialRepo.findMaterialLinkedRecipes(id);
  if (linkedRecipes.length > 0) {
    const previewNames = linkedRecipes
      .slice(0, 3)
      .map((r) => r.nama_resep)
      .join(', ');
    const suffix = linkedRecipes.length > 3 ? ', dan resep lainnya' : '';
    throw new AppError(
      `Bahan baku "${existing.nama}" tidak dapat dihapus karena masih digunakan pada ${linkedRecipes.length} resep HPP (${previewNames}${suffix}). Hapus atau ganti bahan ini di halaman Kalkulator HPP terlebih dahulu.`,
      'CONFLICT',
      409,
      { dependency: 'hpp_recipe_items', recipes: linkedRecipes },
    );
  }

  try {
    await materialRepo.deleteMaterial(id);
  } catch (err) {
    if (err && (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === '23503')) {
      throw new AppError(
        `Bahan baku "${existing.nama}" tidak dapat dihapus karena masih digunakan pada resep HPP aktif.`,
        'CONFLICT',
        409,
        { dependency: 'hpp_recipe_items' },
      );
    }
    throw err;
  }

  return {
    deleted_id: id,
    kode_bahan: existing.kode_bahan,
    nama: existing.nama,
  };
}

function parsePriceDateWib(rawTanggal) {
  if (!rawTanggal) return new Date();
  if (rawTanggal instanceof Date) return rawTanggal;
  const text = String(rawTanggal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return new Date(`${text}T12:00:00+07:00`);
  }
  const dt = new Date(text);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

async function updateMaterialPrice(priceId, fields) {
  const existingPrice = await materialRepo.findMaterialPriceById(priceId);
  if (!existingPrice) {
    throw new AppError('Riwayat harga bahan tidak ditemukan.', 'NOT_FOUND', 404);
  }

  const targetMaterialId = fields.material_id || existingPrice.material_id;
  if (targetMaterialId !== existingPrice.material_id) {
    const targetMat = await materialRepo.findMaterialById(targetMaterialId);
    if (!targetMat) {
      throw new AppError('Bahan baku tujuan tidak ditemukan.', 'NOT_FOUND', 404);
    }
  }

  const updateFields = { ...fields };
  if (updateFields.tanggal !== undefined) {
    updateFields.tanggal = parsePriceDateWib(updateFields.tanggal);
  }
  if (updateFields.sumber !== undefined) {
    updateFields.sumber = String(updateFields.sumber).trim().toLowerCase();
  }

  await withTransaction(async (tx) => {
    await materialRepo.updateMaterialPrice(tx, priceId, updateFields);

    const targetHistory = await materialRepo.getMaterialPurchaseHistory(tx, targetMaterialId);
    if (targetHistory.length > 0) {
      const targetWma = computeWmaPrice(targetHistory);
      await tx.query('UPDATE materials SET harga_rata_rata_tertimbang = ? WHERE id = ?', [
        targetWma,
        targetMaterialId,
      ]);
    }

    if (targetMaterialId !== existingPrice.material_id) {
      const oldHistory = await materialRepo.getMaterialPurchaseHistory(tx, existingPrice.material_id);
      if (oldHistory.length > 0) {
        const oldWma = computeWmaPrice(oldHistory);
        await tx.query('UPDATE materials SET harga_rata_rata_tertimbang = ? WHERE id = ?', [
          oldWma,
          existingPrice.material_id,
        ]);
      }
    }
    await hppRepo.syncRecipeSnapshotsForMaterials(tx, [targetMaterialId, existingPrice.material_id]);
  });

  const [updatedPrice, updatedMat] = await Promise.all([
    materialRepo.findMaterialPriceById(priceId),
    materialRepo.findMaterialById(targetMaterialId),
  ]);

  return {
    price: updatedPrice,
    material: updatedMat,
    material_id: targetMaterialId,
    material_nama: updatedMat ? updatedMat.nama : existingPrice.material_nama,
    wma_baru: updatedMat ? updatedMat.harga_rata_rata_tertimbang : 0,
  };
}

async function deleteMaterialPrice(priceId) {
  const existingPrice = await materialRepo.findMaterialPriceById(priceId);
  if (!existingPrice) {
    throw new AppError('Riwayat harga bahan tidak ditemukan.', 'NOT_FOUND', 404);
  }

  let remainingCount = 0;
  let wmaRecalculated = false;

  await withTransaction(async (tx) => {
    await materialRepo.deleteMaterialPrice(tx, priceId);
    const history = await materialRepo.getMaterialPurchaseHistory(tx, existingPrice.material_id);
    remainingCount = history.length;
    if (history.length > 0) {
      const newWma = computeWmaPrice(history);
      await tx.query('UPDATE materials SET harga_rata_rata_tertimbang = ? WHERE id = ?', [
        newWma,
        existingPrice.material_id,
      ]);
      wmaRecalculated = true;
      await hppRepo.syncRecipeSnapshotsForMaterials(tx, [existingPrice.material_id]);
    }
  });

  const updatedMat = await materialRepo.findMaterialById(existingPrice.material_id);
  return {
    deleted_id: priceId,
    material_id: existingPrice.material_id,
    material_nama: existingPrice.material_nama,
    wma_baru: updatedMat ? updatedMat.harga_rata_rata_tertimbang : 0,
    wma_recalculated: wmaRecalculated,
    sisa_riwayat: remainingCount,
  };
}

module.exports = {
  getMaterials,
  getMaterialById,
  createMaterial,
  updateMaterial,
  deleteMaterial,
  getMaterialPrices,
  getMaterialPriceById,
  addMaterialPrice,
  updateMaterialPrice,
  deleteMaterialPrice,
};
