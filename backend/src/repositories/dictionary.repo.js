const { query, dbClient } = require('../config/db');

const DICTIONARY_TABLES = [
  {
    nama_tabel: 'users',
    deskripsi: 'Akun Pemilik (Anik Suprapti) & Kasir Galeri dengan RBAC.',
    provenance: 'ASLI',
    kolom_utama: 'id, nama, email, password_hash, role, is_active',
  },
  {
    nama_tabel: 'products',
    deskripsi: 'Master katalog produk batik tulis, seragam ASN, selendang, dan tas etnik.',
    provenance: 'ASLI',
    kolom_utama: 'id, kode_produk, nama, kategori, harga_katalog, stok_tersedia, image_url',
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
    deskripsi: 'Penjualan POS bergambar, segmen/metode kustom, pelacakan DP & jatuh tempo (ASLI & SINTETIS).',
    provenance: 'ASLI / SINTETIS',
    kolom_utama: 'id, kode_transaksi, tanggal, pelanggan_tipe, total, total_hpp, laba_kotor, metode_bayar, status_bayar, nominal_dibayar, sisa_tagihan, tanggal_bayar, tanggal_jatuh_tempo, data_origin',
  },
  {
    nama_tabel: 'transaction_items',
    deskripsi: 'Rincian produk terjual dan snapshot HPP saat transaksi terjadi.',
    provenance: 'ASLI / SINTETIS',
    kolom_utama: 'id, transaction_id, product_id, qty, harga_satuan, hpp_snapshot, subtotal',
  },
  {
    nama_tabel: 'expenses',
    deskripsi: 'Catatan pengeluaran bahan baku, alat canting, energi, dan tenaga kerja.',
    provenance: 'ASLI',
    kolom_utama: 'id, kode_pengeluaran, tanggal, toko, kategori, total, sumber, status_verifikasi',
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
    deskripsi: 'Prediksi kebutuhan Kain Mori (m), Lilin Malam (kg), MAE/RMSE, dan safety stock.',
    provenance: 'SINTETIS',
    kolom_utama: 'id, target, periode, nilai_prediksi, stok_pengaman, rekomendasi_order, mae, rmse',
  },
  {
    nama_tabel: 'chat_logs',
    deskripsi: 'Riwayat pertanyaan Asisten Keuangan RAG beserta intent dan status guardrail.',
    provenance: 'ASLI',
    kolom_utama: 'id, user_id, pertanyaan, intent_terdeteksi, jawaban, sumber_rag, ditolak_luar_konteks',
  },
];

async function getDataDictionarySummary() {
  const tablesWithCounts = await Promise.all(
    DICTIONARY_TABLES.map(async (entry) => {
      const { rows } = await query(`SELECT COUNT(*) AS cnt FROM ${entry.nama_tabel}`);
      return {
        ...entry,
        jumlah_baris: Number(rows[0]?.cnt || 0),
      };
    }),
  );

  const { rows: originStats } = await query(
    'SELECT data_origin, COUNT(*) AS jumlah FROM transactions GROUP BY data_origin',
  );

  return {
    db_client: dbClient,
    db_engine: dbClient === 'postgres' ? 'Supabase (PostgreSQL)' : 'XAMPP (MySQL / MariaDB)',
    kebijakan_privasi: 'Zero Sensitive Data (tanpa PIN bank, nomor rekening sensitif, atau NIK)',
    daftar_label_provenance: ['ASLI', 'SINTETIS', 'SIMULASI', 'PUBLIK'],
    formula_hpp: 'HPP_unit = (BB + TKL + BOP) / Yield; Harga_Saran = HPP_unit / (1 - m_target)',
    ringkasan_origin_transaksi: originStats.map((r) => ({
      data_origin: r.data_origin,
      jumlah: Number(r.jumlah || 0),
    })),
    tables: tablesWithCounts,
  };
}

module.exports = { getDataDictionarySummary };
