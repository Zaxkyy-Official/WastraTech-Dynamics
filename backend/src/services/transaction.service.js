const crypto = require('crypto');
const productRepo = require('../repositories/product.repo');
const transactionRepo = require('../repositories/transaction.repo');
const { AppError } = require('../utils/response');

const DEFAULT_SEGMENTS = ['B2G', 'B2B', 'B2C'];
const DEFAULT_PAYMENT_METHODS = ['transfer', 'tunai', 'qris'];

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

function toWibTodayIso() {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
      tanggal_jatuh_tempo: normalizeDateOnly(tanggal_jatuh_tempo),
    };
  }

  return {
    status_bayar: 'belum_bayar',
    nominal_dibayar: 0,
    sisa_tagihan: safeTotal,
    tanggal_bayar: null,
    tanggal_jatuh_tempo: normalizeDateOnly(tanggal_jatuh_tempo),
  };
}

async function buildValidatedItems(rawItems, confirmBelowHpp = false) {
  let total = 0;
  let totalHpp = 0;
  const belowHppItems = [];
  const itemsToSave = [];

  for (const line of rawItems) {
    const product = await productRepo.findProductById(line.product_id);
    if (!product) {
      throw new AppError(`Produk dengan ID ${line.product_id} tidak ditemukan.`, 'NOT_FOUND', 404);
    }
    const qty = Number(line.qty);
    const hargaSatuan = Number(line.harga_satuan);
    const hppSnapshot =
      product.hpp_unit_snapshot !== null && product.hpp_unit_snapshot !== undefined
        ? Number(product.hpp_unit_snapshot)
        : Math.round(product.harga_katalog * 0.56);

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
    });
  }

  if (belowHppItems.length > 0 && !confirmBelowHpp) {
    throw new AppError(
      'Harga jual yang dimasukkan berada di bawah HPP unit. Centang konfirmasi atau sesuaikan harga jual.',
      'VALIDATION_ERROR',
      400,
      { below_hpp_warning: true, below_hpp_items: belowHppItems },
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
  };
}

async function listTransactions(filters) {
  return transactionRepo.listTransactions(filters);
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

async function createTransaction(payload, userId) {
  const { total, total_hpp, laba_kotor, itemsToSave, belowHppItems } = await buildValidatedItems(
    payload.items,
    payload.confirm_below_hpp,
  );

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
    created_by: userId,
  };

  const saved = await transactionRepo.createTransactionAtomic(trxPayload, itemsToSave);
  return {
    transaction: saved,
    below_hpp_warning: belowHppItems.length > 0,
    below_hpp_items: belowHppItems,
  };
}

async function updateStatus(id, rawPayload) {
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

  const updated = await transactionRepo.updateTransactionStatus(id, payment);
  if (!updated) {
    throw new AppError('Transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return updated;
}

async function updateTransaction(id, fields) {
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

  return transactionRepo.updateTransactionAtomic(id, headerFields, nextItems);
}

async function deleteTransaction(id) {
  const existing = await transactionRepo.findTransactionById(id);
  if (!existing) {
    throw new AppError('Data transaksi tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const { restored_items } = await transactionRepo.deleteTransactionAtomic(id);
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
  getTransactionOptions,
  getTransactionById,
  createTransaction,
  updateTransaction,
  updateStatus,
  deleteTransaction,
};
