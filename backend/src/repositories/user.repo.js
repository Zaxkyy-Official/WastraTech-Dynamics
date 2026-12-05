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
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function findByEmail(email) {
  const { rows } = await query(
    'SELECT id, nama, email, password_hash, role, is_active, created_at, updated_at FROM users WHERE email = ? LIMIT 1',
    [email.toLowerCase().trim()],
  );
  return mapUser(rows[0]);
}

async function findById(id) {
  const { rows } = await query(
    'SELECT id, nama, email, role, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
    [id],
  );
  return mapUser(rows[0]);
}

module.exports = {
  findByEmail,
  findById,
};
