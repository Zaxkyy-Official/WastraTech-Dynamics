# Panduan Setup Database Lokal XAMPP (MySQL / MariaDB)

Panduan ini menyiapkan database `azrya_batik_db` pada XAMPP lokal sebelum bermigrasi ke Supabase PostgreSQL.

## Prasyarat
- XAMPP Control Panel terpasang di Windows/macOS/Linux.
- Layanan **Apache** dan **MySQL (MariaDB)** dalam status *Running* di XAMPP Control Panel.

## Catatan Penting Konfigurasi Port (3306 vs 3307)
Di beberapa instalasi XAMPP Windows, berkas `C:\xampp\mysql\bin\my.ini` menulis `port=3307` pada bagian `[client]` sementara server MariaDB sebenarnya berjalan di port `3306` (atau sebaliknya).
- Cek port aktif server MariaDB dengan perintah PowerShell:
  ```powershell
  netstat -ano | findstr ":3306 :3307"
  ```
- Jika `mysql.exe` gagal terhubung karena beda port dengan `my.ini`, selalu sertakan flag eksplisit `-h 127.0.0.1 -P 3306`.
- Jika port `3306` bentrok dengan Laragon atau layanan MySQL lain yang sudah berjalan, hentikan layanan MySQL lain terlebih dahulu atau ubah port pada `my.ini` dan sesuaikan `MYSQL_PORT` di `backend/.env`.

## Langkah 1: Impor Skema dan Seed Data

### Opsi A: Menggunakan Command Line (`mysql.exe`)
Buka PowerShell dari root repositori dan jalankan:

```powershell
& "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root < database/xampp/01_xampp_schema.sql
& "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root < database/xampp/02_xampp_seed_azrya_batik.sql
& "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root < database/xampp/03_alter_flexible_categories.sql
& "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root < database/xampp/04_alter_transactions_pos.sql
```

> Catatan Sinkronisasi In-Place: Jika database `azrya_batik_db` sudah berisi transaksi atau nota Anda (termasuk akun **Anik Suprapti**), cukup jalankan `database/xampp/03_alter_flexible_categories.sql` dan `database/xampp/04_alter_transactions_pos.sql` untuk memperbarui skema (termasuk segmen/metode bayar kustom POS, nominal DP, sisa tagihan, dan tanggal pembayaran) tanpa menimpa data yang sudah ada.

### Langkah 1B: Atur Kata Sandi Awal Akun Owner & Kasir
File `02_xampp_seed_azrya_batik.sql` menyisipkan akun awal dalam kondisi terkunci (hash acak yang tidak dapat dimasuki dengan kata sandi statis). Isi `SEED_OWNER_PASSWORD` dan `SEED_CASHIER_PASSWORD` di `backend/.env`, lalu jalankan:
```powershell
npm --prefix backend run seed:users
```

### Opsi B: Menggunakan phpMyAdmin
1. Buka `http://localhost/phpmyadmin` pada browser.
2. Klik tab **Import** (atau buat database `azrya_batik_db` dengan kolasi `utf8mb4_unicode_ci`).
3. Pilih berkas `database/xampp/01_xampp_schema.sql`, lalu klik **Go / Import**.
4. Pastikan database `azrya_batik_db` aktif di panel kiri, lalu impor `database/xampp/02_xampp_seed_azrya_batik.sql` (untuk setup awal) dan `database/xampp/03_alter_flexible_categories.sql`.

## Langkah 2: Verifikasi 13 Tabel dan Akun Awal

Jalankan kueri verifikasi berikut di phpMyAdmin atau terminal:

```powershell
& "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root -e "USE azrya_batik_db; SHOW FULL TABLES; SELECT nama, email, role FROM users;"
```

Pastikan terdapat 13 tabel (`users`, `products`, `materials`, `expenses`, `material_prices`, `hpp_recipes`, `hpp_recipe_items`, `transactions`, `transaction_items`, `ocr_logs`, `ai_insights`, `forecasts`, `chat_logs`), 2 view bantu (`v_financial_summary_monthly`, `v_material_stock_alerts`), serta akun **Anik Suprapti** (`anik.suprapti@azryabatik.id`, role `owner`) dan **Kasir Galeri Azrya** (`kasir@azryabatik.id`, role `cashier`).

## Langkah 3: Hubungkan Backend ke XAMPP
Pastikan `backend/.env` menggunakan konfigurasi lokal berikut:

```env
DB_CLIENT=mysql
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=
MYSQL_DATABASE=azrya_batik_db
```

Uji koneksi dengan menjalankan `npm start` di folder `backend/` lalu buka `http://localhost:4000/api/v1/health`.
