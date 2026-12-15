const { sendError, AppError } = require('../utils/response');

function notFoundHandler(req, res) {
  return sendError(
    res,
    `Endpoint ${req.method} ${req.originalUrl.split('?')[0]} tidak ditemukan.`,
    'NOT_FOUND',
    404,
  );
}

function errorHandler(err, req, res, _next) {
  const requestId = req.requestId || res.locals?.requestId || null;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      console.error(JSON.stringify({ level: 'error', scope: 'api', request_id: requestId, code: err.code }));
    }
    return sendError(res, err.message, err.code, err.statusCode, { errors: err.errors, data: err.data });
  }

  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return sendError(
      res,
      'Ukuran file melebihi batas maksimal unggahan. Kompres gambar atau unggah file yang lebih kecil.',
      'FILE_TOO_LARGE',
      413,
    );
  }

  if (err && err.code === 'LIMIT_UNEXPECTED_FILE') {
    return sendError(
      res,
      'Berkas yang diunggah tidak didukung oleh endpoint ini.',
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
  }

  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err))) {
    return sendError(res, 'Format body permintaan bukan JSON yang valid.', 'VALIDATION_ERROR', 400);
  }

  if (err && (err.code === '23505' || err.errno === 1062 || err.code === 'ER_DUP_ENTRY')) {
    return sendError(res, 'Data sudah ada. Gunakan data yang belum terdaftar.', 'CONFLICT', 409);
  }

  if (
    err
    && (err.code === '23503'
      || err.errno === 1451
      || err.code === 'ER_ROW_IS_REFERENCED_2'
      || err.code === 'ER_NO_REFERENCED_ROW_2')
  ) {
    return sendError(
      res,
      'Data masih terhubung dengan transaksi POS atau resep HPP aktif sehingga tidak dapat dihapus langsung.',
      'CONFLICT',
      409,
    );
  }

  // Detail teknis hanya ke log server (K14); klien hanya menerima pesan aman.
  console.error(JSON.stringify({
    level: 'error',
    scope: 'api',
    request_id: requestId,
    code: 'INTERNAL_ERROR',
    name: err?.name || 'Error',
    error_code: err?.code || 'UNKNOWN',
    message: String(err?.message || 'unexpected error').slice(0, 300),
  }));
  return sendError(
    res,
    'Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi.',
    'INTERNAL_ERROR',
    500,
  );
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
