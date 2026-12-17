/**
 * Klasifikasi pelanggaran integritas PostgreSQL/MySQL agar dipetakan ke 409 CONFLICT.
 * `23001` (restrict_violation) muncul saat FK ON DELETE RESTRICT, bukan hanya `23503`.
 */
const FK_VIOLATION_CODES = new Set(['23503', '23001', 'ER_ROW_IS_REFERENCED_2', 'ER_NO_REFERENCED_ROW_2']);
const UNIQUE_VIOLATION_CODES = new Set(['23505', 'ER_DUP_ENTRY']);

function isForeignKeyViolation(err) {
  if (!err) return false;
  return FK_VIOLATION_CODES.has(err.code) || err.errno === 1451 || err.errno === 1216;
}

function isUniqueViolation(err) {
  if (!err) return false;
  return UNIQUE_VIOLATION_CODES.has(err.code) || err.errno === 1062;
}

module.exports = { isForeignKeyViolation, isUniqueViolation };
