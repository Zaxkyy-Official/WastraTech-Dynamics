-- Migrasi peningkatan skema XAMPP (MySQL/MariaDB): kategori fleksibel, URL gambar panjang, & indeks urutan created_at
USE azrya_batik_db;

ALTER TABLE products
  MODIFY COLUMN image_url TEXT NULL;

ALTER TABLE materials
  MODIFY COLUMN kategori_bahan VARCHAR(60) NOT NULL DEFAULT 'operasional';

ALTER TABLE expenses
  MODIFY COLUMN kategori VARCHAR(60) NOT NULL DEFAULT 'operasional';

CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON expenses (created_at);
