#!/usr/bin/env node
/**
 * Migration runner PostgreSQL sederhana (up/down/status/reset).
 * Format file: backend/database/migrations/NNN_nama.sql
 *   -- +migrate Up
 *   ... SQL ...
 *   -- +migrate Down
 *   ... SQL ...
 */
const fs = require('fs');
const path = require('path');
const { pool } = require('./config');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_KEY = 'azrya_batik_migrations';

function listMigrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();
}

function parseSections(raw, filename) {
  const upMatch = raw.match(/--\s*\+migrate\s+up([\s\S]*?)(?=--\s*\+migrate\s+down|$)/i);
  const downMatch = raw.match(/--\s*\+migrate\s+down([\s\S]*)$/i);
  if (!upMatch || !upMatch[1].trim()) {
    throw new Error(`${filename}: bagian "-- +migrate Up" tidak ditemukan/kosong.`);
  }
  if (!downMatch || !downMatch[1].trim()) {
    throw new Error(`${filename}: bagian "-- +migrate Down" tidak ditemukan/kosong (rollback wajib).`);
  }
  return { upSql: upMatch[1].trim(), downSql: downMatch[1].trim() };
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function appliedVersions(client) {
  const { rows } = await client.query('SELECT version FROM schema_migrations ORDER BY version');
  return rows.map((r) => r.version);
}

async function withLock(fn) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [LOCK_KEY]);
    return await fn(client);
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [LOCK_KEY]).catch(() => {});
    client.release();
  }
}

async function up(client) {
  await ensureMigrationsTable(client);
  const applied = new Set(await appliedVersions(client));
  const files = listMigrationFiles();
  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const { upSql } = parseSections(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'), file);
    await client.query('BEGIN');
    try {
      await client.query(upSql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`${file} gagal: ${err.message}`);
    }
    console.log(`[up] ${file}`);
    count += 1;
  }
  console.log(count === 0 ? 'Tidak ada migrasi baru.' : `${count} migrasi diterapkan.`);
}

async function down(client, all = false) {
  await ensureMigrationsTable(client);
  const applied = await appliedVersions(client);
  if (applied.length === 0) {
    console.log('Tidak ada migrasi untuk di-rollback.');
    return;
  }
  const targets = (all ? applied.slice().reverse() : [applied[applied.length - 1]]);
  for (const version of targets) {
    const filePath = path.join(MIGRATIONS_DIR, version);
    if (!fs.existsSync(filePath)) throw new Error(`File migrasi ${version} tidak ditemukan.`);
    const { downSql } = parseSections(fs.readFileSync(filePath, 'utf8'), version);
    await client.query('BEGIN');
    try {
      await client.query(downSql);
      await client.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`${version} rollback gagal: ${err.message}`);
    }
    console.log(`[down] ${version}`);
  }
}

async function status() {
  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);
    const applied = new Set(await appliedVersions(client));
    for (const file of listMigrationFiles()) {
      console.log(`${applied.has(file) ? '[applied]' : '[pending]'} ${file}`);
    }
  } finally {
    client.release();
  }
}

async function main() {
  const action = process.argv[2] || 'up';
  const all = process.argv.includes('--all');
  if (action === 'status') {
    await status();
    return;
  }
  await withLock(async (client) => {
    if (action === 'up') return up(client);
    if (action === 'down') return down(client, all);
    if (action === 'reset') return down(client, true);
    throw new Error(`Aksi tidak dikenal: ${action}. Gunakan up|down|status|reset.`);
  });
}

main()
  .catch((err) => {
    console.error(`[migrate] ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
