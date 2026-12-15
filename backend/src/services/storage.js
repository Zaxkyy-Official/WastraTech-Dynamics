const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const env = require('../config/env');
const { AppError } = require('../utils/response');

const MAX_PRODUCT_BYTES = 3 * 1024 * 1024;
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 6000;
const THUMB_SIZE = 400;
const MAX_PRESIGN_SECONDS = 300;
// Bukti nota TIDAK boleh berada di folder statis `/uploads` (H-04): simpan di root privat terpisah.
const LOCAL_ROOT = path.resolve(__dirname, '../../uploads');
const LOCAL_PRIVATE_ROOT = path.resolve(__dirname, '../../private-uploads');
const SAFE_KEY = /^(products|receipts)\/[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const RECEIPT_KEY = /^receipts\/[A-Za-z0-9][A-Za-z0-9._-]*\.webp$/;

let s3Client = null;

function toStorageError(err) {
  if (err instanceof AppError) return err;
  // Jangan pernah mencetak message/URL/kredensial; cukup kode error SDK.
  console.error(JSON.stringify({ level: 'error', scope: 'storage', code: err?.code || err?.name || 'UNKNOWN' }));
  return new AppError('Layanan penyimpanan berkas sedang tidak tersedia.', 'STORAGE_ERROR', 503);
}

function localPath(key) {
  if (!SAFE_KEY.test(key) || key.includes('..')) {
    throw new AppError('Key penyimpanan tidak valid.', 'VALIDATION_ERROR', 400);
  }
  const root = key.startsWith('receipts/') ? LOCAL_PRIVATE_ROOT : LOCAL_ROOT;
  return path.join(root, key);
}

function publicUrl(key) {
  const { publicBaseUrl, endpoint, bucket } = env.storage.s3;
  if (publicBaseUrl) return `${String(publicBaseUrl).replace(/\/$/, '')}/${key}`;
  return `${String(endpoint || '').replace(/\/$/, '')}/${bucket}/${key}`;
}

function getS3Client() {
  if (env.storage.driver !== 's3') {
    throw new AppError('Driver penyimpanan aktif bukan S3.', 'STORAGE_ERROR', 503);
  }
  if (s3Client) return s3Client;
  const { endpoint, region, bucket, accessKeyId, secretAccessKey, forcePathStyle } = env.storage.s3;
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
    throw toStorageError({ code: 'S3_CONFIG_INCOMPLETE' });
  }
  s3Client = new S3Client({
    region,
    endpoint,
    forcePathStyle,
    credentials: { accessKeyId, secretAccessKey },
  });
  return s3Client;
}

// Magic bytes asli; Content-Type/ekstensi klien tidak dipercaya.
function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.subarray(0, 8).equals(png)) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function fileTooLarge(maxBytes) {
  return new AppError(
    `Ukuran berkas melebihi batas maksimal ${Math.floor(maxBytes / (1024 * 1024))} MB.`,
    'FILE_TOO_LARGE',
    413,
    { max_bytes: maxBytes },
  );
}

function unsupportedImage() {
  return new AppError(
    'Format berkas tidak didukung atau bukan gambar JPG/PNG/WEBP asli.',
    'UNSUPPORTED_MEDIA_TYPE',
    415,
  );
}

async function decodeImage(buffer, maxBytes) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Berkas gambar kosong.', 'VALIDATION_ERROR', 400);
  }
  if (buffer.length > maxBytes) throw fileTooLarge(maxBytes);
  const mime = sniffImage(buffer);
  if (!mime) throw unsupportedImage();

  const image = sharp(buffer, { limitInputPixels: MAX_DIMENSION * MAX_DIMENSION });
  let metadata;
  try {
    metadata = await image.metadata();
  } catch (_) {
    throw unsupportedImage();
  }
  if (!metadata.width || !metadata.height) throw unsupportedImage();
  if (metadata.width > MAX_DIMENSION || metadata.height > MAX_DIMENSION) {
    throw new AppError(
      `Dimensi gambar maksimal ${MAX_DIMENSION}×${MAX_DIMENSION} piksel.`,
      'VALIDATION_ERROR',
      400,
    );
  }
  return { image, mime, metadata };
}

async function transformProductImage(buffer) {
  const { image } = await decodeImage(buffer, MAX_PRODUCT_BYTES);
  try {
    // Tanpa withMetadata(): EXIF (GPS/perangkat) dibuang; rotate() menghormati orientasi sebelum dibuang.
    const imageResult = await image
      .clone()
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumbResult = await sharp(buffer, { limitInputPixels: MAX_DIMENSION * MAX_DIMENSION })
      .rotate()
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'cover', position: 'centre' })
      .webp({ quality: 78 })
      .toBuffer({ resolveWithObject: true });
    return {
      image: imageResult.data,
      thumb: thumbResult.data,
      width: imageResult.info.width,
      height: imageResult.info.height,
      sizeBytes: imageResult.data.length,
      mime: 'image/webp',
    };
  } catch (_) {
    throw new AppError('Gagal memproses gambar menjadi WEBP.', 'VALIDATION_ERROR', 400);
  }
}

async function putLocal(key, data) {
  const target = localPath(key);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.writeFile(target, data);
}

async function putS3(key, data, cacheControl) {
  const { bucket } = env.storage.s3;
  await getS3Client().send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: data,
    ContentType: 'image/webp',
    CacheControl: cacheControl,
  }));
}

async function uploadProductImage(buffer, { previousKeys = [] } = {}) {
  const processed = await transformProductImage(buffer);
  const id = crypto.randomUUID();
  const imageKey = `products/${id}.webp`;
  const thumbKey = `products/thumb/${id}.webp`;

  try {
    if (env.storage.driver === 's3') {
      const cacheControl = 'public, max-age=31536000, immutable';
      await putS3(imageKey, processed.image, cacheControl);
      await putS3(thumbKey, processed.thumb, cacheControl);
    } else {
      await putLocal(imageKey, processed.image);
      await putLocal(thumbKey, processed.thumb);
    }
  } catch (err) {
    // M-08: bersihkan object parsial agar tidak jadi orphan.
    await Promise.allSettled([
      deleteObject(imageKey).catch(() => null),
      deleteObject(thumbKey).catch(() => null),
    ]);
    throw toStorageError(err);
  }

  const verified = (await verifyObjectExists(imageKey)) && (await verifyObjectExists(thumbKey));
  if (!verified) {
    await Promise.allSettled([
      deleteObject(imageKey).catch(() => null),
      deleteObject(thumbKey).catch(() => null),
    ]);
    throw toStorageError({ code: 'STORAGE_VERIFY_FAILED' });
  }

  // Anti kehilangan: object lama dihapus hanya setelah object baru terverifikasi HEAD.
  await Promise.all(
    previousKeys
      .filter(Boolean)
      .map((key) => deleteObject(key).catch(() => null)),
  );

  const imageUrl = env.storage.driver === 's3'
    ? publicUrl(thumbKey)
    : `/uploads/${thumbKey}`;

  return {
    image_url: imageUrl,
    image_key: imageKey,
    thumb_key: thumbKey,
    mime_type: processed.mime,
    size_bytes: processed.sizeBytes,
    width: processed.width,
    height: processed.height,
  };
}

async function transformReceiptImage(buffer) {
  const { image } = await decodeImage(buffer, MAX_RECEIPT_BYTES);
  try {
    const result = await image
      .clone()
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { image: result.data, sizeBytes: result.data.length, mime: 'image/webp' };
  } catch (_) {
    throw new AppError('Gagal memproses gambar bukti.', 'VALIDATION_ERROR', 400);
  }
}

async function uploadPrivateReceipt(buffer) {
  const processed = await transformReceiptImage(buffer);
  const key = `receipts/${crypto.randomUUID()}.webp`;

  try {
    if (env.storage.driver === 's3') {
      await putS3(key, processed.image, 'private, max-age=300');
    } else {
      await putLocal(key, processed.image);
    }
  } catch (err) {
    await deleteObject(key).catch(() => null);
    throw toStorageError(err);
  }

  if (!(await verifyObjectExists(key))) {
    await deleteObject(key).catch(() => null);
    throw toStorageError({ code: 'STORAGE_VERIFY_FAILED' });
  }

  return { key, mime_type: processed.mime, size_bytes: processed.sizeBytes };
}

async function verifyObjectExists(key) {
  localPath(key);
  if (env.storage.driver === 's3') {
    try {
      await getS3Client().send(new HeadObjectCommand({ Bucket: env.storage.s3.bucket, Key: key }));
      return true;
    } catch (err) {
      const status = err?.$metadata?.httpStatusCode;
      const code = err?.name || err?.Code || err?.code;
      if (status === 404 || code === 'NotFound' || code === 'NoSuchKey') return false;
      throw toStorageError(err);
    }
  }
  return fs.promises
    .stat(localPath(key))
    .then(() => true)
    .catch((err) => {
      if (err.code === 'ENOENT') return false;
      throw toStorageError(err);
    });
}

async function unlinkLocal(target, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await fs.promises.unlink(target);
      return true;
    } catch (err) {
      if (err.code === 'ENOENT') return false;
      // Windows dapat menahan handle sebentar (EBUSY/EPERM) setelah sharp membaca berkas.
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        continue;
      }
      throw err;
    }
  }
  return false;
}

async function deleteObject(key) {
  localPath(key);
  if (env.storage.driver === 's3') {
    await getS3Client().send(new DeleteObjectCommand({ Bucket: env.storage.s3.bucket, Key: key }));
    return true;
  }
  return unlinkLocal(localPath(key)).catch((err) => {
    throw toStorageError(err);
  });
}

async function getPresignedReceiptUrl(key, expiresInSeconds = MAX_PRESIGN_SECONDS) {
  if (!RECEIPT_KEY.test(key)) {
    throw new AppError('Key bukti nota tidak valid.', 'VALIDATION_ERROR', 400);
  }
  const ttl = Math.min(Math.max(1, Number(expiresInSeconds) || MAX_PRESIGN_SECONDS), MAX_PRESIGN_SECONDS);
  if (env.storage.driver !== 's3') {
    // Local dev: tanpa presigned; UC-E08 memakai streaming terautentikasi via backend.
    return null;
  }
  try {
    const command = new GetObjectCommand({
      Bucket: env.storage.s3.bucket,
      Key: key,
      ResponseCacheControl: `private, max-age=${ttl}`,
    });
    return await getSignedUrl(getS3Client(), command, { expiresIn: ttl });
  } catch (err) {
    throw toStorageError(err);
  }
}

/**
 * Fallback authenticated streaming (STORAGE_DRIVER=local atau `?mode=stream`).
 * Pemanggil wajib sudah memverifikasi kepemilikan pengeluaran.
 */
async function createPrivateReceiptStream(key) {
  if (!RECEIPT_KEY.test(key)) {
    throw new AppError('Key bukti nota tidak valid.', 'VALIDATION_ERROR', 400);
  }
  if (env.storage.driver === 's3') {
    try {
      const response = await getS3Client().send(
        new GetObjectCommand({ Bucket: env.storage.s3.bucket, Key: key }),
      );
      return {
        stream: response.Body,
        content_type: response.ContentType || 'image/webp',
        content_length: response.ContentLength || null,
      };
    } catch (err) {
      const status = err?.$metadata?.httpStatusCode;
      const code = err?.name || err?.Code || err?.code;
      if (status === 404 || code === 'NoSuchKey' || code === 'NotFound') {
        throw new AppError('Bukti nota tidak ditemukan.', 'NOT_FOUND', 404);
      }
      throw toStorageError(err);
    }
  }

  const target = localPath(key);
  const stat = await fs.promises.stat(target).catch((err) => {
    if (err.code === 'ENOENT') {
      throw new AppError('Bukti nota tidak ditemukan.', 'NOT_FOUND', 404);
    }
    throw toStorageError(err);
  });
  return {
    stream: fs.createReadStream(target),
    content_type: 'image/webp',
    content_length: stat.size,
  };
}

module.exports = {
  uploadProductImage,
  uploadPrivateReceipt,
  deleteObject,
  verifyObjectExists,
  getPresignedReceiptUrl,
  createPrivateReceiptStream,
  sniffImage,
  MAX_PRODUCT_BYTES,
  MAX_RECEIPT_BYTES,
  MAX_DIMENSION,
  MAX_PRESIGN_SECONDS,
};

