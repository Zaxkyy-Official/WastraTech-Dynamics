const crypto = require('crypto');
const productRepo = require('../repositories/product.repo');
const transactionRepo = require('../repositories/transaction.repo');
const salesReturnRepo = require('../repositories/salesReturn.repo');
const transactionPaymentRepo = require('../repositories/transactionPayment.repo');
const cache = require('./cache.service');
const { normalizeActor } = require('../utils/actor');
const { isForeignKeyViolation } = require('../utils/dbErrors');
const { toWibTodayIso } = require('../utils/dateWib');
const { AppError } = require('../utils/response');

const DEFAULT_SEGMENTS = ['B2G', 'B2B', 'B2C'];
const DEFAULT_PAYMENT_METHODS = ['transfer', 'tunai', 'qris'];
const HPP_ESTIMATION_RATIO = 0.56;

// CACHE-04: invalidasi setelah COMMIT, fail-open bila Redis mati.
async function invalidateProductsListCache() {
  try {
    const removed = await cache.invalidatePattern('products:list:*');
    return Number(removed || 0);
  } catch (_) {
    return 0;
  }
}

function stockShortageError(shortage) {
  const detail = shortage
    .map((item) => `${item.nama}: tersedia ${item.tersedia}, diminta ${item.diminta}`)
    .join('; ');
  return new AppError(
    `Stok tidak cukup. ${detail}. Kurangi qty lalu simpan ulang.`,
    'VALIDATION_ERROR',
    400,
    { stock_shortage: shortage },
    shortage.map((item) => ({
      field: 'items',
      message: `${item.nama}: tersedia ${item.tersedia}, diminta ${item.diminta}`,
    })),
  );
}

function mergeOptionsWithDefaults(defaults, dbValues = []) {
  const seen = new Set();
  const result = [];
  for (const item of [...defaults, ...dbValues]) {
    const cleaned = String(item || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function parseTransactionDateWib(rawTanggal) {
  if (!rawTanggal) return new Date();
  if (rawTanggal instanceof Date) {
    return Number.isNaN(rawTanggal.getTime()) ? new Date() : rawTanggal;
  }
  const text = String(rawTanggal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    if (text === toWibTodayIso()) {
      return new Date();
    }
    return new Date(`${text}T12:00:00+07:00`);
  }
  const dt = new Date(text);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

function parseOptionalDateWib(rawTanggal) {
  if (rawTanggal === undefined || rawTanggal === null) return null;
  if (rawTanggal instanceof Date) {
    return Number.isNaN(rawTanggal.getTime()) ? null : rawTanggal;
  }
  const text = String(rawTanggal).trim();
  if (!text) return null;
  return parseTransactionDateWib(text);
}

function normalizeDateOnly(rawDate) {
  if (rawDate === undefined || rawDate === null) return null;
  const text = String(rawDate).trim();
  if (!text) return null;
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function resolvePaymentAmounts({
  total,
  status_bayar,
  nominal_dibayar,
  tanggal_bayar,
  tanggal_jatuh_tempo,
  fallbackTanggal,
}) {
  const safeTotal = Math.max(0, Math.round(Number(total || 0) * 100) / 100);
  const status = status_bayar || 'lunas';

  if (status === 'lunas') {
    return {
      status_bayar: 'lunas',
      nominal_dibayar: safeTotal,
      sisa_tagihan: 0,
      tanggal_bayar: parseOptionalDateWib(tanggal_bayar) || parseOptionalDateWib(fallbackTanggal) || new Date(),
      tanggal_jatuh_tempo: null,
    };
  }

  if (status === 'dp') {
    if (safeTotal <= 0) {
      throw new AppError(
        'Transaksi bernilai Rp 0 tidak dapat menggunakan status DP.',
        'VALIDATION_ERROR',
        400,
      );
    }
    const rawDp =
      nominal_dibayar === undefined || nominal_dibayar === null || nominal_dibayar === ''
        ? Math.round(safeTotal * 0.5 * 100) / 100
        : Math.round(Number(nominal_dibayar) * 100) / 100;

    if (!Number.isFinite(rawDp) || rawDp <= 0) {
      throw new AppError(
        'Nominal uang DP harus lebih besar dari Rp 0. Gunakan status Belum Bayar jika belum ada pembayaran.',
        'VALIDATION_ERROR',
        400,
      );
    }
    if (rawDp >= safeTotal) {
      throw new AppError(
        'Nominal uang DP harus lebih kecil dari total penjualan. Gunakan status Lunas jika sudah dibayar penuh.',
        'VALIDATION_ERROR',
        400,
      );
    }

    return {
      status_bayar: 'dp',
      nominal_dibayar: rawDp,
      sisa_tagihan: Math.round((safeTotal - rawDp) * 100) / 100,
      tanggal_bayar: parseOptionalDateWib(tanggal_bayar) || parseOptionalDateWib(fallbackTanggal) || new Date(),
      tanggal_jatuh_tempo: requireDueDate(status, tanggal_jatuh_tempo),
    };
  }

  return {
    status_bayar: 'belum_bayar',
    nominal_dibayar: 0,
    sisa_tagihan: safeTotal,
    tanggal_bayar: null,
    tanggal_jatuh_tempo: requireDueDate('belum_bayar', tanggal_jatuh_tempo),
  };
}

// §10.5: DP & belum bayar wajib punya tanggal jatuh tempo (YYYY-MM-DD).
function requireDueDate(status, rawTanggalJatuhTempo) {
  const dueDate = normalizeDateOnly(rawTanggalJatuhTempo);
  if (!dueDate) {
    throw new AppError(
      'Tanggal jatuh tempo wajib diisi untuk status DP atau Belum Bayar.',
      'VALIDATION_ERROR',
      400,
      null,
      [{ field: 'tanggal_jatuh_tempo', message: 'Tanggal jatuh tempo wajib diisi (YYYY-MM-DD).' }],
    );
  }
  return dueDate;
}

async function buildValidatedItems(rawItems, confirmBelowHpp = false) {
  let total = 0;
  let totalHpp = 0;
  const belowHppItems = [];
  const hppEstimasiItems = [];
  const itemsToSave = [];

  for (const line of rawItems) {
    const product = await productRepo.findProductById(line.product_id);
    if (!product) {
      throw new AppError(`Produk dengan ID ${line.product_id} tidak ditemukan.`, 'NOT_FOUND', 404);
    }
    const qty = Number(line.qty);
    const hargaSatuan = Number(line.harga_satuan);
    const hasRecipeSnapshot =
      product.hpp_unit_snapshot !== null && product.hpp_unit_snapshot !== undefined;
    let hppSnapshot = 0;
    if (hasRecipeSnapshot) hppSnapshot = Number(product.hpp_unit_snapshot);
    else hppSnapshot = Math.round(product.harga_katalog * HPP_ESTIMATION_RATIO);
    if (!hasRecipeSnapshot) {
      hppEstimasiItems.push({
        product_id: product.id,
        nama: product.nama,
        hpp_snapshot: hppSnapshot,
        dasar: 'estimasi_56_persen_harga_katalog',
      });
    }

    const subtotal = Math.round(qty * hargaSatuan * 100) / 100;
    const lineHpp = Math.round(qty * hppSnapshot * 100) / 100;
    total += subtotal;
    totalHpp += lineHpp;

    if (hargaSatuan < hppSnapshot) {
      const selisihUnit = Math.round((hppSnapshot - hargaSatuan) * 100) / 100;
      belowHppItems.push({
        product_id: product.id,
        nama: product.nama,
        harga_satuan: hargaSatuan,
        hpp_snapshot: hppSnapshot,
        selisih_unit: selisihUnit,
        estimasi_rugi: Math.round(selisihUnit * qty * 100) / 100,
      });
    }

    itemsToSave.push({
      id: crypto.randomUUID(),
      product_id: product.id,
      qty,
      harga_satuan: hargaSatuan,
      hpp_snapshot: hppSnapshot,
      subtotal,
      hpp_estimasi: !hasRecipeSnapshot,
    });
  }

  if (belowHppItems.length > 0 && !confirmBelowHpp) {
    const detail = belowHppItems
      .map((item) => `${item.nama}: harga ${item.harga_satuan} di bawah HPP ${item.hpp_snapshot}`)
      .join('; ');
    throw new AppError(
      `Harga jual di bawah HPP unit. ${detail}. Centang konfirmasi below-HPP atau sesuaikan harga jual.`,
      'VALIDATION_ERROR',
      400,
      { below_hpp_warning: true, below_hpp_items: belowHppItems },
      belowHppItems.map((item) => ({
        field: 'items',
        message: `${item.nama}: harga jual berada di bawah HPP (${item.hpp_snapshot}).`,
      })),
    );
  }

  const roundedTotal = Math.round(total * 100) / 100;
  const roundedHpp = Math.round(totalHpp * 100) / 100;
  return {
    total: roundedTotal,
    total_hpp: roundedHpp,
    laba_kotor: Math.round((roundedTotal - roundedHpp) * 100) / 100,
    itemsToSave,
    belowHppItems,
    hppEstimasiItems,
  };
}

function normalizeDateRange(filters = {}) {
  let start = normalizeDateOnly(filters.start_date);
  let end = normalizeDateOnly(filters.end_date);
  // Rentang terbalik dinormalisasi (bukan error 500): tukar agar tetap konsisten.
  if (start && end && start > end) {
    const swap = start;
    start = end;
    end = swap;
  }
  const startBound = start ? new Date(`${start}T00:00:00+07:00`) : null;
  const endBound = end ? new Date(new Date(`${end}T00:00:00+07:00`).getTime() + 86400000) : null;
  return { start_date_bound: startBound, end_date_exclusive: endBound };
}

async function listTransactions(filters = {}) {
  const { start_date_bound, end_date_exclusive } = normalizeDateRange(filters);
  return transactionRepo.listTransactions({ ...filters, start_date_bound, end_date_exclusive });
}

/** K8: page/limit + total terpisah untuk `meta.pagination` (filter tanggal WIB → bound UTC). */
async function listTransactionsPage(filters = {}) {
  const { start_date_bound, end_date_exclusive } = normalizeDateRange(filters);
  return transactionRepo.listTransactionsPage({
    ...filters,
    start_date_bound,
    end_date_exclusive,
  });
}

async function getTransactionOptions() {
  const distinct = await transactionRepo.listDistinctTransactionOptions();
  return {
    segments: mergeOptionsWithDefaults(DEFAULT_SEGMENTS, distinct.segments),
    paymentMethods: mergeOptionsWithDefaults(DEFAULT_PAYMENT_METHODS, distinct.paymentMethods),
  };
}

async function getTransactionById(id) {
  const found = await transactionRepo.findTransactionById(id);
  if (!found) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return found;
}

/** UC-F03: dokumen retur satu transaksi (owner & kasir boleh melihat). */
async function listTransactionReturns(transactionId) {
  const found = await transactionRepo.findTransactionById(transactionId);
  if (!found) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return salesReturnRepo.listReturnsByTransaction(transactionId);
}

/**
 * UC-F03 retur parsial (owner-only): validasi sisa qty, pulihkan stok, simpan dokumen,
 * audit transaction.return, lalu invalidasi cache products:list:* & transaksi terkait.
 */
async function createTransactionReturn(transactionId, payload, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await transactionRepo.findTransactionById(transactionId);
  if (!existing) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const trxDate = existing.tanggal instanceof Date ? existing.tanggal : new Date(existing.tanggal);
  const codeSuffix = `${String(Date.now()).slice(-6)}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
  const result = await salesReturnRepo.createReturnAtomic({
    transactionId,
    alasan: String(payload.alasan).trim(),
    items: payload.items,
    actor,
    kodeRetur: `RET-${trxDate.getFullYear()}-${codeSuffix}`,
    tanggal: new Date(),
  });
  if (result.notFound) {
    throw new AppError('Data transaksi atau item retur tidak ditemukan.', 'NOT_FOUND', 404);
  }
  if (result.full) {
    throw new AppError('Transaksi ini sudah diretur penuh.', 'CONFLICT', 409);
  }
  if (result.shortage) {
    const s = result.shortage;
    throw new AppError(
      'Jumlah retur tidak boleh melebihi jumlah yang dibeli.',
      'VALIDATION_ERROR',
      400,
      { return_shortage: s },
      [{
        field: `items.${payload.items.findIndex((item) => item.transaction_item_id === s.transaction_item_id)}`,
        message: `${s.product_nama}: sisa dapat diretur ${s.sisa}, diminta ${s.diminta}.`,
      }],
    );
  }
  await invalidateProductsListCache();
  await cache.invalidatePattern('transactions:*').catch(() => 0);
  return { kode_retur: result.kode_retur, transaction_id: transactionId };
}

/** UC-F04: riwayat pembayaran cicilan satu transaksi (owner & kasir). */
async function listTransactionPayments(transactionId) {
  const found = await transactionRepo.findTransactionById(transactionId);
  if (!found) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return transactionPaymentRepo.listPaymentsByTransaction(transactionId);
}

/**
 * UC-F04 catat cicilan piutang (owner & kasir): atomik, idempoten via middleware,
 * perbarui nominal_dibayar/sisa/status + audit transaction.payment_add.
 */
async function addTransactionPayment(transactionId, payload, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await transactionRepo.findTransactionById(transactionId);
  if (!existing) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  if (existing.status_bayar === 'lunas' || Number(existing.sisa_tagihan) <= 0) {
    throw new AppError('Transaksi ini sudah lunas. Tidak perlu pembayaran tambahan.', 'CONFLICT', 409);
  }
  const result = await transactionPaymentRepo.addPaymentAtomic({
    transactionId,
    nominal: payload.nominal,
    metodeBayar: String(payload.metode_bayar).trim(),
    tanggalBayar: payload.tanggal_bayar ? new Date(payload.tanggal_bayar) : new Date(),
    catatan: payload.catatan ? String(payload.catatan).trim() : null,
    actor,
  });
  if (result.notFound) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  if (result.alreadyPaid) {
    throw new AppError('Transaksi ini sudah lunas. Tidak perlu pembayaran tambahan.', 'CONFLICT', 409);
  }
  if (result.invalid) {
    throw new AppError(
      'Nominal pembayaran tidak valid. Isi lebih dari Rp 0 dan tidak melebihi sisa tagihan.',
      'VALIDATION_ERROR',
      400,
      { payment_invalid: result.invalid },
      [
        {
          field: 'nominal',
          message: `Nominal harus lebih dari Rp 0 dan maksimal ${result.invalid.sisa_tagihan}.`,
        },
      ],
    );
  }
  await cache.invalidatePattern('transactions:*').catch(() => 0);
  return {
    transaction: await transactionRepo.findTransactionById(transactionId),
    payments: await transactionPaymentRepo.listPaymentsByTransaction(transactionId),
  };
}

async function createTransaction(payload, ctx) {
  const actor = normalizeActor(ctx);
  const { total, total_hpp, laba_kotor, itemsToSave, belowHppItems, hppEstimasiItems } =
    await buildValidatedItems(payload.items, payload.confirm_below_hpp);

  const trxDate = parseTransactionDateWib(payload.tanggal);
  const payment = resolvePaymentAmounts({
    total,
    status_bayar: payload.status_bayar,
    nominal_dibayar: payload.nominal_dibayar,
    tanggal_bayar: payload.tanggal_bayar,
    tanggal_jatuh_tempo: payload.tanggal_jatuh_tempo,
    fallbackTanggal: trxDate,
  });

  const codeSuffix = `${String(Date.now()).slice(-6)}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
  const trxPayload = {
    id: crypto.randomUUID(),
    kode_transaksi: `TRX-${trxDate.getFullYear()}-${codeSuffix}`,
    tanggal: trxDate,
    pelanggan_tipe: String(payload.pelanggan_tipe || 'B2C').trim(),
    nama_pelanggan_anonim: String(payload.nama_pelanggan_anonim || '').trim(),
    total,
    total_hpp,
    laba_kotor,
    metode_bayar: String(payload.metode_bayar || 'transfer').trim(),
    status_bayar: payment.status_bayar,
    nominal_dibayar: payment.nominal_dibayar,
    sisa_tagihan: payment.sisa_tagihan,
    tanggal_bayar: payment.tanggal_bayar,
    tanggal_jatuh_tempo: payment.tanggal_jatuh_tempo,
    data_origin: payload.data_origin || 'ASLI',
    created_by: actor.actorId,
  };

  const { shortage, transaction } = await transactionRepo.createTransactionAtomic(
    trxPayload,
    itemsToSave,
    actor,
  );
  if (shortage.length > 0) throw stockShortageError(shortage);

  await invalidateProductsListCache();

  return {
    transaction,
    below_hpp_warning: belowHppItems.length > 0,
    below_hpp_items: belowHppItems,
    warning: { below_hpp: belowHppItems.length > 0, items: belowHppItems },
    hpp_estimasi_items: hppEstimasiItems,
  };
}

async function updateStatus(id, rawPayload, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await transactionRepo.findTransactionById(id);
  if (!existing) {
    throw new AppError('Transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }

  const payload = typeof rawPayload === 'string' ? { status_bayar: rawPayload } : rawPayload || {};
  const nextStatus = payload.status_bayar;
  const fallbackTanggalBayar =
    nextStatus === 'lunas' && existing.status_bayar !== 'lunas'
      ? new Date()
      : existing.tanggal_bayar || new Date();

  const payment = resolvePaymentAmounts({
    total: existing.total,
    status_bayar: nextStatus,
    nominal_dibayar:
      payload.nominal_dibayar !== undefined
        ? payload.nominal_dibayar
        : nextStatus === existing.status_bayar
          ? existing.nominal_dibayar
          : undefined,
    tanggal_bayar: payload.tanggal_bayar !== undefined ? payload.tanggal_bayar : fallbackTanggalBayar,
    tanggal_jatuh_tempo:
      payload.tanggal_jatuh_tempo !== undefined ? payload.tanggal_jatuh_tempo : existing.tanggal_jatuh_tempo,
    fallbackTanggal: fallbackTanggalBayar,
  });

  const { notFound, transaction } = await transactionRepo.updateTransactionStatus(id, payment, actor);
  if (notFound) {
    throw new AppError('Transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return transaction;
}

async function updateTransaction(id, fields, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await transactionRepo.findTransactionById(id);
  if (!existing) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }

  let nextItems = null;
  let nextTotal = existing.total;
  let nextTotalHpp = existing.total_hpp;
  let nextLabaKotor = existing.laba_kotor;

  if (Array.isArray(fields.items)) {
    const validated = await buildValidatedItems(fields.items, fields.confirm_below_hpp);
    nextItems = validated.itemsToSave;
    nextTotal = validated.total;
    nextTotalHpp = validated.total_hpp;
    nextLabaKotor = validated.laba_kotor;
  }

  const nextStatus = fields.status_bayar !== undefined ? fields.status_bayar : existing.status_bayar;
  const nextTanggal =
    fields.tanggal !== undefined ? parseTransactionDateWib(fields.tanggal) : existing.tanggal;

  const fallbackTanggalBayar =
    nextStatus === 'lunas' && existing.status_bayar !== 'lunas'
      ? new Date()
      : existing.tanggal_bayar || nextTanggal;

  const payment = resolvePaymentAmounts({
    total: nextTotal,
    status_bayar: nextStatus,
    nominal_dibayar:
      fields.nominal_dibayar !== undefined
        ? fields.nominal_dibayar
        : nextStatus === existing.status_bayar
          ? existing.nominal_dibayar
          : undefined,
    tanggal_bayar:
      fields.tanggal_bayar !== undefined ? fields.tanggal_bayar : fallbackTanggalBayar,
    tanggal_jatuh_tempo:
      fields.tanggal_jatuh_tempo !== undefined
        ? fields.tanggal_jatuh_tempo
        : existing.tanggal_jatuh_tempo,
    fallbackTanggal: fallbackTanggalBayar,
  });

  const headerFields = {
    tanggal: nextTanggal,
    pelanggan_tipe:
      fields.pelanggan_tipe !== undefined ? String(fields.pelanggan_tipe).trim() : existing.pelanggan_tipe,
    nama_pelanggan_anonim:
      fields.nama_pelanggan_anonim !== undefined
        ? String(fields.nama_pelanggan_anonim).trim()
        : existing.nama_pelanggan_anonim,
    metode_bayar:
      fields.metode_bayar !== undefined ? String(fields.metode_bayar).trim() : existing.metode_bayar,
    total: nextTotal,
    total_hpp: nextTotalHpp,
    laba_kotor: nextLabaKotor,
    status_bayar: payment.status_bayar,
    nominal_dibayar: payment.nominal_dibayar,
    sisa_tagihan: payment.sisa_tagihan,
    tanggal_bayar: payment.tanggal_bayar,
    tanggal_jatuh_tempo: payment.tanggal_jatuh_tempo,
  };

  const result = await transactionRepo.updateTransactionAtomic(id, headerFields, nextItems, actor);
  if (result.notFound) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  if (result.shortage.length > 0) throw stockShortageError(result.shortage);

  await invalidateProductsListCache();
  return result.transaction;
}

async function deleteTransaction(id, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await transactionRepo.findTransactionById(id);
  if (!existing) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  // DEF-01: transaksi bereturt tidak boleh dihapus (FK sales_returns ON DELETE RESTRICT).
  const returnCount = await transactionRepo.countSalesReturns(id);
  if (returnCount > 0) {
    throw new AppError(
      'Transaksi tidak dapat dihapus karena sudah memiliki dokumen retur penjualan.',
      'CONFLICT',
      409,
    );
  }
  let deleted;
  try {
    deleted = await transactionRepo.deleteTransactionAtomic(id, actor);
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      throw new AppError(
        'Transaksi tidak dapat dihapus karena sudah memiliki dokumen retur penjualan.',
        'CONFLICT',
        409,
      );
    }
    throw err;
  }
  const { notFound, restored_items } = deleted;
  if (notFound) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  await invalidateProductsListCache();
  return {
    deleted_id: id,
    kode_transaksi: existing.kode_transaksi,
    restored_items,
  };
}

module.exports = {
  DEFAULT_SEGMENTS,
  DEFAULT_PAYMENT_METHODS,
  mergeOptionsWithDefaults,
  listTransactions,
  listTransactionsPage,
  getTransactionOptions,
  getTransactionById,
  createTransaction,
  updateTransaction,
  updateStatus,
  deleteTransaction,
  listTransactionReturns,
  createTransactionReturn,
  listTransactionPayments,
  addTransactionPayment,
};
