const crypto = require('crypto');
const { query, withTransaction, parseJsonSafe } = require('../config/db');
const materialRepo = require('./material.repo');
const hppRepo = require('./hpp.repo');
const { computeWmaPrice } = require('../utils/hppCalculator');
const { writeAuditLog } = require('../services/audit.service');

const ENTITY_TYPE = 'expense';

function normalizeExpenseItems(rawItems = []) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.map((it) => {
    const qty = Number(it.qty || 0);
    const hargaSatuan = Number(it.harga_satuan || 0);
    const subtotal =
      it.subtotal !== undefined && it.subtotal !== null
        ? Number(it.subtotal)
        : Math.round(qty * hargaSatuan * 100) / 100;
    return {
      nama_bahan: it.nama_bahan || it.nama_item || 'Item Pengeluaran',
      qty,
      satuan: it.satuan || 'pcs',
      harga_satuan: hargaSatuan,
      subtotal,
    };
  });
}

function mapExpense(row) {
  return {
    id: row.id,
    kode_pengeluaran: row.kode_pengeluaran,
    tanggal: row.tanggal,
    toko: row.toko,
    kategori: row.kategori,
    total: Number(row.total || 0),
    sumber: row.sumber,
    status_verifikasi: row.status_verifikasi,
    bukti_url: row.bukti_url,
    data_origin: row.data_origin,
    created_by: row.created_by,
    created_at: row.created_at,
  };
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  return Number(value);
}

// H-02: snapshot audit pengeluaran (tanpa field sensitif; item dinormalisasi).
function expenseAuditSnapshot(row, items = []) {
  if (!row) return null;
  return {
    kode_pengeluaran: row.kode_pengeluaran,
    tanggal: row.tanggal,
    toko: row.toko,
    kategori: row.kategori,
    total: toNumberOrNull(row.total),
    sumber: row.sumber,
    status_verifikasi: row.status_verifikasi,
    bukti_url: row.bukti_url || null,
    data_origin: row.data_origin,
    created_by: row.created_by || null,
    items: (items || []).map((item) => ({
      nama_bahan: item.nama_bahan || item.nama_item || null,
      kategori_bahan: item.kategori_bahan || null,
      qty: toNumberOrNull(item.qty),
      satuan: item.satuan || null,
      harga_satuan: toNumberOrNull(item.harga_satuan),
    })),
  };
}

async function attachExpenseDetails(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [ocrResult, mpResult] = await Promise.all([
    query(
      `SELECT expense_id, hasil_json, koreksi_pengguna, confidence, perlu_verifikasi, model_config
       FROM ocr_logs
       WHERE expense_id = ANY($1::uuid[])
       ORDER BY created_at DESC`,
      [ids],
    ),
    query(
      `SELECT mp.expense_id, mp.material_id, m.nama AS nama_bahan, m.kategori_bahan, m.satuan,
              mp.qty_beli AS qty, mp.harga_per_satuan AS harga_satuan
       FROM material_prices mp
       JOIN materials m ON m.id = mp.material_id
       WHERE mp.expense_id = ANY($1::uuid[])`,
      [ids],
    ),
  ]);

  const ocrByExpense = new Map();
  for (const log of ocrResult.rows) {
    if (!ocrByExpense.has(log.expense_id)) {
      ocrByExpense.set(log.expense_id, log);
    }
  }

  const mpItemsByExpense = new Map();
  for (const mp of mpResult.rows) {
    if (!mpItemsByExpense.has(mp.expense_id)) {
      mpItemsByExpense.set(mp.expense_id, []);
    }
    const qty = Number(mp.qty || 0);
    const hargaSatuan = Number(mp.harga_satuan || 0);
    mpItemsByExpense.get(mp.expense_id).push({
      material_id: mp.material_id,
      nama_bahan: mp.nama_bahan,
      kategori_bahan: mp.kategori_bahan,
      qty,
      satuan: mp.satuan || 'pcs',
      harga_satuan: hargaSatuan,
      subtotal: Math.round(qty * hargaSatuan * 100) / 100,
    });
  }

  return rows.map((row) => {
    const base = mapExpense(row);
    const ocr = ocrByExpense.get(row.id) || null;
    const hasilJson = ocr ? parseJsonSafe(ocr.hasil_json, {}) : {};
    const koreksiJson = ocr ? parseJsonSafe(ocr.koreksi_pengguna, null) : null;
    const rawItems =
      Array.isArray(koreksiJson?.items) && koreksiJson.items.length > 0
        ? koreksiJson.items
        : Array.isArray(hasilJson?.items) && hasilJson.items.length > 0
          ? hasilJson.items
          : mpItemsByExpense.get(row.id) || [];

    return {
      ...base,
      items: normalizeExpenseItems(rawItems),
      ocr_summary: ocr
        ? {
            confidence: Number(ocr.confidence || 0),
            perlu_verifikasi: Boolean(ocr.perlu_verifikasi),
            model_config: ocr.model_config,
            model_engine: hasilJson?.model_engine || ocr.model_config,
            is_fallback: Boolean(hasilJson?.is_fallback),
          }
        : null,
    };
  });
}

const LIST_SORT_COLUMNS = Object.freeze({
  tanggal: 'e.tanggal',
  total: 'e.total',
  created_at: 'e.created_at',
  toko: 'e.toko',
  kode_pengeluaran: 'e.kode_pengeluaran',
});
const LIST_DEFAULT_ORDER_BY = 'e.created_at DESC, e.tanggal DESC, e.id ASC';
const LIST_DEFAULT_LIMIT = 50;
const LIST_MAX_LIMIT = 200;
const LIST_LEGACY_MAX_LIMIT = 500;

// K9: hanya kolom whitelist yang masuk ORDER BY; tie-break id agar halaman stabil.
function buildOrderBy(sort) {
  const tokens = String(sort || '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  const parts = [];
  for (const token of tokens) {
    const descending = token.startsWith('-');
    const column = LIST_SORT_COLUMNS[descending ? token.slice(1) : token];
    if (!column) continue;
    parts.push(`${column} ${descending ? 'DESC' : 'ASC'}`);
  }
  if (parts.length === 0) return LIST_DEFAULT_ORDER_BY;
  return `${parts.join(', ')}, e.id ASC`;
}

function normalizePagination({ page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(
    LIST_MAX_LIMIT,
    Math.max(1, Number.parseInt(limit, 10) || LIST_DEFAULT_LIMIT),
  );
  return { page: safePage, limit: safeLimit };
}

// Filter dinamis berparameter $n dan ramah indeks (tanggal/status/origin).
function buildExpenseFilters({
  data_origin,
  sumber,
  status_verifikasi,
  kategori,
  start_date_bound,
  end_date_exclusive,
  q,
  search,
} = {}) {
  const clauses = [];
  const params = [];
  if (data_origin && data_origin !== 'SEMUA') {
    params.push(data_origin);
    clauses.push(`e.data_origin = $${params.length}`);
  }
  if (sumber === 'ocr' || sumber === 'manual') {
    params.push(sumber);
    clauses.push(`e.sumber = $${params.length}`);
  }
  if (status_verifikasi === 'terverifikasi' || status_verifikasi === 'perlu_verifikasi') {
    params.push(status_verifikasi);
    clauses.push(`e.status_verifikasi = $${params.length}`);
  }
  if (kategori) {
    params.push(String(kategori).trim().toLowerCase());
    clauses.push(`LOWER(e.kategori) = $${params.length}`);
  }
  if (start_date_bound instanceof Date && !Number.isNaN(start_date_bound.getTime())) {
    params.push(start_date_bound);
    clauses.push(`e.tanggal >= $${params.length}`);
  }
  if (end_date_exclusive instanceof Date && !Number.isNaN(end_date_exclusive.getTime())) {
    params.push(end_date_exclusive);
    clauses.push(`e.tanggal < $${params.length}`);
  }
  const keyword = String(q || search || '').trim();
  if (keyword) {
    params.push(`%${keyword}%`);
    const placeholder = `$${params.length}`;
    clauses.push(
      `(e.kode_pengeluaran ILIKE ${placeholder} OR e.toko ILIKE ${placeholder} OR e.kategori ILIKE ${placeholder}
        OR EXISTS (SELECT 1 FROM material_prices mp JOIN materials m ON m.id = mp.material_id
                   WHERE mp.expense_id = e.id AND m.nama ILIKE ${placeholder})
        OR EXISTS (SELECT 1 FROM ocr_logs ol,
                          jsonb_array_elements(COALESCE(ol.hasil_json->'items', '[]'::jsonb)) it
                   WHERE ol.expense_id = e.id AND it->>'nama_bahan' ILIKE ${placeholder}))`,
    );
  }
  return { whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

async function listExpenses(filters = {}) {
  const { whereSql, params } = buildExpenseFilters(filters);
  const safeLimit = Math.min(
    Math.max(Number(filters.limit) || 100, 1),
    LIST_LEGACY_MAX_LIMIT,
  );
  // created_at DESC agar nota yang baru disimpan selalu tampil teratas meski tanggal kertas lampau
  const { rows } = await query(
    `SELECT e.* FROM expenses e ${whereSql} ORDER BY ${buildOrderBy(filters.sort)} LIMIT $${params.length + 1}`,
    [...params, safeLimit],
  );
  return attachExpenseDetails(rows);
}

/** GET /expenses: filter + sort whitelist + pagination (COUNT terpisah, detail hanya halaman ini). */
async function listExpensesPage(filters = {}) {
  const { page, limit } = normalizePagination(filters);
  const { whereSql, params } = buildExpenseFilters(filters);
  const offset = (page - 1) * limit;
  const [listResult, countResult] = await Promise.all([
    query(
      `SELECT e.* FROM expenses e ${whereSql}
       ORDER BY ${buildOrderBy(filters.sort)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*)::int AS total FROM expenses e ${whereSql}`, params),
  ]);
  const items = await attachExpenseDetails(listResult.rows);
  return {
    items,
    page,
    limit,
    total: Number(countResult.rows[0]?.total || 0),
  };
}

// Ringkasan mengikuti filter aktif (UC-E07), bukan hanya halaman yang sedang tampil.
async function summarizeExpenses(filters = {}) {
  const { whereSql, params } = buildExpenseFilters(filters);
  const { rows } = await query(
    `SELECT COUNT(*)::int AS total_count,
            COALESCE(SUM(e.total), 0) AS total_nominal,
            COUNT(*) FILTER (WHERE e.status_verifikasi = 'perlu_verifikasi')::int AS perlu_verifikasi_count,
            COUNT(*) FILTER (WHERE e.status_verifikasi <> 'perlu_verifikasi')::int AS terverifikasi_count
     FROM expenses e ${whereSql}`,
    params,
  );
  const row = rows[0] || {};
  return {
    total_count: Number(row.total_count || 0),
    total_nominal: Math.round(Number(row.total_nominal || 0) * 100) / 100,
    perlu_verifikasi_count: Number(row.perlu_verifikasi_count || 0),
    terverifikasi_count: Number(row.terverifikasi_count || 0),
  };
}

async function listDistinctExpenseCategories() {
  const { rows } = await query(
    "SELECT DISTINCT kategori FROM expenses WHERE kategori IS NOT NULL AND kategori <> '' ORDER BY kategori ASC",
  );
  return rows.map((r) => String(r.kategori || '').trim()).filter(Boolean);
}

async function findExpenseById(id) {
  const { rows } = await query('SELECT * FROM expenses WHERE id = $1 LIMIT 1', [id]);
  if (rows.length === 0) return null;
  const enriched = await attachExpenseDetails(rows);
  return enriched[0] || null;
}

// Ringan untuk middleware ownership (H-01): hanya kolom policy.
async function findExpenseForOwnership(id) {
  const { rows } = await query(
    'SELECT id, created_by, created_at FROM expenses WHERE id = $1 LIMIT 1',
    [id],
  );
  return rows[0] || null;
}

async function findOcrLogById(id) {
  const { rows } = await query(
    'SELECT id, expense_id, perlu_verifikasi FROM ocr_logs WHERE id = $1 LIMIT 1',
    [id],
  );
  return rows[0] || null;
}

// UC-E08: metadata minimal untuk cek kepemilikan + presigned/streaming bukti nota.
async function findExpenseReceiptMeta(id) {
  const { rows } = await query(
    'SELECT id, created_by, bukti_key, bukti_url FROM expenses WHERE id = $1 LIMIT 1',
    [id],
  );
  return rows[0] || null;
}

// H-04: `bukti_url` legacy berisi blob sementara browser dibersihkan saat bukti privat diunggah.
async function updateReceiptKey(expenseId, buktiKey) {
  const { rows } = await query(
    `UPDATE expenses
     SET bukti_key = $2,
         bukti_url = CASE WHEN bukti_url LIKE 'blob:%' THEN NULL ELSE bukti_url END
     WHERE id = $1
     RETURNING id, bukti_key, bukti_url`,
    [expenseId, buktiKey],
  );
  return rows[0] || null;
}

async function insertOcrLog(payload) {
  await query(
    `INSERT INTO ocr_logs (id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config, koreksi_pengguna)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      payload.id,
      payload.expense_id || null,
      JSON.stringify(payload.hasil_json),
      payload.confidence,
      Boolean(payload.perlu_verifikasi),
      payload.model_config,
      payload.koreksi_pengguna ? JSON.stringify(payload.koreksi_pengguna) : null,
    ],
  );
  const { rows } = await query('SELECT * FROM ocr_logs WHERE id = $1 LIMIT 1', [payload.id]);
  const r = rows[0];
  return r
    ? {
        ...r,
        hasil_json: parseJsonSafe(r.hasil_json, {}),
        koreksi_pengguna: parseJsonSafe(r.koreksi_pengguna, null),
        perlu_verifikasi: Boolean(r.perlu_verifikasi),
        confidence: Number(r.confidence),
      }
    : null;
}

async function createExpenseWithMaterialUpdates(
  expensePayload,
  items,
  ocrLogId,
  koreksiPengguna,
  audit = {},
) {
  const wmaUpdates = [];
  const createdMaterials = [];

  await withTransaction(async (tx) => {
    const affectedMatIds = new Set();
    await tx.query(
      `INSERT INTO expenses (
        id, kode_pengeluaran, tanggal, toko, kategori, total, sumber, status_verifikasi, bukti_url, data_origin, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        expensePayload.id,
        expensePayload.kode_pengeluaran,
        expensePayload.tanggal,
        expensePayload.toko,
        expensePayload.kategori,
        expensePayload.total,
        expensePayload.sumber,
        expensePayload.status_verifikasi,
        expensePayload.bukti_url,
        expensePayload.data_origin,
        expensePayload.created_by,
      ],
    );

    if (ocrLogId) {
      await tx.query(
        'UPDATE ocr_logs SET expense_id = $1, koreksi_pengguna = $2, perlu_verifikasi = $3 WHERE id = $4',
        [
          expensePayload.id,
          koreksiPengguna ? JSON.stringify(koreksiPengguna) : null,
          expensePayload.status_verifikasi === 'perlu_verifikasi',
          ocrLogId,
        ],
      );
    } else if (items.length > 0) {
      // Simpan rincian baris item pengeluaran manual agar tetap muncul di riwayat detail
      await tx.query(
        `INSERT INTO ocr_logs (id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config, koreksi_pengguna)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          crypto.randomUUID(),
          expensePayload.id,
          JSON.stringify({
            toko: expensePayload.toko,
            tanggal: expensePayload.tanggal,
            kategori: expensePayload.kategori,
            total: expensePayload.total,
            items: normalizeExpenseItems(items),
            model_engine: 'manual-entry',
            is_fallback: false,
          }),
          100,
          false,
          'config_a_tesseract',
          null,
        ],
      );
    }

    for (const item of items) {
      let targetMat = null;
      let isNewMaterial = false;
      if (item.material_id) {
        const { rows } = await tx.query('SELECT * FROM materials WHERE id = $1 LIMIT 1', [item.material_id]);
        targetMat = rows[0] || null;
      } else if (item.nama_bahan) {
        targetMat = await materialRepo.findMaterialByNameFuzzy(item.nama_bahan, tx);
      }

      if (!targetMat && item.auto_register_material !== false && item.nama_bahan) {
        const kodeBahan = await materialRepo.generateUniqueMaterialCode(tx, item.kategori_bahan);
        const qtyNum = Number(item.qty || 0);
        const stokMinimum = Math.max(1, Math.round(qtyNum * 0.25 * 10) / 10);
        targetMat = await materialRepo.createMaterialInTx(tx, {
          id: crypto.randomUUID(),
          kode_bahan: kodeBahan,
          nama: item.nama_bahan,
          kategori_bahan: item.kategori_bahan || 'operasional',
          satuan: item.satuan || 'pcs',
          stok_saat_ini: 0,
          stok_minimum: stokMinimum,
          harga_rata_rata_tertimbang: Number(item.harga_satuan || 0),
          data_origin: expensePayload.data_origin,
        });
        isNewMaterial = true;
      }

      if (!targetMat) continue;

      const oldWma = Number(targetMat.harga_rata_rata_tertimbang || 0);
      await materialRepo.insertMaterialPrice(tx, {
        id: item.price_id,
        material_id: targetMat.id,
        expense_id: expensePayload.id,
        tanggal: expensePayload.tanggal,
        harga_per_satuan: item.harga_satuan,
        qty_beli: item.qty,
        sumber: expensePayload.sumber,
        data_origin: expensePayload.data_origin,
      });

      const history = await materialRepo.getMaterialPurchaseHistory(tx, targetMat.id);
      const newWma = computeWmaPrice(history);
      const newStock = Number(targetMat.stok_saat_ini || 0) + Number(item.qty || 0);

      await tx.query(
        'UPDATE materials SET harga_rata_rata_tertimbang = $1, stok_saat_ini = $2 WHERE id = $3',
        [newWma, newStock, targetMat.id],
      );
      affectedMatIds.add(targetMat.id);

      if (isNewMaterial) {
        createdMaterials.push({
          ...targetMat,
          stok_saat_ini: newStock,
          harga_rata_rata_tertimbang: newWma,
        });
      }

      wmaUpdates.push({
        material_id: targetMat.id,
        nama: targetMat.nama,
        wma_lama: oldWma,
        wma_baru: newWma,
        stok_baru: newStock,
        satuan: targetMat.satuan,
        is_new_material: isNewMaterial,
      });
    }

    await hppRepo.syncRecipeSnapshotsForMaterials(tx, affectedMatIds);

    await writeAuditLog(
      {
        actorId: audit.actorId || expensePayload.created_by || null,
        action: 'expense.create',
        entityType: ENTITY_TYPE,
        entityId: expensePayload.id,
        before: null,
        after: expenseAuditSnapshot(expensePayload, items),
        ip: audit.ip || null,
      },
      tx,
    );
  });

  const updatedExpense = await findExpenseById(expensePayload.id);
  return {
    expense: updatedExpense,
    wma_updates: wmaUpdates,
    created_materials: createdMaterials,
  };
}

async function applyExpenseItemToMaterials(tx, expenseCtx, item, createdMaterials, affectedMatIds) {
  let targetMat = null;
  let isNewMaterial = false;
  if (item.material_id) {
    const { rows } = await tx.query('SELECT * FROM materials WHERE id = $1 LIMIT 1', [item.material_id]);
    targetMat = rows[0] || null;
  } else if (item.nama_bahan) {
    targetMat = await materialRepo.findMaterialByNameFuzzy(item.nama_bahan, tx);
  }

  if (!targetMat && item.auto_register_material !== false && item.nama_bahan) {
    const kodeBahan = await materialRepo.generateUniqueMaterialCode(tx, item.kategori_bahan);
    const qtyNum = Number(item.qty || 0);
    const stokMinimum = Math.max(1, Math.round(qtyNum * 0.25 * 10) / 10);
    targetMat = await materialRepo.createMaterialInTx(tx, {
      id: crypto.randomUUID(),
      kode_bahan: kodeBahan,
      nama: item.nama_bahan,
      kategori_bahan: item.kategori_bahan || 'operasional',
      satuan: item.satuan || 'pcs',
      stok_saat_ini: 0,
      stok_minimum: stokMinimum,
      harga_rata_rata_tertimbang: Number(item.harga_satuan || 0),
      data_origin: expenseCtx.data_origin,
    });
    isNewMaterial = true;
  }

  if (!targetMat) return;

  await materialRepo.insertMaterialPrice(tx, {
    id: item.price_id,
    material_id: targetMat.id,
    expense_id: expenseCtx.id,
    tanggal: expenseCtx.tanggal,
    harga_per_satuan: item.harga_satuan,
    qty_beli: item.qty,
    sumber: expenseCtx.sumber,
    data_origin: expenseCtx.data_origin,
  });

  const newStock = Number(targetMat.stok_saat_ini || 0) + Number(item.qty || 0);
  await tx.query('UPDATE materials SET stok_saat_ini = $1 WHERE id = $2', [newStock, targetMat.id]);
  affectedMatIds.add(targetMat.id);

  if (isNewMaterial) {
    createdMaterials.push({
      ...targetMat,
      stok_saat_ini: newStock,
    });
  }
}

async function recalculateWmaForMaterials(tx, matIds) {
  const updates = [];
  for (const matId of matIds) {
    const { rows } = await tx.query('SELECT * FROM materials WHERE id = $1 LIMIT 1', [matId]);
    const mat = rows[0];
    if (!mat) continue;
    const oldWma = Number(mat.harga_rata_rata_tertimbang || 0);
    const history = await materialRepo.getMaterialPurchaseHistory(tx, matId);
    const newWma = history.length > 0 ? computeWmaPrice(history) : oldWma;
    if (history.length > 0) {
      await tx.query('UPDATE materials SET harga_rata_rata_tertimbang = $1 WHERE id = $2', [
        newWma,
        matId,
      ]);
    }
    updates.push({
      material_id: mat.id,
      nama: mat.nama,
      wma_lama: oldWma,
      wma_baru: newWma,
      stok_baru: Number(mat.stok_saat_ini || 0),
      satuan: mat.satuan,
    });
  }
  await hppRepo.syncRecipeSnapshotsForMaterials(tx, matIds);
  return updates;
}

async function updateExpenseAtomic(id, expensePatch, itemsOrNull, audit = {}) {
  let wmaUpdates = [];
  const createdMaterials = [];
  let notFound = false;
  let beforeSnapshot = null;

  await withTransaction(async (tx) => {
    const { rows: lockRows } = await tx.query(
      'SELECT * FROM expenses WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!lockRows[0]) {
      notFound = true;
      return;
    }
    const { rows: beforeItems } = await tx.query(
      `SELECT mp.material_id, m.nama AS nama_bahan, m.kategori_bahan, m.satuan,
              mp.qty_beli AS qty, mp.harga_per_satuan AS harga_satuan
       FROM material_prices mp
       JOIN materials m ON m.id = mp.material_id
       WHERE mp.expense_id = $1`,
      [id],
    );
    beforeSnapshot = expenseAuditSnapshot(lockRows[0], beforeItems);

    const allowedCols = ['toko', 'tanggal', 'kategori', 'total', 'status_verifikasi', 'bukti_url'];
    const sets = [];
    const params = [];
    for (const col of allowedCols) {
      if (expensePatch[col] !== undefined) {
        params.push(expensePatch[col]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (sets.length > 0) {
      params.push(id);
      await tx.query(`UPDATE expenses SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    }

    const { rows: curRows } = await tx.query('SELECT * FROM expenses WHERE id = $1 LIMIT 1', [id]);
    const curExpense = curRows[0];
    if (!curExpense) return;

    if (Array.isArray(itemsOrNull)) {
      const { rows: oldPrices } = await tx.query(
        'SELECT material_id, qty_beli FROM material_prices WHERE expense_id = $1',
        [id],
      );
      const affectedMatIds = new Set();
      const qtyRollback = new Map();
      for (const op of oldPrices) {
        affectedMatIds.add(op.material_id);
        qtyRollback.set(op.material_id, (qtyRollback.get(op.material_id) || 0) + Number(op.qty_beli || 0));
      }

      for (const [matId, qtySum] of qtyRollback.entries()) {
        await tx.query(
          `UPDATE materials
           SET stok_saat_ini = CASE WHEN stok_saat_ini >= $1 THEN stok_saat_ini - $2 ELSE 0 END
           WHERE id = $3`,
          [qtySum, qtySum, matId],
        );
      }

      await tx.query('DELETE FROM material_prices WHERE expense_id = $1', [id]);

      for (const item of itemsOrNull) {
        await applyExpenseItemToMaterials(tx, curExpense, item, createdMaterials, affectedMatIds);
      }

      wmaUpdates = await recalculateWmaForMaterials(tx, affectedMatIds);

      const { rows: existingLogs } = await tx.query(
        'SELECT id FROM ocr_logs WHERE expense_id = $1 ORDER BY created_at DESC LIMIT 1',
        [id],
      );
      const normalizedJsonItems = normalizeExpenseItems(itemsOrNull);
      if (existingLogs[0]) {
        await tx.query(
          'UPDATE ocr_logs SET koreksi_pengguna = $1, perlu_verifikasi = $2 WHERE id = $3',
          [
            JSON.stringify({ items: normalizedJsonItems }),
            curExpense.status_verifikasi === 'perlu_verifikasi',
            existingLogs[0].id,
          ],
        );
      } else if (normalizedJsonItems.length > 0) {
        await tx.query(
          `INSERT INTO ocr_logs (id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config, koreksi_pengguna)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            crypto.randomUUID(),
            id,
            JSON.stringify({
              toko: curExpense.toko,
              tanggal: curExpense.tanggal,
              kategori: curExpense.kategori,
              total: Number(curExpense.total || 0),
              items: normalizedJsonItems,
              model_engine: 'expense-edit',
              is_fallback: false,
            }),
            100,
            curExpense.status_verifikasi === 'perlu_verifikasi',
            'config_a_tesseract',
            null,
          ],
        );
      }
    } else {
      if (expensePatch.tanggal !== undefined) {
        await tx.query('UPDATE material_prices SET tanggal = $1 WHERE expense_id = $2', [
          expensePatch.tanggal,
          id,
        ]);
      }
      if (expensePatch.status_verifikasi !== undefined) {
        await tx.query('UPDATE ocr_logs SET perlu_verifikasi = $1 WHERE expense_id = $2', [
          expensePatch.status_verifikasi === 'perlu_verifikasi',
          id,
        ]);
      }
    }

    await writeAuditLog(
      {
        actorId: audit.actorId || null,
        action: 'expense.update',
        entityType: ENTITY_TYPE,
        entityId: id,
        before: beforeSnapshot,
        after: expenseAuditSnapshot(curExpense, Array.isArray(itemsOrNull) ? itemsOrNull : beforeItems),
        ip: audit.ip || null,
      },
      tx,
    );
  });

  if (notFound) {
    return { notFound: true, expense: null, wma_updates: [], created_materials: [] };
  }
  const updated = await findExpenseById(id);
  return {
    notFound: false,
    expense: updated,
    wma_updates: wmaUpdates,
    created_materials: createdMaterials,
  };
}

async function deleteExpenseAtomic(id, audit = {}) {
  let affectedMaterials = [];
  let notFound = false;
  let beforeSnapshot = null;

  await withTransaction(async (tx) => {
    const { rows: lockRows } = await tx.query(
      'SELECT * FROM expenses WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!lockRows[0]) {
      notFound = true;
      return;
    }
    const current = lockRows[0];

    const { rows: oldPrices } = await tx.query(
      `SELECT mp.material_id, m.nama AS nama_bahan, m.kategori_bahan, m.satuan,
              mp.qty_beli AS qty, mp.harga_per_satuan AS harga_satuan
       FROM material_prices mp
       JOIN materials m ON m.id = mp.material_id
       WHERE mp.expense_id = $1`,
      [id],
    );
    beforeSnapshot = expenseAuditSnapshot(current, oldPrices);

    const affectedMatIds = new Set();
    const qtyRollback = new Map();
    for (const op of oldPrices) {
      affectedMatIds.add(op.material_id);
      qtyRollback.set(op.material_id, (qtyRollback.get(op.material_id) || 0) + Number(op.qty || 0));
    }

    await tx.query('DELETE FROM material_prices WHERE expense_id = $1', [id]);
    await tx.query('DELETE FROM ocr_logs WHERE expense_id = $1', [id]);
    await tx.query('DELETE FROM expenses WHERE id = $1', [id]);

    for (const [matId, qtySum] of qtyRollback.entries()) {
      await tx.query(
        `UPDATE materials
         SET stok_saat_ini = CASE WHEN stok_saat_ini >= $1 THEN stok_saat_ini - $2 ELSE 0 END
         WHERE id = $3`,
        [qtySum, qtySum, matId],
      );
    }

    affectedMaterials = await recalculateWmaForMaterials(tx, affectedMatIds);

    await writeAuditLog(
      {
        actorId: audit.actorId || null,
        action: 'expense.delete',
        entityType: ENTITY_TYPE,
        entityId: id,
        before: beforeSnapshot,
        after: null,
        ip: audit.ip || null,
      },
      tx,
    );
  });

  return { notFound, affected_materials: affectedMaterials };
}

/** PUT /expenses/:id (owner): Approve `perlu_verifikasi` → `terverifikasi` + sinkron flag ocr_logs + audit. */
async function approveExpenseAtomic(id, audit = {}) {
  let notFound = false;
  let beforeStatus = null;

  await withTransaction(async (tx) => {
    const { rows } = await tx.query('SELECT * FROM expenses WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) {
      notFound = true;
      return;
    }
    beforeStatus = rows[0].status_verifikasi;

    await tx.query("UPDATE expenses SET status_verifikasi = 'terverifikasi' WHERE id = $1", [id]);
    await tx.query('UPDATE ocr_logs SET perlu_verifikasi = FALSE WHERE expense_id = $1', [id]);

    await writeAuditLog(
      {
        actorId: audit.actorId || null,
        action: 'expense.approve',
        entityType: ENTITY_TYPE,
        entityId: id,
        before: { status_verifikasi: beforeStatus },
        after: { status_verifikasi: 'terverifikasi' },
        ip: audit.ip || null,
      },
      tx,
    );
  });

  return { notFound, expense: notFound ? null : await findExpenseById(id) };
}

// T-F8A-02: agregasi pengeluaran di SQL (bahan baku vs OPEX), zona WIB.
async function getExpenseAggregates({
  data_origin,
  start_date,
  end_date,
  start_date_bound,
  end_date_exclusive,
  periode,
  inventory_categories = [],
} = {}) {
  const clauses = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    clauses.push(sql.replace('$$', `$${params.length}`));
  };
  if (data_origin && data_origin !== 'SEMUA') add('e.data_origin = $$', data_origin);
  if (start_date) {
    add("e.tanggal >= ($$::date AT TIME ZONE 'Asia/Jakarta')", start_date);
  } else if (start_date_bound instanceof Date && !Number.isNaN(start_date_bound.getTime())) {
    add('e.tanggal >= $$', start_date_bound);
  }
  if (end_date) {
    add("e.tanggal < (($$::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Jakarta')", end_date);
  } else if (end_date_exclusive instanceof Date && !Number.isNaN(end_date_exclusive.getTime())) {
    add('e.tanggal < $$', end_date_exclusive);
  }
  if (periode && periode !== 'all' && periode !== 'custom') {
    const expr = "TO_CHAR(e.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM')";
    const qMatch = String(periode).match(/^(\d{4})-Q([1-4])$/i);
    if (qMatch) {
      const yr = qMatch[1];
      const firstM = (Number(qMatch[2]) - 1) * 3 + 1;
      const months = [0, 1, 2].map((off) => `${yr}-${String(firstM + off).padStart(2, '0')}`);
      add(`${expr} = ANY($$)`, months);
    } else if (/^\d{4}$/.test(periode)) {
      add(`${expr} LIKE $$`, `${periode}-%`);
    } else {
      add(`${expr} = $$`, periode);
    }
  }
  params.push(inventory_categories);
  const invPlaceholder = `$${params.length}`;
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await query(
    `SELECT
       COALESCE(SUM(e.total) FILTER (WHERE LOWER(TRIM(e.kategori)) = ANY(${invPlaceholder})), 0) AS belanja_bahan_baku,
       COALESCE(SUM(e.total) FILTER (WHERE NOT (LOWER(TRIM(e.kategori)) = ANY(${invPlaceholder}))), 0) AS biaya_operasional
     FROM expenses e ${whereSql}`,
    params,
  );
  const row = rows[0] || {};
  return {
    belanja_bahan_baku: Number(row.belanja_bahan_baku || 0),
    biaya_operasional: Number(row.biaya_operasional || 0),
  };
}

module.exports = {
  listExpenses,
  listExpensesPage,
  summarizeExpenses,
  listDistinctExpenseCategories,
  findExpenseById,
  findExpenseForOwnership,
  findExpenseReceiptMeta,
  findOcrLogById,
  updateReceiptKey,
  insertOcrLog,
  createExpenseWithMaterialUpdates,
  updateExpenseAtomic,
  deleteExpenseAtomic,
  approveExpenseAtomic,
  getExpenseAggregates,
};
