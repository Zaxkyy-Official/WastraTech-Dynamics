-- +migrate Up
-- Email unik case-insensitive (mencegah duplikat beda kapitalisasi)
CREATE UNIQUE INDEX uq_users_email_lower ON users (LOWER(email));

-- USERS
CREATE INDEX idx_users_role ON users (role);
CREATE INDEX idx_users_active ON users (is_active) WHERE is_active = TRUE;

-- PRODUCTS / MATERIALS
CREATE INDEX idx_products_kategori ON products (kategori);
CREATE INDEX idx_products_origin ON products (data_origin);
CREATE INDEX idx_products_stok ON products (stok_tersedia);
CREATE INDEX idx_materials_kategori ON materials (kategori_bahan);
CREATE INDEX idx_materials_origin ON materials (data_origin);
CREATE INDEX idx_materials_stok ON materials (stok_saat_ini, stok_minimum);
CREATE INDEX idx_material_prices_material_tanggal ON material_prices (material_id, tanggal DESC);
CREATE INDEX idx_material_prices_expense ON material_prices (expense_id);

-- HPP
CREATE INDEX idx_hpp_items_recipe ON hpp_recipe_items (recipe_id);
CREATE INDEX idx_hpp_items_material ON hpp_recipe_items (material_id);

-- EXPENSES (riwayat, filter, pagination, ownership)
CREATE INDEX idx_expenses_created_at ON expenses (created_at DESC);
CREATE INDEX idx_expenses_tanggal ON expenses (tanggal DESC);
CREATE INDEX idx_expenses_status ON expenses (status_verifikasi);
CREATE INDEX idx_expenses_origin_tanggal ON expenses (data_origin, tanggal DESC);
CREATE INDEX idx_expenses_created_by ON expenses (created_by, created_at DESC);

-- TRANSACTIONS (filter, pagination, ownership, piutang)
CREATE INDEX idx_transactions_tanggal ON transactions (tanggal DESC);
CREATE INDEX idx_transactions_status ON transactions (status_bayar);
CREATE INDEX idx_transactions_origin_tanggal ON transactions (data_origin, tanggal DESC);
CREATE INDEX idx_transactions_created_by ON transactions (created_by, created_at DESC);
CREATE INDEX idx_transactions_piutang ON transactions (status_bayar, tanggal_jatuh_tempo)
  WHERE status_bayar IN ('dp', 'belum_bayar');
CREATE INDEX idx_trx_items_trx ON transaction_items (transaction_id);
CREATE INDEX idx_trx_items_product ON transaction_items (product_id);

-- OCR / AI
CREATE INDEX idx_ocr_logs_expense ON ocr_logs (expense_id);
CREATE INDEX idx_ocr_logs_created_at ON ocr_logs (created_at DESC);
CREATE INDEX idx_ai_insights_periode ON ai_insights (periode);
CREATE INDEX idx_ai_insights_created_at ON ai_insights (created_at DESC);
CREATE INDEX idx_forecasts_target_created ON forecasts (target, created_at DESC);
CREATE INDEX idx_forecasts_origin ON forecasts (data_origin);
CREATE INDEX idx_chat_logs_user_created ON chat_logs (user_id, created_at DESC);

-- AUDIT & IDEMPOTENCY
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_audit_actor_created ON audit_logs (actor_id, created_at DESC);
CREATE INDEX idx_audit_created_at ON audit_logs (created_at DESC);
CREATE INDEX idx_idempotency_expires ON idempotency_keys (expires_at) WHERE status = 'processing';

-- Trigger updated_at untuk tabel master
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_materials_updated_at BEFORE UPDATE ON materials
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_hpp_recipes_updated_at BEFORE UPDATE ON hpp_recipes
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- +migrate Down
DROP TRIGGER IF EXISTS trg_hpp_recipes_updated_at ON hpp_recipes;
DROP TRIGGER IF EXISTS trg_materials_updated_at ON materials;
DROP TRIGGER IF EXISTS trg_products_updated_at ON products;
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
DROP INDEX IF EXISTS idx_idempotency_expires;
DROP INDEX IF EXISTS idx_audit_created_at;
DROP INDEX IF EXISTS idx_audit_actor_created;
DROP INDEX IF EXISTS idx_audit_entity;
DROP INDEX IF EXISTS idx_chat_logs_user_created;
DROP INDEX IF EXISTS idx_forecasts_origin;
DROP INDEX IF EXISTS idx_forecasts_target_created;
DROP INDEX IF EXISTS idx_ai_insights_created_at;
DROP INDEX IF EXISTS idx_ai_insights_periode;
DROP INDEX IF EXISTS idx_ocr_logs_created_at;
DROP INDEX IF EXISTS idx_ocr_logs_expense;
DROP INDEX IF EXISTS idx_trx_items_product;
DROP INDEX IF EXISTS idx_trx_items_trx;
DROP INDEX IF EXISTS idx_transactions_piutang;
DROP INDEX IF EXISTS idx_transactions_created_by;
DROP INDEX IF EXISTS idx_transactions_origin_tanggal;
DROP INDEX IF EXISTS idx_transactions_status;
DROP INDEX IF EXISTS idx_transactions_tanggal;
DROP INDEX IF EXISTS idx_expenses_created_by;
DROP INDEX IF EXISTS idx_expenses_origin_tanggal;
DROP INDEX IF EXISTS idx_expenses_status;
DROP INDEX IF EXISTS idx_expenses_tanggal;
DROP INDEX IF EXISTS idx_expenses_created_at;
DROP INDEX IF EXISTS idx_hpp_items_material;
DROP INDEX IF EXISTS idx_hpp_items_recipe;
DROP INDEX IF EXISTS idx_material_prices_expense;
DROP INDEX IF EXISTS idx_material_prices_material_tanggal;
DROP INDEX IF EXISTS idx_materials_stok;
DROP INDEX IF EXISTS idx_materials_origin;
DROP INDEX IF EXISTS idx_materials_kategori;
DROP INDEX IF EXISTS idx_products_stok;
DROP INDEX IF EXISTS idx_products_origin;
DROP INDEX IF EXISTS idx_products_kategori;
DROP INDEX IF EXISTS idx_users_active;
DROP INDEX IF EXISTS idx_users_role;
DROP INDEX IF EXISTS uq_users_email_lower;
