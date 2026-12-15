#!/usr/bin/env node
/**
 * Seed idempoten: aman dijalankan berulang.
 * Akun awal hanya dibuat bila SEED_*_EMAIL dan SEED_*_PASSWORD tersedia di .env.
 * Tidak ada password default/hardcoded.
 */
const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../config');

function userSeeds() {
  return [
    {
      role: 'owner',
      nama: 'Anik Suprapti',
      email: process.env.SEED_OWNER_EMAIL,
      password: process.env.SEED_OWNER_PASSWORD,
    },
    {
      role: 'cashier',
      nama: 'Kasir Galeri Azrya',
      email: process.env.SEED_CASHIER_EMAIL,
      password: process.env.SEED_CASHIER_PASSWORD,
    },
  ];
}

async function upsertUser(client, { role, nama, email, password }) {
  if (!email || !password) {
    console.log(`[seed] lewati akun ${role}: SEED_*_EMAIL/PASSWORD tidak diisi.`);
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  const existing = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
  if (existing.rows.length > 0) {
    await client.query(
      `UPDATE users
          SET nama = $1, password_hash = $2, role = $3, is_active = TRUE, must_change_password = TRUE
        WHERE id = $4`,
      [nama, hash, role, existing.rows[0].id],
    );
    console.log(`[seed] perbarui akun ${role} (${email}).`);
    return;
  }
  await client.query(
    `INSERT INTO users (nama, email, password_hash, role, is_active, must_change_password)
     VALUES ($1, $2, $3, $4, TRUE, TRUE)`,
    [nama, email, hash, role],
  );
  console.log(`[seed] buat akun ${role} (${email}).`);
}

const PRODUCTS = [
  ['PRD-KBT-001', 'Kain Batik Tulis Sekar Jagad', 'Kain Batik Tulis', 350000, 'pcs', 10],
  ['PRD-ASN-001', 'Seragam Instansi / ASN Motif Parang', 'Seragam Instansi / ASN', 425000, 'pcs', 8],
  ['PRD-SLD-001', 'Selendang Batik Sutra', 'Selendang', 275000, 'pcs', 6],
  ['PRD-TSE-001', 'Tas Etnik Batik Kulit', 'Tas Etnik', 315000, 'pcs', 4],
];

const MATERIALS = [
  ['BHN-MORI-001', 'Kain Mori Primissima', 'kain_mori', 'meter', 62, 25, 42000],
  ['BHN-LILIN-001', 'Lilin Malam Klowong', 'lilin_malam', 'kg', 38.5, 12, 66000],
  ['BHN-WARNA-001', 'Pewarna Indigosol', 'pewarna', 'kg', 12, 5, 185000],
];

async function main() {
  await withTransaction(async (client) => {
    for (const seed of userSeeds()) {
      await upsertUser(client, seed);
    }

    for (const [kode, nama, kategori, harga, satuan, stok] of PRODUCTS) {
      await client.query(
        `INSERT INTO products (kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, data_origin)
         VALUES ($1, $2, $3, $4, $5, $6, 'ASLI')
         ON CONFLICT (kode_produk) DO NOTHING`,
        [kode, nama, kategori, harga, satuan, stok],
      );
    }
    for (const [kode, nama, kategori, satuan, stok, stokMin, wma] of MATERIALS) {
      await client.query(
        `INSERT INTO materials (kode_bahan, nama, kategori_bahan, satuan, stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang, data_origin)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'ASLI')
         ON CONFLICT (kode_bahan) DO NOTHING`,
        [kode, nama, kategori, satuan, stok, stokMin, wma],
      );
    }
    console.log('[seed] master produk & bahan selesai (idempoten).');
  });
}

main()
  .catch((err) => {
    console.error(`[seed] gagal: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
