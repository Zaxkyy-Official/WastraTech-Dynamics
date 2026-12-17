const { Pool } = require('pg');
const env = require('./env');

let pgPool = null;

function getPool() {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: env.postgres.connectionString,
      ssl: env.postgres.ssl ? { rejectUnauthorized: false } : false,
      max: env.postgres.poolMax || 10,
    });
    pgPool.on('error', (err) => {
      // Jangan biarkan idle client error mematikan proses; log ke stderr terstruktur.
      console.error(JSON.stringify({ level: 'error', scope: 'pg-pool', message: err.message }));
    });
  }
  return pgPool;
}

function createExecutor(clientConn) {
  return {
    async query(sql, params = []) {
      const result = await clientConn.query(sql, params);
      return { rows: result.rows || [], rowCount: result.rowCount || 0 };
    },
  };
}

async function query(sql, params = []) {
  return createExecutor(getPool()).query(sql, params);
}

async function withTransaction(workFn) {
  const client = await getPool().connect();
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

async function checkHealth() {
  const { rows } = await query('SELECT version() AS version');
  return {
    dbClient: 'postgres',
    engine: 'PostgreSQL 15+',
    connected: true,
    version: rows[0]?.version || null,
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
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}

module.exports = {
  dbClient: 'postgres',
  query,
  withTransaction,
  checkHealth,
  parseJsonSafe,
  closePools,
  getPool,
};
