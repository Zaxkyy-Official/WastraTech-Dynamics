const { query, withTransaction } = require('../config/db');

function mapMaterial(row) {
  const stok = Number(row.stok_saat_ini || 0);
  const minStok = Number(row.stok_minimum || 0);
  return {
    id: row.id,
    kode_bahan: row.kode_bahan,
    nama: row.nama,
    kategori_bahan: row.kategori_bahan,
    satuan: row.satuan,
    stok_saat_ini: stok,
    stok_minimum: minStok,
    harga_rata_rata_tertimbang: Number(row.harga_rata_rata_tertimbang || 0),
    data_origin: row.data_origin,
    status_stok: stok <= minStok ? 'Stok Menipis' : 'Aman',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapPriceRow(row) {
  return {
    id: row.id,
    material_id: row.material_id,
    kode_bahan: row.kode_bahan || '',
    material_nama: row.material_nama || '',
    satuan: row.satuan || '',
    expense_id: row.expense_id,
    expense_kode: row.expense_kode || null,
    expense_toko: row.expense_toko || null,
    tanggal: row.tanggal,
    harga_per_satuan: Number(row.harga_per_satuan || 0),
    qty_beli: Number(row.qty_beli || 0),
    sumber: row.sumber,
    data_origin: row.data_origin,
    created_at: row.created_at,
  };
}

async function listMaterials() {
  const { rows } = await query(
    `SELECT id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum,
            harga_rata_rata_tertimbang, data_origin, created_at, updated_at
     FROM materials
     ORDER BY kategori_bahan ASC, nama ASC`,
  );
  return rows.map(mapMaterial);
}

async function findMaterialById(id) {
  const { rows } = await query(
    `SELECT id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum,
            harga_rata_rata_tertimbang, data_origin, created_at, updated_at
     FROM materials WHERE id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ? mapMaterial(rows[0]) : null;
}

async function findMaterialByNameFuzzy(nama, executor) {
  const exec = executor || { query };
  const target = String(nama || '').toLowerCase().trim();
  if (!target) return null;

  const { rows } = await exec.query(
    `SELECT id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum,
            harga_rata_rata_tertimbang, data_origin, created_at, updated_at
     FROM materials
     ORDER BY kategori_bahan ASC, nama ASC`,
  );
  const all = rows.map(mapMaterial);
  const targetWords = target.split(/\s+/).filter((w) => w.length >= 2);

  return (
    all.find((m) => m.nama.toLowerCase().trim() === target) ||
    all.find((m) => {
      const mName = m.nama.toLowerCase().trim();
      return mName.length >= 4 && target.includes(mName);
    }) ||
    all.find((m) => {
      const mName = m.nama.toLowerCase().trim();
      return target.length >= 8 && targetWords.length >= 2 && mName.includes(target);
    }) ||
    null
  );
}

async function createMaterialInTx(executor, payload) {
  const exec = executor || { query };
  await exec.query(
    `INSERT INTO materials (
      id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.id,
      payload.kode_bahan,
      payload.nama,
      payload.kategori_bahan,
      payload.satuan,
      payload.stok_saat_ini,
      payload.stok_minimum,
      payload.harga_rata_rata_tertimbang,
      payload.data_origin,
    ],
  );
  const { rows } = await exec.query(
    `SELECT id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum,
            harga_rata_rata_tertimbang, data_origin, created_at, updated_at
     FROM materials WHERE id = ? LIMIT 1`,
    [payload.id],
  );
  return rows[0] ? mapMaterial(rows[0]) : null;
}

async function generateUniqueMaterialCode(executor, kategoriBahan) {
  const exec = executor || { query };
  const prefixMap = {
    kain_mori: 'MAT-MORI',
    lilin_malam: 'MAT-MLM',
    pewarna: 'MAT-WRN',
    canting: 'MAT-CNT',
    kemasan: 'MAT-KMS',
    operasional: 'MAT-OPR',
    tenaga_kerja: 'MAT-TKL',
  };
  const cleanKat = String(kategoriBahan || 'ocr')
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase()
    .slice(0, 4);
  const prefix = prefixMap[kategoriBahan] || `MAT-${cleanKat || 'OCR'}`;
  const { rows } = await exec.query('SELECT kode_bahan FROM materials');
  const existingCodes = new Set(rows.map((r) => String(r.kode_bahan || '').toUpperCase()));
  let seq = 1;
  while (seq < 999) {
    const candidate = `${prefix}-${String(seq).padStart(2, '0')}`;
    if (!existingCodes.has(candidate)) {
      return candidate;
    }
    seq += 1;
  }
  return `${prefix}-${Date.now().toString().slice(-4)}`;
}

async function createMaterial(payload) {
  await query(
    `INSERT INTO materials (
      id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.id,
      payload.kode_bahan,
      payload.nama,
      payload.kategori_bahan,
      payload.satuan,
      payload.stok_saat_ini,
      payload.stok_minimum,
      payload.harga_rata_rata_tertimbang,
      payload.data_origin,
    ],
  );
  return findMaterialById(payload.id);
}

async function updateMaterial(id, fields) {
  const allowed = [
    'kode_bahan',
    'nama',
    'kategori_bahan',
    'satuan',
    'stok_saat_ini',
    'stok_minimum',
    'harga_rata_rata_tertimbang',
  ];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      params.push(fields[key]);
    }
  }
  if (sets.length === 0) return findMaterialById(id);
  params.push(id);
  await query(`UPDATE materials SET ${sets.join(', ')} WHERE id = ?`, params);
  return findMaterialById(id);
}

async function listMaterialPrices({ material_id } = {}) {
  const params = [];
  let whereSql = '';
  if (material_id) {
    whereSql = 'WHERE mp.material_id = ?';
    params.push(material_id);
  }
  const { rows } = await query(
    `SELECT mp.id, mp.material_id, m.kode_bahan, m.nama AS material_nama, m.satuan, mp.expense_id,
            e.kode_pengeluaran AS expense_kode, e.toko AS expense_toko,
            mp.tanggal, mp.harga_per_satuan, mp.qty_beli, mp.sumber, mp.data_origin, mp.created_at
     FROM material_prices mp
     JOIN materials m ON m.id = mp.material_id
     LEFT JOIN expenses e ON e.id = mp.expense_id
     ${whereSql}
     ORDER BY mp.tanggal DESC, mp.created_at DESC
     LIMIT 100`,
    params,
  );
  return rows.map(mapPriceRow);
}

async function findMaterialPriceById(priceId) {
  const { rows } = await query(
    `SELECT mp.id, mp.material_id, m.kode_bahan, m.nama AS material_nama, m.satuan, mp.expense_id,
            e.kode_pengeluaran AS expense_kode, e.toko AS expense_toko,
            mp.tanggal, mp.harga_per_satuan, mp.qty_beli, mp.sumber, mp.data_origin, mp.created_at
     FROM material_prices mp
     JOIN materials m ON m.id = mp.material_id
     LEFT JOIN expenses e ON e.id = mp.expense_id
     WHERE mp.id = ?
     LIMIT 1`,
    [priceId],
  );
  return rows[0] ? mapPriceRow(rows[0]) : null;
}

async function findMaterialLinkedRecipes(materialId) {
  const { rows } = await query(
    `SELECT DISTINCT r.id, r.nama_resep, p.nama AS product_nama
     FROM hpp_recipe_items hri
     JOIN hpp_recipes r ON r.id = hri.recipe_id
     JOIN products p ON p.id = r.product_id
     WHERE hri.material_id = ?
     ORDER BY r.nama_resep ASC`,
    [materialId],
  );
  return rows.map((r) => ({
    id: r.id,
    nama_resep: r.nama_resep,
    product_nama: r.product_nama,
  }));
}

async function deleteMaterial(id) {
  let deleted = 0;
  await withTransaction(async (tx) => {
    await tx.query('DELETE FROM material_prices WHERE material_id = ?', [id]);
    const { rowCount } = await tx.query('DELETE FROM materials WHERE id = ?', [id]);
    deleted = rowCount;
  });
  return deleted;
}

async function updateMaterialPrice(executor, priceId, fields) {
  const exec = executor || { query };
  const allowed = ['material_id', 'tanggal', 'harga_per_satuan', 'qty_beli', 'sumber', 'data_origin'];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      params.push(fields[key]);
    }
  }
  if (sets.length === 0) return findMaterialPriceById(priceId);
  params.push(priceId);
  await exec.query(`UPDATE material_prices SET ${sets.join(', ')} WHERE id = ?`, params);
  return findMaterialPriceById(priceId);
}

async function deleteMaterialPrice(executor, priceId) {
  const exec = executor || { query };
  const { rowCount } = await exec.query('DELETE FROM material_prices WHERE id = ?', [priceId]);
  return rowCount;
}

async function insertMaterialPrice(executor, payload) {
  const exec = executor || { query };
  await exec.query(
    `INSERT INTO material_prices (id, material_id, expense_id, tanggal, harga_per_satuan, qty_beli, sumber, data_origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.id,
      payload.material_id,
      payload.expense_id || null,
      payload.tanggal,
      payload.harga_per_satuan,
      payload.qty_beli,
      payload.sumber,
      payload.data_origin,
    ],
  );
}

async function getMaterialPurchaseHistory(executor, materialId) {
  const exec = executor || { query };
  const { rows } = await exec.query(
    `SELECT harga_per_satuan, qty_beli
     FROM material_prices
     WHERE material_id = ?
     ORDER BY tanggal DESC
     LIMIT 20`,
    [materialId],
  );
  return rows.map((r) => ({
    harga_per_satuan: Number(r.harga_per_satuan),
    qty_beli: Number(r.qty_beli),
  }));
}

module.exports = {
  listMaterials,
  findMaterialById,
  findMaterialByNameFuzzy,
  createMaterial,
  createMaterialInTx,
  generateUniqueMaterialCode,
  updateMaterial,
  deleteMaterial,
  listMaterialPrices,
  findMaterialPriceById,
  insertMaterialPrice,
  updateMaterialPrice,
  deleteMaterialPrice,
  findMaterialLinkedRecipes,
  getMaterialPurchaseHistory,
};
