const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { writeAuditLog } = require('../services/audit.service');

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function roundQty(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

function mapReturnRow(row, items = []) {
  if (!row) return null;
  return {
    id: row.id,
    kode_retur: row.kode_retur,
    transaction_id: row.transaction_id,
    tanggal: row.tanggal,
    alasan: row.alasan,
    total_retur: round2(row.total_retur),
    total_hpp_retur: round2(row.total_hpp_retur),
    created_by: row.created_by,
    created_at: row.created_at,
    items: items.map((item) => ({
      id: item.id,
      transaction_item_id: item.transaction_item_id,
      product_id: item.product_id,
      product_nama: item.product_nama || '',
      qty_retur: roundQty(item.qty_retur),
      harga_satuan_snapshot: round2(item.harga_satuan_snapshot),
      hpp_snapshot: round2(item.hpp_snapshot),
      subtotal_retur: round2(item.subtotal_retur),
    })),
  };
}

/** GET /transactions/:id/returns: seluruh dokumen retur satu transaksi (owner & kasir). */
async function listReturnsByTransaction(transactionId) {
  const { rows } = await query(
    `SELECT * FROM sales_returns WHERE transaction_id = $1 ORDER BY created_at DESC, id DESC`,
    [transactionId],
  );
  if (rows.length === 0) return [];
  const { rows: itemRows } = await query(
    `SELECT sri.*, p.nama AS product_nama
       FROM sales_return_items sri
       JOIN products p ON p.id = sri.product_id
      WHERE sri.return_id = ANY($1::uuid[])`,
    [rows.map((row) => row.id)],
  );
  const byReturn = new Map();
  for (const item of itemRows) {
    if (!byReturn.has(item.return_id)) byReturn.set(item.return_id, []);
    byReturn.get(item.return_id).push(item);
  }
  return rows.map((row) => mapReturnRow(row, byReturn.get(row.id) || []));
}

/** Ringkasan retur per transaksi untuk list & detail: { has_return, total_retur }. */
async function summarizeReturnsByTransactionIds(ids) {
  const unique = [...new Set((ids || []).filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { rows } = await query(
    `SELECT transaction_id,
            COUNT(*)::int AS return_count,
            COALESCE(SUM(total_retur), 0) AS total_retur
       FROM sales_returns
      WHERE transaction_id = ANY($1::uuid[])
      GROUP BY transaction_id`,
    [unique],
  );
  const map = new Map();
  for (const row of rows) {
    map.set(row.transaction_id, {
      has_return: Number(row.return_count) > 0,
      total_retur: round2(row.total_retur),
    });
  }
  return map;
}

module.exports = {
  listReturnsByTransaction,
  summarizeReturnsByTransactionIds,
  createReturnAtomic,
};

/**
 * POST /transactions/:id/returns: atomik + FOR UPDATE.
 * - Lock transaksi & item; qty_sudah_diretur dihitung dari sales_return_items.
 * - Penuh → { full }; melebihi sisa → { shortage }.
 * - Selain itu: insert dokumen retur + item, pulihkan stok, audit transaction.return.
 */
async function createReturnAtomic({ transactionId, alasan, items, actor = {}, kodeRetur, tanggal }) {
  let notFound = false;
  let full = false;
  let shortage = null;

  await withTransaction(async (tx) => {
    const { rows: trxRows } = await tx.query(
      'SELECT id, kode_transaksi FROM transactions WHERE id = $1 FOR UPDATE',
      [transactionId],
    );
    if (!trxRows[0]) {
      notFound = true;
      return;
    }

    const { rows: itemRows } = await tx.query(
      `SELECT ti.id, ti.product_id, ti.qty, ti.harga_satuan, ti.hpp_snapshot, ti.subtotal, p.nama AS product_nama
         FROM transaction_items ti
         JOIN products p ON p.id = ti.product_id
        WHERE ti.transaction_id = $1`,
      [transactionId],
    );
    const itemById = new Map(itemRows.map((row) => [row.id, row]));

    // Qty sudah diretur per transaction_item_id dari seluruh dokumen retur sebelumnya.
    const { rows: returnedRows } = await tx.query(
      `SELECT transaction_item_id, COALESCE(SUM(qty_retur), 0) AS qty_diretur
         FROM sales_return_items
        WHERE transaction_item_id = ANY($1::uuid[])
        GROUP BY transaction_item_id`,
      [itemRows.map((row) => row.id)],
    );
    const returnedMap = new Map(
      returnedRows.map((row) => [row.transaction_item_id, roundQty(row.qty_diretur)]),
    );

    // Kunci produk sekali dengan urutan id stabil (anti deadlock) sebelum update stok.
    const productIds = [
      ...new Set(items.map((item) => itemById.get(item.transaction_item_id)?.product_id).filter(Boolean)),
    ];
    if (productIds.length > 0) {
      await tx.query(
        'SELECT id FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
        [productIds],
      );
    }

    let totalRetur = 0;
    let totalHppRetur = 0;
    const itemPayload = [];
    for (const line of items) {
      const source = itemById.get(line.transaction_item_id);
      if (!source) {
        notFound = true;
        return;
      }
      const already = returnedMap.get(source.id) || 0;
      const sisa = roundQty(Number(source.qty) - already);
      const requested = roundQty(line.qty_retur);
      if (sisa <= 0) {
        full = true;
        return;
      }
      if (requested > sisa) {
        shortage = {
          transaction_item_id: source.id,
          product_nama: source.product_nama,
          qty_terjual: roundQty(source.qty),
          qty_sudah_diretur: already,
          sisa,
          diminta: requested,
        };
        return;
      }
      const subtotal = round2(requested * Number(source.harga_satuan));
      const hppRetur = round2(requested * Number(source.hpp_snapshot));
      totalRetur += subtotal;
      totalHppRetur += hppRetur;
      itemPayload.push({
        id: crypto.randomUUID(),
        transaction_item_id: source.id,
        product_id: source.product_id,
        qty_retur: requested,
        harga_satuan_snapshot: round2(source.harga_satuan),
        hpp_snapshot: round2(source.hpp_snapshot),
        subtotal_retur: subtotal,
      });
    }

    const returnId = crypto.randomUUID();
    await tx.query(
      `INSERT INTO sales_returns (id, kode_retur, transaction_id, tanggal, alasan, total_retur, total_hpp_retur, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        returnId,
        kodeRetur,
        transactionId,
        tanggal || new Date(),
        alasan,
        round2(totalRetur),
        round2(totalHppRetur),
        actor.actorId || null,
      ],
    );

    for (const item of itemPayload) {
      await tx.query(
        `INSERT INTO sales_return_items
           (id, return_id, transaction_item_id, product_id, qty_retur, harga_satuan_snapshot, hpp_snapshot, subtotal_retur)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          item.id,
          returnId,
          item.transaction_item_id,
          item.product_id,
          item.qty_retur,
          item.harga_satuan_snapshot,
          item.hpp_snapshot,
          item.subtotal_retur,
        ],
      );
      await tx.query('UPDATE products SET stok_tersedia = stok_tersedia + $1 WHERE id = $2', [
        item.qty_retur,
        item.product_id,
      ]);
    }

    await writeAuditLog(
      {
        actorId: actor.actorId || null,
        action: 'transaction.return',
        entityType: 'transaction',
        entityId: transactionId,
        before: { kode_transaksi: trxRows[0].kode_transaksi },
        after: {
          kode_retur: kodeRetur,
          alasan,
          total_retur: round2(totalRetur),
          total_hpp_retur: round2(totalHppRetur),
          items: itemPayload.map((item) => ({
            transaction_item_id: item.transaction_item_id,
            product_id: item.product_id,
            qty_retur: item.qty_retur,
            subtotal_retur: item.subtotal_retur,
          })),
        },
        ip: actor.ip || null,
      },
      tx,
    );
  });

  if (notFound) return { notFound: true };
  if (full) return { full: true };
  if (shortage) return { shortage };
  return { ok: true, kode_retur: kodeRetur };
}
