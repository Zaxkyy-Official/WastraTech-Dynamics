const { sendError } = require('../utils/response');

function notFoundHandler(req, res) {
  return sendError(
    res,
    `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`,
    'NOT_FOUND',
    404,
  );
}

function errorHandler(err, _req, res, _next) {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return sendError(
      res,
      'Ukuran file melebihi batas maksimal unggahan. Kompres gambar atau unggah file yang lebih kecil.',
      'VALIDATION_ERROR',
      400,
    );
  }

  if (err && (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === '23503')) {
    return sendError(
      res,
      'Data masih terhubung dengan transaksi POS atau resep HPP aktif sehingga tidak dapat dihapus langsung.',
      'CONFLICT',
      409,
    );
  }

  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message =
    err.message ||
    'Terjadi kendala pada server. Periksa koneksi database atau muat ulang halaman.';

  return sendError(res, message, code, statusCode, err.data || null);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
