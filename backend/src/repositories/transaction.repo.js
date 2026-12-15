const { query, withTransaction } = require('../config/db');
const { writeAuditLog } = require('../services/audit.service');
const salesReturnRepo = require('./salesReturn.repo');
const transactionPaymentRepo = require('./transactionPayment.repo');

const ENTITY_TYPE = 'transaction';

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const m = val.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!m) return null;
    return m[1];
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function defaultNominal(statusBayar, total) {
  if (statusBayar === 'lunas') return total;
  if (statusBayar === 'dp') return Math.round(total * 0.5 * 100) / 100;
  return 0;
}

function defaultSisa(statusBayar, total, nominalDibayar) {
  if (statusBayar === 'lunas') return 0;
  return Math.max(0, Math.round((total - nominalDibayar) * 100) / 100);
}

function roundQty(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

function mapTransactionRow(row, items = [], returnSummary = null) {
  const total = Number(row.total || 0);
  const totalHpp = Number(row.total_hpp || 0);
  const labaKotor = Number(row.laba_kotor || 0);
  let marginPersen = 0;
  if (total > 0) marginPersen = Math.round((labaKotor / total) * 1000) / 10;

  const statusBayar = row.status_bayar || 'lunas';
  const hasNominal = row.nominal_dibayar !== null && row.nominal_dibayar !== undefined;
  let nominalDibayar = 0;
  if (hasNominal) nominalDibayar = Number(row.nominal_dibayar);
  else nominalDibayar = defaultNominal(statusBayar, total);

  const hasSisa = row.sisa_tagihan !== null && row.sisa_tagihan !== undefined;
  let sisaTagihan = 0;
  if (hasSisa) sisaTagihan = Number(row.sisa_tagihan);
  else sisaTagihan = defaultSisa(statusBayar, total, nominalDibayar);

  return {
    id: row.id,
    kode_transaksi: row.kode_transaksi,
    tanggal: row.tanggal,
    pelanggan_tipe: row.pelanggan_tipe,
    nama_pelanggan_anonim: row.nama_pelanggan_anonim,
    total,
    total_hpp: totalHpp,
    laba_kotor: labaKotor,
    margin_persen: marginPersen,
    metode_bayar: row.metode_bayar,
    status_bayar: statusBayar,
    nominal_dibayar: nominalDibayar,
    sisa_tagihan: sisaTagihan,
    tanggal_bayar: row.tanggal_bayar || null,
    tanggal_jatuh_tempo: formatDateOnly(row.tanggal_jatuh_tempo),
    data_origin: row.data_origin,
    created_by: row.created_by,
    created_at: row.created_at,
    items: items.map((it) => ({
      id: it.id,
      product_id: it.product_id,
      product_nama: it.product_nama || '',
      product_kategori: it.product_kategori || '',
      image_url: it.image_url || '/products/sekar-jagad.svg',
      qty: Number(it.qty || 0),
      harga_satuan: Number(it.harga_satuan || 0),
      hpp_snapshot: Number(it.hpp_snapshot || 0),
      subtotal: Number(it.subtotal || 0),
    })),
  };
}

function buildWhereSql(clauses) {
  if (clauses.length === 0) return '';
  return `WHERE ${clauses.join(' AND ')}`;
}

function aggregateDemand(items) {
  const demand = new Map();
  for (const item of items) {
    const previous = demand.get(item.product_id) || 0;
    demand.set(item.product_id, roundQty(previous + Number(item.qty || 0)));
  }
  return demand;
}

function computeShortage(stockMap, demandMap) {
  const shortage = [];
  for (const [productId, demanded] of demandMap.entries()) {
    const stockRow = stockMap.get(productId);
    let tersedia = 0;
    if (stockRow) tersedia = roundQty(stockRow.stok_tersedia);
    if (!stockRow || demanded > tersedia) {
      let nama = productId;
      if (stockRow) nama = stockRow.nama;
      shortage.push({
        product_id: productId,
        nama,
        tersedia,
        diminta: demanded,
        kurang: roundQty(demanded - tersedia),
      });
    }
  }
  return shortage;
}

function buildStockMap(rows) {
  const map = new Map();
  for (const row of rows) {
    map.set(row.id, { id: row.id, nama: row.nama, stok_tersedia: roundQty(row.stok_tersedia) });
  }
  return map;
}

// Row-level locking (FOR UPDATE) dengan urutan id tetap agar tidak deadlock antar transaksi.
async function lockProducts(tx, productIds) {
  const ids = [...new Set(productIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { rows } = await tx.query(
    `SELECT id, nama, stok_tersedia
     FROM products
     WHERE id = ANY($1::uuid[])
     ORDER BY id
     FOR UPDATE`,
    [ids],
  );
  return buildStockMap(rows);
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  return Number(value);
}

function transactionAuditSnapshot(row, items = []) {
  if (!row) return null;
  return {
    kode_transaksi: row.kode_transaksi,
    tanggal: row.tanggal,
    pelanggan_tipe: row.pelanggan_tipe,
    nama_pelanggan_anonim: row.nama_pelanggan_anonim,
    total: toNumberOrNull(row.total),
    total_hpp: toNumberOrNull(row.total_hpp),
    laba_kotor: toNumberOrNull(row.laba_kotor),
    metode_bayar: row.metode_bayar,
    status_bayar: row.status_bayar,
    nominal_dibayar: toNumberOrNull(row.nominal_dibayar),
    sisa_tagihan: toNumberOrNull(row.sisa_tagihan),
    tanggal_bayar: row.tanggal_bayar || null,
    tanggal_jatuh_tempo: formatDateOnly(row.tanggal_jatuh_tempo),
    data_origin: row.data_origin,
    items: items.map((item) => ({
      product_id: item.product_id,
      qty: roundQty(item.qty),
      harga_satuan: toNumberOrNull(item.harga_satuan),
      hpp_snapshot: toNumberOrNull(item.hpp_snapshot),
      subtotal: toNumberOrNull(item.subtotal),
    })),
  };
}

const LIST_SORT_COLUMNS = Object.freeze({
  tanggal: 't.tanggal',
  total: 't.total',
  created_at: 't.created_at',
  sisa_tagihan: 't.sisa_tagihan',
});
const LIST_DEFAULT_ORDER_BY = 't.tanggal DESC, t.created_at DESC, t.id ASC';
const LIST_DEFAULT_LIMIT = 50;
const LIST_MAX_LIMIT = 200;

// K9: hanya kolom whitelist yang masuk ORDER BY; tie-break id agar halaman stabil.
function buildOrderBy(sort) {
  const tokens = String(sort || '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  const parts = [];
  for (const token of tokens) {
    const descending = token.startsWith('-');
    const field = descending ? token.slice(1) : token;
    const column = LIST_SORT_COLUMNS[field];
    if (!column) continue;
    let direction = 'ASC';
    if (descending) direction = 'DESC';
    parts.push(`${column} ${direction}`);
  }
  if (parts.length === 0) return LIST_DEFAULT_ORDER_BY;
  return `${parts.join(', ')}, t.id ASC`;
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
function buildListFilters({
  data_origin,
  pelanggan_tipe,
  status_bayar,
  start_date_bound,
  end_date_exclusive,
  q,
} = {}) {
  const clauses = [];
  const params = [];

  if (data_origin && data_origin !== 'SEMUA') {
    params.push(data_origin);
    clauses.push(`t.data_origin = $${params.length}`);
  }
  if (pelanggan_tipe && pelanggan_tipe !== 'SEMUA') {
    params.push(pelanggan_tipe);
    clauses.push(`t.pelanggan_tipe = $${params.length}`);
  }
  if (status_bayar && status_bayar !== 'SEMUA') {
    params.push(status_bayar);
    clauses.push(`t.status_bayar = $${params.length}`);
  }
  if (start_date_bound instanceof Date && !Number.isNaN(start_date_bound.getTime())) {
    params.push(start_date_bound);
    clauses.push(`t.tanggal >= $${params.length}`);
  }
  if (end_date_exclusive instanceof Date && !Number.isNaN(end_date_exclusive.getTime())) {
    params.push(end_date_exclusive);
    clauses.push(`t.tanggal < $${params.length}`);
  }
  const keyword = String(q || '').trim();
  if (keyword) {
    params.push(`%${keyword}%`);
    clauses.push(
      `(t.kode_transaksi ILIKE $${params.length} OR t.nama_pelanggan_anonim ILIKE $${params.length} OR t.pelanggan_tipe ILIKE $${params.length})`,
    );
  }

  return { whereSql: buildWhereSql(clauses), params };
}

async function attachItems(trxRows) {
  if (trxRows.length === 0) return [];
  const ids = trxRows.map((row) => row.id);
  const { rows: itemRows } = await query(
    `SELECT ti.*, p.nama AS product_nama, p.kategori AS product_kategori, p.image_url
     FROM transaction_items ti
     JOIN products p ON p.id = ti.product_id
     WHERE ti.transaction_id = ANY($1::uuid[])`,
    [ids],
  );

  const itemsByTrx = new Map();
  for (const item of itemRows) {
    if (!itemsByTrx.has(item.transaction_id)) {
      itemsByTrx.set(item.transaction_id, []);
    }
    itemsByTrx.get(item.transaction_id).push(item);
  }

  return trxRows.map((row) => mapTransactionRow(row, itemsByTrx.get(row.id) || []));
}

/** GET /transactions: filter + sort whitelist + pagination (COUNT total terpisah, item hanya untuk halaman ini). */
async function listTransactionsPage(filters = {}) {
  const { page, limit } = normalizePagination(filters);
  const { whereSql, params } = buildListFilters(filters);
  const offset = (page - 1) * limit;

  const [listResult, countResult] = await Promise.all([
    query(
      `SELECT t.*
       FROM transactions t
       ${whereSql}
       ORDER BY ${buildOrderBy(filters.sort)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*)::int AS total FROM transactions t ${whereSql}`, params),
  ]);

  const items = await attachItems(listResult.rows);
  // UC-F03: ringkasan retur derivatif (has_return & total_retur) tanpa mengubah histori asli.
  const returnSummary = await salesReturnRepo.summarizeReturnsByTransactionIds(
    listResult.rows.map((row) => row.id),
  );
  const mapped = items.map((trx) => ({
    ...trx,
    has_return: returnSummary.get(trx.id)?.has_return || false,
    total_retur: returnSummary.get(trx.id)?.total_retur || 0,
  }));
  let total = 0;
  if (countResult.rows[0]) total = Number(countResult.rows[0].total || 0);
  return {
    items: mapped,
    total,
    page,
    limit,
  };
}

// Kompatibilitas pemanggil lama yang mengharapkan array penuh.
async function listTransactions(filters = {}) {
  const result = await listTransactionsPage({ ...filters, page: 1, limit: LIST_MAX_LIMIT });
  return result.items;
}

async function findTransactionById(id) {
  const { rows } = await query('SELECT * FROM transactions WHERE id = $1 LIMIT 1', [id]);
  if (!rows[0]) return null;
  const { rows: itemRows } = await query(
    `SELECT ti.*, p.nama AS product_nama, p.kategori AS product_kategori, p.image_url
     FROM transaction_items ti
     JOIN products p ON p.id = ti.product_id
     WHERE ti.transaction_id = $1`,
    [id],
  );
  const [mapped] = [mapTransactionRow(rows[0], itemRows)];
  const returnSummary = await salesReturnRepo.summarizeReturnsByTransactionIds([id]);
  const returns = await salesReturnRepo.listReturnsByTransaction(id);
  // UC-F04: riwayat cicilan ikut di detail agar modal POS menampilkan ledger.
  const payments = await transactionPaymentRepo.listPaymentsByTransaction(id);
  return {
    ...mapped,
    has_return: returnSummary.get(id)?.has_return || false,
    total_retur: returnSummary.get(id)?.total_retur || 0,
    returns,
    payments,
  };
}

async function listDistinctTransactionOptions() {
  const [{ rows: segRows }, { rows: methodRows }] = await Promise.all([
    query(
      `SELECT DISTINCT pelanggan_tipe AS val
       FROM transactions
       WHERE pelanggan_tipe IS NOT NULL AND TRIM(pelanggan_tipe) <> ''
       ORDER BY pelanggan_tipe ASC`,
    ),
    query(
      `SELECT DISTINCT metode_bayar AS val
       FROM transactions
       WHERE metode_bayar IS NOT NULL AND TRIM(metode_bayar) <> ''
       ORDER BY metode_bayar ASC`,
    ),
  ]);
  return {
    segments: segRows.map((r) => String(r.val).trim()).filter(Boolean),
    paymentMethods: methodRows.map((r) => String(r.val).trim()).filter(Boolean),
  };
}

/**
 * POST /transactions: cek & potong stok dengan FOR UPDATE, simpan header + item,
 * tulis audit_logs — semua dalam satu transaksi PostgreSQL.
 * Kembalikan `{ shortage }` (tanpa menulis apa pun) bila stok kurang.
 */
async function createTransactionAtomic(trxPayload, itemsPayload, audit = {}) {
  let shortage = [];

  await withTransaction(async (tx) => {
    const demand = aggregateDemand(itemsPayload);
    const stockMap = await lockProducts(tx, [...demand.keys()]);
    shortage = computeShortage(stockMap, demand);
    if (shortage.length > 0) return;

    await tx.query(
      `INSERT INTO transactions (
        id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim,
        total, total_hpp, laba_kotor, metode_bayar, status_bayar,
        nominal_dibayar, sisa_tagihan, tanggal_bayar, tanggal_jatuh_tempo,
        data_origin, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        trxPayload.id,
        trxPayload.kode_transaksi,
        trxPayload.tanggal,
        trxPayload.pelanggan_tipe,
        trxPayload.nama_pelanggan_anonim,
        trxPayload.total,
        trxPayload.total_hpp,
        trxPayload.laba_kotor,
        trxPayload.metode_bayar,
        trxPayload.status_bayar,
        trxPayload.nominal_dibayar,
        trxPayload.sisa_tagihan,
        trxPayload.tanggal_bayar || null,
        trxPayload.tanggal_jatuh_tempo || null,
        trxPayload.data_origin,
        trxPayload.created_by,
      ],
    );

    for (const item of itemsPayload) {
      await tx.query(
        `INSERT INTO transaction_items (id, transaction_id, product_id, qty, harga_satuan, hpp_snapshot, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          item.id,
          trxPayload.id,
          item.product_id,
          item.qty,
          item.harga_satuan,
          item.hpp_snapshot,
          item.subtotal,
        ],
      );
      await tx.query(
        `UPDATE products SET stok_tersedia = stok_tersedia - $1 WHERE id = $2`,
        [item.qty, item.product_id],
      );
    }

    await writeAuditLog(
      {
        actorId: audit.actorId || null,
        action: 'transaction.create',
        entityType: ENTITY_TYPE,
        entityId: trxPayload.id,
        before: null,
        after: transactionAuditSnapshot(trxPayload, itemsPayload),
        ip: audit.ip || null,
      },
      tx,
    );
  });

  if (shortage.length > 0) return { shortage, transaction: null };
  return { shortage: [], transaction: await findTransactionById(trxPayload.id) };
}


const UPDATE_ALLOWED = [
  'tanggal',
  'pelanggan_tipe',
  'nama_pelanggan_anonim',
  'metode_bayar',
  'status_bayar',
  'total',
  'total_hpp',
  'laba_kotor',
  'nominal_dibayar',
  'sisa_tagihan',
  'tanggal_bayar',
  'tanggal_jatuh_tempo',
];

/**
 * PUT /transactions/:id: kembalikan stok item lama, validasi & potong stok item baru
 * (FOR UPDATE), ganti item + header, dan tulis audit before/after.
 */
async function updateTransactionAtomic(id, fields, nextItemsPayload = null, audit = {}) {
  let shortage = [];
  let notFound = false;

  await withTransaction(async (tx) => {
    const { rows: currentRows } = await tx.query(
      'SELECT * FROM transactions WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!currentRows[0]) {
      notFound = true;
      return;
    }
    const current = currentRows[0];

    const { rows: oldItems } = await tx.query(
      'SELECT product_id, qty, harga_satuan, hpp_snapshot, subtotal FROM transaction_items WHERE transaction_id = $1',
      [id],
    );

    let afterItems = oldItems;
    if (Array.isArray(nextItemsPayload)) {
      const demand = aggregateDemand(nextItemsPayload);
      const restoreMap = new Map();
      for (const oldItem of oldItems) {
        const restored = roundQty((restoreMap.get(oldItem.product_id) || 0) + Number(oldItem.qty || 0));
        restoreMap.set(oldItem.product_id, restored);
      }

      const ids = new Set([...demand.keys(), ...restoreMap.keys()]);
      const stockMap = await lockProducts(tx, [...ids]);
      const effectiveStock = new Map();
      for (const [productId, stockRow] of stockMap.entries()) {
        const restored = restoreMap.get(productId) || 0;
        effectiveStock.set(productId, {
          nama: stockRow.nama,
          stok_tersedia: roundQty(stockRow.stok_tersedia + restored),
        });
      }
      for (const productId of demand.keys()) {
        if (effectiveStock.has(productId)) continue;
        effectiveStock.set(productId, { nama: productId, stok_tersedia: 0 });
      }

      shortage = computeShortage(effectiveStock, demand);
      if (shortage.length > 0) return;

      for (const [productId, qty] of restoreMap.entries()) {
        await tx.query('UPDATE products SET stok_tersedia = stok_tersedia + $1 WHERE id = $2', [
          qty,
          productId,
        ]);
      }
      await tx.query('DELETE FROM transaction_items WHERE transaction_id = $1', [id]);

      for (const item of nextItemsPayload) {
        await tx.query(
          `INSERT INTO transaction_items (id, transaction_id, product_id, qty, harga_satuan, hpp_snapshot, subtotal)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            item.id,
            id,
            item.product_id,
            item.qty,
            item.harga_satuan,
            item.hpp_snapshot,
            item.subtotal,
          ],
        );
        await tx.query('UPDATE products SET stok_tersedia = stok_tersedia - $1 WHERE id = $2', [
          item.qty,
          item.product_id,
        ]);
      }
      afterItems = nextItemsPayload;
    }

    const sets = [];
    const params = [];
    for (const col of UPDATE_ALLOWED) {
      if (fields[col] !== undefined) {
        params.push(fields[col]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (sets.length > 0) {
      params.push(id);
      await tx.query(`UPDATE transactions SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    }

    const { rows: afterRows } = await tx.query('SELECT * FROM transactions WHERE id = $1', [id]);
    await writeAuditLog(
      {
        actorId: audit.actorId || null,
        action: 'transaction.update',
        entityType: ENTITY_TYPE,
        entityId: id,
        before: transactionAuditSnapshot(current, oldItems),
        after: transactionAuditSnapshot(afterRows[0], afterItems),
        ip: audit.ip || null,
      },
      tx,
    );
  });

  if (notFound) return { notFound: true, shortage: [], transaction: null };
  if (shortage.length > 0) return { notFound: false, shortage, transaction: null };
  return { notFound: false, shortage: [], transaction: await findTransactionById(id) };
}


/** PATCH/PUT /transactions/:id/status: update kolom pembayaran + audit before/after (atomik). */
async function updateTransactionStatus(id, fields, audit = {}) {
  let notFound = false;

  await withTransaction(async (tx) => {
    const { rows: currentRows } = await tx.query(
      'SELECT * FROM transactions WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!currentRows[0]) {
      notFound = true;
      return;
    }
    const current = currentRows[0];

    const allowed = ['status_bayar', 'nominal_dibayar', 'sisa_tagihan', 'tanggal_bayar', 'tanggal_jatuh_tempo'];
    const sets = [];
    const params = [];
    for (const col of allowed) {
      if (fields[col] !== undefined) {
        params.push(fields[col]);
        sets.push(`${col} = $${params.length}`);
      }
    }

    if (sets.length > 0) {
      params.push(id);
      await tx.query(`UPDATE transactions SET ${sets.join(', ')} WHERE id = $${params.length}`, params);

      const { rows: afterRows } = await tx.query('SELECT * FROM transactions WHERE id = $1', [id]);
      await writeAuditLog(
        {
          actorId: audit.actorId || null,
          action: 'transaction.status_change',
          entityType: ENTITY_TYPE,
          entityId: id,
          before: {
            kode_transaksi: current.kode_transaksi,
            status_bayar: current.status_bayar,
            nominal_dibayar: toNumberOrNull(current.nominal_dibayar),
            sisa_tagihan: toNumberOrNull(current.sisa_tagihan),
            tanggal_bayar: current.tanggal_bayar || null,
            tanggal_jatuh_tempo: formatDateOnly(current.tanggal_jatuh_tempo),
          },
          after: {
            kode_transaksi: afterRows[0].kode_transaksi,
            status_bayar: afterRows[0].status_bayar,
            nominal_dibayar: toNumberOrNull(afterRows[0].nominal_dibayar),
            sisa_tagihan: toNumberOrNull(afterRows[0].sisa_tagihan),
            tanggal_bayar: afterRows[0].tanggal_bayar || null,
            tanggal_jatuh_tempo: formatDateOnly(afterRows[0].tanggal_jatuh_tempo),
          },
          ip: audit.ip || null,
        },
        tx,
      );
    }
  });

  if (notFound) return { notFound: true, transaction: null };
  return { notFound: false, transaction: await findTransactionById(id) };
}

/** DELETE /transactions/:id (owner): pulihkan stok seluruh item, hapus transaksi, tulis audit before. */
async function deleteTransactionAtomic(id, audit = {}) {
  let notFound = false;
  let restoredItems = [];

  await withTransaction(async (tx) => {
    const { rows: currentRows } = await tx.query(
      'SELECT * FROM transactions WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!currentRows[0]) {
      notFound = true;
      return;
    }
    const current = currentRows[0];

    const { rows: items } = await tx.query(
      'SELECT product_id, qty, harga_satuan, hpp_snapshot, subtotal FROM transaction_items WHERE transaction_id = $1',
      [id],
    );
    restoredItems = items.map((item) => ({
      product_id: item.product_id,
      qty: Number(item.qty || 0),
    }));

    await lockProducts(tx, items.map((item) => item.product_id));
    for (const item of restoredItems) {
      await tx.query('UPDATE products SET stok_tersedia = stok_tersedia + $1 WHERE id = $2', [
        item.qty,
        item.product_id,
      ]);
    }

    await tx.query('DELETE FROM transaction_items WHERE transaction_id = $1', [id]);
    await tx.query('DELETE FROM transactions WHERE id = $1', [id]);

    await writeAuditLog(
      {
        actorId: audit.actorId || null,
        action: 'transaction.delete',
        entityType: ENTITY_TYPE,
        entityId: id,
        before: transactionAuditSnapshot(current, items),
        after: null,
        ip: audit.ip || null,
      },
      tx,
    );
  });

  return { notFound, restored_items: restoredItems };
}


function importedNominal(row) {
  if (row.nominal_dibayar !== null && row.nominal_dibayar !== undefined) return row.nominal_dibayar;
  return defaultNominal(row.status_bayar, Number(row.total || 0));
}

function importedSisa(row) {
  if (row.sisa_tagihan !== null && row.sisa_tagihan !== undefined) return row.sisa_tagihan;
  const total = Number(row.total || 0);
  const nominal = Number(importedNominal(row) || 0);
  return defaultSisa(row.status_bayar, total, nominal);
}

function importedTanggalBayar(row) {
  if (row.tanggal_bayar) return row.tanggal_bayar;
  if (row.status_bayar === 'belum_bayar') return null;
  return row.tanggal;
}

async function bulkInsertImportedTransactions(rows) {
  let inserted = 0;
  await withTransaction(async (tx) => {
    for (const row of rows) {
      await tx.query(
        `INSERT INTO transactions (
          id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim,
          total, total_hpp, laba_kotor, metode_bayar, status_bayar,
          nominal_dibayar, sisa_tagihan, tanggal_bayar, tanggal_jatuh_tempo,
          data_origin, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          row.id,
          row.kode_transaksi,
          row.tanggal,
          row.pelanggan_tipe,
          row.nama_pelanggan_anonim,
          row.total,
          row.total_hpp,
          row.laba_kotor,
          row.metode_bayar,
          row.status_bayar,
          importedNominal(row),
          importedSisa(row),
          importedTanggalBayar(row),
          row.tanggal_jatuh_tempo || null,
          row.data_origin,
          row.created_by,
        ],
      );
      inserted += 1;
    }
  });
  return inserted;
}

// T-F8A-02: agregasi dashboard di SQL ($n) zona WIB; menggantikan muat 500 baris ke Node.
function buildDashboardAggFilters({
  data_origin,
  pelanggan_tipe,
  start_date,
  end_date,
  start_date_bound,
  end_date_exclusive,
  periode,
  kategori,
} = {}) {
  const clauses = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    clauses.push(sql.replace('$$', `$${params.length}`));
  };
  if (data_origin && data_origin !== 'SEMUA') add('t.data_origin = $$', data_origin);
  if (pelanggan_tipe && pelanggan_tipe !== 'SEMUA') add('t.pelanggan_tipe = $$', pelanggan_tipe);
  if (start_date) {
    add("t.tanggal >= ($$::date AT TIME ZONE 'Asia/Jakarta')", start_date);
  } else if (start_date_bound instanceof Date && !Number.isNaN(start_date_bound.getTime())) {
    add('t.tanggal >= $$', start_date_bound);
  }
  if (end_date) {
    add("t.tanggal < (($$::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Jakarta')", end_date);
  } else if (end_date_exclusive instanceof Date && !Number.isNaN(end_date_exclusive.getTime())) {
    add('t.tanggal < $$', end_date_exclusive);
  }
  if (periode && periode !== 'all' && periode !== 'custom') {
    const expr = "TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM')";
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
  if (kategori && kategori !== 'Semua Kategori') {
    params.push(kategori);
    clauses.push(
      `EXISTS (SELECT 1 FROM transaction_items ti_k JOIN products p_k ON p_k.id = ti_k.product_id
               WHERE ti_k.transaction_id = t.id AND p_k.kategori = $${params.length})`,
    );
  }
  return { whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

async function getDashboardAggregates(filters = {}) {
  const { whereSql, params } = buildDashboardAggFilters(filters);
  const nominalExpr = `COALESCE(t.nominal_dibayar, CASE WHEN t.status_bayar = 'lunas' THEN t.total
    WHEN t.status_bayar = 'dp' THEN ROUND(t.total * 0.5, 2) ELSE 0 END)`;
  const groupExpr = filters.use_daily_trend
    ? "TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')"
    : "TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM')";
  // UC-F03: omzet/HPP/laba neto = kolom transaksi dikurangi retur pada periode yang sama
  // (retur difilter pada rentang tanggal WIB yang sama bila rentang aktif).
  const netParams = [...params];
  const returnDateClauses = [];
  if (filters.start_date) {
    netParams.push(filters.start_date);
    returnDateClauses.push(`sr.tanggal >= ($${netParams.length}::date AT TIME ZONE 'Asia/Jakarta')`);
  } else if (filters.start_date_bound instanceof Date && !Number.isNaN(filters.start_date_bound.getTime())) {
    netParams.push(filters.start_date_bound);
    returnDateClauses.push(`sr.tanggal >= $${netParams.length}`);
  }
  if (filters.end_date) {
    netParams.push(filters.end_date);
    returnDateClauses.push(`sr.tanggal < (($${netParams.length}::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Jakarta')`);
  } else if (filters.end_date_exclusive instanceof Date && !Number.isNaN(filters.end_date_exclusive.getTime())) {
    netParams.push(filters.end_date_exclusive);
    returnDateClauses.push(`sr.tanggal < $${netParams.length}`);
  }
  const returnDateWhere = returnDateClauses.length ? `WHERE ${returnDateClauses.join(' AND ')}` : '';
  const returnCte = `
    WITH return_agg AS (
      SELECT sr.transaction_id,
             COALESCE(SUM(sr.total_retur), 0) AS total_retur,
             COALESCE(SUM(sr.total_hpp_retur), 0) AS total_hpp_retur,
             COALESCE(SUM(sr.total_retur - sr.total_hpp_retur), 0) AS laba_retur
        FROM sales_returns sr
        ${returnDateWhere}
       GROUP BY sr.transaction_id
    )`;
  const returnJoins = 'LEFT JOIN return_agg r ON r.transaction_id = t.id';
  const returnWhere = whereSql
    ? `WHERE ${whereSql.replace(/^WHERE /, '').replace(/\bt\./g, 't.')}`
    : '';
  const netSelect = `
    COALESCE(SUM(t.total) - COALESCE(SUM(r.total_retur), 0), 0) AS omzet_net,
    COALESCE(SUM(t.total_hpp) - COALESCE(SUM(r.total_hpp_retur), 0), 0) AS hpp_net,
    COALESCE(SUM(t.laba_kotor) - COALESCE(SUM(r.laba_retur), 0), 0) AS laba_net,
    COALESCE(SUM(r.total_retur), 0) AS total_retur,
    COALESCE(SUM(r.total_hpp_retur), 0) AS total_hpp_retur`;

  const [totalsRes, methodRes, segmentRes, trendRes, productTotalsRes, productSalesRes, netRes] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS jumlah_transaksi,
              COALESCE(SUM(t.total), 0) AS omzet,
              COALESCE(SUM(t.total_hpp), 0) AS total_hpp,
              COALESCE(SUM(t.laba_kotor), 0) AS laba_kotor,
              COUNT(*) FILTER (WHERE t.status_bayar = 'lunas')::int AS lunas_count,
              COUNT(*) FILTER (WHERE t.status_bayar = 'dp')::int AS dp_count,
              COUNT(*) FILTER (WHERE t.status_bayar NOT IN ('lunas', 'dp'))::int AS belum_count,
              COALESCE(SUM(t.total) FILTER (WHERE t.status_bayar = 'lunas'), 0) AS lunas_total,
              COALESCE(SUM(t.total) FILTER (WHERE t.status_bayar = 'dp'), 0) AS dp_total,
              COALESCE(SUM(t.total) FILTER (WHERE t.status_bayar NOT IN ('lunas', 'dp')), 0) AS belum_total,
              COALESCE(SUM(${nominalExpr}), 0) AS kas_masuk,
              COALESCE(SUM(COALESCE(t.sisa_tagihan, CASE WHEN t.status_bayar = 'lunas' THEN 0
                ELSE GREATEST(0, ROUND(t.total - ${nominalExpr}, 2)) END)), 0) AS piutang
         FROM transactions t ${whereSql}`,
      params,
    ),
    query(
      `SELECT LOWER(TRIM(COALESCE(t.metode_bayar, 'transfer'))) AS metode_norm,
              (ARRAY_AGG(t.metode_bayar ORDER BY t.tanggal DESC, t.id DESC))[1] AS metode_raw,
              COALESCE(SUM(t.total), 0) AS total,
              COALESCE(SUM(${nominalExpr}), 0) AS kas_diterima,
              COUNT(*)::int AS transaksi
         FROM transactions t ${whereSql}
        GROUP BY LOWER(TRIM(COALESCE(t.metode_bayar, 'transfer')))
        ORDER BY SUM(t.total) DESC`,
      params,
    ),
    query(
      `SELECT t.pelanggan_tipe AS segmen,
              COALESCE(SUM(t.total), 0) AS omzet,
              COALESCE(SUM(t.total_hpp), 0) AS hpp,
              COUNT(*)::int AS transaksi
         FROM transactions t ${whereSql}
        GROUP BY t.pelanggan_tipe
        ORDER BY MAX(t.tanggal) DESC, t.pelanggan_tipe ASC`,
      params,
    ),
    query(
      `SELECT ${groupExpr} AS key,
              COALESCE(SUM(t.total), 0) AS omzet,
              COALESCE(SUM(t.total_hpp), 0) AS hpp,
              COALESCE(SUM(t.laba_kotor), 0) AS laba_kotor
         FROM transactions t ${whereSql}
        GROUP BY ${groupExpr}
        ORDER BY ${groupExpr}`,
      params,
    ),
    query(
      `SELECT p.nama AS nama, COALESCE(SUM(ti.subtotal), 0) AS omzet
         FROM transactions t
         JOIN transaction_items ti ON ti.transaction_id = t.id
         JOIN products p ON p.id = ti.product_id
         ${whereSql}
        GROUP BY p.nama
        ORDER BY SUM(ti.subtotal) DESC`,
      params,
    ),
    query(
      `SELECT ti.product_id,
              COALESCE(SUM(ti.qty), 0) AS qty,
              COALESCE(SUM(ti.subtotal), 0) AS omzet,
              COALESCE(SUM(ti.hpp_snapshot * ti.qty), 0) AS hpp
         FROM transactions t JOIN transaction_items ti ON ti.transaction_id = t.id
         ${whereSql}
        GROUP BY ti.product_id`,
      params,
    ),
    // UC-F03: KPI neto retur (omzet/HPP/laba dikurangi dokumen retur periode terkait).
    query(
      `${returnCte}
       SELECT ${netSelect}
         FROM transactions t ${returnJoins} ${returnWhere}`,
      netParams,
    ),
  ]);

  const n = (v) => Number(v || 0);
  const totalsRow = totalsRes.rows[0] || {};
  const netRow = netRes.rows[0] || {};
  return {
    jumlah_transaksi: Number(totalsRow.jumlah_transaksi || 0),
    omzet: n(totalsRow.omzet),
    total_hpp: n(totalsRow.total_hpp),
    laba_kotor: n(totalsRow.laba_kotor),
    omzet_net: n(netRow.omzet_net),
    total_hpp_net: n(netRow.hpp_net),
    laba_kotor_net: n(netRow.laba_net),
    total_retur: n(netRow.total_retur),
    total_hpp_retur: n(netRow.total_hpp_retur),
    lunas_count: Number(totalsRow.lunas_count || 0),
    dp_count: Number(totalsRow.dp_count || 0),
    belum_count: Number(totalsRow.belum_count || 0),
    lunas_total: n(totalsRow.lunas_total),
    dp_total: n(totalsRow.dp_total),
    belum_total: n(totalsRow.belum_total),
    kas_masuk: n(totalsRow.kas_masuk),
    piutang: n(totalsRow.piutang),
    methods: methodRes.rows.map((r) => ({
      metode_norm: String(r.metode_norm || ''),
      metode_raw: String(r.metode_raw || 'transfer'),
      total: n(r.total),
      kas_diterima: n(r.kas_diterima),
      transaksi: Number(r.transaksi || 0),
    })),
    segments: segmentRes.rows.map((r) => ({
      segmen: String(r.segmen || ''),
      omzet: n(r.omzet),
      hpp: n(r.hpp),
      transaksi: Number(r.transaksi || 0),
    })),
    trend: trendRes.rows.map((r) => ({
      key: String(r.key || ''),
      omzet: n(r.omzet),
      hpp: n(r.hpp),
      laba_kotor: n(r.laba_kotor),
    })),
    product_totals: productTotalsRes.rows.map((r) => ({ nama: String(r.nama || ''), omzet: n(r.omzet) })),
    product_sales: productSalesRes.rows.map((r) => ({
      product_id: r.product_id,
      qty: n(r.qty),
      omzet: n(r.omzet),
      hpp: n(r.hpp),
    })),
  };
}

module.exports = {
  listTransactions,
  listTransactionsPage,
  findTransactionById,
  createTransactionAtomic,
  updateTransactionStatus,
  updateTransaction: updateTransactionAtomic,
  updateTransactionAtomic,
  listDistinctTransactionOptions,
  deleteTransactionAtomic,
  bulkInsertImportedTransactions,
  aggregateDemand,
  computeShortage,
  getDashboardAggregates,
};
