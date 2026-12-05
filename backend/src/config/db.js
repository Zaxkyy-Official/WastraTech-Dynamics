const mysql = require('mysql2/promise');
const { Pool } = require('pg');
const env = require('./env');

let mysqlPool = null;
let pgPool = null;

function getMysqlPool() {
  if (!mysqlPool) {
    mysqlPool = mysql.createPool({
      host: env.mysql.host,
      port: env.mysql.port,
      user: env.mysql.user,
      password: env.mysql.password,
      database: env.mysql.database,
      waitForConnections: true,
      connectionLimit: 10,
      timezone: '+07:00',
      decimalNumbers: true,
    });
  }
  return mysqlPool;
}

function getPgPool() {
  if (!pgPool) {
    if (!env.postgres.connectionString) {
      throw new Error('DATABASE_URL wajib diisi saat DB_CLIENT=postgres (Supabase).');
    }
    pgPool = new Pool({
      connectionString: env.postgres.connectionString,
      ssl: env.postgres.ssl ? { rejectUnauthorized: false } : false,
      max: 10,
    });
  }
  return pgPool;
}

// Ubah placeholder '?' ke '$1, $2, ...' untuk PostgreSQL tanpa menyentuh isi literal string SQL
function toPgPlaceholders(sql) {
  let index = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createExecutor(clientConn) {
  return {
    async query(sql, params = []) {
      if (env.dbClient === 'postgres') {
        const pgSql = toPgPlaceholders(sql);
        const result = await clientConn.query(pgSql, params);
        return { rows: result.rows || [], rowCount: result.rowCount || 0 };
      }
      const [rows] = await clientConn.execute(sql, params);
      if (Array.isArray(rows)) {
        return { rows, rowCount: rows.length };
      }
      return { rows: [], rowCount: rows.affectedRows || 0 };
    },
  };
}

async function query(sql, params = []) {
  if (env.dbClient === 'postgres') {
    return createExecutor(getPgPool()).query(sql, params);
  }
  return createExecutor(getMysqlPool()).query(sql, params);
}

async function withTransaction(workFn) {
  if (env.dbClient === 'postgres') {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const res = await workFn(createExecutor(client));
      await client.query('COMMIT');
      return res;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const conn = await getMysqlPool().getConnection();
  try {
    await conn.beginTransaction();
    const res = await workFn(createExecutor(conn));
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function checkHealth() {
  await query('SELECT 1 AS ok');
  return {
    dbClient: env.dbClient,
    engine: env.dbClient === 'postgres' ? 'Supabase PostgreSQL' : 'XAMPP MySQL/MariaDB',
    connected: true,
  };
}

function parseJsonSafe(val, fallback = null) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch (_) {
    return fallback;
  }
}

async function closePools() {
  if (mysqlPool) {
    await mysqlPool.end();
    mysqlPool = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}

module.exports = {
  dbClient: env.dbClient,
  query,
  withTransaction,
  checkHealth,
  parseJsonSafe,
  closePools,
};
