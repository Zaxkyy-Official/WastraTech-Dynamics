// Utilitas pagination & whitelist ORDER BY bersama (K9).

function normalizePagination({ page, limit } = {}, { defaultLimit = 50, maxLimit = 200 } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(
    maxLimit,
    Math.max(1, Number.parseInt(limit, 10) || defaultLimit),
  );
  return { page: safePage, limit: safeLimit };
}

function buildOrderBy(sort, sortColumns, defaultOrderBy, tieBreaker = null) {
  const tokens = String(sort || '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  const parts = [];
  for (const token of tokens) {
    const descending = token.startsWith('-');
    const field = descending ? token.slice(1) : token;
    const column = sortColumns[field];
    if (!column) continue;
    parts.push(`${column} ${descending ? 'DESC' : 'ASC'}`);
  }
  if (parts.length === 0) return defaultOrderBy;
  return tieBreaker ? `${parts.join(', ')}, ${tieBreaker}` : parts.join(', ');
}

module.exports = {
  normalizePagination,
  buildOrderBy,
};
