# Azrya Batik ERP: Manajemen Keuangan, Kalkulator HPP & Rekomendasi Stok

Proyek Capstone Asah 2026 oleh tim **A26-CS087 (WastraTech Dynamics)** dengan judul:
**"Digitalisasi Manajemen Keuangan dan Sistem Cerdas Analisis HPP serta Rekomendasi Stok pada UMKM Kerajinan Azrya Batik"** (Probolinggo).

---

## Arsitektur Monorepo (2 Service: Node.js Core + FastAPI Compute)

- `/frontend`: SPA **React 18 + TypeScript** (Vite) + Tailwind CSS + Axios + Recharts, 9 rute operasional (`/login`, `/pos`, `/pos/history`, `/expenses`, `/inventory`, `/hpp`, `/dashboard`, `/users`, `/guide`), dukungan Light/Dark mode, RBAC di sisi route (`ProtectedRoute`), dan build statis siap deploy.
- `/backend`: **Node.js Core Service / BFF** (`/api/v1/`) — Express 4 (CommonJS), validasi Joi, autentikasi JWT + `bcrypt` (cookie HttpOnly + proteksi CSRF), helmet, rate limit login & unggah, *idempotency key*, `audit_logs`, cache/security counter via Redis (fallback in-memory), storage `local`/`s3`, driver PostgreSQL tunggal (`pg`), Swagger Docs (`/api/v1/docs`, aktif bila `ENABLE_SWAGGER_DOCS=true`, owner-only), serta `clients/computeClient` sebagai satu-satunya pemanggil FastAPI.
- `/backend/database`: sumber kebenaran skema aktif — migrasi SQL berversi (`migrations/001..008`) + seed idempoten (`npm run db:migrate`, `npm run db:seed`).
- `/ai-service`: Python + FastAPI **stateless, internal-only** (`/internal/v1/{ocr,forecast,insights,chat,wrangle,health}`) yang dilindungi header `X-Internal-Token`; Swagger di `/docs`; pra-pemrosesan nota Pillow, Scikit-learn Ridge forecasting, LLM kompatibel OpenAI (`LLM_BASE_URL`/`LLM_MODEL`/`LLM_API_KEY`, nama `GEMINI_*` masih dibaca sebagai kompatibilitas mundur) dengan fallback deterministik `"Ringkasan otomatis tanpa AI"`, dan Asisten Keuangan RAG + deteksi intent.
- `/data-science`: Formula HPP dinamis (`hpp_engine.py`), golden test (`golden_test_hpp.py`), pipeline wrangling (`wrangling.py`), generator 500 baris data sintetis (`generate_synthetic_data.py`), kamus data (`data_dictionary.md`), dan aplikasi analitik Streamlit (`streamlit_app.py`) — offline tool, tidak masuk runtime produksi.
- `/database/xampp` & `/database/supabase`: **historis/dideprekasi** (referensi skema lama; runtime hanya memakai PostgreSQL via `backend/database/`).
- `/deploy`: runbook deploy VPS iDCloudHost (`README_DEPLOY_IDCLOUDHOST.md`) — PM2 backend, systemd/uvicorn AI, Nginx + TLS frontend statis, hardening Redis, backup/restore PostgreSQL, smoke test, rollback, dan drill rotasi secret 90 hari.
- `/docs`: `ARCHITECTURE.md`, `PRD.md`, `DATABASE.md`, `API_CONTRACT_CLEAN_CODE.md`, `SECURITY_DESIGN_AUDIT.md`, `USE_CASE_FINAL.md`, `TASK_BREAKDOWN.md`.
- `.github/workflows/ci.yml`: CI "Kontrak 4 Sisi" (Postgres 15 + Redis service) — OpenAPI drift check, contract test, backend test, AI test, HPP golden & parity, build frontend.

---

## Konfigurasi Akun Awal (2 Peran RBAC)

Aplikasi memakai dua peran akses (`owner` dan `cashier`) yang diverifikasi di server menggunakan `bcrypt` (`password_hash`), token `JWT` (`HS256`), dan `rate limiting` pada `/api/v1/auth/login`. Kata sandi polos tidak pernah disimpan di repositori maupun kode front-end; akun baru, reset sandi, dan nonaktifasi dikelola dari halaman `/users` (owner-only).

1. Salin `backend/.env.example` menjadi `backend/.env`, lalu isi `DATABASE_URL`, `JWT_SECRET` (minimal 32 karakter acak untuk produksi), `INTERNAL_API_TOKEN` (minimal 16 karakter, nilainya **sama** dengan `ai-service/.env`), serta kredensial akun awal:
   ```env
   SEED_OWNER_NAME=Anik Suprapti
   SEED_OWNER_EMAIL=anik.suprapti@azryabatik.id
   SEED_OWNER_PASSWORD=<kata_sandi_kuat_minimal_10_karakter>
   SEED_CASHIER_NAME=Kasir Galeri Azrya
   SEED_CASHIER_EMAIL=kasir@azryabatik.id
   SEED_CASHIER_PASSWORD=<kata_sandi_kuat_minimal_10_karakter>
   ```
2. Setelah migrasi database aktif (`npm --prefix backend run db:migrate`), buat/perbarui akun awal:
   ```powershell
   npm --prefix backend run db:seed
   ```
   Alternatif khusus akun (hash `bcrypt` cost 12, validasi sandi kuat): `npm --prefix backend run seed:users`. Untuk mencetak query SQL tanpa terhubung ke database: `node backend/scripts/seed-users.js --print-sql`.

---

## Menjalankan Semua Layanan Sekaligus (Direkomendasikan)

Setelah PostgreSQL 15 (`DATABASE_URL`) aktif dan migrasi+seed dijalankan, nyalakan seluruh layanan (Backend `:4000`, AI Service `:8000`, Streamlit `:8501`, dan Frontend `:5173`) dari folder root:

```powershell
npm run dev:all
```

Atau 3 layanan inti saja (frontend `:5173`, backend `:4000`, ai-service `:8000`):

```powershell
npm run dev:core
```

Catatan endpoint & pemetaan port utama:
- Rantai OCR Nota Belanja: `Frontend (:5173)` -> `Backend POST /api/v1/expenses/scan (:4000)` -> `computeClient` -> `FastAPI POST /internal/v1/ocr (:8000)` dengan `X-Internal-Token`. Tersedia `GET /api/v1/health/ai` untuk memeriksa status FastAPI serta fallback draf terstruktur otomatis apabila AI service nonaktif/sibuk.
- Unggah Gambar Produk: `POST /api/v1/products/upload-image` (owner, rate limit, `STORAGE_DRIVER=local|s3`) atau pilih prasetel motif batik di `/inventory`.
- Analitik Lanjutan Streamlit: `GET /api/v1/health/streamlit` (owner) memeriksa port `8501`; jika Streamlit belum dinyalakan, dashboard membuka modal **Analitik In-App** tanpa `ERR_CONNECTION_REFUSED`.
- Redis (`REDIS_URL`) opsional untuk cache & counter keamanan; backend memakai fallback in-memory bila Redis tidak tersedia (produksi tetap wajib Redis dengan `maxmemory-policy noeviction`).
- Swagger & kontrak: set `ENABLE_SWAGGER_DOCS=true` untuk `/api/v1/docs`; `npm run openapi:check` gagal bila tipe frontend drift dari spec backend.

---

## Setup Cepat Tim Setelah `git pull` (Lokal)

Panduan ringkas agar seluruh anggota tim (`Sandi Setianto`, `Gia Madem Monica`, `Haidar Azhar Bihaque Amrulloh`, `Danendra Hardjo Judanto`, dan `Raymond Leroy Tjen`) dapat langsung menjalankan seluruh layanan:

1. **Salin seluruh templat `.env.example` menjadi `.env`** (jangan pernah commit `.env` ke Git):
   ```powershell
   Copy-Item backend\\.env.example backend\\.env
   Copy-Item frontend\\.env.example frontend\\.env
   Copy-Item ai-service\\.env.example ai-service\\.env
   Copy-Item data-science\\.env.example data-science\\.env
   ```
   Wajib disesuaikan: `backend/.env` (`DATABASE_URL`, `JWT_SECRET`, `INTERNAL_API_TOKEN`, `SEED_*_PASSWORD`) dan `ai-service/.env` (`INTERNAL_API_TOKEN` sama, opsional `LLM_API_KEY`; kosongkan untuk mode fallback deterministik).
2. **Siapkan PostgreSQL 15+ & migrasi** (contoh lokal):
   ```powershell
   createdb -U postgres azrya_batik
   npm --prefix backend install
   npm --prefix backend run db:migrate
   npm --prefix backend run db:seed
   ```
3. **Pasang dependensi Frontend & Python (`ai-service` + `data-science`)**:
   ```powershell
   npm --prefix frontend install
   python -m venv ai-service\.venv
   .\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt -r data-science\requirements.txt
   ```
4. **Jalankan seluruh aplikasi secara lokal**:
   ```powershell
   npm run dev:all
   ```
   (Atau `npm run dev:core` untuk Frontend `:5173`, Backend `:4000`, dan FastAPI AI Service `:8000` tanpa Streamlit.)

| Peran | Nama Default | Hak Akses Utama |
|---|---|---|
| Pemilik (`owner`) | **Anik Suprapti** | Penuh (Dashboard/Laporan AI, Forecasting, Kalkulator HPP, POS, OCR Nota, Master Data & Kamus, Kelola Pengguna, Audit Trail, Unggah CSV/XLSX, Edit/Hapus) |
| Kasir (`cashier`) | **Kasir Galeri Azrya** | POS Penjualan, Riwayat Transaksi, Nota Belanja (scan OCR, tambah), Master & Kamus Data (baca), Panduan |

> Kebijakan **Zero Sensitive Data & Keamanan Deploy**: Jangan menaruh `JWT_SECRET`, `DATABASE_URL`, `INTERNAL_API_TOKEN`, `LLM_API_KEY`, atau kredensial `S3_*` pada variabel lingkungan `VITE_*` di front-end. Runbook hardening, backup, dan rotasi secret ada di [`deploy/README_DEPLOY_IDCLOUDHOST.md`](deploy/README_DEPLOY_IDCLOUDHOST.md).

---

## Panduan Menjalankan Lokal (Per Layanan)

### 1. Database PostgreSQL (Migrasi Berversi)
1. Pastikan instance PostgreSQL 15+ aktif dan `DATABASE_URL` di `backend/.env` valid (`PG_SSL=true` untuk koneksi lintas jaringan; akun runtime sebaiknya DML-only, akun migrasi terpisah).
2. Terapkan skema + seed idempoten:
   ```powershell
   npm --prefix backend run db:migrate
   npm --prefix backend run db:migrate:status
   npm --prefix backend run db:seed
   ```
   `db:migrate:down` (rollback 1 migrasi), `db:reset` (khusus dev). Aturan penulisan migrasi dan struktur `migrations/001..008` ada di [`backend/database/README.md`](backend/database/README.md).

### 2. Data Science & Golden Tests
```powershell
python data-science/generate_synthetic_data.py
pytest data-science/golden_test_hpp.py -v
```
Menjalankan Dashboard Analitik Lanjutan Streamlit (opsional):
```powershell
streamlit run data-science/streamlit_app.py --server.port 8501
```

### 3. AI Service (FastAPI, Port 8000, Internal-Only)
Salin `.env.example` menjadi `.env` di folder `ai-service/` (wajib `INTERNAL_API_TOKEN`; isi `LLM_API_KEY`/`LLM_BASE_URL`/`LLM_MODEL` untuk mode LLM aktif, atau kosongkan untuk fallback deterministik):
```powershell
cd ai-service
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Swagger UI AI Service: `http://localhost:8000/docs` | Pengujian: `pytest ai-service/tests -q`

### 4. Backend Express API (Port 4000)
Salin `backend/.env.example` menjadi `backend/.env` (wajib `DATABASE_URL`; `PORT` default `4000`):
```powershell
cd backend
npm install
npm test
npm start
```
Health check publik: `http://localhost:4000/api/v1/health` | Swagger Docs: `http://localhost:4000/api/v1/docs` (`ENABLE_SWAGGER_DOCS=true`, owner). Semua pengujian: `npm --prefix backend test` (integrasi, hardening, KPI, pengguna, sandi, retur, pembayaran, stok alert, audit trail, periode WIB), plus `npm run test:chaos`, `npm run test:contract`, `npm run test:hpp:parity`.

### 5. Frontend React Vite (Port 5173)
Salin `frontend/.env.example` menjadi `frontend/.env` dan arahkan `VITE_API_BASE_URL` ke backend:
```env
VITE_API_BASE_URL=http://localhost:4000/api/v1
VITE_STREAMLIT_URL=http://localhost:8501
```
```powershell
cd frontend
npm install
npm run typecheck
npm run dev
```
Buka `http://localhost:5173/login` dan masuk menggunakan akun **Anik Suprapti** atau **Kasir Galeri Azrya**.

---

## Deploy ke iDCloudHost VPS (dan Vercel Opsional)

Runbook lengkap: [`deploy/README_DEPLOY_IDCLOUDHOST.md`](deploy/README_DEPLOY_IDCLOUDHOST.md).
1. **Database**: PostgreSQL 15+ di VPS; role `azrya_migrator` (DDL/migrasi) + `azrya_app` (runtime DML) via `deploy/scripts/setup-db-roles.sql`; migrasi & seed dari `/opt/azrya/backend`.
2. **Backend (PM2)**: `deploy/pm2/ecosystem.config.cjs`; `.env` (chmod 600) berisi `DATABASE_URL`, `PG_SSL`, `JWT_SECRET`, `REDIS_URL`, `S3_*`, `COMPUTE_ENABLED`, `COMPUTE_SERVICE_URL`, `INTERNAL_API_TOKEN`, `CORS_ORIGIN`. Node hanya bind `127.0.0.1:4000`.
3. **AI Service (systemd/uvicorn)**: `deploy/systemd/azrya-ai.service`; `.env` tanpa kredensial DB, `INTERNAL_API_TOKEN` sama dengan backend.
4. **Redis**: `deploy/redis/redis-hardening.conf` (bind `127.0.0.1`, instance/DB terpisah, `noeviction`).
5. **Frontend**: `npm run build` lalu layani `dist/` dari Nginx VPS yang sama (`deploy/nginx/azrya.conf` + Certbot TLS). Alternatif statis Vercel tetap tersedia (`frontend/vercel.json`); atur `VITE_API_BASE_URL=https://<domain-backend>/api/v1` dan `VITE_STREAMLIT_URL`.
6. **Backup & verifikasi**: `deploy/systemd/azrya-backup.timer` + `deploy/scripts/backup-pg.sh`, uji restore bulanan (`restore-verify.sh`), dan `deploy/scripts/smoke-test.sh` sebelum go-live.

### Skrip SQL Historis (Tidak Digunakan Runtime)
- Skema lama: [`database/xampp/`](database/xampp/) (MySQL 01..04) dan [`database/supabase/`](database/supabase/) (PostgreSQL + RLS 01..05). Skema aktif hanya `backend/database/migrations/`.

---

## Ringkasan Evaluasi AI & Data Science (AE 1, AE 2, DS 1, DS 2)

### 1. Evaluasi Konfigurasi OCR Nota (`AE 1`)
Pipeline pra-pemrosesan gambar nota di [`ai-service/app/services/ocr_service.py`](ai-service/app/services/ocr_service.py) menjalankan tahap `Auto-orient -> Grayscale -> Denoise (MedianFilter) -> Autocontrast -> Resize (<=1600px)` sebelum ekstraksi:

| Konfigurasi | Mekanisme | Kondisi Aktif | Penanganan Skor Rendah / Kegagalan |
|---|---|---|---|
| `config_b_llm_vision` | LLM Vision (endpoint kompatibel OpenAI, JSON terstruktur langsung dari foto nota) | `LLM_API_KEY` tersedia dan kontras gambar memadai | Item dengan skor `< 75%` ditandai `perlu_verifikasi: true` (`OCR_LOW_CONFIDENCE`) |
| `config_a_tesseract` | Gambar terproses Pillow + `pytesseract` (`ind+eng`) + parser regex nota | Biner `tesseract` terpasang dan LLM dilewati/kosong | Baris tidak yakin bertanda `perlu_verifikasi: true` untuk dikoreksi pengguna |
| Fallback & Input Manual | Draf terstruktur lokal (`node-fallback-structured-v1`) + Input Pengeluaran Manual | Layanan AI offline, timeout, atau foto buram | Pengguna melengkapi toko, item, qty, & harga di form sebelum disimpan |

### 2. Evaluasi RAG, Klasifikasi Intent, & Guardrail >= 10 Pertanyaan Luar Konteks (`AE 2`)
Asisten Keuangan di [`ai-service/app/services/insights_service.py`](ai-service/app/services/insights_service.py) memadukan TF-IDF + cosine similarity atas [`rag_knowledge_base.json`](ai-service/app/data/rag_knowledge_base.json), metrik database aktual dari backend, dan klasifikasi 5 kelas intent (`tanya_hpp`, `tanya_margin`, `laporan_keuangan`, `stok_bahan`, `panduan_aplikasi`) ditambah kelas penolakan `luar_konteks`:
- Suite pengujian [`ai-service/tests/test_ai_service.py`](ai-service/tests/test_ai_service.py) memuat pengujian **5 intent in-context** serta **12 pertanyaan di luar konteks** (cuaca, politik/pemilu, skor bola, resep ayam goreng, resep kue, film, bitcoin/kripto, chord gitar, zodiak, tempat wisata, game, klasemen liga) yang diverifikasi ditolak sopan dengan `ditolak_luar_konteks = True`:
  ```powershell
  Push-Location ai-service; .\\.venv\\Scripts\\pytest.exe tests -q; Pop-Location
  ```

### 3. Evaluasi HPP Dinamis & Forecasting Stok (`DS 1` & `DS 2`)
- **Konsistensi Formula HPP (`DS 1`)**: HPP dihitung di Node ([`backend/src/utils/hppCalculator.js`](backend/src/utils/hppCalculator.js)); [`data-science/hpp_engine.py`](data-science/hpp_engine.py) menjadi acuan golden test, dan [`frontend/src/utils/hppFormula.ts`](frontend/src/utils/hppFormula.ts) untuk pratinjau di UI. Formula `HPP_unit = (BB + TKL + BOP) / Yield`, `Harga Saran = HPP_unit / (1 - m_target)`, dan WMA dinamis diuji di [`data-science/golden_test_hpp.py`](data-science/golden_test_hpp.py) (11/11) serta paritas [`backend/tests/hpp-parity.test.js`](backend/tests/hpp-parity.test.js) (`npm run test:hpp:parity`).
- **Evaluasi Forecasting Tanpa Kebocoran Data (`DS 2`)**: [`ai-service/app/services/forecast_service.py`](ai-service/app/services/forecast_service.py) dan [`data-science/streamlit_app.py`](data-science/streamlit_app.py) meramalkan `kain_mori_meter` (meter), `lilin_malam_kg` (kg), dan `penjualan_mingguan` (Rp) menggunakan split kronologis `75%` latih / `25%` validasi (*time-based split*), mengevaluasi `Ridge(alpha=1.0)` dengan fitur tren + musiman (`sin/cos`) melawan baseline naif `Moving Average` memakai `MAE` & `RMSE`, serta menghitung `stok_pengaman` dan `rekomendasi_order`.

---

## Daftar Pustaka, Sumber Data & Catatan Keterbatasan (`C6` & `B.9`)

| Kategori | Sumber / Pustaka / Layanan | Keterangan & Label Provenance |
|---|---|---|
| Front-End (`frontend/`) | React `^18.3.1`, React Router `^6.30.6`, Vite `^5.4.10`, Tailwind CSS `^3.4.14`, TypeScript `^6.0.3`, Axios `^1.7.7`, Recharts `^3.11.3`, `lucide-react`, `xlsx` | SPA TypeScript responsif ponsel-pertama, RBAC route, build statis (Nginx/Vercel) |
| Back-End (`backend/`) | Express `^4.21.2`, Joi `^17.13.3`, `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3`, `helmet`, `cookie-parser`, `multer`, `sharp`, `ioredis`, `@aws-sdk/client-s3`, `pg`, `swagger-ui-express`, `xlsx` | Node.js Core Service berdialek PostgreSQL 15+ tunggal (cache Redis, audit log, idempotensi, CSRF) |
| AI Service (`ai-service/`) | FastAPI `>=0.115.0`, Pydantic `>=2.7.0`, Pillow `>=10.3.0`, `pytesseract >=0.3.10`, `scikit-learn >=1.3.0`, `httpx >=0.27.0`, LLM REST kompatibel OpenAI | `/internal/v1` stateless dengan `X-Internal-Token`; OCR, RAG TF-IDF + 5 intent + 12 guardrail test, & forecasting |
| Data Science (`data-science/`) | `pandas >=2.0.0`, `numpy >=1.24.0`, `scikit-learn >=1.3.0`, `streamlit >=1.30.0`, `openpyxl >=3.1.2`, `pytest >=8.0.0` | Formula HPP acuan (`11/11` golden tests), wrangling Zero Sensitive Data, & Streamlit |
| Data Operasional Primer (`ASLI`) | Wawancara PIC Ibu Anik Suprapti (katalog batik tulis, komponen biaya HPP, seed operasional awal Azrya Batik) | Berlabel `ASLI`; harga bahan baku aktual diperbarui via riwayat WMA |
| Data Transaksi Sintetis (`SINTETIS`) | Generator Python deterministik [`data-science/generate_synthetic_data.py`](data-science/generate_synthetic_data.py) (`seed=42`, `500` baris) | Dibuat berpola musiman (Hari Batik, Idulfitri, HUT RI, serapan B2G) dengan label eksplisit `SINTETIS` |
| Nota Simulasi & KB (`SIMULASI`, `PUBLIK`) | Nota contoh simulasi (uji OCR lokal) & [`ai-service/app/data/rag_knowledge_base.json`](ai-service/app/data/rag_knowledge_base.json) | Dilarang mengklaim sebagai data omzet riil UMKM (patuh Klausul Integritas Pengujian Bab F.4) |

### Keterbatasan Sistem yang Diakui Secara Terbuka
- **OCR Nota (`AE 1`)**: Evaluasi fungsional berjalan (`pytest` + uji nota contoh), namun evaluasi metrik F1-score/CER kuantitatif pada >= 50 foto nota fisik hold-out serta klasifikasi ketidakseimbangan kelas (`C12..C14`) belum dilaksanakan.
- **RAG & Kanal Eksternal (`AE 2`)**: Retrieval RAG memakai TF-IDF + cosine similarity atas JSON lokal dan rule intent matching (`INTENT_RULES`) tanpa vector database eksternal seperti ChromaDB/FAISS (`C18`) maupun bot Telegram/WhatsApp (`C26`).
- **Forecasting (`DS 2`)**: Model `Ridge` musiman sudah dipasangkan dengan split kronologis `75%/25%`, namun perbandingan dengan model kedua `Prophet`/tree-based serta pengumpulan data historis primer multi-tahun UMKM masih dalam pengembangan.
- **README Modul Terperinci**: Lihat [`frontend/README.md`](frontend/README.md), [`backend/README.md`](backend/README.md), [`ai-service/README.md`](ai-service/README.md), [`data-science/README.md`](data-science/README.md), dan [`backend/database/README.md`](backend/database/README.md).

