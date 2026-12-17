const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const DEFAULT_OWNER_ID = '11111111-1111-4111-8111-111111111101';
const DEFAULT_CASHIER_ID = '11111111-1111-4111-8111-111111111102';

function validateStrongPassword(password, label) {
  const pw = String(password || '');
  if (pw.length < 10) {
    return `${label}: kata sandi wajib minimal 10 karakter.`;
  }
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw)) {
    return `${label}: kata sandi wajib mengandung huruf besar, huruf kecil, serta angka atau simbol.`;
  }
  return null;
}

function escapeSqlLiteral(val) {
  return String(val).replace(/'/g, "''");
}

async function main() {
  const printSqlOnly = process.argv.includes('--print-sql');

  const ownerEmail = String(process.env.SEED_OWNER_EMAIL || 'anik.suprapti@azryabatik.id')
    .trim()
    .toLowerCase();
  const ownerName = String(process.env.SEED_OWNER_NAME || 'Anik Suprapti').trim();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD || '';

  const cashierEmail = String(process.env.SEED_CASHIER_EMAIL || 'kasir@azryabatik.id')
    .trim()
    .toLowerCase();
  const cashierName = String(process.env.SEED_CASHIER_NAME || 'Kasir Galeri Azrya').trim();
  const cashierPassword = process.env.SEED_CASHIER_PASSWORD || '';

  const errors = [
    validateStrongPassword(ownerPassword, 'SEED_OWNER_PASSWORD'),
    validateStrongPassword(cashierPassword, 'SEED_CASHIER_PASSWORD'),
  ].filter(Boolean);

  if (ownerEmail === cashierEmail) {
    errors.push('SEED_OWNER_EMAIL dan SEED_CASHIER_EMAIL harus berbeda.');
  }

  if (errors.length > 0) {
    console.error('[seed-users] Gagal memvalidasi kredensial awal:');
    for (const msg of errors) {
      console.error(`  - ${msg}`);
    }
    console.error(
      '\nAtur SEED_OWNER_PASSWORD dan SEED_CASHIER_PASSWORD pada backend/.env (atau environment shell), lalu jalankan ulang perintah ini.',
    );
    process.exit(1);
  }

  const [ownerHash, cashierHash] = await Promise.all([
    bcrypt.hash(ownerPassword, 12),
    bcrypt.hash(cashierPassword, 12),
  ]);

  const accounts = [
    {
      id: DEFAULT_OWNER_ID,
      nama: ownerName,
      email: ownerEmail,
      password_hash: ownerHash,
      role: 'owner',
    },
    {
      id: DEFAULT_CASHIER_ID,
      nama: cashierName,
      email: cashierEmail,
      password_hash: cashierHash,
      role: 'cashier',
    },
  ];

  if (printSqlOnly) {
    console.log('-- SQL MySQL / MariaDB (XAMPP)');
    console.log('USE azrya_batik_db;');
    for (const acc of accounts) {
      console.log(
        `INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES ('${acc.id}', '${escapeSqlLiteral(acc.nama)}', '${escapeSqlLiteral(acc.email)}', '${acc.password_hash}', '${acc.role}', 1) ON DUPLICATE KEY UPDATE nama = VALUES(nama), email = VALUES(email), password_hash = VALUES(password_hash), role = VALUES(role), is_active = 1;`,
      );
    }
    console.log('\n-- SQL PostgreSQL (Supabase)');
    for (const acc of accounts) {
      console.log(
        `INSERT INTO public.users (id, nama, email, password_hash, role, is_active) VALUES ('${acc.id}', '${escapeSqlLiteral(acc.nama)}', '${escapeSqlLiteral(acc.email)}', '${acc.password_hash}', '${acc.role}', TRUE) ON CONFLICT (id) DO UPDATE SET nama = EXCLUDED.nama, email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, is_active = TRUE;`,
      );
    }
    return;
  }

  const { dbClient, query, closePools } = require('../src/config/db');
  try {
    for (const acc of accounts) {
      const existingByEmail = await query(
        dbClient === 'postgres'
          ? 'SELECT id FROM users WHERE email = $1 LIMIT 1'
          : 'SELECT id FROM users WHERE email = ? LIMIT 1',
        [acc.email],
      );
      const targetId = existingByEmail.rows[0]?.id || acc.id;

      if (dbClient === 'postgres') {
        await query(
          `INSERT INTO public.users (id, nama, email, password_hash, role, is_active)
           VALUES ($1, $2, $3, $4, $5, TRUE)
           ON CONFLICT (id) DO UPDATE
             SET nama = EXCLUDED.nama,
                 email = EXCLUDED.email,
                 password_hash = EXCLUDED.password_hash,
                 role = EXCLUDED.role,
                 is_active = TRUE`,
          [targetId, acc.nama, acc.email, acc.password_hash, acc.role],
        );
      } else {
        await query(
          `INSERT INTO users (id, nama, email, password_hash, role, is_active)
           VALUES (?, ?, ?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE
             nama = VALUES(nama),
             email = VALUES(email),
             password_hash = VALUES(password_hash),
             role = VALUES(role),
             is_active = 1`,
          [targetId, acc.nama, acc.email, acc.password_hash, acc.role],
        );
      }
      console.log(`[seed-users] Akun ${acc.role} (${acc.email}) siap digunakan pada ${dbClient}.`);
    }
  } finally {
    await closePools();
  }
}

main().catch((err) => {
  console.error('[seed-users] Gagal memproses akun awal:', err.message);
  process.exit(1);
});
