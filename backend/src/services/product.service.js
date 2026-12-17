const crypto = require('crypto');
const productRepo = require('../repositories/product.repo');
const cache = require('./cache.service');
const storage = require('./storage');
const { writeAuditLog } = require('./audit.service');
const { normalizeActor } = require('../utils/actor');
const { AppError } = require('../utils/response');

const STOK_FILTERS = Object.freeze(['habis', 'tersedia']);
const DEFAULT_IMAGE_URL = '/products/sekar-jagad.svg';
const IMG_META_TTL_SECONDS = 24 * 60 * 60;
// Key hanya bisa berasal dari URL yang diterbitkan storage sendiri (bukan payload bebas).
const UPLOADED_THUMB_URL_RE = /\/products\/thumb\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp$/i;
const PRODUCT_IMAGE_KEY_RE = /^products\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp$/i;

function assertSort(sort, allowed) {
  const tokens = String(sort || '')
    .split(',')
    .map((token) => token.trim().replace(/^-/, ''))
    .filter(Boolean);
  const unknown = tokens.find((token) => !allowed.includes(token));
  if (unknown) {
    throw new AppError(
      `Parameter sort "${unknown}" tidak dikenal. Gunakan salah satu: ${allowed.join(', ')}.`,
      'VALIDATION_ERROR',
      400,
    );
  }
}

function assertStockFilter(stok, allowed) {
  if (stok === undefined || stok === '') return;
  if (!allowed.includes(stok)) {
    throw new AppError(
      `Nilai filter stok "${stok}" tidak dikenal. Gunakan salah satu: ${allowed.join(', ')}.`,
      'VALIDATION_ERROR',
      400,
    );
  }
}

function normalizeFilters(filters = {}) {
  assertSort(filters.sort, productRepo.PRODUCT_SORT_FIELDS);
  assertStockFilter(filters.stok, STOK_FILTERS);
  return filters;
}

function imageKeysFromId(id) {
  const uuid = String(id || '').toLowerCase();
  return { imageKey: `products/${uuid}.webp`, thumbKey: `products/thumb/${uuid}.webp` };
}

function imageKeysFromUrl(imageUrl) {
  const match = UPLOADED_THUMB_URL_RE.exec(String(imageUrl || ''));
  return match ? imageKeysFromId(match[1]) : null;
}

function imageKeysFromKey(imageKey) {
  const match = PRODUCT_IMAGE_KEY_RE.exec(String(imageKey || ''));
  return match ? imageKeysFromId(match[1]) : null;
}

// M-08/AC-09.4: object baru harus ada (HEAD) sebelum dipakai; storage down -> simpan tanpa foto baru.
async function resolveImageForSave(imageUrl, fallbackUrl = null) {
  const incoming = String(imageUrl || '').trim();
  if (!incoming) return { image_url: fallbackUrl, image_key: null };
  const keys = imageKeysFromUrl(incoming);
  if (!keys) return { image_url: incoming, image_key: null }; // aset statis bawaan
  try {
    const exists = await storage.verifyObjectExists(keys.imageKey);
    return exists
      ? { image_url: incoming, image_key: keys.imageKey }
      : { image_url: fallbackUrl, image_key: null };
  } catch (_) {
    return { image_url: fallbackUrl, image_key: null };
  }
}

async function rememberImageMeta(keys, uploaded) {
  await cache
    .set(
      cache.cacheKeys.imgMeta(keys.imageKey),
      {
        image_key: keys.imageKey,
        thumb_key: keys.thumbKey,
        image_url: uploaded.image_url,
        mime_type: uploaded.mime_type,
        size_bytes: uploaded.size_bytes,
        width: uploaded.width ?? null,
        height: uploaded.height ?? null,
        created_at: new Date().toISOString(),
      },
      IMG_META_TTL_SECONDS,
    )
    .catch(() => false);
}

// Object lama dibersihkan setelah DB commit; kegagalan storage tidak membatalkan data.
async function releaseStoredImage(keys) {
  if (!keys) return;
  await cache.del(cache.cacheKeys.imgMeta(keys.imageKey)).catch(() => false);
  await Promise.allSettled([keys.imageKey, keys.thumbKey].map((key) => storage.deleteObject(key).catch(() => null)));
}

async function invalidateProductListCache() {
  await cache.invalidatePattern('products:list:*').catch(() => 0);
}

// `GET /products`: `{ items, total, page, limit }` -> `meta.pagination`.
async function getProductsPage(filters) {
  return productRepo.listProductsPage(normalizeFilters(filters));
}

async function uploadImage(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError(
      'Pilih berkas gambar produk (JPG, PNG, atau WEBP) terlebih dahulu.',
      'VALIDATION_ERROR',
      400,
    );
  }
  const uploaded = await storage.uploadProductImage(file.buffer);
  await rememberImageMeta(
    { imageKey: uploaded.image_key, thumbKey: uploaded.thumb_key },
    uploaded,
  );
  return uploaded;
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

function duplicateProductCodeError(kodeProduk) {
  const message = `Kode produk '${kodeProduk}' sudah terdaftar. Gunakan kode produk lain.`;
  return new AppError(message, 'CONFLICT', 409, null, [
    { field: 'kode_produk', message },
  ]);
}

async function createProduct(payload, actorCtx = null) {
  const duplicate = await productRepo.findProductByKode(payload.kode_produk);
  if (duplicate) {
    throw duplicateProductCodeError(payload.kode_produk);
  }
  const image = await resolveImageForSave(payload.image_url, null);
  let created;
  try {
    created = await productRepo.createProduct({
      ...payload,
      id: crypto.randomUUID(),
      image_key: image.image_key,
      image_url: image.image_url,
    });
  } catch (err) {
    if (err && (err.code === '23505' || err.errno === 1062 || err.code === 'ER_DUP_ENTRY')) {
      throw duplicateProductCodeError(payload.kode_produk);
    }
    throw err;
  }

  await invalidateProductListCache();

  const actor = normalizeActor(actorCtx);
  await writeAuditLog({
    actorId: actor.actorId,
    action: 'product.create',
    entityType: 'product',
    entityId: created.id,
    before: null,
    after: {
      kode_produk: created.kode_produk,
      nama: created.nama,
      kategori: created.kategori,
      satuan: created.satuan,
      harga_katalog: created.harga_katalog,
      stok_tersedia: created.stok_tersedia,
      image_key: created.image_key,
    },
    ip: actor.ip,
  });

  return created;
}


async function updateProduct(id, fields) {
  const found = await productRepo.findProductById(id);
  if (!found) {
    throw new AppError('Produk tidak ditemukan di katalog.', 'NOT_FOUND', 404);
  }
  const normalized = { ...fields };
  delete normalized.image_key; // image_key hanya diturunkan dari URL yang diterbitkan storage
  if (
    normalized.kode_produk !== undefined &&
    normalized.kode_produk.toLowerCase() !== String(found.kode_produk || '').toLowerCase()
  ) {
    const duplicate = await productRepo.findProductByKode(normalized.kode_produk, id);
    if (duplicate) {
      throw new AppError(
        `Kode produk "${normalized.kode_produk}" sudah digunakan produk lain.`,
        'VALIDATION_ERROR',
        400,
      );
    }
  }

  // AC-09.6: `image_url: null` = hapus foto; object + metadata dihapus setelah commit.
  let pendingOldImage = null;
  if (normalized.image_url === null) {
    normalized.image_url = DEFAULT_IMAGE_URL;
    normalized.image_key = null;
    pendingOldImage = imageKeysFromKey(found.image_key);
  } else if (normalized.image_url !== undefined) {
    const incoming = String(normalized.image_url ?? '').trim();
    const sameAsCurrent = incoming === String(found.image_url || '');
    const image = await resolveImageForSave(incoming, DEFAULT_IMAGE_URL);
    normalized.image_url = image.image_url;
    if (image.image_key) {
      normalized.image_key = image.image_key;
      if (found.image_key && found.image_key !== image.image_key) {
        // Ganti foto: object baru sudah terverifikasi HEAD sebelum object lama dilepas.
        pendingOldImage = imageKeysFromKey(found.image_key);
      }
    } else if (sameAsCurrent) {
      delete normalized.image_key; // URL tidak berubah: jangan sentuh object yang sedang dipakai
    } else {
      normalized.image_key = null;
      pendingOldImage = imageKeysFromKey(found.image_key);
    }
  }

  let updated;
  try {
    updated = await productRepo.updateProduct(id, normalized);
  } catch (err) {
    if (err && (err.code === '23505' || err.errno === 1062 || err.code === 'ER_DUP_ENTRY')) {
      throw new AppError(
        'Produk dengan kode/nama ini sudah terdaftar. Gunakan nilai lain.',
        'CONFLICT',
        409,
      );
    }
    throw err;
  }

  await invalidateProductListCache();
  await releaseStoredImage(pendingOldImage);
  return updated;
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

  // FK transaction_items.product_id = RESTRICT: pelanggaran 23503 tetap 409 tanpa merusak data.
  try {
    await productRepo.deleteProduct(id);
  } catch (err) {
    if (err && (err.code === '23503' || err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2')) {
      throw new AppError(
        `Produk "${found.nama}" tidak dapat dihapus karena masih digunakan pada riwayat transaksi POS.`,
        'CONFLICT',
        409,
        { dependency: 'transaction_items' },
      );
    }
    throw err;
  }

  // Setelah DB commit: lepas object gambar + metadata cache (M-08).
  await invalidateProductListCache();
  await releaseStoredImage(imageKeysFromKey(found.image_key));

  return {
    deleted_id: id,
    kode_produk: found.kode_produk,
    nama: found.nama,
  };
}

module.exports = {
  getProductsPage,
  getProductById,
  uploadImage,
  createProduct,
  updateProduct,
  deleteProduct,
};

