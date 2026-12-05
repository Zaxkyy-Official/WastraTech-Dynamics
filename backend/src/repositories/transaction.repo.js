const { query, withTransaction } = require('../config/db');

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const m = val.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function mapTransactionRow(row, items = []) {
  const total = Number(row.total || 0);
  const totalHpp = Number(row.total_hpp || 0);
  const labaKotor = Number(row.laba_kotor || 0);
  const marginPersen = total > 0 ? Math.round((labaKotor / total) * 1000) / 10 : 0;
  const statusBayar = row.status_bayar || 'lunas';
  const hasNominal = row.nominal_dibayar !== null && row.nominal_dibayar !== undefined;
  const nominalDibayar = hasNominal
    ? Number(row.nominal_dibayar)
    : statusBayar === 'lunas'
      ? total
      : statusBayar === 'dp'
        ? Math.round(total * 0.5 * 100) / 100
        : 0;
  const hasSisa = row.sisa_tagihan !== null && row.sisa_tagihan !== undefined;
  const sisaTagihan = hasSisa
    ? Number(row.sisa_tagihan)
    : Math.max(0, Math.round((total - nominalDibayar) * 100) / 100);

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

async function listTransactions({
  data_origin,
  pelanggan_tipe,
  status_bayar,
  start_date_bound,
  end_date_exclusive,
  limit = 500,
} = {}) {
  const clauses = [];
  const params = [];

  if (data_origin && data_origin !== 'SEMUA') {
    clauses.push('t.data_origin = ?');
    params.push(data_origin);
  }
  if (pelanggan_tipe && pelanggan_tipe !== 'SEMUA') {
    clauses.push('t.pelanggan_tipe = ?');
    params.push(pelanggan_tipe);
  }
  if (status_bayar && status_bayar !== 'SEMUA') {
    clauses.push('t.status_bayar = ?');
    params.push(status_bayar);
  }
  if (start_date_bound instanceof Date && !Number.isNaN(start_date_bound.getTime())) {
    clauses.push('t.tanggal >= ?');
    params.push(start_date_bound);
  }
  if (end_date_exclusive instanceof Date && !Number.isNaN(end_date_exclusive.getTime())) {
    clauses.push('t.tanggal < ?');
    params.push(end_date_exclusive);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 1000);

  const { rows: trxRows } = await query(
    `SELECT t.*
     FROM transactions t
     ${whereSql}
     ORDER BY t.tanggal DESC, t.created_at DESC
     LIMIT ${safeLimit}`,
    params,
  );

  if (trxRows.length === 0) return [];

  const { rows: itemRows } = await query(
    `SELECT ti.*, p.nama AS product_nama, p.kategori AS product_kategori, p.image_url
     FROM transaction_items ti
     JOIN products p ON p.id = ti.product_id`,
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

async function findTransactionById(id) {
  const { rows } = await query('SELECT * FROM transactions WHERE id = ? LIMIT 1', [id]);
  if (!rows[0]) return null;
  const { rows: itemRows } = await query(
    `SELECT ti.*, p.nama AS product_nama, p.kategori AS product_kategori, p.image_url
     FROM transaction_items ti
     JOIN products p ON p.id = ti.product_id
     WHERE ti.transaction_id = ?`,
    [id],
  );
  return mapTransactionRow(rows[0], itemRows);
}

async function createTransactionAtomic(trxPayload, itemsPayload) {
  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO transactions (
        id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim,
        total, total_hpp, laba_kotor, metode_bayar, status_bayar,
        nominal_dibayar, sisa_tagihan, tanggal_bayar, tanggal_jatuh_tempo,
        data_origin, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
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

      // Kurangi stok produk jadi secara aman tanpa menjadi negatif
      await tx.query(
        `UPDATE products
         SET stok_tersedia = CASE WHEN stok_tersedia >= ? THEN stok_tersedia - ? ELSE 0 END
         WHERE id = ?`,
        [item.qty, item.qty, item.product_id],
      );
    }
  });

  return findTransactionById(trxPayload.id);
}

async function updateTransactionStatus(id, fields) {
  const payload =
    typeof fields === 'string'
      ? { status_bayar: fields }
      : fields || {};
  const allowed = ['status_bayar', 'nominal_dibayar', 'sisa_tagihan', 'tanggal_bayar', 'tanggal_jatuh_tempo'];
  const sets = [];
  const params = [];
  for (const col of allowed) {
    if (payload[col] !== undefined) {
      sets.push(`${col} = ?`);
      params.push(payload[col]);
    }
  }
  if (sets.length === 0) return findTransactionById(id);
  params.push(id);
  const { rowCount } = await query(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`, params);
  if (rowCount === 0) return null;
  return findTransactionById(id);
}

async function updateTransactionAtomic(id, fields, nextItemsPayload = null) {
  const allowed = [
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

  await withTransaction(async (tx) => {
    if (Array.isArray(nextItemsPayload)) {
      const { rows: oldItems } = await tx.query(
        'SELECT product_id, qty FROM transaction_items WHERE transaction_id = ?',
        [id],
      );
      for (const oldItem of oldItems) {
        await tx.query(
          'UPDATE products SET stok_tersedia = stok_tersedia + ? WHERE id = ?',
          [Number(oldItem.qty || 0), oldItem.product_id],
        );
      }
      await tx.query('DELETE FROM transaction_items WHERE transaction_id = ?', [id]);
      for (const item of nextItemsPayload) {
        await tx.query(
          `INSERT INTO transaction_items (id, transaction_id, product_id, qty, harga_satuan, hpp_snapshot, subtotal)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
        await tx.query(
          `UPDATE products
           SET stok_tersedia = CASE WHEN stok_tersedia >= ? THEN stok_tersedia - ? ELSE 0 END
           WHERE id = ?`,
          [item.qty, item.qty, item.product_id],
        );
      }
    }

    const sets = [];
    const params = [];
    for (const col of allowed) {
      if (fields[col] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(fields[col]);
      }
    }
    if (sets.length > 0) {
      params.push(id);
      await tx.query(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`, params);
    }
  });

  return findTransactionById(id);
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

async function deleteTransactionAtomic(id) {
  let restoredItems = [];
  await withTransaction(async (tx) => {
    const { rows: items } = await tx.query(
      'SELECT product_id, qty FROM transaction_items WHERE transaction_id = ?',
      [id],
    );
    restoredItems = items.map((it) => ({
      product_id: it.product_id,
      qty: Number(it.qty || 0),
    }));
    for (const item of restoredItems) {
      await tx.query(
        'UPDATE products SET stok_tersedia = stok_tersedia + ? WHERE id = ?',
        [item.qty, item.product_id],
      );
    }
    await tx.query('DELETE FROM transaction_items WHERE transaction_id = ?', [id]);
    await tx.query('DELETE FROM transactions WHERE id = ?', [id]);
  });
  return { restored_items: restoredItems };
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          row.nominal_dibayar ?? (row.status_bayar === 'lunas' ? row.total : row.status_bayar === 'dp' ? Math.round(row.total * 0.5 * 100) / 100 : 0),
          row.sisa_tagihan ?? (row.status_bayar === 'lunas' ? 0 : row.status_bayar === 'dp' ? Math.round((row.total - Math.round(row.total * 0.5 * 100) / 100) * 100) / 100 : row.total),
          row.tanggal_bayar || (row.status_bayar === 'belum_bayar' ? null : row.tanggal),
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

module.exports = {
  listTransactions,
  findTransactionById,
  createTransactionAtomic,
  updateTransactionStatus,
  updateTransaction: updateTransactionAtomic,
  updateTransactionAtomic,
  listDistinctTransactionOptions,
  deleteTransactionAtomic,
  bulkInsertImportedTransactions,
};
