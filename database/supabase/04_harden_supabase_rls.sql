-- Migrasi pengamanan Row Level Security (RLS) Supabase (PostgreSQL 15+)
-- Memastikan akses anonim (anon) maupun kunci klien (authenticated) tidak dapat membaca atau memodifikasi tabel sensitif secara langsung.
-- Seluruh operasi data wajib melalui Express Backend dengan connection string server-side (role service_role / postgres).

-- 1. Ubah view bantu agar memakai security_invoker = true (mematuhi izin pemanggil, bukan pemilik view)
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

-- 2. Aktifkan dan paksa RLS pada seluruh 13 tabel aplikasi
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

-- 3. Hapus kebijakan baca publik/authenticated lama agar kunci anon/authenticated tidak dapat mengakses data langsung
DROP POLICY IF EXISTS "authenticated_read_products" ON public.products;
DROP POLICY IF EXISTS "authenticated_read_materials" ON public.materials;
DROP POLICY IF EXISTS "authenticated_read_expenses" ON public.expenses;
DROP POLICY IF EXISTS "authenticated_read_material_prices" ON public.material_prices;
DROP POLICY IF EXISTS "authenticated_read_hpp_recipes" ON public.hpp_recipes;
DROP POLICY IF EXISTS "authenticated_read_hpp_recipe_items" ON public.hpp_recipe_items;
DROP POLICY IF EXISTS "authenticated_read_transactions" ON public.transactions;
DROP POLICY IF EXISTS "authenticated_read_transaction_items" ON public.transaction_items;
DROP POLICY IF EXISTS "authenticated_read_forecasts" ON public.forecasts;

-- 4. Pastikan kebijakan penuh hanya untuk service_role (Express server-side)
DROP POLICY IF EXISTS "service_role_all_users" ON public.users;
CREATE POLICY "service_role_all_users" ON public.users FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_products" ON public.products;
CREATE POLICY "service_role_all_products" ON public.products FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_materials" ON public.materials;
CREATE POLICY "service_role_all_materials" ON public.materials FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_expenses" ON public.expenses;
CREATE POLICY "service_role_all_expenses" ON public.expenses FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_material_prices" ON public.material_prices;
CREATE POLICY "service_role_all_material_prices" ON public.material_prices FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_hpp_recipes" ON public.hpp_recipes;
CREATE POLICY "service_role_all_hpp_recipes" ON public.hpp_recipes FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_hpp_recipe_items" ON public.hpp_recipe_items;
CREATE POLICY "service_role_all_hpp_recipe_items" ON public.hpp_recipe_items FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_transactions" ON public.transactions;
CREATE POLICY "service_role_all_transactions" ON public.transactions FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_transaction_items" ON public.transaction_items;
CREATE POLICY "service_role_all_transaction_items" ON public.transaction_items FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_ocr_logs" ON public.ocr_logs;
CREATE POLICY "service_role_all_ocr_logs" ON public.ocr_logs FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_ai_insights" ON public.ai_insights;
CREATE POLICY "service_role_all_ai_insights" ON public.ai_insights FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_forecasts" ON public.forecasts;
CREATE POLICY "service_role_all_forecasts" ON public.forecasts FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "service_role_all_chat_logs" ON public.chat_logs;
CREATE POLICY "service_role_all_chat_logs" ON public.chat_logs FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

-- 5. Cabut hak akses langsung anon & authenticated pada seluruh tabel, view, sequence, dan function di schema public
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
