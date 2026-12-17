const { query, withTransaction } = require('../config/db');
const { calculateHpp } = require('../utils/hppCalculator');

function mapRecipeRow(row, items = []) {
  const mappedItems = items.map((it) => ({
    id: it.id,
    recipe_id: it.recipe_id,
    material_id: it.material_id,
    nama: it.material_nama,
    satuan: it.satuan,
    harga_wma: Number(it.harga_rata_rata_tertimbang || 0),
    pemakaian_qty: Number(it.pemakaian_qty || 0),
    susut_persen: Number(it.susut_persen || 0),
    jumlah_celup: Number(it.jumlah_celup || 1),
  }));

  const recipeBase = {
    id: row.id,
    product_id: row.product_id,
    product_nama: row.product_nama || '',
    product_kategori: row.product_kategori || '',
    nama_resep: row.nama_resep,
    yield_qty: Number(row.yield_qty),
    m_target: Number(row.m_target),
    m_canting: Number(row.m_canting),
    u_canting: Number(row.u_canting),
    u_warna: Number(row.u_warna),
    u_lorod: Number(row.u_lorod),
    biaya_energi: Number(row.biaya_energi),
    biaya_kemasan: Number(row.biaya_kemasan),
    nilai_perolehan: Number(row.nilai_perolehan),
    nilai_sisa: Number(row.nilai_sisa),
    umur_pakai: Number(row.umur_pakai),
    alokasi_alat: Number(row.alokasi_alat),
    hpp_unit_snapshot: Number(row.hpp_unit_snapshot),
    harga_saran_snapshot: Number(row.harga_saran_snapshot),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  let liveCalc = null;
  if (mappedItems.length > 0) {
    liveCalc = calculateHpp({
      ...recipeBase,
      items: mappedItems,
    });
  }

  return {
    ...recipeBase,
    items: mappedItems,
    breakdown: liveCalc,
  };
}

async function listRecipes() {
  const { rows: recipeRows } = await query(
    `SELECT r.*, p.nama AS product_nama, p.kategori AS product_kategori
     FROM hpp_recipes r
     JOIN products p ON p.id = r.product_id
     ORDER BY r.updated_at DESC, r.nama_resep ASC`,
  );

  const { rows: itemRows } = await query(
    `SELECT i.*, m.nama AS material_nama, m.satuan, m.harga_rata_rata_tertimbang
     FROM hpp_recipe_items i
     JOIN materials m ON m.id = i.material_id
     ORDER BY i.created_at ASC`,
  );

  const byRecipe = new Map();
  for (const item of itemRows) {
    if (!byRecipe.has(item.recipe_id)) {
      byRecipe.set(item.recipe_id, []);
    }
    byRecipe.get(item.recipe_id).push(item);
  }

  return recipeRows.map((row) => mapRecipeRow(row, byRecipe.get(row.id) || []));
}

async function findRecipeById(id) {
  const { rows: recipeRows } = await query(
    `SELECT r.*, p.nama AS product_nama, p.kategori AS product_kategori
     FROM hpp_recipes r
     JOIN products p ON p.id = r.product_id
     WHERE r.id = $1
     LIMIT 1`,
    [id],
  );
  if (!recipeRows[0]) return null;

  const { rows: itemRows } = await query(
    `SELECT i.*, m.nama AS material_nama, m.satuan, m.harga_rata_rata_tertimbang
     FROM hpp_recipe_items i
     JOIN materials m ON m.id = i.material_id
     WHERE i.recipe_id = $1
     ORDER BY i.created_at ASC`,
    [id],
  );

  return mapRecipeRow(recipeRows[0], itemRows);
}

// Controlled denormalization (DATABASE §3.4): snapshot HPP produk mengikuti resep terbaru, di dalam transaksi yang sama.
async function updateProductSnapshot(executor, productId, hppUnit, hargaSaran) {
  const exec = executor || { query };
  await exec.query(
    `UPDATE products
     SET hpp_unit_snapshot = $1, harga_saran_snapshot = $2
     WHERE id = $3`,
    [hppUnit, hargaSaran, productId],
  );
}

async function findRecipeByProductId(productId) {
  const { rows } = await query(
    `SELECT id, product_id, nama_resep
     FROM hpp_recipes
     WHERE product_id = $1
     LIMIT 1`,
    [productId],
  );
  return rows[0] || null;
}

async function createRecipe(recipePayload, recipeItems) {
  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO hpp_recipes (
        id, product_id, nama_resep, yield_qty, m_target, m_canting, u_canting, u_warna, u_lorod,
        biaya_energi, biaya_kemasan, nilai_perolehan, nilai_sisa, umur_pakai, alokasi_alat,
        hpp_unit_snapshot, harga_saran_snapshot
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        recipePayload.id,
        recipePayload.product_id,
        recipePayload.nama_resep,
        recipePayload.yield_qty,
        recipePayload.m_target,
        recipePayload.m_canting,
        recipePayload.u_canting,
        recipePayload.u_warna,
        recipePayload.u_lorod,
        recipePayload.biaya_energi,
        recipePayload.biaya_kemasan,
        recipePayload.nilai_perolehan,
        recipePayload.nilai_sisa,
        recipePayload.umur_pakai,
        recipePayload.alokasi_alat,
        recipePayload.hpp_unit_snapshot,
        recipePayload.harga_saran_snapshot,
      ],
    );

    for (const item of recipeItems) {
      await tx.query(
        `INSERT INTO hpp_recipe_items (id, recipe_id, material_id, pemakaian_qty, susut_persen, jumlah_celup)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [item.id, recipePayload.id, item.material_id, item.pemakaian_qty, item.susut_persen, item.jumlah_celup],
      );
    }

    await updateProductSnapshot(
      tx,
      recipePayload.product_id,
      recipePayload.hpp_unit_snapshot,
      recipePayload.harga_saran_snapshot,
    );
  });

  return findRecipeById(recipePayload.id);
}

async function updateRecipe(id, recipePayload, recipeItems) {
  await withTransaction(async (tx) => {
    await tx.query(
      `UPDATE hpp_recipes SET
        product_id = $1, nama_resep = $2, yield_qty = $3, m_target = $4, m_canting = $5,
        u_canting = $6, u_warna = $7, u_lorod = $8, biaya_energi = $9, biaya_kemasan = $10,
        nilai_perolehan = $11, nilai_sisa = $12, umur_pakai = $13, alokasi_alat = $14,
        hpp_unit_snapshot = $15, harga_saran_snapshot = $16, updated_at = CURRENT_TIMESTAMP
      WHERE id = $17`,
      [
        recipePayload.product_id,
        recipePayload.nama_resep,
        recipePayload.yield_qty,
        recipePayload.m_target,
        recipePayload.m_canting,
        recipePayload.u_canting,
        recipePayload.u_warna,
        recipePayload.u_lorod,
        recipePayload.biaya_energi,
        recipePayload.biaya_kemasan,
        recipePayload.nilai_perolehan,
        recipePayload.nilai_sisa,
        recipePayload.umur_pakai,
        recipePayload.alokasi_alat,
        recipePayload.hpp_unit_snapshot,
        recipePayload.harga_saran_snapshot,
        id,
      ],
    );

    await tx.query('DELETE FROM hpp_recipe_items WHERE recipe_id = $1', [id]);
    for (const item of recipeItems) {
      await tx.query(
        `INSERT INTO hpp_recipe_items (id, recipe_id, material_id, pemakaian_qty, susut_persen, jumlah_celup)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [item.id, id, item.material_id, item.pemakaian_qty, item.susut_persen, item.jumlah_celup],
      );
    }

    await updateProductSnapshot(
      tx,
      recipePayload.product_id,
      recipePayload.hpp_unit_snapshot,
      recipePayload.harga_saran_snapshot,
    );
  });

  return findRecipeById(id);
}

async function syncRecipeSnapshotsForMaterials(executor, materialIds) {
  const exec = executor || { query };
  const uniqueMatIds = [...new Set(Array.from(materialIds || []).filter(Boolean))];
  if (uniqueMatIds.length === 0) return [];

  const placeholders = uniqueMatIds.map((_, index) => `$${index + 1}`).join(', ');
  const { rows: recipeIdRows } = await exec.query(
    `SELECT DISTINCT recipe_id FROM hpp_recipe_items WHERE material_id IN (${placeholders})`,
    uniqueMatIds,
  );
  if (recipeIdRows.length === 0) return [];

  const synced = [];
  for (const r of recipeIdRows) {
    const recipeId = r.recipe_id;
    const { rows: recipeRows } = await exec.query(
      `SELECT r.*, p.nama AS product_nama, p.kategori AS product_kategori
       FROM hpp_recipes r
       JOIN products p ON p.id = r.product_id
       WHERE r.id = $1
       LIMIT 1`,
      [recipeId],
    );
    if (!recipeRows[0]) continue;

    const { rows: itemRows } = await exec.query(
      `SELECT i.*, m.nama AS material_nama, m.satuan, m.harga_rata_rata_tertimbang
       FROM hpp_recipe_items i
       JOIN materials m ON m.id = i.material_id
       WHERE i.recipe_id = $1
       ORDER BY i.created_at ASC`,
      [recipeId],
    );
    if (itemRows.length === 0) continue;

    const mapped = mapRecipeRow(recipeRows[0], itemRows);
    if (!mapped.breakdown) continue;

    await exec.query(
      `UPDATE hpp_recipes
       SET hpp_unit_snapshot = $1, harga_saran_snapshot = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [mapped.breakdown.hpp_unit, mapped.breakdown.harga_saran, recipeId],
    );
    await updateProductSnapshot(
      exec,
      mapped.product_id,
      mapped.breakdown.hpp_unit,
      mapped.breakdown.harga_saran,
    );
    synced.push({
      recipe_id: recipeId,
      product_id: mapped.product_id,
      hpp_unit_snapshot: mapped.breakdown.hpp_unit,
      harga_saran_snapshot: mapped.breakdown.harga_saran,
    });
  }
  return synced;
}

async function deleteRecipeAtomic(id) {
  let deletedRows = 0;
  await withTransaction(async (tx) => {
    await tx.query('DELETE FROM hpp_recipe_items WHERE recipe_id = $1', [id]);
    const { rowCount } = await tx.query('DELETE FROM hpp_recipes WHERE id = $1', [id]);
    deletedRows = rowCount;
  });
  return deletedRows;
}

module.exports = {
  listRecipes,
  findRecipeById,
  findRecipeByProductId,
  createRecipe,
  updateRecipe,
  updateProductSnapshot,
  syncRecipeSnapshotsForMaterials,
  deleteRecipeAtomic,
};
