/** 15 ApiCode resmi + OK (API_CONTRACT §2.3); satu sumber untuk backend & skrip kontrak. */
const API_CODES = new Set([
  'OK',
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'ACCOUNT_INACTIVE',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'FILE_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMITED',
  'AI_TIMEOUT',
  'AI_QUOTA_EXCEEDED',
  'AI_UNAVAILABLE',
  'OCR_LOW_CONFIDENCE',
  'STORAGE_ERROR',
  'INTERNAL_ERROR',
]);

module.exports = { API_CODES };