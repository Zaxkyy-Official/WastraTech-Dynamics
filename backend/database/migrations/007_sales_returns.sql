-- +migrate Up
-- UC-F03 (T-F8B-03): retur penjualan parsial — dokumen append-only, snapshot harga/HPP,
-- transaksi asli tetap utuh (RESTRICT), stok dipulihkan atomik di aplikasi.
CREATE TABLE sales_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_retur VARCHAR(40) NOT NULL UNIQUE,
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  tanggal TIMESTAMPTZ NOT NULL,
  alasan VARCHAR(255) NOT NULL CHECK (LENGTH(TRIM(alasan)) >= 3),
  total_retur NUMERIC(15,2) NOT NULL CHECK (total_retur >= 0),
  total_hpp_retur NUMERIC(15,2) NOT NULL CHECK (total_hpp_retur >= 0),
  created_by UUID NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sales_return_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id UUID NOT NULL REFERENCES sales_returns(id) ON UPDATE CASCADE ON DELETE CASCADE,
  transaction_item_id UUID NOT NULL REFERENCES transaction_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  qty_retur NUMERIC(15,3) NOT NULL CHECK (qty_retur > 0),
  harga_satuan_snapshot NUMERIC(15,2) NOT NULL CHECK (harga_satuan_snapshot >= 0),
  hpp_snapshot NUMERIC(15,2) NOT NULL CHECK (hpp_snapshot >= 0),
  subtotal_retur NUMERIC(15,2) NOT NULL CHECK (subtotal_retur >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sales_returns_trx ON sales_returns (transaction_id);
CREATE INDEX idx_sales_returns_tanggal ON sales_returns (tanggal DESC);
CREATE INDEX idx_sales_return_items_return ON sales_return_items (return_id);
CREATE INDEX idx_sales_return_items_trx_item ON sales_return_items (transaction_item_id);

-- +migrate Down
DROP INDEX IF EXISTS idx_sales_return_items_trx_item;
DROP INDEX IF EXISTS idx_sales_return_items_return;
DROP INDEX IF EXISTS idx_sales_returns_tanggal;
DROP INDEX IF EXISTS idx_sales_returns_trx;
DROP TABLE IF EXISTS sales_return_items CASCADE;
DROP TABLE IF EXISTS sales_returns CASCADE;
