-- +migrate Up
-- 1. users (RBAC + revoke sesi + wajib ganti sandi)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role role_enum NOT NULL DEFAULT 'cashier',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  token_version INTEGER NOT NULL DEFAULT 0 CHECK (token_version >= 0),
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. products (katalog + media object storage + snapshot harga)
CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_produk VARCHAR(40) NOT NULL UNIQUE,
  nama VARCHAR(160) NOT NULL,
  kategori VARCHAR(60) NOT NULL
    CHECK (kategori IN ('Kain Batik Tulis', 'Seragam Instansi / ASN', 'Selendang', 'Tas Etnik')),
  harga_katalog NUMERIC(15,2) NOT NULL CHECK (harga_katalog >= 0),
  satuan VARCHAR(30) NOT NULL DEFAULT 'pcs',
  stok_tersedia NUMERIC(15,3) NOT NULL DEFAULT 0 CHECK (stok_tersedia >= 0),
  data_origin data_origin_enum NOT NULL DEFAULT 'ASLI',
  image_key VARCHAR(255) NULL,
  image_url TEXT NULL,
  hpp_unit_snapshot NUMERIC(15,2) NULL CHECK (hpp_unit_snapshot >= 0),
  harga_saran_snapshot NUMERIC(15,2) NULL CHECK (harga_saran_snapshot >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. materials (master bahan + WMA agregat)
CREATE TABLE materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_bahan VARCHAR(40) NOT NULL UNIQUE,
  nama VARCHAR(160) NOT NULL,
  kategori_bahan VARCHAR(60) NOT NULL DEFAULT 'operasional'
    CHECK (LENGTH(TRIM(kategori_bahan)) >= 2),
  satuan VARCHAR(30) NOT NULL,
  stok_saat_ini NUMERIC(15,3) NOT NULL DEFAULT 0 CHECK (stok_saat_ini >= 0),
  stok_minimum NUMERIC(15,3) NOT NULL DEFAULT 0 CHECK (stok_minimum >= 0),
  harga_rata_rata_tertimbang NUMERIC(15,2) NOT NULL DEFAULT 0
    CHECK (harga_rata_rata_tertimbang >= 0),
  data_origin data_origin_enum NOT NULL DEFAULT 'ASLI',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. expenses (pengeluaran manual/OCR + bukti privat)
CREATE TABLE expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_pengeluaran VARCHAR(40) NOT NULL UNIQUE,
  tanggal TIMESTAMPTZ NOT NULL,
  toko VARCHAR(160) NOT NULL,
  kategori VARCHAR(60) NOT NULL DEFAULT 'operasional'
    CHECK (LENGTH(TRIM(kategori)) >= 2),
  total NUMERIC(15,2) NOT NULL CHECK (total >= 0),
  sumber expense_source_enum NOT NULL DEFAULT 'manual'
    CHECK (sumber IN ('manual', 'ocr')),
  status_verifikasi verification_status_enum NOT NULL DEFAULT 'terverifikasi',
  bukti_key VARCHAR(255) NULL,
  bukti_url VARCHAR(255) NULL,
  data_origin data_origin_enum NOT NULL DEFAULT 'ASLI',
  created_by UUID NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. material_prices (riwayat harga -> WMA)
CREATE TABLE material_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES materials(id) ON UPDATE CASCADE ON DELETE CASCADE,
  expense_id UUID NULL REFERENCES expenses(id) ON UPDATE CASCADE ON DELETE SET NULL,
  tanggal TIMESTAMPTZ NOT NULL,
  harga_per_satuan NUMERIC(15,2) NOT NULL CHECK (harga_per_satuan >= 0),
  qty_beli NUMERIC(15,3) NOT NULL CHECK (qty_beli > 0),
  sumber expense_source_enum NOT NULL DEFAULT 'manual',
  data_origin data_origin_enum NOT NULL DEFAULT 'ASLI',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- +migrate Down
DROP TABLE IF EXISTS material_prices CASCADE;
DROP TABLE IF EXISTS expenses CASCADE;
DROP TABLE IF EXISTS materials CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS users CASCADE;
