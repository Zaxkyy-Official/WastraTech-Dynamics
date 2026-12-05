-- Skema Database XAMPP (MySQL / MariaDB 10.4+) untuk Azrya Batik ERP
-- Tim A26-CS087 (WastraTech Dynamics) - Capstone Asah 2026

CREATE DATABASE IF NOT EXISTS azrya_batik_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE azrya_batik_db;

SET NAMES utf8mb4;
SET time_zone = '+07:00';

-- 1. Tabel users (akun pemilik dan kasir, tanpa data pribadi sensitif)
CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL,
  nama VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('owner', 'cashier') NOT NULL DEFAULT 'cashier',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tabel products (katalog produk Azrya Batik)
CREATE TABLE IF NOT EXISTS products (
  id CHAR(36) NOT NULL,
  kode_produk VARCHAR(40) NOT NULL,
  nama VARCHAR(160) NOT NULL,
  kategori ENUM('Kain Batik Tulis', 'Seragam Instansi / ASN', 'Selendang', 'Tas Etnik') NOT NULL,
  harga_katalog DECIMAL(14,2) NOT NULL,
  satuan VARCHAR(30) NOT NULL DEFAULT 'pcs',
  stok_tersedia DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  data_origin ENUM('ASLI', 'SINTETIS') NOT NULL DEFAULT 'ASLI',
  image_url TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_kode (kode_produk),
  KEY idx_products_kategori (kategori),
  KEY idx_products_origin (data_origin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Tabel materials (master bahan baku dan harga rata-rata tertimbang)
CREATE TABLE IF NOT EXISTS materials (
  id CHAR(36) NOT NULL,
  kode_bahan VARCHAR(40) NOT NULL,
  nama VARCHAR(160) NOT NULL,
  kategori_bahan VARCHAR(60) NOT NULL DEFAULT 'operasional',
  satuan VARCHAR(30) NOT NULL,
  stok_saat_ini DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  stok_minimum DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  harga_rata_rata_tertimbang DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  data_origin ENUM('ASLI', 'SINTETIS') NOT NULL DEFAULT 'ASLI',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_materials_kode (kode_bahan),
  KEY idx_materials_kategori (kategori_bahan),
  KEY idx_materials_origin (data_origin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabel expenses (dibuat sebelum material_prices karena relasi FK)
CREATE TABLE IF NOT EXISTS expenses (
  id CHAR(36) NOT NULL,
  kode_pengeluaran VARCHAR(40) NOT NULL,
  tanggal DATETIME NOT NULL,
  toko VARCHAR(160) NOT NULL,
  kategori VARCHAR(60) NOT NULL DEFAULT 'operasional',
  total DECIMAL(14,2) NOT NULL,
  sumber ENUM('manual', 'ocr') NOT NULL DEFAULT 'manual',
  status_verifikasi ENUM('terverifikasi', 'perlu_verifikasi') NOT NULL DEFAULT 'terverifikasi',
  bukti_url VARCHAR(255) NULL,
  data_origin ENUM('ASLI', 'SINTETIS') NOT NULL DEFAULT 'ASLI',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_expenses_kode (kode_pengeluaran),
  KEY idx_expenses_tanggal (tanggal),
  KEY idx_expenses_created_at (created_at),
  KEY idx_expenses_status (status_verifikasi),
  KEY idx_expenses_origin (data_origin),
  CONSTRAINT fk_expenses_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Tabel material_prices (riwayat harga pembelian untuk WMA)
CREATE TABLE IF NOT EXISTS material_prices (
  id CHAR(36) NOT NULL,
  material_id CHAR(36) NOT NULL,
  expense_id CHAR(36) NULL,
  tanggal DATETIME NOT NULL,
  harga_per_satuan DECIMAL(14,2) NOT NULL,
  qty_beli DECIMAL(12,3) NOT NULL,
  sumber ENUM('manual', 'ocr', 'seed') NOT NULL DEFAULT 'manual',
  data_origin ENUM('ASLI', 'SINTETIS') NOT NULL DEFAULT 'ASLI',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_material_prices_material (material_id),
  KEY idx_material_prices_tanggal (tanggal),
  CONSTRAINT fk_mp_material FOREIGN KEY (material_id) REFERENCES materials(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_mp_expense FOREIGN KEY (expense_id) REFERENCES expenses(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Tabel hpp_recipes (parameter resep HPP dinamis per produk)
CREATE TABLE IF NOT EXISTS hpp_recipes (
  id CHAR(36) NOT NULL,
  product_id CHAR(36) NOT NULL,
  nama_resep VARCHAR(160) NOT NULL,
  yield_qty DECIMAL(10,3) NOT NULL DEFAULT 1.000,
  m_target DECIMAL(5,4) NOT NULL DEFAULT 0.4000,
  m_canting DECIMAL(10,3) NOT NULL DEFAULT 0.000,
  u_canting DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  u_warna DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  u_lorod DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  biaya_energi DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  biaya_kemasan DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  nilai_perolehan DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  nilai_sisa DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  umur_pakai DECIMAL(10,2) NOT NULL DEFAULT 1.00,
  alokasi_alat DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
  hpp_unit_snapshot DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  harga_saran_snapshot DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_hpp_recipes_product (product_id),
  CONSTRAINT fk_hpp_product FOREIGN KEY (product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Tabel hpp_recipe_items (komposisi bahan baku pada resep HPP)
CREATE TABLE IF NOT EXISTS hpp_recipe_items (
  id CHAR(36) NOT NULL,
  recipe_id CHAR(36) NOT NULL,
  material_id CHAR(36) NOT NULL,
  pemakaian_qty DECIMAL(12,3) NOT NULL,
  susut_persen DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  jumlah_celup INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_hpp_items_recipe (recipe_id),
  CONSTRAINT fk_hri_recipe FOREIGN KEY (recipe_id) REFERENCES hpp_recipes(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_hri_material FOREIGN KEY (material_id) REFERENCES materials(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Tabel transactions (penjualan POS, patuh Zero Sensitive Data)
CREATE TABLE IF NOT EXISTS transactions (
  id CHAR(36) NOT NULL,
  kode_transaksi VARCHAR(40) NOT NULL,
  tanggal DATETIME NOT NULL,
  pelanggan_tipe VARCHAR(60) NOT NULL DEFAULT 'B2C',
  nama_pelanggan_anonim VARCHAR(120) NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  total_hpp DECIMAL(14,2) NOT NULL,
  laba_kotor DECIMAL(14,2) NOT NULL,
  metode_bayar VARCHAR(60) NOT NULL DEFAULT 'transfer',
  status_bayar ENUM('lunas', 'dp', 'belum_bayar') NOT NULL DEFAULT 'lunas',
  nominal_dibayar DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  sisa_tagihan DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  tanggal_bayar DATETIME NULL,
  tanggal_jatuh_tempo DATE NULL,
  data_origin ENUM('ASLI', 'SINTETIS') NOT NULL DEFAULT 'ASLI',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_transactions_kode (kode_transaksi),
  KEY idx_transactions_tanggal (tanggal),
  KEY idx_transactions_segmen (pelanggan_tipe),
  KEY idx_transactions_status (status_bayar),
  KEY idx_transactions_origin (data_origin),
  CONSTRAINT fk_trx_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Tabel transaction_items (detail barang terjual beserta snapshot HPP)
CREATE TABLE IF NOT EXISTS transaction_items (
  id CHAR(36) NOT NULL,
  transaction_id CHAR(36) NOT NULL,
  product_id CHAR(36) NOT NULL,
  qty DECIMAL(12,3) NOT NULL,
  harga_satuan DECIMAL(14,2) NOT NULL,
  hpp_snapshot DECIMAL(14,2) NOT NULL,
  subtotal DECIMAL(14,2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_trx_items_trx (transaction_id),
  KEY idx_trx_items_product (product_id),
  CONSTRAINT fk_ti_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_ti_product FOREIGN KEY (product_id) REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Tabel ocr_logs (log hasil ekstraksi OCR nota dan koreksi pengguna)
CREATE TABLE IF NOT EXISTS ocr_logs (
  id CHAR(36) NOT NULL,
  expense_id CHAR(36) NULL,
  hasil_json JSON NOT NULL,
  confidence DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  perlu_verifikasi TINYINT(1) NOT NULL DEFAULT 1,
  model_config ENUM('config_a_tesseract', 'config_b_gemini_vision') NOT NULL DEFAULT 'config_a_tesseract',
  koreksi_pengguna JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ocr_logs_expense (expense_id),
  CONSTRAINT fk_ocr_expense FOREIGN KEY (expense_id) REFERENCES expenses(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Tabel ai_insights (ringkasan advisor mingguan Gemini AI dan fallback)
CREATE TABLE IF NOT EXISTS ai_insights (
  id CHAR(36) NOT NULL,
  periode VARCHAR(40) NOT NULL,
  prompt_version VARCHAR(40) NOT NULL,
  isi_json JSON NOT NULL,
  is_fallback TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('success', 'fallback') NOT NULL DEFAULT 'success',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_insights_periode (periode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Tabel forecasts (prediksi kebutuhan bahan baku dan penjualan)
CREATE TABLE IF NOT EXISTS forecasts (
  id CHAR(36) NOT NULL,
  target ENUM('kain_mori_meter', 'lilin_malam_kg', 'penjualan_mingguan') NOT NULL,
  kategori_produk VARCHAR(80) NOT NULL,
  periode VARCHAR(40) NOT NULL,
  nilai_prediksi DECIMAL(14,2) NOT NULL,
  stok_pengaman DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  rekomendasi_order DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  mae DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
  rmse DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
  model_version VARCHAR(60) NOT NULL,
  data_origin ENUM('ASLI', 'SINTETIS') NOT NULL DEFAULT 'SINTETIS',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_forecasts_target (target),
  KEY idx_forecasts_origin (data_origin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Tabel chat_logs (riwayat asisten keuangan RAG + deteksi intent)
CREATE TABLE IF NOT EXISTS chat_logs (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NULL,
  pertanyaan TEXT NOT NULL,
  intent_terdeteksi VARCHAR(80) NOT NULL,
  jawaban TEXT NOT NULL,
  sumber_rag VARCHAR(160) NULL,
  ditolak_luar_konteks TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_chat_logs_user (user_id),
  CONSTRAINT fk_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- View bantu ringkasan penjualan bulanan per asal data
CREATE OR REPLACE VIEW v_financial_summary_monthly AS
SELECT
  DATE_FORMAT(t.tanggal, '%Y-%m') AS bulan,
  t.data_origin,
  COUNT(*) AS jumlah_transaksi,
  COALESCE(SUM(t.total), 0) AS total_omzet,
  COALESCE(SUM(t.total_hpp), 0) AS total_hpp,
  COALESCE(SUM(t.laba_kotor), 0) AS total_laba_kotor
FROM transactions t
GROUP BY DATE_FORMAT(t.tanggal, '%Y-%m'), t.data_origin;

-- View bantu pemantauan bahan baku menipis
CREATE OR REPLACE VIEW v_material_stock_alerts AS
SELECT
  m.id,
  m.kode_bahan,
  m.nama,
  m.kategori_bahan,
  m.satuan,
  m.stok_saat_ini,
  m.stok_minimum,
  m.harga_rata_rata_tertimbang,
  CASE
    WHEN m.stok_saat_ini <= m.stok_minimum THEN 'STOK_MENIPIS'
    ELSE 'AMAN'
  END AS status_stok
FROM materials m;
