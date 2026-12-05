function sendSuccess(res, data, message = 'Permintaan berhasil diproses.', statusCode = 200, code = 'OK') {
  return res.status(statusCode).json({
    status: 'success',
    data,
    message,
    code,
  });
}

function sendError(res, message, code = 'INTERNAL_ERROR', statusCode = 500, data = null) {
  return res.status(statusCode).json({
    status: 'error',
    data,
    message,
    code,
  });
}

class AppError extends Error {
  constructor(message, code = 'INTERNAL_ERROR', statusCode = 500, data = null) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.data = data;
  }
}

module.exports = {
  sendSuccess,
  sendError,
  AppError,
};
