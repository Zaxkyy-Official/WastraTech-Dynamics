-- ============================================================================
-- Azrya Batik (WastraTech Dynamics - A26-CS087)
-- Migrasi Idempoten POS Penjualan (Segmen/Metode Kustom, DP, Sisa Tagihan,
-- Tanggal Pembayaran & Tanggal Jatuh Tempo) untuk XAMPP MySQL / MariaDB
-- ============================================================================

USE azrya_batik_db;

ALTER TABLE transactions
  MODIFY COLUMN pelanggan_tipe VARCHAR(60) NOT NULL DEFAULT 'B2C',
  MODIFY COLUMN metode_bayar VARCHAR(60) NOT NULL DEFAULT 'transfer';

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS nominal_dibayar DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER status_bayar,
  ADD COLUMN IF NOT EXISTS sisa_tagihan DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER nominal_dibayar,
  ADD COLUMN IF NOT EXISTS tanggal_bayar DATETIME NULL AFTER sisa_tagihan,
  ADD COLUMN IF NOT EXISTS tanggal_jatuh_tempo DATE NULL AFTER tanggal_bayar;

-- Backfill baris historis yang belum memiliki nominal_dibayar & sisa_tagihan
UPDATE transactions
SET
  nominal_dibayar = total,
  sisa_tagihan = 0.00,
  tanggal_bayar = COALESCE(tanggal_bayar, tanggal)
WHERE status_bayar = 'lunas'
  AND nominal_dibayar = 0
  AND sisa_tagihan = 0
  AND total > 0;

UPDATE transactions
SET
  nominal_dibayar = ROUND(total * 0.5, 2),
  sisa_tagihan = ROUND(total - ROUND(total * 0.5, 2), 2),
  tanggal_bayar = COALESCE(tanggal_bayar, tanggal)
WHERE status_bayar = 'dp'
  AND nominal_dibayar = 0
  AND sisa_tagihan = 0
  AND total > 0;

UPDATE transactions
SET
  nominal_dibayar = 0.00,
  sisa_tagihan = total,
  tanggal_bayar = NULL
WHERE status_bayar = 'belum_bayar'
  AND nominal_dibayar = 0
  AND sisa_tagihan = 0
  AND total > 0;
