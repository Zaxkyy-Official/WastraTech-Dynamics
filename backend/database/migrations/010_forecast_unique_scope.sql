-- +migrate Up
-- UC-D03: satu scope forecast (target + periode + data_origin) hanya boleh punya satu baris aktif.
-- Baris historis ganda dari klik "Hitung Ulang" sebelumnya dibersihkan (sisakan yang terbaru),
-- lalu unique index dipasang agar UPSERT di repository benar-benar idempoten.
DELETE FROM forecasts f
USING forecasts newer
WHERE f.target = newer.target
  AND f.periode = newer.periode
  AND f.data_origin = newer.data_origin
  AND (newer.created_at, newer.id) > (f.created_at, f.id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_forecasts_scope
  ON forecasts (target, periode, data_origin);

-- +migrate Down
DROP INDEX IF EXISTS uq_forecasts_scope;
