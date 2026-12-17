/** Normalisasi & pemetaan baris pengeluaran (murni, tanpa query). */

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

module.exports = {
  normalizeExpenseItems,
  mapExpense,
  toNumberOrNull,
  expenseAuditSnapshot,
};
