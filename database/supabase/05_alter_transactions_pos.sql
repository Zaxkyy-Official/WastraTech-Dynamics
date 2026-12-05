-- ============================================================================
-- Azrya Batik (WastraTech Dynamics - A26-CS087)
-- Migrasi Idempoten POS Penjualan (Segmen/Metode Kustom, DP, Sisa Tagihan,
-- Tanggal Pembayaran & Tanggal Jatuh Tempo) untuk Supabase PostgreSQL
-- ============================================================================

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_pelanggan_tipe_check;
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_metode_bayar_check;

ALTER TABLE public.transactions
  ALTER COLUMN pelanggan_tipe TYPE VARCHAR(60),
  ALTER COLUMN pelanggan_tipe SET DEFAULT 'B2C';

ALTER TABLE public.transactions
  ALTER COLUMN metode_bayar TYPE VARCHAR(60),
  ALTER COLUMN metode_bayar SET DEFAULT 'transfer';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_pelanggan_tipe_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_pelanggan_tipe_check CHECK (LENGTH(TRIM(pelanggan_tipe)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_metode_bayar_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_metode_bayar_check CHECK (LENGTH(TRIM(metode_bayar)) >= 2);
  END IF;
END $$;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS nominal_dibayar NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (nominal_dibayar >= 0),
  ADD COLUMN IF NOT EXISTS sisa_tagihan NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (sisa_tagihan >= 0),
  ADD COLUMN IF NOT EXISTS tanggal_bayar TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS tanggal_jatuh_tempo DATE NULL;

-- Backfill baris historis yang belum memiliki nominal_dibayar & sisa_tagihan
UPDATE public.transactions
SET
  nominal_dibayar = total,
  sisa_tagihan = 0.00,
  tanggal_bayar = COALESCE(tanggal_bayar, tanggal)
WHERE status_bayar = 'lunas'
  AND nominal_dibayar = 0
  AND sisa_tagihan = 0
  AND total > 0;

UPDATE public.transactions
SET
  nominal_dibayar = ROUND(total * 0.5, 2),
  sisa_tagihan = ROUND(total - ROUND(total * 0.5, 2), 2),
  tanggal_bayar = COALESCE(tanggal_bayar, tanggal)
WHERE status_bayar = 'dp'
  AND nominal_dibayar = 0
  AND sisa_tagihan = 0
  AND total > 0;

UPDATE public.transactions
SET
  nominal_dibayar = 0.00,
  sisa_tagihan = total,
  tanggal_bayar = NULL
WHERE status_bayar = 'belum_bayar'
  AND nominal_dibayar = 0
  AND sisa_tagihan = 0
  AND total > 0;
