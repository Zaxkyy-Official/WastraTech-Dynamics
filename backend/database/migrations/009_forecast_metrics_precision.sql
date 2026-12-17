-- =============================================================================
-- 009: Perlebar kolom metrik error forecast.
-- Target `penjualan_mingguan` menyimpan error dalam satuan Rupiah (mis. MAE
-- 1.218.817,87), sedangkan NUMERIC(10,4) hanya menampung 6 digit integer
-- sehingga INSERT gagal dengan SQLSTATE 22003 (numeric field overflow).
-- NUMERIC(16,4) menampung 12 digit integer + 4 desimal tanpa kehilangan presisi.
-- +migrate Up

ALTER TABLE forecasts
  ALTER COLUMN mae TYPE NUMERIC(16, 4),
  ALTER COLUMN rmse TYPE NUMERIC(16, 4);

-- +migrate Down

ALTER TABLE forecasts
  ALTER COLUMN mae TYPE NUMERIC(10, 4),
  ALTER COLUMN rmse TYPE NUMERIC(10, 4);
