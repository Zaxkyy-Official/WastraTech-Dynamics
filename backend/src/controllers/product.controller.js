const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const productService = require('../services/product.service');
const { AppError, sendSuccess } = require('../utils/response');

const ALLOWED_IMAGE_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

async function list(req, res, next) {
  try {
    const products = await productService.getProducts(req.query);
    return sendSuccess(res, { products }, 'Daftar produk katalog berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function uploadImage(req, res, next) {
  try {
    if (!req.file) {
      throw new AppError('Pilih berkas gambar produk (JPG, PNG, atau WEBP) terlebih dahulu.', 'VALIDATION_ERROR', 400);
    }
    const mime = String(req.file.mimetype || '').toLowerCase();
    const ext = ALLOWED_IMAGE_MIME[mime];
    if (!ext) {
      throw new AppError('Format gambar produk tidak didukung. Gunakan JPG, PNG, atau WEBP.', 'VALIDATION_ERROR', 400);
    }
    const uploadDir = path.resolve(__dirname, '../../uploads/products');
    await fs.promises.mkdir(uploadDir, { recursive: true });
    const filename = `${crypto.randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(uploadDir, filename), req.file.buffer);
    return sendSuccess(
      res,
      {
        image_url: `/uploads/products/${filename}`,
        filename,
        mime_type: mime,
        size_bytes: req.file.size,
      },
      'Gambar produk berhasil diunggah.',
      201,
    );
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const product = await productService.createProduct(req.body);
    return sendSuccess(res, { product }, 'Produk baru berhasil ditambahkan ke katalog.', 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const product = await productService.updateProduct(req.params.id, req.body);
    return sendSuccess(res, { product }, 'Data produk berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const product = await productService.getProductById(req.params.id);
    return sendSuccess(res, { product }, 'Detail produk katalog berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await productService.deleteProduct(req.params.id);
    return sendSuccess(res, result, `Produk "${result.nama}" berhasil dihapus dari katalog.`);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, uploadImage, create, update, remove };
