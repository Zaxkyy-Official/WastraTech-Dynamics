const { query } = require('../config/db');

// Snapshot HPP dibaca dari resep terbaru (sumber sinkronisasi T-F3-01), bukan kolom products yang belum diisi.
const PRODUCT_COLUMNS = `
      p.id, p.kode_produk, p.nama, p.kategori, p.harga_katalog, p.satuan,
      p.stok_tersedia, p.data_origin, p.image_key, p.image_url, p.created_at, p.updated_at,
      COALESCE(p.hpp_unit_snapshot, snap.hpp_unit_snapshot) AS hpp_unit_snapshot,
      COALESCE(p.harga_saran_snapshot, snap.harga_saran_snapshot) AS harga_saran_snapshot`;

const PRODUCT_FROM = `
    FROM products p
    LEFT JOIN LATERAL (
      SELECT r.hpp_unit_snapshot, r.harga_saran_snapshot
      FROM hpp_recipes r
      WHERE r.product_id = p.id
      ORDER BY r.updated_at DESC
      LIMIT 1
    ) snap ON TRUE`;

// K9: hanya kolom di whitelist ini yang boleh masuk ORDER BY.
const SORT_COLUMNS = Object.freeze({
  kode_produk: 'p.kode_produk',
  nama: 'p.nama',
  kategori: 'p.kategori',
  harga_katalog: 'p.harga_katalog',
  stok_tersedia: 'p.stok_tersedia',
  created_at: 'p.created_at',
  updated_at: 'p.updated_at',
});

const PRODUCT_SORT_FIELDS = Object.freeze(Object.keys(SORT_COLUMNS));
const DEFAULT_ORDER_BY = 'p.kategori ASC, p.nama ASC';
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function mapProduct(row) {
  return {
    id: row.id,
    kode_produk: row.kode_produk,
    nama: row.nama,
    kategori: row.kategori,
    harga_katalog: Number(row.harga_katalog || 0),
    satuan: row.satuan,
    stok_tersedia: Number(row.stok_tersedia || 0),
    data_origin: row.data_origin,
    image_key: row.image_key || null,
    image_url: row.image_url,
    hpp_unit_snapshot:
      row.hpp_unit_snapshot !== null && row.hpp_unit_snapshot !== undefined
        ? Number(row.hpp_unit_snapshot)
        : null,
    harga_saran_snapshot:
      row.harga_saran_snapshot !== null && row.harga_saran_snapshot !== undefined
        ? Number(row.harga_saran_snapshot)
        : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function buildFilters({ kategori, q, stok } = {}) {
  const conditions = [];
  const params = [];

  if (kategori && kategori !== 'Semua Kategori') {
    params.push(kategori);
    conditions.push(`p.kategori = $${params.length}`);
  }

  const keyword = String(q || '').trim();
  if (keyword) {
    params.push(`%${keyword}%`);
    conditions.push(`(p.kode_produk ILIKE $${params.length} OR p.nama ILIKE $${params.length})`);
  }

  if (stok === 'habis') conditions.push('p.stok_tersedia <= 0');
  else if (stok === 'tersedia') conditions.push('p.stok_tersedia > 0');

  return { whereSql: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

// Field di luar whitelist diabaikan di sini; service yang menolak nilai tak dikenal dengan 400 (K9).
function buildOrderBy(sort) {
  const tokens = String(sort || '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  const parts = [];
  for (const token of tokens) {
    const descending = token.startsWith('-');
    const column = SORT_COLUMNS[descending ? token.slice(1) : token];
    if (column) parts.push(`${column} ${descending ? 'DESC' : 'ASC'}`);
  }
  return parts.length ? parts.join(', ') : DEFAULT_ORDER_BY;
}

function normalizePagination({ page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(limit, 10) || DEFAULT_LIMIT));
  return { page: safePage, limit: safeLimit };
}

async function listProducts(filters = {}) {
  const { whereSql, params } = buildFilters(filters);
  const { rows } = await query(
    `SELECT ${PRODUCT_COLUMNS} ${PRODUCT_FROM} ${whereSql} ORDER BY ${buildOrderBy(filters.sort)}`,
    params,
  );
  return rows.map(mapProduct);
}

// Pagination: `total` dihitung terpisah dari baris halaman (DATABASE §5 pola query).
async function listProductsPage(filters = {}) {
  const { page, limit } = normalizePagination(filters);
  const { whereSql, params } = buildFilters(filters);
  const offset = (page - 1) * limit;

  const [listResult, countResult] = await Promise.all([
    query(
      `SELECT ${PRODUCT_COLUMNS} ${PRODUCT_FROM} ${whereSql}
       ORDER BY ${buildOrderBy(filters.sort)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*)::int AS total FROM products p ${whereSql}`, params),
  ]);

  return {
    items: listResult.rows.map(mapProduct),
    total: Number(countResult.rows[0]?.total || 0),
    page,
    limit,
  };
}

async function findProductById(id) {
  const { rows } = await query(
    `SELECT ${PRODUCT_COLUMNS} ${PRODUCT_FROM} WHERE p.id = $1 LIMIT 1`,
    [id],
  );
  return rows[0] ? mapProduct(rows[0]) : null;
}

// Cek duplikat case-insensitive tanpa memuat seluruh katalog.
async function findProductByKode(kode, excludeId = null) {
  const params = [kode];
  let excludeSql = '';
  if (excludeId) {
    params.push(excludeId);
    excludeSql = 'AND p.id <> $2';
  }
  const { rows } = await query(
    `SELECT ${PRODUCT_COLUMNS} ${PRODUCT_FROM}
     WHERE LOWER(p.kode_produk) = LOWER($1) ${excludeSql}
     LIMIT 1`,
    params,
  );
  return rows[0] ? mapProduct(rows[0]) : null;
}

async function createProduct(payload) {
  await query(
    `INSERT INTO products (
       id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin, image_key, image_url
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      payload.id,
      payload.kode_produk,
      payload.nama,
      payload.kategori,
      payload.harga_katalog,
      payload.satuan,
      payload.stok_tersedia,
      payload.data_origin,
      payload.image_key,
      payload.image_url,
    ],
  );
  return findProductById(payload.id);
}

async function updateProduct(id, fields) {
  const allowed = [
    'kode_produk',
    'nama',
    'kategori',
    'harga_katalog',
    'satuan',
    'stok_tersedia',
    'image_key',
    'image_url',
  ];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      params.push(fields[key]);
      sets.push(`${key} = $${params.length}`);
    }
  }
  if (sets.length === 0) return findProductById(id);
  params.push(id);
  await query(`UPDATE products SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return findProductById(id);
}

async function findProductRecipes(productId) {
  const { rows } = await query(
    `SELECT id, nama_resep, yield_qty, m_target, hpp_unit_snapshot, harga_saran_snapshot, updated_at
     FROM hpp_recipes
     WHERE product_id = $1
     ORDER BY updated_at DESC`,
    [productId],
  );
  return rows.map((r) => ({
    id: r.id,
    nama_resep: r.nama_resep,
    yield_qty: Number(r.yield_qty || 0),
    m_target: Number(r.m_target || 0),
    hpp_unit_snapshot: Number(r.hpp_unit_snapshot || 0),
    harga_saran_snapshot: Number(r.harga_saran_snapshot || 0),
    updated_at: r.updated_at,
  }));
}

async function countProductTransactions(productId) {
  const { rows } = await query(
    'SELECT COUNT(*)::int AS total FROM transaction_items WHERE product_id = $1',
    [productId],
  );
  return Number(rows[0]?.total || 0);
}

async function deleteProduct(id) {
  const { rowCount } = await query('DELETE FROM products WHERE id = $1', [id]);
  return rowCount;
}

module.exports = {
  listProducts,
  listProductsPage,
  findProductById,
  findProductByKode,
  createProduct,
  updateProduct,
  findProductRecipes,
  countProductTransactions,
  deleteProduct,
  PRODUCT_SORT_FIELDS,
};

