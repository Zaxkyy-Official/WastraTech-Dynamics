-- +migrate Up
-- 6. hpp_recipes (1 produk = 1 resep aktif)
CREATE TABLE hpp_recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL UNIQUE REFERENCES products(id) ON UPDATE CASCADE ON DELETE CASCADE,
  nama_resep VARCHAR(160) NOT NULL,
  yield_qty NUMERIC(10,3) NOT NULL DEFAULT 1 CHECK (yield_qty > 0),
  m_target NUMERIC(5,4) NOT NULL DEFAULT 0.4000 CHECK (m_target >= 0 AND m_target <= 0.95),
  m_canting NUMERIC(10,3) NOT NULL DEFAULT 0 CHECK (m_canting >= 0),
  u_canting NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (u_canting >= 0),
  u_warna NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (u_warna >= 0),
  u_lorod NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (u_lorod >= 0),
  biaya_energi NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (biaya_energi >= 0),
  biaya_kemasan NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (biaya_kemasan >= 0),
  nilai_perolehan NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (nilai_perolehan >= 0),
  nilai_sisa NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (nilai_sisa >= 0),
  umur_pakai NUMERIC(10,2) NOT NULL DEFAULT 1 CHECK (umur_pakai > 0),
  alokasi_alat NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (alokasi_alat >= 0),
  hpp_unit_snapshot NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (hpp_unit_snapshot >= 0),
  harga_saran_snapshot NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (harga_saran_snapshot >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_recipe_nilai_sisa CHECK (nilai_sisa <= nilai_perolehan)
);

-- 7. hpp_recipe_items (material tidak boleh dihapus saat dipakai resep)
CREATE TABLE hpp_recipe_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id UUID NOT NULL REFERENCES hpp_recipes(id) ON UPDATE CASCADE ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  pemakaian_qty NUMERIC(15,3) NOT NULL CHECK (pemakaian_qty >= 0),
  susut_persen NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (susut_persen >= 0 AND susut_persen <= 99.99),
  jumlah_celup INTEGER NOT NULL DEFAULT 1 CHECK (jumlah_celup >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. transactions (POS, DP/piutang, ownership 24 jam)
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_transaksi VARCHAR(40) NOT NULL UNIQUE,
  tanggal TIMESTAMPTZ NOT NULL,
  pelanggan_tipe VARCHAR(60) NOT NULL DEFAULT 'B2C' CHECK (LENGTH(TRIM(pelanggan_tipe)) >= 2),
  nama_pelanggan_anonim VARCHAR(120) NOT NULL,
  total NUMERIC(15,2) NOT NULL CHECK (total >= 0),
  total_hpp NUMERIC(15,2) NOT NULL CHECK (total_hpp >= 0),
  laba_kotor NUMERIC(15,2) NOT NULL,
  metode_bayar VARCHAR(60) NOT NULL DEFAULT 'transfer' CHECK (LENGTH(TRIM(metode_bayar)) >= 2),
  status_bayar payment_status_enum NOT NULL DEFAULT 'lunas',
  nominal_dibayar NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (nominal_dibayar >= 0),
  sisa_tagihan NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (sisa_tagihan >= 0),
  tanggal_bayar TIMESTAMPTZ NULL,
  tanggal_jatuh_tempo DATE NULL,
  data_origin data_origin_enum NOT NULL DEFAULT 'ASLI',
  created_by UUID NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_trx_nominal CHECK (nominal_dibayar <= total),
  CONSTRAINT chk_trx_sisa CHECK (sisa_tagihan <= total)
);

-- 9. transaction_items (baris terjual + snapshot HPP)
CREATE TABLE transaction_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  qty NUMERIC(15,3) NOT NULL CHECK (qty > 0),
  harga_satuan NUMERIC(15,2) NOT NULL CHECK (harga_satuan >= 0),
  hpp_snapshot NUMERIC(15,2) NOT NULL CHECK (hpp_snapshot >= 0),
  subtotal NUMERIC(15,2) NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. ocr_logs (payload hasil OCR & koreksi; audit, bukan master)
CREATE TABLE ocr_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NULL REFERENCES expenses(id) ON UPDATE CASCADE ON DELETE SET NULL,
  hasil_json JSONB NOT NULL,
  confidence NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (confidence >= 0 AND confidence <= 100),
  perlu_verifikasi BOOLEAN NOT NULL DEFAULT TRUE,
  model_config ocr_model_config_enum NOT NULL DEFAULT 'config_a_tesseract',
  koreksi_pengguna JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. ai_insights
CREATE TABLE ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  periode VARCHAR(40) NOT NULL,
  prompt_version VARCHAR(40) NOT NULL,
  isi_json JSONB NOT NULL,
  is_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  status insight_status_enum NOT NULL DEFAULT 'success',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. forecasts
CREATE TABLE forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target forecast_target_enum NOT NULL,
  kategori_produk VARCHAR(80) NOT NULL,
  periode VARCHAR(40) NOT NULL,
  nilai_prediksi NUMERIC(15,2) NOT NULL,
  stok_pengaman NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (stok_pengaman >= 0),
  rekomendasi_order NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (rekomendasi_order >= 0),
  mae NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (mae >= 0),
  rmse NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (rmse >= 0),
  model_version VARCHAR(60) NOT NULL,
  data_origin data_origin_enum NOT NULL DEFAULT 'SINTETIS',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. chat_logs
CREATE TABLE chat_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  pertanyaan TEXT NOT NULL CHECK (LENGTH(TRIM(pertanyaan)) >= 2),
  intent_terdeteksi VARCHAR(80) NOT NULL,
  jawaban TEXT NOT NULL,
  sumber_rag VARCHAR(160) NULL,
  ditolak_luar_konteks BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- +migrate Down
DROP TABLE IF EXISTS chat_logs CASCADE;
DROP TABLE IF EXISTS forecasts CASCADE;
DROP TABLE IF EXISTS ai_insights CASCADE;
DROP TABLE IF EXISTS ocr_logs CASCADE;
DROP TABLE IF EXISTS transaction_items CASCADE;
DROP TABLE IF EXISTS transactions CASCADE;
DROP TABLE IF EXISTS hpp_recipe_items CASCADE;
DROP TABLE IF EXISTS hpp_recipes CASCADE;

