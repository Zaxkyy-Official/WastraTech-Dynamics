# Panduan Setup Database Supabase (PostgreSQL)

Panduan ini menyiapkan database produksi Azrya Batik di **Supabase** setelah pengujian lokal di XAMPP selesai.

## Langkah 1: Membuat Proyek Supabase
1. Masuk ke [Supabase Dashboard](https://supabase.com/dashboard) dan buat proyek baru (misalnya `azrya-batik-erp`, region Singapore `ap-southeast-1`).
2. Simpan **Database Password** yang dibuat saat inisialisasi.

## Langkah 2: Menjalankan Skema dan Seed Data
1. Buka menu **SQL Editor** di sidebar kiri Supabase.
2. Klik **New query**, tempel seluruh isi berkas `database/supabase/01_supabase_schema.sql`, lalu klik **Run**.
3. Buat kueri baru lagi, tempel seluruh isi berkas `database/supabase/02_supabase_seed_azrya_batik.sql`, lalu klik **Run** (aman dijalankan ulang berkat `ON CONFLICT DO NOTHING` termasuk akun utama **Anik Suprapti** dalam kondisi terkunci awal).
4. Jika proyek Supabase sudah pernah dibuat sebelumnya dan ingin mengaktifkan migrasi kategori fleksibel serta indeks terbaru tanpa menghapus data yang ada, jalankan isi `database/supabase/03_alter_flexible_categories.sql`.
5. Untuk memastikan seluruh tabel dan view terproteksi penuh oleh **Row Level Security (RLS)** (`FORCE ROW LEVEL SECURITY` serta mencabut akses kunci `anon` dan `authenticated`), jalankan isi `database/supabase/04_harden_supabase_rls.sql`.
6. Untuk mengaktifkan dukungan POS terbaru (segmen & metode bayar kustom, nominal DP, sisa tagihan, tanggal pembayaran, dan tanggal jatuh tempo beserta backfill aman), jalankan isi `database/supabase/05_alter_transactions_pos.sql`.
7. Isi `SEED_OWNER_PASSWORD` dan `SEED_CASHIER_PASSWORD` pada `backend/.env` (dengan `DB_CLIENT=postgres` dan `DATABASE_URL` terhubung) lalu jalankan `npm --prefix backend run seed:users` (atau `node backend/scripts/seed-users.js --print-sql` untuk disalin ke SQL Editor).

## Langkah 3: Verifikasi Tabel dan Data Awal
Jalankan kueri berikut di **SQL Editor** Supabase:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;

SELECT nama, email, role FROM public.users;
SELECT data_origin, COUNT(*) AS jumlah_transaksi FROM public.transactions GROUP BY data_origin;
```

Pastikan ke-13 tabel muncul lengkap beserta akun **Anik Suprapti** (`anik.suprapti@azryabatik.id`, role `owner`) dan **Kasir Galeri Azrya** (`kasir@azryabatik.id`, role `cashier`).

## Langkah 4: Hubungkan Backend ke Supabase
1. Buka **Project Settings -> Database -> Connection string -> URI** (gunakan **Transaction/Session Pooler** port `6543` atau `5432` untuk lingkungan serverless/Render).
2. Atur environment variabel pada `backend/.env` (atau dashboard Render/Railway):

```env
DB_CLIENT=postgres
DATABASE_URL=postgresql://postgres.[PROJECT-REF]:[DB-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
PG_SSL=true
```

> Catatan Keamanan: Backend Express menggunakan koneksi server-side PostgreSQL (`DATABASE_URL`) dengan JWT + bcrypt tersendiri sehingga tabel `users` tetap terlindungi oleh RLS (`service_role` only) dan tidak pernah terekspos ke kunci `anon` publik di front-end.
