/** Pemetaan baris transaksi & helper murni (tanpa query) untuk `transaction.repo`. */

const { formatDateOnly } = require('../utils/dateWib');
const { roundQty, toNumberOrNull } = require('../utils/number');

function defaultNominal(statusBayar, total) {
  if (statusBayar === 'lunas') return total;
  if (statusBayar === 'dp') return Math.round(total * 0.5 * 100) / 100;
  return 0;
}

function defaultSisa(statusBayar, total, nominalDibayar) {
  if (statusBayar === 'lunas') return 0;
  return Math.max(0, Math.round((total - nominalDibayar) * 100) / 100);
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

module.exports = {
  defaultNominal,
  defaultSisa,
  mapTransactionRow,
  buildWhereSql,
  aggregateDemand,
  computeShortage,
  buildStockMap,
  transactionAuditSnapshot,
  importedNominal,
  importedSisa,
  importedTanggalBayar,
};
