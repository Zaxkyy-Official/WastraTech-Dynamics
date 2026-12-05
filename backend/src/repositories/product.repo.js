const { query } = require('../config/db');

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
    image_url: row.image_url,
    hpp_unit_snapshot: row.hpp_unit_snapshot !== null && row.hpp_unit_snapshot !== undefined ? Number(row.hpp_unit_snapshot) : null,
    harga_saran_snapshot:
      row.harga_saran_snapshot !== null && row.harga_saran_snapshot !== undefined ? Number(row.harga_saran_snapshot) : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function listProducts({ kategori } = {}) {
  const params = [];
  let whereSql = '';
  if (kategori && kategori !== 'Semua Kategori') {
    whereSql = 'WHERE p.kategori = ?';
    params.push(kategori);
  }
  const sql = `
    SELECT
      p.id, p.kode_produk, p.nama, p.kategori, p.harga_katalog, p.satuan,
      p.stok_tersedia, p.data_origin, p.image_url, p.created_at, p.updated_at,
      (
        SELECT r.hpp_unit_snapshot
        FROM hpp_recipes r
        WHERE r.product_id = p.id
        ORDER BY r.updated_at DESC
        LIMIT 1
      ) AS hpp_unit_snapshot,
      (
        SELECT r.harga_saran_snapshot
        FROM hpp_recipes r
        WHERE r.product_id = p.id
        ORDER BY r.updated_at DESC
        LIMIT 1
      ) AS harga_saran_snapshot
    FROM products p
    ${whereSql}
    ORDER BY p.kategori ASC, p.nama ASC
  `;
  const { rows } = await query(sql, params);
  return rows.map(mapProduct);
}

async function findProductById(id) {
  const sql = `
    SELECT
      p.id, p.kode_produk, p.nama, p.kategori, p.harga_katalog, p.satuan,
      p.stok_tersedia, p.data_origin, p.image_url, p.created_at, p.updated_at,
      (
        SELECT r.hpp_unit_snapshot
        FROM hpp_recipes r
        WHERE r.product_id = p.id
        ORDER BY r.updated_at DESC
        LIMIT 1
      ) AS hpp_unit_snapshot,
      (
        SELECT r.harga_saran_snapshot
        FROM hpp_recipes r
        WHERE r.product_id = p.id
        ORDER BY r.updated_at DESC
        LIMIT 1
      ) AS harga_saran_snapshot
    FROM products p
    WHERE p.id = ?
    LIMIT 1
  `;
  const { rows } = await query(sql, [id]);
  return rows[0] ? mapProduct(rows[0]) : null;
}

async function createProduct(payload) {
  await query(
    `INSERT INTO products (id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.id,
      payload.kode_produk,
      payload.nama,
      payload.kategori,
      payload.harga_katalog,
      payload.satuan,
      payload.stok_tersedia,
      payload.data_origin,
      payload.image_url,
    ],
  );
  return findProductById(payload.id);
}

async function updateProduct(id, fields) {
  const allowed = ['kode_produk', 'nama', 'kategori', 'harga_katalog', 'satuan', 'stok_tersedia', 'image_url'];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      params.push(fields[key]);
    }
  }
  if (sets.length === 0) return findProductById(id);
  params.push(id);
  await query(`UPDATE products SET ${sets.join(', ')} WHERE id = ?`, params);
  return findProductById(id);
}

async function findProductRecipes(productId) {
  const { rows } = await query(
    `SELECT id, nama_resep, yield_qty, m_target, hpp_unit_snapshot, harga_saran_snapshot, updated_at
     FROM hpp_recipes
     WHERE product_id = ?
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
    'SELECT COUNT(*) AS total FROM transaction_items WHERE product_id = ?',
    [productId],
  );
  return Number(rows[0]?.total || 0);
}

async function deleteProduct(id) {
  const { rowCount } = await query('DELETE FROM products WHERE id = ?', [id]);
  return rowCount;
}

module.exports = {
  listProducts,
  findProductById,
  createProduct,
  updateProduct,
  findProductRecipes,
  countProductTransactions,
  deleteProduct,
};
