const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const productRepo = require('../repositories/product.repo');
const { AppError } = require('../utils/response');

async function getProducts(filters) {
  return productRepo.listProducts(filters);
}

async function getProductById(id) {
  const found = await productRepo.findProductById(id);
  if (!found) {
    throw new AppError('Produk tidak ditemukan di katalog.', 'NOT_FOUND', 404);
  }
  const [hppRecipes, transactionCount] = await Promise.all([
    productRepo.findProductRecipes(id),
    productRepo.countProductTransactions(id),
  ]);
  return {
    ...found,
    hpp_recipes: hppRecipes,
    transaction_count: transactionCount,
  };
}

async function createProduct(payload) {
  const existing = await productRepo.listProducts();
  if (existing.some((p) => p.kode_produk.toLowerCase() === payload.kode_produk.toLowerCase())) {
    throw new AppError(
      `Kode produk "${payload.kode_produk}" sudah terdaftar. Gunakan kode produk lain.`,
      'VALIDATION_ERROR',
      400,
    );
  }
  return productRepo.createProduct({
    id: crypto.randomUUID(),
    ...payload,
    image_url: payload.image_url || '/products/sekar-jagad.svg',
  });
}

async function updateProduct(id, fields) {
  const found = await productRepo.findProductById(id);
  if (!found) {
    throw new AppError('Produk tidak ditemukan di katalog.', 'NOT_FOUND', 404);
  }
  const normalized = { ...fields };
  if (
    normalized.kode_produk !== undefined &&
    normalized.kode_produk.toLowerCase() !== String(found.kode_produk || '').toLowerCase()
  ) {
    const existing = await productRepo.listProducts();
    if (
      existing.some(
        (p) => p.id !== id && p.kode_produk.toLowerCase() === normalized.kode_produk.toLowerCase(),
      )
    ) {
      throw new AppError(
        `Kode produk "${normalized.kode_produk}" sudah digunakan produk lain.`,
        'VALIDATION_ERROR',
        400,
      );
    }
  }
  if (normalized.image_url !== undefined) {
    const cleanImg = String(normalized.image_url || '').trim();
    normalized.image_url = cleanImg || found.image_url || '/products/sekar-jagad.svg';
  }
  try {
    return await productRepo.updateProduct(id, normalized);
  } catch (err) {
    if (err && (err.errno === 1062 || err.code === 'ER_DUP_ENTRY' || err.code === '23505')) {
      throw new AppError(
        `Kode produk "${normalized.kode_produk}" sudah digunakan produk lain.`,
        'VALIDATION_ERROR',
        400,
      );
    }
    throw err;
  }
}

async function deleteProduct(id) {
  const found = await productRepo.findProductById(id);
  if (!found) {
    throw new AppError('Produk tidak ditemukan di katalog.', 'NOT_FOUND', 404);
  }

  const txCount = await productRepo.countProductTransactions(id);
  if (txCount > 0) {
    throw new AppError(
      `Produk "${found.nama}" tidak dapat dihapus karena masih tercatat pada ${txCount} item riwayat transaksi POS.`,
      'CONFLICT',
      409,
      { dependency: 'transaction_items', count: txCount },
    );
  }

  try {
    await productRepo.deleteProduct(id);
  } catch (err) {
    if (err && (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === '23503')) {
      throw new AppError(
        `Produk "${found.nama}" tidak dapat dihapus karena masih digunakan pada riwayat transaksi POS.`,
        'CONFLICT',
        409,
        { dependency: 'transaction_items' },
      );
    }
    throw err;
  }

  if (found.image_url && String(found.image_url).startsWith('/uploads/products/')) {
    const relPath = String(found.image_url).replace(/^\//, '');
    const filePath = path.resolve(__dirname, '../..', relPath);
    try {
      await fs.promises.unlink(filePath);
    } catch (_) {
      // Abaikan jika berkas gambar unggahan sudah tidak ada di disk
    }
  }

  return {
    deleted_id: id,
    kode_produk: found.kode_produk,
    nama: found.nama,
  };
}

module.exports = {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
