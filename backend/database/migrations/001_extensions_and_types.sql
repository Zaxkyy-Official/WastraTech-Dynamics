-- +migrate Up
-- Fungsi trigger updated_at (dipakai tabel master)
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Tipe enumerasi (selaras DTO snake_case dan CHECK di kontrak API)
DO $$ BEGIN
  CREATE TYPE role_enum AS ENUM ('owner', 'cashier');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE data_origin_enum AS ENUM ('ASLI', 'SINTETIS');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_status_enum AS ENUM ('lunas', 'dp', 'belum_bayar');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE expense_source_enum AS ENUM ('manual', 'ocr', 'seed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE verification_status_enum AS ENUM ('terverifikasi', 'perlu_verifikasi');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE forecast_target_enum AS ENUM ('kain_mori_meter', 'lilin_malam_kg', 'penjualan_mingguan');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ocr_model_config_enum AS ENUM ('config_a_tesseract', 'config_b_gemini_vision');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE insight_status_enum AS ENUM ('success', 'fallback');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- +migrate Down
DROP TYPE IF EXISTS insight_status_enum CASCADE;
DROP TYPE IF EXISTS ocr_model_config_enum CASCADE;
DROP TYPE IF EXISTS forecast_target_enum CASCADE;
DROP TYPE IF EXISTS verification_status_enum CASCADE;
DROP TYPE IF EXISTS expense_source_enum CASCADE;
DROP TYPE IF EXISTS payment_status_enum CASCADE;
DROP TYPE IF EXISTS data_origin_enum CASCADE;
DROP TYPE IF EXISTS role_enum CASCADE;
DROP FUNCTION IF EXISTS set_updated_at() CASCADE;
