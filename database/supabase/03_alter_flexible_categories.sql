-- Migrasi peningkatan skema Supabase (PostgreSQL 15+): kategori fleksibel, image_url TEXT, & indeks created_at
ALTER TABLE public.products
  ALTER COLUMN image_url TYPE TEXT;

ALTER TABLE public.materials
  DROP CONSTRAINT IF EXISTS materials_kategori_bahan_check;

ALTER TABLE public.materials
  ALTER COLUMN kategori_bahan TYPE VARCHAR(60),
  ALTER COLUMN kategori_bahan SET DEFAULT 'operasional';

ALTER TABLE public.materials
  ADD CONSTRAINT materials_kategori_bahan_check CHECK (LENGTH(TRIM(kategori_bahan)) >= 2);

ALTER TABLE public.expenses
  DROP CONSTRAINT IF EXISTS expenses_kategori_check;

ALTER TABLE public.expenses
  ALTER COLUMN kategori TYPE VARCHAR(60),
  ALTER COLUMN kategori SET DEFAULT 'operasional';

ALTER TABLE public.expenses
  ADD CONSTRAINT expenses_kategori_check CHECK (LENGTH(TRIM(kategori)) >= 2);

CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON public.expenses (created_at DESC);
