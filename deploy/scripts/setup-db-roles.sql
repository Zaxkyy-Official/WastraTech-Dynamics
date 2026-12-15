-- deploy/scripts/setup-db-roles.sql — PostgreSQL least privilege (DATABASE.md §7).
-- Ganti [REDACTED] dengan password kuat saat eksekusi. JANGAN commit nilai asli.
-- Jalankan sebagai superuser:  psql -d azrya_batik -f deploy/scripts/setup-db-roles.sql

-- 1) Dua user: migrator (DDL) & app (DML-only).
CREATE ROLE azrya_migrator LOGIN PASSWORD '[REDACTED]';
CREATE ROLE azrya_app      LOGIN PASSWORD '[REDACTED]';

GRANT CONNECT ON DATABASE azrya_batik TO azrya_migrator, azrya_app;

-- 2) Migrator: DDL penuh pada schema aplikasi (dipakai `npm run db:migrate`).
GRANT USAGE, CREATE ON SCHEMA public TO azrya_migrator;
GRANT ALL PRIVILEGES ON ALL TABLES    IN SCHEMA public TO azrya_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO azrya_migrator;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO azrya_migrator;

-- 3) App: DML-only, tanpa DDL (runtime).
GRANT USAGE ON SCHEMA public TO azrya_app;
REVOKE CREATE ON SCHEMA public FROM azrya_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES    IN SCHEMA public TO azrya_app;
GRANT USAGE, SELECT                  ON ALL SEQUENCES IN SCHEMA public TO azrya_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO azrya_app;

-- 4) Default privileges untuk objek baru buatan migrator.
ALTER DEFAULT PRIVILEGES FOR ROLE azrya_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO azrya_app;
ALTER DEFAULT PRIVILEGES FOR ROLE azrya_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO azrya_app;

-- 5) Verifikasi manual:
--   \du azrya_app
--   SELECT has_schema_privilege('azrya_app', 'public', 'CREATE'); -- harus false
