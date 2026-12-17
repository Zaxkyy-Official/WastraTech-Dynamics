-- +migrate Up
-- UC-F04 (T-F8B-04): riwayat pembayaran cicilan piutang — append-only, uang NUMERIC(15,2).
CREATE TABLE transaction_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  tanggal_bayar TIMESTAMPTZ NOT NULL,
  nominal NUMERIC(15,2) NOT NULL CHECK (nominal > 0),
  metode_bayar VARCHAR(60) NOT NULL CHECK (CHAR_LENGTH(TRIM(metode_bayar)) >= 2),
  catatan VARCHAR(255) NULL,
  created_by UUID NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trx_payments_trx ON transaction_payments (transaction_id, tanggal_bayar DESC);
CREATE INDEX idx_trx_payments_created_by ON transaction_payments (created_by);

-- +migrate Down
DROP INDEX IF EXISTS idx_trx_payments_created_by;
DROP INDEX IF EXISTS idx_trx_payments_trx;
DROP TABLE IF EXISTS transaction_payments CASCADE;
