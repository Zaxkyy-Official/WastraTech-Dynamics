const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { writeAuditLog } = require('../services/audit.service');

const ENTITY_TYPE = 'transaction';

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function mapPaymentRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    transaction_id: row.transaction_id,
    tanggal_bayar: row.tanggal_bayar,
    nominal: round2(row.nominal),
    metode_bayar: row.metode_bayar,
    catatan: row.catatan || null,
    created_by: row.created_by,
    actor_nama: row.actor_nama || null,
    created_at: row.created_at,
  };
}

/** GET /transactions/:id/payments: riwayat cicilan kronologis (ascending). */
async function listPaymentsByTransaction(transactionId) {
  const { rows } = await query(
    `SELECT tp.*, u.nama AS actor_nama
       FROM transaction_payments tp
       LEFT JOIN users u ON u.id = tp.created_by
      WHERE tp.transaction_id = $1
      ORDER BY tp.tanggal_bayar ASC, tp.created_at ASC, tp.id ASC`,
    [transactionId],
  );
  return rows.map(mapPaymentRow);
}

/**
 * POST /transactions/:id/payments: atomik + FOR UPDATE.
 * Sisa = (total − total retur UC-F03) − nominal_dibayar baru, tidak pernah negatif.
 * Status otomatis: sisa 0 → lunas; sisa > 0 & sebelumnya belum_bayar → dp.
 */
async function addPaymentAtomic({ transactionId, nominal, metodeBayar, tanggalBayar, catatan, actor = {} }) {
  let notFound = false;
  let alreadyPaid = false;
  let invalid = null;

  await withTransaction(async (tx) => {
    const { rows } = await tx.query(
      `SELECT t.id, t.kode_transaksi, t.total, t.nominal_dibayar, t.sisa_tagihan, t.status_bayar,
              COALESCE((SELECT SUM(sr.total_retur) FROM sales_returns sr WHERE sr.transaction_id = t.id), 0) AS total_retur
         FROM transactions t
        WHERE t.id = $1
        FOR UPDATE`,
      [transactionId],
    );
    if (!rows[0]) {
      notFound = true;
      return;
    }
    const current = rows[0];
    const currentSisa = round2(current.sisa_tagihan);
    if (current.status_bayar === 'lunas' || currentSisa <= 0) {
      alreadyPaid = true;
      return;
    }
    const payNominal = round2(nominal);
    if (!(payNominal > 0) || payNominal > currentSisa) {
      invalid = { nominal: payNominal, sisa_tagihan: currentSisa };
      return;
    }

    const effectiveTotal = round2(Number(current.total) - Number(current.total_retur || 0));
    const newNominal = round2(Number(current.nominal_dibayar) + payNominal);
    const newSisa = Math.max(0, round2(effectiveTotal - newNominal));
    const newStatus = newSisa === 0 ? 'lunas' : current.status_bayar === 'belum_bayar' ? 'dp' : current.status_bayar;

    const paymentId = crypto.randomUUID();
    const paidAt = tanggalBayar || new Date();
    await tx.query(
      `INSERT INTO transaction_payments (id, transaction_id, tanggal_bayar, nominal, metode_bayar, catatan, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [paymentId, transactionId, paidAt, payNominal, metodeBayar, catatan || null, actor.actorId || null],
    );

    await tx.query(
      `UPDATE transactions
          SET nominal_dibayar = $1, sisa_tagihan = $2, status_bayar = $3, tanggal_bayar = $4
        WHERE id = $5`,
      [newNominal, newSisa, newStatus, paidAt, transactionId],
    );

    await writeAuditLog(
      {
        actorId: actor.actorId || null,
        action: 'transaction.payment_add',
        entityType: ENTITY_TYPE,
        entityId: transactionId,
        before: {
          status_bayar: current.status_bayar,
          nominal_dibayar: round2(current.nominal_dibayar),
          sisa_tagihan: currentSisa,
        },
        after: {
          kode_transaksi: current.kode_transaksi,
          payment_id: paymentId,
          nominal: payNominal,
          metode_bayar: metodeBayar,
          status_bayar: newStatus,
          nominal_dibayar: newNominal,
          sisa_tagihan: newSisa,
        },
        ip: actor.ip || null,
      },
      tx,
    );
  });

  if (notFound) return { notFound: true };
  if (alreadyPaid) return { alreadyPaid: true };
  if (invalid) return { invalid };
  return { ok: true };
}

module.exports = {
  listPaymentsByTransaction,
  addPaymentAtomic,
};
