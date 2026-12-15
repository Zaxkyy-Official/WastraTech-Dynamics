-- +migrate Up
-- Ringkasan finansial bulanan (WIB), security_invoker agar patuh hak akses pemanggil
CREATE OR REPLACE VIEW v_financial_summary_monthly
WITH (security_invoker = true) AS
SELECT
  TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') AS bulan,
  t.data_origin,
  COUNT(*) AS jumlah_transaksi,
  COALESCE(SUM(t.total), 0) AS total_omzet,
  COALESCE(SUM(t.total_hpp), 0) AS total_hpp,
  COALESCE(SUM(t.laba_kotor), 0) AS total_laba_kotor
FROM transactions t
GROUP BY TO_CHAR(t.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM'), t.data_origin;

-- Peringatan stok bahan menipis (dipakai dashboard / pekerja notifikasi Fase 2)
CREATE OR REPLACE VIEW v_material_stock_alerts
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
FROM materials m;

-- +migrate Down
DROP VIEW IF EXISTS v_material_stock_alerts;
DROP VIEW IF EXISTS v_financial_summary_monthly;
