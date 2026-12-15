# backend/database — Migrasi & Seed PostgreSQL

Sumber kebenaran skema: `docs/DATABASE.md`. Backend hanya memakai **PostgreSQL 15+**.

## Prasyarat

- `DATABASE_URL` di `backend/.env` (contoh: `postgresql://user:password@127.0.0.1:5432/azrya_batik`).
- `PG_SSL=true` bila koneksi lintas jaringan (mis. Supabase).
- Akun migration sebaiknya user DDL terpisah; runtime memakai user DML-only.

## Perintah

```bash
npm run db:migrate          # terapkan semua migrasi pending
npm run db:migrate:status   # lihat applied/pending
npm run db:migrate:down     # rollback 1 migrasi terakhir
npx node database/migrate.js down --all   # rollback semua (hati-hati)
npm run db:seed             # seed idempoten (akun dari SEED_* env + master contoh)
npm run db:reset            # rollback semua + seed (KHUSUS DEV)
```

## Aturan menambah migrasi

1. Buat file baru `migrations/NNN_nama.sql` (nomor urut, jangan mengubah file lama).
2. Wajib berisi dua bagian:
   ```sql
   -- +migrate Up
   ...
   -- +migrate Down
   ...
   ```
3. `Down` harus benar-benar mengembalikan kondisi sebelumnya (drop/alter kebalikan).
4. Setiap migrasi dijalankan dalam transaksi; jika gagal, otomatis rollback.
5. Jangan menulis password/secret di SQL atau seed; gunakan env.

## Struktur

- `config.js` — Pool `pg` + `withTransaction`.
- `migrate.js` — runner up/down/status/reset dengan advisory lock.
- `migrations/001..006` — tipe & fungsi, tabel inti, tabel operasional/AI, audit & idempotensi, indeks/trigger, view.
- `seeds/seed.js` — akun awal (bcrypt dari env) + master contoh, `ON CONFLICT DO NOTHING`.

## Catatan transisi

Repositori backend masih memakai placeholder `?`; `src/config/db.js` menerjemahkannya ke `$n` sementara. Migrasi dan seed **wajib** memakai `$1, $2, ...` secara langsung.
