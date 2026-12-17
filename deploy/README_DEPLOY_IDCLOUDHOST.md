# Deploy Azrya Batik ERP di IDCloudHost VPS (Oracle: PM2 + uvicorn)

Runbook mengikuti `docs/ARCHITECTURE.md` §9.8, `docs/USE_CASE_FINAL.md` §8.5, dan `docs/DATABASE.md` §7.
**Keputusan:** `ARC-02` = **PM2 + systemd/uvicorn** (port internal hanya `127.0.0.1`); `SEC-Q3` = **frontend statis di Nginx VPS yang sama**.

> **Zero secret di repo:** nilai rahasia di `.env`/`.pgpass` (`chmod 600`) atau secret manager. Placeholder `[REDACTED]` wajib diganti saat deploy.

## 1. Prasyarat VPS
- Ubuntu LTS, user non-root `azrya` (sudo), SSH key-only.
- Paket: `nginx`, `postgresql` (15+), `redis-server`, `nodejs` (20), `python3.11`+`venv`, `certbot`, `ufw`.
- Domain `azrya.example.com` A-record ke IP VPS.

## 2. Layout direktori
```text
/opt/azrya/
  backend/           # + .env (chmod 600)
  frontend/          # hasil build; dist -> /var/www/azrya/frontend
  ai-service/        # + .venv + .env (chmod 600, tanpa kredensial DB)
  deploy/            # salinan folder deploy/ repo
/var/log/azrya/      # log PM2
/var/backups/azrya/  # backup pg_dump (chmod 700)
```

## 3. Database (least privilege + backup)
```bash
sudo -u postgres psql -d azrya_batik -f /opt/azrya/deploy/scripts/setup-db-roles.sql
# Ganti [REDACTED] dengan password kuat. /root/.pgpass (chmod 600):
#   127.0.0.1:5432:azrya_batik:azrya_migrator:[REDACTED]
#   127.0.0.1:5432:azrya_batik:azrya_app:[REDACTED]
```
Runtime `azrya_app`, migrasi `azrya_migrator`. Migrasi+seed: `cd /opt/azrya/backend && npm run db:migrate && npm run db:seed`.

## 4. Backend (PM2)
```bash
cd /opt/azrya/backend && npm ci --omit=dev
mkdir -p /var/log/azrya
sudo -u azrya pm2 start /opt/azrya/deploy/pm2/ecosystem.config.cjs
sudo -u azrya pm2 save
sudo -u azrya pm2 startup systemd   # ikuti instruksi tercetak
```
`backend/.env` (chmod 600): `DATABASE_URL`, `PG_SSL`, `PG_POOL_MAX`, `JWT_SECRET`, `REDIS_URL`, `S3_*`, `COMPUTE_SERVICE_URL=http://127.0.0.1:8000`, `INTERNAL_API_TOKEN`, `COMPUTE_ENABLED`, `CORS_ORIGIN=https://azrya.example.com`.

## 5. AI Service (systemd/uvicorn)
```bash
cd /opt/azrya/ai-service && python3.11 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
sudo cp /opt/azrya/deploy/systemd/azrya-ai.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now azrya-ai
systemctl status azrya-ai --no-pager
```
`ai-service/.env` (chmod 600): `INTERNAL_API_TOKEN` (sama dengan backend), `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `AI_TIMEOUT_SECONDS`, `OCR_CONFIDENCE_THRESHOLD`, `ALLOWED_ORIGINS`. **Tanpa** `DATABASE_URL`.

## 6. Redis hardening
```bash
sudo cp /opt/azrya/deploy/redis/redis-hardening.conf /etc/redis/azrya.conf
# Ganti [REDACTED] -> password kuat. Security: instance/DB terpisah + maxmemory-policy noeviction.
sudo systemctl restart redis-server
```
## 7. Frontend statis + Nginx TLS
```bash
cd /opt/azrya/frontend && npm ci && npm run build
sudo mkdir -p /var/www/azrya && sudo cp -r dist /var/www/azrya/frontend
sudo cp /opt/azrya/deploy/nginx/azrya.conf /etc/nginx/sites-available/azrya.conf
sudo ln -sf /etc/nginx/sites-available/azrya.conf /etc/nginx/sites-enabled/azrya.conf
sudo sed -i 's/azrya.example.com/<DOMAIN-ANDA>/g' /etc/nginx/sites-available/azrya.conf
sudo certbot --nginx -d <DOMAIN-ANDA>
sudo nginx -t && sudo systemctl reload nginx
```

## 8. Firewall (UFW)
```bash
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
# 5432/6379/4000/8000 TIDAK dibuka. Verifikasi: ss -ltnp | grep -E ':(5432|6379|4000|8000)'
```
PostgreSQL `listen_addresses='localhost'`; Redis `bind 127.0.0.1`; FastAPI hanya `127.0.0.1:8000`; Node hanya `127.0.0.1:4000`.
**M-10:** `data-science/streamlit_app.py` & `generate_synthetic_data.py` tidak dijalankan di runtime produksi. Bila Streamlit opsional: bind `127.0.0.1:8501` + user DB read-only.

## 9. Backup harian + uji restore
```bash
sudo cp /opt/azrya/deploy/systemd/azrya-backup.service /etc/systemd/system/
sudo cp /opt/azrya/deploy/systemd/azrya-backup.timer   /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now azrya-backup.timer
sudo systemctl start azrya-backup.service
```
- `backup-pg.sh`: `pg_dump --format=custom` + `PGPASSFILE=/root/.pgpass` (chmod 600); tanpa password di CLI (`ENV-04`).
- Retensi 7-30 hari; off-site opsional (`BACKUP_OFFSITE_TARGET`/`mc mirror`); enkripsi opsional (`BACKUP_GPG_RECIPIENT`).
- **Uji restore bulanan ke DB sementara:**
```bash
sudo -u postgres createdb azrya_restore_test
RESTORE_URL=postgresql://azrya_migrator@127.0.0.1:5432/azrya_restore_test \
  /opt/azrya/deploy/scripts/restore-verify.sh /var/backups/azrya/<file>.dump
sudo -u postgres dropdb azrya_restore_test
```

## 10. Smoke test Go-Live (§8.5)
```bash
BASE_URL=https://<DOMAIN-ANDA> /opt/azrya/deploy/scripts/smoke-test.sh
```
Mencakup: `/.env`/`/.git` 403/404, `/api/v1/health` 200 minimal tanpa bocor engine, port `5432/6379/4000/8000` tidak terbuka, backup terakhir ada. Uji unggah (1 MB/4 MB/file palsu) aktif bila `SMOKE_TOKEN` & `SMOKE_CSRF` diisi.

## 11. Rollback
- `pm2 reload azrya-backend` ke rilis sebelumnya atau feature flag `COMPUTE_ENABLED=false`.
- AI: `systemctl restart azrya-ai`; AI mati tidak menghentikan POS/HPP/input manual.
- DB: restore dump terverifikasi (`pg_restore --clean --if-exists`) ke DB baru lalu arahkan `DATABASE_URL`.

## 12. Checklist bukti
- [ ] `nginx -t` lulus; TLS Certbot aktif; HSTS & header keamanan ada.
- [ ] `/.env` & `/.git` 403/404; `/api/v1/` `Cache-Control: no-store, private`.
- [ ] `ss -ltnp`: hanya 80/443 (+SSH) publik; 5432/6379/4000/8000 di `127.0.0.1`.
- [ ] `azrya-ai` aktif; `ai-service/.env` tanpa kredensial DB.
- [ ] `azrya-backup.timer` aktif; dump harian ada; restore bulanan lulus.
- [ ] `smoke-test.sh` lulus penuh.

## 13. Drill Rotasi Secret 90 Hari (ENV-02)
Lakukan setiap 90 hari atau segera setelah dugaan kebocoran. Semua langkah tanpa menulis secret ke log/CLI.

1. **`JWT_SECRET`:** generate baru (mis. `openssl rand -hex 48`), perbarui `backend/.env`, `pm2 reload azrya-backend`. Semua sesi lama otomatis invalid (signature mismatch).
2. **`INTERNAL_API_TOKEN`:** generate baru, isi **nilai sama** di `backend/.env` dan `ai-service/.env`, lalu `systemctl restart azrya-ai` dan `pm2 reload azrya-backend`.
3. **Kredensial S3/DB:** buat kredensial baru di panel iDCloudHost/PostgreSQL, perbarui `.env`, uji `smoke-test.sh`, baru cabut kredensial lama.
4. **Insiden kebocoran token:** lakukan increment massal `token_version` agar seluruh token lama ditolak:
   ```sql
   UPDATE users SET token_version = token_version + 1;
   ```
   lalu restart backend; minta semua pengguna login ulang.
5. **Bukti:** catat tanggal drill, layanan yang direstart, dan hasil `smoke-test.sh` di log operasional (tanpa nilai secret).


