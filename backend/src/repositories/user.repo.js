const { query } = require('../config/db');

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    nama: row.nama,
    email: row.email,
    password_hash: row.password_hash,
    role: row.role,
    is_active: Boolean(row.is_active),
    token_version: row.token_version,
    must_change_password: Boolean(row.must_change_password),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function findByEmail(email) {
  const { rows } = await query(
    `SELECT id, nama, email, password_hash, role, is_active, token_version, must_change_password, created_at, updated_at
       FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
    [String(email || '').trim()],
  );
  return mapUser(rows[0]);
}

async function findById(id) {
  const { rows } = await query(
    `SELECT id, nama, email, role, is_active, token_version, must_change_password, created_at, updated_at
       FROM users WHERE id = $1 LIMIT 1`,
    [id],
  );
  return mapUser(rows[0]);
}

async function incrementTokenVersion(userId) {
  const { rows } = await query(
    `UPDATE users SET token_version = token_version + 1
      WHERE id = $1
      RETURNING token_version`,
    [userId],
  );
  return rows[0] ? Number(rows[0].token_version) : null;
}

async function findByIdWithHash(id) {
  const { rows } = await query(
    'SELECT id, nama, email, password_hash, role, is_active, token_version, must_change_password FROM users WHERE id = $1 LIMIT 1',
    [id],
  );
  return mapUser(rows[0]);
}

// ENV-03 & UC-F02: ganti sandi wajib pertama atau mandiri; token_version naik agar sesi lama dicabut.
async function updatePassword(userId, passwordHash, exec = null) {
  const runner = exec && typeof exec.query === 'function' ? exec : { query };
  const { rows } = await runner.query(
    `UPDATE users
        SET password_hash = $2, must_change_password = FALSE, token_version = token_version + 1
      WHERE id = $1
      RETURNING token_version`,
    [userId, passwordHash],
  );
  return rows[0] ? Number(rows[0].token_version) : null;
}

// UC-F01: DTO publik tanpa password_hash/token_version (API_CONTRACT §3.9 DTO User).
function mapPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    nama: row.nama,
    email: row.email,
    role: row.role,
    is_active: Boolean(row.is_active),
    must_change_password: Boolean(row.must_change_password),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// UC-F01 GET /users: list berpaginasi + filter q/role/is_active, tanpa password_hash.
async function listUsersPage({ q = '', role, is_active, page = 1, limit = 50 }) {
  const clauses = [];
  const params = [];
  if (q) {
    params.push(`%${q}%`);
    clauses.push(`(nama ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  if (role) {
    params.push(role);
    clauses.push(`role = $${params.length}`);
  }
  if (is_active === true || is_active === false || is_active === 'true' || is_active === 'false') {
    params.push(is_active === true || is_active === 'true');
    clauses.push(`is_active = $${params.length}`);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const offset = (page - 1) * limit;
  const [listResult, countResult] = await Promise.all([
    query(
      `SELECT id, nama, email, role, is_active, must_change_password, created_at, updated_at
         FROM users ${whereSql}
        ORDER BY created_at DESC, id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*)::int AS total FROM users ${whereSql}`, params),
  ]);
  return {
    items: listResult.rows.map(mapPublicUser),
    page,
    limit,
    total: Number(countResult.rows[0]?.total || 0),
  };
}

// UC-F01 POST /users: hash dibuat di service; kolom wajib + must_change_password.
async function createUser({ id, nama, email, role, passwordHash }) {
  const { rows } = await query(
    `INSERT INTO users (id, nama, email, password_hash, role, is_active, must_change_password)
     VALUES ($1, $2, $3, $4, $5, TRUE, TRUE)
     RETURNING id, nama, email, role, is_active, must_change_password, created_at, updated_at`,
    [id, nama, email, passwordHash, role],
  );
  return mapPublicUser(rows[0]);
}

// UC-F01 PUT /users/:id: token_version naik otomatis saat role berubah (sesi lama dicabut).
async function updateUser(id, { nama, role }) {
  const { rows } = await query(
    `UPDATE users
        SET nama = COALESCE($2, nama),
            role = COALESCE($3, role),
            token_version = token_version + CASE WHEN $3::role_enum IS NOT NULL AND role <> $3 THEN 1 ELSE 0 END
      WHERE id = $1
      RETURNING id, nama, email, role, is_active, must_change_password, token_version, created_at, updated_at`,
    [id, nama ?? null, role ?? null],
  );
  return rows[0] || null;
}

// UC-F01 PATCH /users/:id/status: toggle is_active; token_version naik saat dinonaktifkan.
async function updateUserStatus(id, isActive) {
  const { rows } = await query(
    `UPDATE users
        SET is_active = $2,
            token_version = token_version + CASE WHEN $2 = FALSE THEN 1 ELSE 0 END
      WHERE id = $1
      RETURNING id, nama, email, role, is_active, must_change_password, token_version, created_at, updated_at`,
    [id, isActive],
  );
  return rows[0] || null;
}

// UC-F01 POST /users/:id/reset-password: set flag wajib ganti + cabut sesi lama (token_version naik).
async function resetUserPassword(id, passwordHash) {
  const { rows } = await query(
    `UPDATE users
        SET password_hash = $2, must_change_password = TRUE, token_version = token_version + 1
      WHERE id = $1
      RETURNING id, nama, email, role, is_active, must_change_password, token_version, created_at, updated_at`,
    [id, passwordHash],
  );
  return rows[0] || null;
}

// Kunci baris target di dalam transaksi sebelum penghapusan agar bebas race condition.
async function findByIdForUpdate(id, exec = null) {
  const runner = exec && typeof exec.query === 'function' ? exec : { query };
  const { rows } = await runner.query(
    `SELECT id, nama, email, role, is_active, must_change_password, created_at, updated_at
       FROM users
      WHERE id = $1
      FOR UPDATE`,
    [id],
  );
  return mapPublicUser(rows[0]);
}

// Kunci & hitung jumlah owner aktif di dalam transaksi untuk mencegah sistem tanpa pemilik aktif.
async function countActiveOwnersForUpdate(exec = null) {
  const runner = exec && typeof exec.query === 'function' ? exec : { query };
  const { rows } = await runner.query(
    `SELECT id
       FROM users
      WHERE role = 'owner' AND is_active = TRUE
      FOR UPDATE`,
  );
  return rows.length;
}

// Hapus akun permanen; seluruh FK historis (transactions/expenses/audit_logs/returns/payments) ON DELETE SET NULL.
async function deleteUser(id, exec = null) {
  const runner = exec && typeof exec.query === 'function' ? exec : { query };
  const { rows } = await runner.query(
    `DELETE FROM users
      WHERE id = $1
      RETURNING id, nama, email, role, is_active`,
    [id],
  );
  return rows[0] || null;
}

module.exports = {
  findByEmail,
  findById,
  findByIdWithHash,
  incrementTokenVersion,
  updatePassword,
  listUsersPage,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
  findByIdForUpdate,
  countActiveOwnersForUpdate,
  deleteUser,
};

