const productService = require('../services/product.service');
const cache = require('../services/cache.service');
const { sendSuccess } = require('../utils/response');

const PRODUCTS_LIST_TTL_SECONDS = 60;

function paginationMeta({ page, limit, total }) {
  return { page, limit, total, total_pages: limit > 0 ? Math.ceil(total / limit) : 0 };
}

async function list(req, res, next) {
  try {
    const filters = req.validatedQuery || req.query;
    // CACHE-01: authenticate sudah berjalan di route; CACHE-05: key dari whitelist tervalidasi.
    const cacheKey = cache.cacheKeys.productsList({
      role: req.user?.role,
      userId: req.user?.id,
      filters,
    });
    const { items, page, limit, total } = await cache.getOrSet(
      cacheKey,
      PRODUCTS_LIST_TTL_SECONDS,
      () => productService.getProductsPage(filters),
    );
    return sendSuccess(
      res,
      { products: items },
      'Daftar produk katalog berhasil dimuat.',
      200,
      'OK',
      { pagination: paginationMeta({ page, limit, total }) },
    );
  } catch (err) {
    return next(err);
  }
}

async function uploadImage(req, res, next) {
  try {
    const uploaded = await productService.uploadImage(req.file);
    return sendSuccess(
      res,
      {
        image_url: uploaded.image_url,
        image_key: uploaded.image_key,
        mime_type: uploaded.mime_type,
        size_bytes: uploaded.size_bytes,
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
    const product = await productService.createProduct(req.body, {
      actorId: req.user?.id || null,
      ip: req.ip || null,
    });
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
