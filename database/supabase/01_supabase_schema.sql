-- Skema Database Supabase (PostgreSQL 15+) untuk Azrya Batik ERP
-- Tim A26-CS087 (WastraTech Dynamics) - Capstone Asah 2026

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Fungsi trigger untuk memperbarui kolom updated_at secara otomatis
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Tabel users (akun pemilik dan kasir, tanpa data pribadi sensitif)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'cashier' CHECK (role IN ('owner', 'cashier')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);

-- 2. Tabel products (katalog produk Azrya Batik)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_produk VARCHAR(40) NOT NULL UNIQUE,
  nama VARCHAR(160) NOT NULL,
  kategori VARCHAR(60) NOT NULL CHECK (kategori IN ('Kain Batik Tulis', 'Seragam Instansi / ASN', 'Selendang', 'Tas Etnik')),
  harga_katalog NUMERIC(14,2) NOT NULL,
  satuan VARCHAR(30) NOT NULL DEFAULT 'pcs',
  stok_tersedia NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  data_origin VARCHAR(16) NOT NULL DEFAULT 'ASLI' CHECK (data_origin IN ('ASLI', 'SINTETIS')),
  image_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_kategori ON public.products (kategori);
CREATE INDEX IF NOT EXISTS idx_products_origin ON public.products (data_origin);

-- 3. Tabel materials (master bahan baku dan harga rata-rata tertimbang)
CREATE TABLE IF NOT EXISTS public.materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_bahan VARCHAR(40) NOT NULL UNIQUE,
  nama VARCHAR(160) NOT NULL,
  kategori_bahan VARCHAR(60) NOT NULL DEFAULT 'operasional' CHECK (LENGTH(TRIM(kategori_bahan)) >= 2),
  satuan VARCHAR(30) NOT NULL,
  stok_saat_ini NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  stok_minimum NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  harga_rata_rata_tertimbang NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  data_origin VARCHAR(16) NOT NULL DEFAULT 'ASLI' CHECK (data_origin IN ('ASLI', 'SINTETIS')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_materials_kategori ON public.materials (kategori_bahan);
CREATE INDEX IF NOT EXISTS idx_materials_origin ON public.materials (data_origin);

-- 4. Tabel expenses (dibuat sebelum material_prices karena relasi FK)
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_pengeluaran VARCHAR(40) NOT NULL UNIQUE,
  tanggal TIMESTAMPTZ NOT NULL,
  toko VARCHAR(160) NOT NULL,
  kategori VARCHAR(60) NOT NULL DEFAULT 'operasional' CHECK (LENGTH(TRIM(kategori)) >= 2),
  total NUMERIC(14,2) NOT NULL,
  sumber VARCHAR(16) NOT NULL DEFAULT 'manual' CHECK (sumber IN ('manual', 'ocr')),
  status_verifikasi VARCHAR(30) NOT NULL DEFAULT 'terverifikasi' CHECK (status_verifikasi IN ('terverifikasi', 'perlu_verifikasi')),
  bukti_url VARCHAR(255) NULL,
  data_origin VARCHAR(16) NOT NULL DEFAULT 'ASLI' CHECK (data_origin IN ('ASLI', 'SINTETIS')),
  created_by UUID NULL REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_tanggal ON public.expenses (tanggal);
CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON public.expenses (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_status ON public.expenses (status_verifikasi);
CREATE INDEX IF NOT EXISTS idx_expenses_origin ON public.expenses (data_origin);

-- 5. Tabel material_prices (riwayat harga pembelian untuk WMA)
CREATE TABLE IF NOT EXISTS public.material_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES public.materials(id) ON UPDATE CASCADE ON DELETE CASCADE,
  expense_id UUID NULL REFERENCES public.expenses(id) ON UPDATE CASCADE ON DELETE SET NULL,
  tanggal TIMESTAMPTZ NOT NULL,
  harga_per_satuan NUMERIC(14,2) NOT NULL,
  qty_beli NUMERIC(12,3) NOT NULL,
  sumber VARCHAR(16) NOT NULL DEFAULT 'manual' CHECK (sumber IN ('manual', 'ocr', 'seed')),
  data_origin VARCHAR(16) NOT NULL DEFAULT 'ASLI' CHECK (data_origin IN ('ASLI', 'SINTETIS')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_material_prices_material ON public.material_prices (material_id);
CREATE INDEX IF NOT EXISTS idx_material_prices_tanggal ON public.material_prices (tanggal);

-- 6. Tabel hpp_recipes (parameter resep HPP dinamis per produk)
CREATE TABLE IF NOT EXISTS public.hpp_recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON UPDATE CASCADE ON DELETE CASCADE,
  nama_resep VARCHAR(160) NOT NULL,
  yield_qty NUMERIC(10,3) NOT NULL DEFAULT 1.000,
  m_target NUMERIC(5,4) NOT NULL DEFAULT 0.4000,
  m_canting NUMERIC(10,3) NOT NULL DEFAULT 0.000,
  u_canting NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  u_warna NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  u_lorod NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  biaya_energi NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  biaya_kemasan NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  nilai_perolehan NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  nilai_sisa NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  umur_pakai NUMERIC(10,2) NOT NULL DEFAULT 1.00,
  alokasi_alat NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  hpp_unit_snapshot NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  harga_saran_snapshot NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hpp_recipes_product ON public.hpp_recipes (product_id);

-- 7. Tabel hpp_recipe_items (komposisi bahan baku pada resep HPP)
CREATE TABLE IF NOT EXISTS public.hpp_recipe_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id UUID NOT NULL REFERENCES public.hpp_recipes(id) ON UPDATE CASCADE ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES public.materials(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  pemakaian_qty NUMERIC(12,3) NOT NULL,
  susut_persen NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  jumlah_celup INTEGER NOT NULL DEFAULT 1 CHECK (jumlah_celup >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hpp_items_recipe ON public.hpp_recipe_items (recipe_id);

-- 8. Tabel transactions (penjualan POS, patuh Zero Sensitive Data)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_transaksi VARCHAR(40) NOT NULL UNIQUE,
  tanggal TIMESTAMPTZ NOT NULL,
  pelanggan_tipe VARCHAR(60) NOT NULL DEFAULT 'B2C' CHECK (LENGTH(TRIM(pelanggan_tipe)) >= 2),
  nama_pelanggan_anonim VARCHAR(120) NOT NULL,
  total NUMERIC(14,2) NOT NULL,
  total_hpp NUMERIC(14,2) NOT NULL,
  laba_kotor NUMERIC(14,2) NOT NULL,
  metode_bayar VARCHAR(60) NOT NULL DEFAULT 'transfer' CHECK (LENGTH(TRIM(metode_bayar)) >= 2),
  status_bayar VARCHAR(16) NOT NULL DEFAULT 'lunas' CHECK (status_bayar IN ('lunas', 'dp', 'belum_bayar')),
  nominal_dibayar NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (nominal_dibayar >= 0),
  sisa_tagihan NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (sisa_tagihan >= 0),
  tanggal_bayar TIMESTAMPTZ NULL,
  tanggal_jatuh_tempo DATE NULL,
  data_origin VARCHAR(16) NOT NULL DEFAULT 'ASLI' CHECK (data_origin IN ('ASLI', 'SINTETIS')),
  created_by UUID NULL REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_tanggal ON public.transactions (tanggal);
CREATE INDEX IF NOT EXISTS idx_transactions_segmen ON public.transactions (pelanggan_tipe);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON public.transactions (status_bayar);
CREATE INDEX IF NOT EXISTS idx_transactions_origin ON public.transactions (data_origin);

-- 9. Tabel transaction_items (detail barang terjual beserta snapshot HPP)
CREATE TABLE IF NOT EXISTS public.transaction_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  qty NUMERIC(12,3) NOT NULL,
  harga_satuan NUMERIC(14,2) NOT NULL,
  hpp_snapshot NUMERIC(14,2) NOT NULL,
  subtotal NUMERIC(14,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trx_items_trx ON public.transaction_items (transaction_id);
CREATE INDEX IF NOT EXISTS idx_trx_items_product ON public.transaction_items (product_id);

-- 10. Tabel ocr_logs (log hasil ekstraksi OCR nota dan koreksi pengguna)
CREATE TABLE IF NOT EXISTS public.ocr_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NULL REFERENCES public.expenses(id) ON UPDATE CASCADE ON DELETE SET NULL,
  hasil_json JSONB NOT NULL,
  confidence NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  perlu_verifikasi BOOLEAN NOT NULL DEFAULT TRUE,
  model_config VARCHAR(40) NOT NULL DEFAULT 'config_a_tesseract' CHECK (model_config IN ('config_a_tesseract', 'config_b_gemini_vision')),
  koreksi_pengguna JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ocr_logs_expense ON public.ocr_logs (expense_id);

-- 11. Tabel ai_insights (ringkasan advisor mingguan Gemini AI dan fallback)
CREATE TABLE IF NOT EXISTS public.ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  periode VARCHAR(40) NOT NULL,
  prompt_version VARCHAR(40) NOT NULL,
  isi_json JSONB NOT NULL,
  is_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(16) NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'fallback')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_insights_periode ON public.ai_insights (periode);

-- 12. Tabel forecasts (prediksi kebutuhan bahan baku dan penjualan)
CREATE TABLE IF NOT EXISTS public.forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target VARCHAR(40) NOT NULL CHECK (target IN ('kain_mori_meter', 'lilin_malam_kg', 'penjualan_mingguan')),
  kategori_produk VARCHAR(80) NOT NULL,
  periode VARCHAR(40) NOT NULL,
  nilai_prediksi NUMERIC(14,2) NOT NULL,
  stok_pengaman NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  rekomendasi_order NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  mae NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  rmse NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  model_version VARCHAR(60) NOT NULL,
  data_origin VARCHAR(16) NOT NULL DEFAULT 'SINTETIS' CHECK (data_origin IN ('ASLI', 'SINTETIS')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forecasts_target ON public.forecasts (target);
CREATE INDEX IF NOT EXISTS idx_forecasts_origin ON public.forecasts (data_origin);

-- 13. Tabel chat_logs (riwayat asisten keuangan RAG + deteksi intent)
CREATE TABLE IF NOT EXISTS public.chat_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  pertanyaan TEXT NOT NULL,
  intent_terdeteksi VARCHAR(80) NOT NULL,
  jawaban TEXT NOT NULL,
  sumber_rag VARCHAR(160) NULL,
  ditolak_luar_konteks BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_logs_user ON public.chat_logs (user_id);

-- Trigger updated_at pada tabel yang memiliki kolom updated_at
DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_materials_updated_at ON public.materials;
CREATE TRIGGER trg_materials_updated_at BEFORE UPDATE ON public.materials
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_hpp_recipes_updated_at ON public.hpp_recipes;
CREATE TRIGGER trg_hpp_recipes_updated_at BEFORE UPDATE ON public.hpp_recipes
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- View bantu ringkasan penjualan bulanan per asal data (security_invoker agar patuh hak akses RLS pemanggil)
CREATE OR REPLACE VIEW public.v_financial_summary_monthly
WITH (security_invoker = true) AS
SELECT
  TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') AS bulan,
  t.data_origin,
  COUNT(*) AS jumlah_transaksi,
  COALESCE(SUM(t.total), 0) AS total_omzet,
  COALESCE(SUM(t.total_hpp), 0) AS total_hpp,
  COALESCE(SUM(t.laba_kotor), 0) AS total_laba_kotor
FROM public.transactions t
GROUP BY TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM'), t.data_origin;

-- View bantu pemantauan bahan baku menipis
CREATE OR REPLACE VIEW public.v_material_stock_alerts
WITH (security_invoker = true) AS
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
FROM public.materials m;

-- Aktifkan dan paksa Row Level Security (RLS) pada seluruh tabel agar akses langsung kunci anon/authenticated tertutup
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials FORCE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.material_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_prices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.hpp_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hpp_recipes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.hpp_recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hpp_recipe_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ocr_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ocr_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights FORCE ROW LEVEL SECURITY;
ALTER TABLE public.forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forecasts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.chat_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_logs FORCE ROW LEVEL SECURITY;

-- Kebijakan RLS: Akses penuh hanya untuk service_role (Express backend server-side); anon/authenticated ditolak
DROP POLICY IF EXISTS "service_role_all_users" ON public.users;
CREATE POLICY "service_role_all_users" ON public.users FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_products" ON public.products;
DROP POLICY IF EXISTS "service_role_all_products" ON public.products;
CREATE POLICY "service_role_all_products" ON public.products FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_materials" ON public.materials;
DROP POLICY IF EXISTS "service_role_all_materials" ON public.materials;
CREATE POLICY "service_role_all_materials" ON public.materials FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_expenses" ON public.expenses;
DROP POLICY IF EXISTS "service_role_all_expenses" ON public.expenses;
CREATE POLICY "service_role_all_expenses" ON public.expenses FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_material_prices" ON public.material_prices;
DROP POLICY IF EXISTS "service_role_all_material_prices" ON public.material_prices;
CREATE POLICY "service_role_all_material_prices" ON public.material_prices FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_hpp_recipes" ON public.hpp_recipes;
DROP POLICY IF EXISTS "service_role_all_hpp_recipes" ON public.hpp_recipes;
CREATE POLICY "service_role_all_hpp_recipes" ON public.hpp_recipes FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_hpp_recipe_items" ON public.hpp_recipe_items;
DROP POLICY IF EXISTS "service_role_all_hpp_recipe_items" ON public.hpp_recipe_items;
CREATE POLICY "service_role_all_hpp_recipe_items" ON public.hpp_recipe_items FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_transactions" ON public.transactions;
DROP POLICY IF EXISTS "service_role_all_transactions" ON public.transactions;
CREATE POLICY "service_role_all_transactions" ON public.transactions FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_transaction_items" ON public.transaction_items;
DROP POLICY IF EXISTS "service_role_all_transaction_items" ON public.transaction_items;
CREATE POLICY "service_role_all_transaction_items" ON public.transaction_items FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_ocr_logs" ON public.ocr_logs;
CREATE POLICY "service_role_all_ocr_logs" ON public.ocr_logs FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_ai_insights" ON public.ai_insights;
CREATE POLICY "service_role_all_ai_insights" ON public.ai_insights FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "authenticated_read_forecasts" ON public.forecasts;
DROP POLICY IF EXISTS "service_role_all_forecasts" ON public.forecasts;
CREATE POLICY "service_role_all_forecasts" ON public.forecasts FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_chat_logs" ON public.chat_logs;
CREATE POLICY "service_role_all_chat_logs" ON public.chat_logs FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

-- Cabut izin default anon/authenticated pada schema public agar SUPABASE_ANON_KEY tidak membocorkan tabel apa pun
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
