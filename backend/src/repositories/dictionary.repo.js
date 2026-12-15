const { query, dbClient } = require('../config/db');

// Whitelist tetap 18 tabel resmi (DATABASE.md §4 + migrasi 007–008). Nama tabel tidak pernah berasal dari input pengguna.
const DICTIONARY_TABLES = Object.freeze([
  {
    nama_tabel: 'users',
    deskripsi: 'Akun Pemilik & Kasir Galeri dengan RBAC dan token_version untuk revokasi sesi.',
    provenance: 'ASLI',
    kolom_utama: 'id, nama, email, password_hash, role, is_active, token_version, must_change_password',
  },
  {
    nama_tabel: 'products',
    deskripsi: 'Master katalog produk batik tulis, seragam ASN, selendang, dan tas etnik.',
    provenance: 'ASLI',
    kolom_utama: 'id, kode_produk, nama, kategori, harga_katalog, stok_tersedia, image_key, image_url, hpp_unit_snapshot',
  },
  {
    nama_tabel: 'materials',
    deskripsi: 'Master bahan baku batik dan harga rata-rata tertimbang (WMA) aktif.',
    provenance: 'ASLI',
    kolom_utama: 'id, kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang',
  },
  {
    nama_tabel: 'material_prices',
    deskripsi: 'Riwayat harga beli bahan baku dari input manual maupun OCR nota.',
    provenance: 'ASLI',
    kolom_utama: 'id, material_id, expense_id, tanggal, harga_per_satuan, qty_beli, sumber',
  },
  {
    nama_tabel: 'expenses',
    deskripsi: 'Catatan pengeluaran bahan baku, alat canting, energi, dan tenaga kerja.',
    provenance: 'ASLI',
    kolom_utama: 'id, kode_pengeluaran, tanggal, toko, kategori, total, sumber, status_verifikasi',
  },
  {
    nama_tabel: 'hpp_recipes',
    deskripsi: 'Parameter resep HPP dinamis (yield, target margin, upah TKL, penyusutan alat).',
    provenance: 'ASLI',
    kolom_utama: 'id, product_id, nama_resep, yield_qty, m_target, hpp_unit_snapshot, harga_saran_snapshot',
  },
  {
    nama_tabel: 'hpp_recipe_items',
    deskripsi: 'Komposisi bahan baku, persentase susut, dan jumlah celupan tiap resep.',
    provenance: 'ASLI',
    kolom_utama: 'id, recipe_id, material_id, pemakaian_qty, susut_persen, jumlah_celup',
  },
  {
    nama_tabel: 'transactions',
    deskripsi: 'Penjualan POS, segmen/metode kustom, pelacakan DP & jatuh tempo (ASLI & SINTETIS).',
    provenance: 'ASLI / SINTETIS',
    kolom_utama: 'id, kode_transaksi, tanggal, pelanggan_tipe, total, total_hpp, laba_kotor, metode_bayar, status_bayar, nominal_dibayar, sisa_tagihan, tanggal_jatuh_tempo, data_origin',
  },
  {
    nama_tabel: 'transaction_items',
    deskripsi: 'Rincian produk terjual dan snapshot HPP saat transaksi terjadi.',
    provenance: 'ASLI / SINTETIS',
    kolom_utama: 'id, transaction_id, product_id, qty, harga_satuan, hpp_snapshot, subtotal',
  },
  {
    nama_tabel: 'ocr_logs',
    deskripsi: 'Log hasil ekstraksi OCR nota, skor keyakinan, dan koreksi pengguna.',
    provenance: 'ASLI',
    kolom_utama: 'id, expense_id, hasil_json, confidence, perlu_verifikasi, model_config',
  },
  {
    nama_tabel: 'ai_insights',
    deskripsi: 'Ringkasan mingguan AI Business Advisor Gemini dan catatan mode fallback.',
    provenance: 'ASLI',
    kolom_utama: 'id, periode, prompt_version, isi_json, is_fallback, status',
  },
  {
    nama_tabel: 'forecasts',
    deskripsi: 'Prediksi kebutuhan bahan (m/kg), MAE/RMSE, dan rekomendasi stok pengaman.',
    provenance: 'SINTETIS',
    kolom_utama: 'id, target, periode, nilai_prediksi, stok_pengaman, rekomendasi_order, mae, rmse',
  },
  {
    nama_tabel: 'chat_logs',
    deskripsi: 'Riwayat pertanyaan Asisten Keuangan RAG beserta intent dan status guardrail.',
    provenance: 'ASLI',
    kolom_utama: 'id, user_id, pertanyaan, intent_terdeteksi, jawaban, sumber_rag, ditolak_luar_konteks',
  },
  {
    nama_tabel: 'sales_returns',
    deskripsi: 'Dokumen retur penjualan parsial (owner) dengan snapshot nilai retur; transaksi asli tetap utuh.',
    provenance: 'ASLI',
    kolom_utama: 'id, kode_retur, transaction_id, tanggal, alasan, total_retur, total_hpp_retur, created_by',
  },
  {
    nama_tabel: 'sales_return_items',
    deskripsi: 'Baris item yang diretur: qty ≤ sisa terjual, snapshot harga & HPP, pemulihan stok.',
    provenance: 'ASLI',
    kolom_utama: 'id, return_id, transaction_item_id, product_id, qty_retur, harga_satuan_snapshot, hpp_snapshot, subtotal_retur',
  },
  {
    nama_tabel: 'transaction_payments',
    deskripsi: 'Riwayat pembayaran cicilan piutang (owner & kasir); append-only, idempoten, tercatat audit.',
    provenance: 'ASLI',
    kolom_utama: 'id, transaction_id, tanggal_bayar, nominal, metode_bayar, catatan, created_by',
  },
  {
    nama_tabel: 'audit_logs',
    deskripsi: 'Jejak audit append-only untuk aksi sensitif (hapus transaksi/pengeluaran, ubah master).',
    provenance: 'ASLI',
    kolom_utama: 'id, actor_id, action, entity_type, entity_id, before_json, after_json, ip, created_at',
  },
  {
    nama_tabel: 'idempotency_keys',
    deskripsi: 'Kunci idempotensi request tulis (mencegah duplikasi checkout/impor) dengan masa berlaku 24 jam.',
    provenance: 'ASLI',
    kolom_utama: 'id, user_id, key, request_hash, status, response_status, response_json, expires_at',
  },
]);

const TABLE_NAME_SET = new Set(DICTIONARY_TABLES.map((table) => table.nama_tabel));

function quoteIdentifier(name) {
  if (!TABLE_NAME_SET.has(name)) {
    throw new Error('Nama tabel di luar whitelist kamus data.');
  }
  return `"${String(name).replace(/"/g, '""')}"`;
}

// Satu roundtrip: jumlah baris aktual semua tabel whitelist (nama dari konstanta, bukan request).
const COUNTS_SQL = DICTIONARY_TABLES.map(
  (table) =>
    `SELECT '${table.nama_tabel}' AS nama_tabel, COUNT(*)::bigint AS jumlah_baris FROM ${quoteIdentifier(table.nama_tabel)}`,
).join('\nUNION ALL\n');

async function getDataDictionarySummary() {
  const { rows: countRows } = await query(COUNTS_SQL);
  const counts = new Map(countRows.map((row) => [row.nama_tabel, Number(row.jumlah_baris || 0)]));

  const tables = DICTIONARY_TABLES.map((entry) => ({
    ...entry,
    jumlah_baris: counts.get(entry.nama_tabel) || 0,
  }));

  const { rows: originStats } = await query(
    'SELECT data_origin, COUNT(*)::bigint AS jumlah FROM transactions GROUP BY data_origin',
  );

  return {
    db_client: dbClient,
    db_engine: 'PostgreSQL 15+',
    kebijakan_privasi: 'Zero Sensitive Data (tanpa PIN bank, nomor rekening sensitif, atau NIK)',
    daftar_label_provenance: ['ASLI', 'SINTETIS', 'SIMULASI', 'PUBLIK'],
    formula_hpp: 'HPP_unit = (BB + TKL + BOP) / Yield; Harga_Saran = HPP_unit / (1 - m_target)',
    ringkasan_origin_transaksi: originStats.map((row) => ({
      data_origin: row.data_origin,
      jumlah: Number(row.jumlah || 0),
    })),
    total_baris: tables.reduce((sum, table) => sum + table.jumlah_baris, 0),
    tables,
  };
}

module.exports = {
  getDataDictionarySummary,
  DICTIONARY_TABLES,
  DICTIONARY_TABLE_NAMES: DICTIONARY_TABLES.map((table) => table.nama_tabel),
};

