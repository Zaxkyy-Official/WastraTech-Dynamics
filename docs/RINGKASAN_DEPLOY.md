# Ringkasan Deploy Produksi — Azrya Batik ERP

**Tanggal Deploy:** 17 Desember 2026  
**Penyedia VPS:** IDCloudHost Compute  
**Branch Terpasang:** `main` (`/opt/azrya`)  
**URL Aktif:** `https://103.52.115.48.sslip.io` *(subdomain wildcard berbasis IP publik + TLS Let's Encrypt; siap dipindah ke domain kustom kapan saja)*

> **Keamanan:** Dokumen ini tidak menyimpan kredensial, password, atau API key asli. Seluruh nilai rahasia berada di `/opt/azrya/backend/.env`, `/opt/azrya/ai-service/.env`, `/etc/redis/azrya.conf`, dan `/root/.pgpass` dengan izin `chmod 600`.

---

## 1. Spesifikasi & Konfigurasi Server

| Komponen | Nilai |
|---|---|
| Hostname | `azrya-batik-erp` |
| OS / Kernel | Ubuntu 24.04.5 LTS / Linux `6.8.0-151-generic` |
| Timezone | `Asia/Jakarta` (WIB) |
| RAM + Swap | 1.9 GB RAM + 2 GB Swap (`/swapfile`, aktif di `/etc/fstab`) |
| Disk | 19 GB |
| User Aplikasi | `azrya` (non-root) |
| Firewall (UFW) | Default deny incoming; hanya `OpenSSH`, `80/tcp`, `443/tcp` yang dibuka |

---

## 2. Layanan Aktif & Peta Port

| Layanan | Manager | Bind / Port | Akses |
|---|---|---|---|
| Reverse Proxy & Static Frontend | `nginx` | `0.0.0.0:80` → `0.0.0.0:443` (HTTPS) | Publik |
| Backend Core API (Node.js 20 LTS) | PM2 (`azrya-backend`) | `127.0.0.1:4000` | Internal only |
| AI & Compute Service (FastAPI / Python 3.12) | `systemd` (`azrya-ai.service`) | `127.0.0.1:8000` | Internal only |
| PostgreSQL 16 (`azrya_batik`) | `systemd` (`postgresql`) | `127.0.0.1:5432` | Internal only |
| Redis (Cache + Rate Limit) | `systemd` (`redis-server`) | `127.0.0.1:6379` | Internal only |
| Backup Harian PostgreSQL | `systemd` (`azrya-backup.timer`) | — | Cron/Timer (`root`) |

---

## 3. Ringkasan Langkah Deploy yang Telah Dilaksanakan

1. **Persiapan OS & Memori:** `apt update && apt upgrade`, set timezone `Asia/Jakarta`, dan tambah swap 2 GB (`/swapfile`) agar build Vite & instalasi paket Python aman di RAM 1.9 GB.
2. **User & Firewall:** Membuat user non-root `azrya` dan mengaktifkan UFW (hanya port SSH, 80, dan 443).
3. **Instalasi Runtime & Paket:** Memasang `nginx`, `postgresql`, `redis-server`, `python3-venv`, `tesseract-ocr`, `tesseract-ocr-ind`, `certbot`, `Node.js 20 LTS` (NodeSource), dan `pm2`.
4. **Struktur Direktori & Clone:** Menyiapkan `/opt/azrya`, `/var/log/azrya`, `/var/www/azrya` (milik `azrya:azrya`), serta `/var/backups/azrya` (`chmod 700` milik `root`), lalu clone branch `main` ke `/opt/azrya`.
5. **Database Least Privilege:** Membuat database `azrya_batik`, menerapkan `deploy/scripts/setup-db-roles.sql` (`azrya_migrator` untuk DDL/migrasi, `azrya_app` DML-only untuk runtime), serta menyimpan kredensial backup di `/root/.pgpass` (`chmod 600`).
6. **Redis Hardening:** Memasang `/etc/redis/azrya.conf` dengan autentikasi `requirepass`, bind khusus `127.0.0.1`, dan penonaktifan perintah berbahaya (`FLUSHALL`, `FLUSHDB`, `CONFIG`, `KEYS`, `SHUTDOWN`).
7. **Konfigurasi Environment (`.env`):**
   - `/opt/azrya/backend/.env` (`chmod 600`): `NODE_ENV=production`, `DATABASE_URL` (`azrya_app`), `JWT_SECRET`, `INTERNAL_API_TOKEN`, `REDIS_URL`, `CORS_ORIGIN=https://103.52.115.48.sslip.io`, `STORAGE_DRIVER=local`.
   - `/opt/azrya/ai-service/.env` (`chmod 600`, tanpa kredensial DB): `INTERNAL_API_TOKEN` sinkron dengan backend, `LLM_BASE_URL=https://api.dattioai.com/v1`, `LLM_MODEL=deepseek-v4-flash-vision-exp`, `LLM_API_KEY=[REDACTED]`.
8. **Migrasi, Seed, & Start Layanan:**
   - Backend: `npm ci --omit=dev`, `npm run db:migrate`, `npm run db:seed` (akun awal `owner@azryabatik.id` & `kasir@azryabatik.id` dengan `must_change_password=true`), dijalankan via PM2 + `pm2 startup systemd`.
   - AI Service: Python `.venv`, `pip install -r requirements.txt`, uji koneksi LLM (`smoke_llm_check.py` → `status=OK`), dijalankan via `azrya-ai.service`.
9. **Frontend Statis, SSL, & Nginx:**
   - Build frontend (`VITE_API_BASE_URL=/api/v1 npm run build`) dan salin `dist/` ke `/var/www/azrya/frontend`.
   - Terbitkan sertifikat TLS Let's Encrypt via Certbot (`expires 2027-03-17`, auto-renew aktif).
   - Pasang `/etc/nginx/sites-available/azrya.conf` dengan redirect HTTP→HTTPS, security headers (HSTS, CSP `frame-ancestors 'none'`, `X-Frame-Options`, `X-Content-Type-Options`), rate limiting, blokir dotfile/internal, dan proxy `/api/v1/` serta `/uploads/`.
10. **Backup & Smoke Test:** Mengaktifkan `azrya-backup.timer` (retensi 14 hari) dan menjalankan `smoke-test.sh`.

---

## 4. Hasil Verifikasi Go-Live

- `sudo BASE_URL=https://103.52.115.48.sslip.io /opt/azrya/deploy/scripts/smoke-test.sh`:
  - `/.env`, `/.git/config`, `/.htpasswd` → **`403`** (terblokir)
  - `/api/v1/health` → **`200`** minimal (`{"status":"ok"}`, tanpa bocor metadata engine)
  - Port internal (`5432/6379/4000/8000`) → **tidak terekspos publik** (semua `127.0.0.1`)
  - Backup terbaru → **`/var/backups/azrya/azrya_2026-12-17_1600.dump`** (`69K`, `chmod 600`)
  - Hasil akhir: **`[smoke] SEMUA CHECK LULUS`**
- `GET https://103.52.115.48.sslip.io/api/v1/health/ai` → **`reachable: true`**, **`gemini_configured: true`**.

---

## 5. Catatan Kendala & Solusi Selama Deploy

1. **IPv6 dinonaktifkan di kernel VPS:** Nginx dan Redis sempat gagal bind ke `[::]:80` / `::1`.  
   *Solusi:* Menghapus direktif `listen [::]` di Nginx dan `::1` di `/etc/redis/azrya.conf` serta `/etc/redis/redis.conf`.
2. **Backend bind ke `0.0.0.0:4000`:** `smoke-test.sh` mendeteksi port 4000 listen di semua interface.  
   *Solusi:* Mengubah `app.listen(env.port, '127.0.0.1', ...)` pada `/opt/azrya/backend/src/server.js` lalu restart PM2.
3. **Foto produk lokal (`STORAGE_DRIVER=local`):** Nginx perlu meneruskan `/uploads/` ke backend.  
   *Solusi:* Menambahkan blok `location /uploads/` ke `/etc/nginx/sites-available/azrya.conf`.
4. **Parsing `#` oleh `dotenv`:** Tanda `#` tanpa kutip di `.env` dianggap komentar inline sehingga memotong karakter akhir `SEED_*_PASSWORD`.  
   *Solusi:* Tidak memakai `#` tanpa kutip pada nilai `.env` (atau membungkus nilai dengan tanda kutip `"..."`).
5. **Izin direktori backup saat smoke test:** `/var/backups/azrya` berizin `chmod 700` milik `root`.  
   *Solusi:* Menjalankan `smoke-test.sh` dengan `sudo`.

---

## 6. Panduan Operasional Singkat

- **Cek status & log layanan:**
  ```bash
  sudo -u azrya pm2 status
  sudo -u azrya pm2 logs azrya-backend --lines 30
  sudo systemctl status azrya-ai --no-pager
  sudo journalctl -u azrya-ai -n 30 --no-pager
  ```
- **Update aplikasi setelah ada commit baru di `main`:**
  ```bash
  cd /opt/azrya && sudo -u azrya git pull origin main
  cd /opt/azrya/backend && sudo -u azrya npm ci --omit=dev && sudo -u azrya pm2 reload azrya-backend
  cd /opt/azrya/frontend && sudo -u azrya npm ci && sudo -u azrya VITE_API_BASE_URL=/api/v1 npm run build
  sudo rm -rf /var/www/azrya/frontend && sudo cp -r /opt/azrya/frontend/dist /var/www/azrya/frontend
  ```
- **Pindah ke domain kustom nanti:**
  1. Arahkan DNS A-record domain ke `103.52.115.48`.
  2. Terbitkan sertifikat Certbot untuk domain baru.
  3. Perbarui `CORS_ORIGIN` di `/opt/azrya/backend/.env` dan `server_name`/path SSL di `/etc/nginx/sites-available/azrya.conf`.
  4. Reload Nginx (`sudo nginx -t && sudo systemctl reload nginx`) dan PM2 (`sudo -u azrya pm2 reload azrya-backend --update-env`).
