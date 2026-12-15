/** Error domain seragam (API_CONTRACT §5.5): service melempar AppError, errorHandler memetakan. */
class AppError extends Error {
  constructor(message, code = 'INTERNAL_ERROR', statusCode = 500, data = null, errors = null) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.data = data;
    this.errors = Array.isArray(errors) ? errors : null;
  }
}

module.exports = { AppError };