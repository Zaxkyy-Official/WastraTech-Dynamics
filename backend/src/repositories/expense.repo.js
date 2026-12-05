const crypto = require('crypto');
const { query, withTransaction, parseJsonSafe } = require('../config/db');
const materialRepo = require('./material.repo');
const hppRepo = require('./hpp.repo');
const { computeWmaPrice } = require('../utils/hppCalculator');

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

async function attachExpenseDetails(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const [ocrResult, mpResult] = await Promise.all([
    query(
      `SELECT expense_id, hasil_json, koreksi_pengguna, confidence, perlu_verifikasi, model_config
       FROM ocr_logs
       WHERE expense_id IS NOT NULL
       ORDER BY created_at DESC`,
    ),
    query(
      `SELECT mp.expense_id, mp.material_id, m.nama AS nama_bahan, m.kategori_bahan, m.satuan,
              mp.qty_beli AS qty, mp.harga_per_satuan AS harga_satuan
       FROM material_prices mp
       JOIN materials m ON m.id = mp.material_id
       WHERE mp.expense_id IS NOT NULL`,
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

async function listExpenses({
  data_origin,
  sumber,
  status_verifikasi,
  kategori,
  start_date_bound,
  end_date_exclusive,
  search,
  limit = 100,
} = {}) {
  const clauses = [];
  const params = [];
  if (data_origin && data_origin !== 'SEMUA') {
    clauses.push('data_origin = ?');
    params.push(data_origin);
  }
  if (sumber === 'ocr' || sumber === 'manual') {
    clauses.push('sumber = ?');
    params.push(sumber);
  }
  if (status_verifikasi === 'terverifikasi' || status_verifikasi === 'perlu_verifikasi') {
    clauses.push('status_verifikasi = ?');
    params.push(status_verifikasi);
  }
  if (kategori) {
    clauses.push('LOWER(kategori) = ?');
    params.push(String(kategori).trim().toLowerCase());
  }
  if (start_date_bound instanceof Date && !Number.isNaN(start_date_bound.getTime())) {
    clauses.push('tanggal >= ?');
    params.push(start_date_bound);
  }
  if (end_date_exclusive instanceof Date && !Number.isNaN(end_date_exclusive.getTime())) {
    clauses.push('tanggal < ?');
    params.push(end_date_exclusive);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const needle = String(search || '').trim().toLowerCase();
  // Saat filter teks aktif, tarik lebih banyak baris agar pencocokan nama item di dalam nota tetap akurat
  const sqlLimit = needle ? 500 : safeLimit;
  // Urutkan berdasarkan created_at DESC agar nota yang baru disimpan selalu tampil teratas meski tanggal di kertas lampau
  const { rows } = await query(
    `SELECT * FROM expenses ${whereSql} ORDER BY created_at DESC, tanggal DESC LIMIT ${sqlLimit}`,
    params,
  );
  const enriched = await attachExpenseDetails(rows);
  if (!needle) return enriched;

  return enriched
    .filter((exp) => {
      if (String(exp.kode_pengeluaran || '').toLowerCase().includes(needle)) return true;
      if (String(exp.toko || '').toLowerCase().includes(needle)) return true;
      const katText = String(exp.kategori || '').toLowerCase();
      if (katText.includes(needle) || katText.replace(/_/g, ' ').includes(needle)) return true;
      return (
        Array.isArray(exp.items) &&
        exp.items.some((it) => String(it.nama_bahan || '').toLowerCase().includes(needle))
      );
    })
    .slice(0, safeLimit);
}

async function listDistinctExpenseCategories() {
  const { rows } = await query(
    "SELECT DISTINCT kategori FROM expenses WHERE kategori IS NOT NULL AND kategori <> '' ORDER BY kategori ASC",
  );
  return rows.map((r) => String(r.kategori || '').trim()).filter(Boolean);
}

async function findExpenseById(id) {
  const { rows } = await query('SELECT * FROM expenses WHERE id = ? LIMIT 1', [id]);
  if (rows.length === 0) return null;
  const enriched = await attachExpenseDetails(rows);
  return enriched[0] || null;
}

async function insertOcrLog(payload) {
  await query(
    `INSERT INTO ocr_logs (id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config, koreksi_pengguna)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
  const { rows } = await query('SELECT * FROM ocr_logs WHERE id = ? LIMIT 1', [payload.id]);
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

async function createExpenseWithMaterialUpdates(expensePayload, items, ocrLogId, koreksiPengguna) {
  const wmaUpdates = [];
  const createdMaterials = [];

  await withTransaction(async (tx) => {
    const affectedMatIds = new Set();
    await tx.query(
      `INSERT INTO expenses (
        id, kode_pengeluaran, tanggal, toko, kategori, total, sumber, status_verifikasi, bukti_url, data_origin, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        'UPDATE ocr_logs SET expense_id = ?, koreksi_pengguna = ?, perlu_verifikasi = ? WHERE id = ?',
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
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
        const { rows } = await tx.query('SELECT * FROM materials WHERE id = ? LIMIT 1', [item.material_id]);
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
        'UPDATE materials SET harga_rata_rata_tertimbang = ?, stok_saat_ini = ? WHERE id = ?',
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
    const { rows } = await tx.query('SELECT * FROM materials WHERE id = ? LIMIT 1', [item.material_id]);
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
  await tx.query('UPDATE materials SET stok_saat_ini = ? WHERE id = ?', [newStock, targetMat.id]);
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
    const { rows } = await tx.query('SELECT * FROM materials WHERE id = ? LIMIT 1', [matId]);
    const mat = rows[0];
    if (!mat) continue;
    const oldWma = Number(mat.harga_rata_rata_tertimbang || 0);
    const history = await materialRepo.getMaterialPurchaseHistory(tx, matId);
    const newWma = history.length > 0 ? computeWmaPrice(history) : oldWma;
    if (history.length > 0) {
      await tx.query('UPDATE materials SET harga_rata_rata_tertimbang = ? WHERE id = ?', [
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

async function updateExpenseAtomic(id, expensePatch, itemsOrNull) {
  let wmaUpdates = [];
  const createdMaterials = [];

  await withTransaction(async (tx) => {
    const allowedCols = ['toko', 'tanggal', 'kategori', 'total', 'status_verifikasi'];
    const sets = [];
    const params = [];
    for (const col of allowedCols) {
      if (expensePatch[col] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(expensePatch[col]);
      }
    }
    if (sets.length > 0) {
      params.push(id);
      await tx.query(`UPDATE expenses SET ${sets.join(', ')} WHERE id = ?`, params);
    }

    const { rows: curRows } = await tx.query('SELECT * FROM expenses WHERE id = ? LIMIT 1', [id]);
    const curExpense = curRows[0];
    if (!curExpense) return;

    if (Array.isArray(itemsOrNull)) {
      const { rows: oldPrices } = await tx.query(
        'SELECT material_id, qty_beli FROM material_prices WHERE expense_id = ?',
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
           SET stok_saat_ini = CASE WHEN stok_saat_ini >= ? THEN stok_saat_ini - ? ELSE 0 END
           WHERE id = ?`,
          [qtySum, qtySum, matId],
        );
      }

      await tx.query('DELETE FROM material_prices WHERE expense_id = ?', [id]);

      for (const item of itemsOrNull) {
        await applyExpenseItemToMaterials(tx, curExpense, item, createdMaterials, affectedMatIds);
      }

      wmaUpdates = await recalculateWmaForMaterials(tx, affectedMatIds);

      const { rows: existingLogs } = await tx.query(
        'SELECT id FROM ocr_logs WHERE expense_id = ? ORDER BY created_at DESC LIMIT 1',
        [id],
      );
      const normalizedJsonItems = normalizeExpenseItems(itemsOrNull);
      if (existingLogs[0]) {
        await tx.query(
          'UPDATE ocr_logs SET koreksi_pengguna = ?, perlu_verifikasi = ? WHERE id = ?',
          [
            JSON.stringify({ items: normalizedJsonItems }),
            curExpense.status_verifikasi === 'perlu_verifikasi',
            existingLogs[0].id,
          ],
        );
      } else if (normalizedJsonItems.length > 0) {
        await tx.query(
          `INSERT INTO ocr_logs (id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config, koreksi_pengguna)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
        await tx.query('UPDATE material_prices SET tanggal = ? WHERE expense_id = ?', [
          expensePatch.tanggal,
          id,
        ]);
      }
      if (expensePatch.status_verifikasi !== undefined) {
        await tx.query('UPDATE ocr_logs SET perlu_verifikasi = ? WHERE expense_id = ?', [
          expensePatch.status_verifikasi === 'perlu_verifikasi',
          id,
        ]);
      }
    }
  });

  const updated = await findExpenseById(id);
  return {
    expense: updated,
    wma_updates: wmaUpdates,
    created_materials: createdMaterials,
  };
}

async function deleteExpenseAtomic(id) {
  let affectedMaterials = [];

  await withTransaction(async (tx) => {
    const { rows: oldPrices } = await tx.query(
      'SELECT material_id, qty_beli FROM material_prices WHERE expense_id = ?',
      [id],
    );
    const affectedMatIds = new Set();
    const qtyRollback = new Map();
    for (const op of oldPrices) {
      affectedMatIds.add(op.material_id);
      qtyRollback.set(op.material_id, (qtyRollback.get(op.material_id) || 0) + Number(op.qty_beli || 0));
    }

    await tx.query('DELETE FROM material_prices WHERE expense_id = ?', [id]);
    await tx.query('DELETE FROM ocr_logs WHERE expense_id = ?', [id]);
    await tx.query('DELETE FROM expenses WHERE id = ?', [id]);

    for (const [matId, qtySum] of qtyRollback.entries()) {
      await tx.query(
        `UPDATE materials
         SET stok_saat_ini = CASE WHEN stok_saat_ini >= ? THEN stok_saat_ini - ? ELSE 0 END
         WHERE id = ?`,
        [qtySum, qtySum, matId],
      );
    }

    affectedMaterials = await recalculateWmaForMaterials(tx, affectedMatIds);
  });

  return { affected_materials: affectedMaterials };
}

module.exports = {
  listExpenses,
  listDistinctExpenseCategories,
  findExpenseById,
  insertOcrLog,
  createExpenseWithMaterialUpdates,
  updateExpenseAtomic,
  deleteExpenseAtomic,
};
