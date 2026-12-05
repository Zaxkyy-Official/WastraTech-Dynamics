# Azrya Batik ERP: Manajemen Keuangan, Kalkulator HPP & Rekomendasi Stok

Proyek Capstone Asah 2026 oleh tim **A26-CS087 (WastraTech Dynamics)** dengan judul:
**"Digitalisasi Manajemen Keuangan dan Sistem Cerdas Analisis HPP serta Rekomendasi Stok pada UMKM Kerajinan Azrya Batik"** (Probolinggo).

---

## Arsitektur Monorepo

- `/database/xampp`: Skema MySQL/MariaDB (`01_xampp_schema.sql`), seed data (`02_xampp_seed_azrya_batik.sql`), dan panduan XAMPP (`README_XAMPP.md`).
- `/database/supabase`: Skema PostgreSQL + RLS (`01_supabase_schema.sql`), seed data (`02_supabase_seed_azrya_batik.sql`), dan panduan Supabase (`README_SUPABASE.md`).
- `/backend`: Node.js + Express REST API (`/api/v1/`) dengan validasi Joi, autentikasi JWT + bcrypt, Swagger Docs (`/api/v1/docs`), dan adaptor ganda MySQL (`mysql2`) serta PostgreSQL (`pg`) melalui `DB_CLIENT=mysql|postgres`.
- `/frontend`: React (Vite) + Tailwind CSS + Axios dengan 7 halaman operasional lengkap, dukungan Light/Dark mode, dan konfigurasi siap deploy ke Vercel.
- `/ai-service`: Python + FastAPI (`/ocr`, `/forecast`, `/insights`) dengan Swagger di `/docs`, pra-pemrosesan nota Pillow, Scikit-learn Ridge forecasting, Gemini AI Advisor dengan fallback deterministik `"Ringkasan otomatis tanpa AI"`, dan Asisten Keuangan RAG + deteksi intent.
- `/data-science`: Formula HPP dinamis (`hpp_engine.py`), golden test (`golden_test_hpp.py`), pipeline wrangling (`wrangling.py`), generator 500 baris data sintetis (`generate_synthetic_data.py`), kamus data (`data_dictionary.md`), dan aplikasi analitik Streamlit (`streamlit_app.py`).

---

## Konfigurasi Akun Awal (2 Peran RBAC)

Aplikasi memakai dua peran akses (`owner` untuk Pemilik **Anik Suprapti** dan `cashier` untuk **Admin / Kasir Galeri**) yang diverifikasi di server menggunakan `bcrypt` (`password_hash`), token `JWT` (`HS256`), dan `rate limiting` pada `/api/v1/auth/login`. Demi keamanan produksi, kata sandi polos tidak pernah disimpan di repositori maupun kode front-end.

1. Salin `backend/.env.example` menjadi `backend/.env`, lalu isi `JWT_SECRET` (minimal 32 karakter acak untuk produksi) serta kredensial kuat untuk akun awal:
   ```env
   SEED_OWNER_EMAIL=anik.suprapti@azryabatik.id
   SEED_OWNER_PASSWORD=<isi_kata_sandi_kuat_minimal_10_karakter>
   SEED_CASHIER_EMAIL=kasir@azryabatik.id
   SEED_CASHIER_PASSWORD=<isi_kata_sandi_kuat_minimal_10_karakter>
   ```
2. Setelah mengimpor skema dan seed database (`database/xampp/` atau `database/supabase/`), aktifkan atau perbarui hash `bcrypt` (cost 12) kedua akun langsung ke database aktif (`DB_CLIENT=mysql` atau `postgres`):
   ```powershell
   npm --prefix backend run seed:users
   ```
   Untuk mencetak query `SQL UPDATE/UPSERT` tanpa terhubung langsung ke database: `node backend/scripts/seed-users.js --print-sql`.

| Peran | Nama Default | Hak Akses Utama |
|---|---|---|
| Pemilik (`owner`) | **Anik Suprapti** | Penuh (Dashboard AI, Forecasting, Kalkulator HPP, POS, OCR, Master Data, Edit/Hapus, Unggah CSV) |
| Kasir (`cashier`) | **Kasir Galeri Azrya** | POS Penjualan, Scan Nota OCR (tambah/edit), Master & Kamus Data (baca), Panduan |

> Kebijakan **Zero Sensitive Data & Keamanan Deploy**: Jangan menaruh `JWT_SECRET`, `DATABASE_URL`, `GEMINI_API_KEY`, atau kunci `service_role` Supabase pada variabel lingkungan `VITE_*` di front-end Vercel. Di Supabase, aktifkan migrasi RLS penuh melalui [`database/supabase/04_harden_supabase_rls.sql`](database/supabase/04_harden_supabase_rls.sql).

---

## Menjalankan Semua Layanan Sekaligus (Direkomendasikan)

Setelah database XAMPP (`azrya_batik_db`) terimpor dan berjalan di port `3306`, jalankan seluruh layanan (Backend `:4000`, AI Service `:8000`, Streamlit `:8501`, dan Frontend `:5173`) sekaligus dari folder root:

```powershell
npm run dev:all
```

Atau jalankan 3 layanan inti saja (`frontend` `:5173`, `backend` `:4000`, dan `ai-service` FastAPI `:8000`):

```powershell
npm run dev:core
```

Catatan endpoint & pemetaan port utama:
- Rantai OCR Nota Belanja: `Frontend (:5173)` -> `Backend POST /api/v1/expenses/scan (:4000)` -> `FastAPI POST /ocr/receipt (:8000)`. Tersedia `GET /api/v1/health/ai` untuk memeriksa status FastAPI OCR serta fallback draf terstruktur otomatis apabila AI service nonaktif/sibuk.
- Unggah Gambar Produk: `POST /api/v1/products/upload-image` (`JPG/PNG/WEBP` <= 3 MB) atau pilih prasetel motif batik di `/inventory`.
- Analitik Lanjutan Streamlit: `GET /api/v1/health/streamlit` memeriksa ketersediaan port `8501` terlebih dahulu; jika Streamlit belum dinyalakan, dashboard membuka modal **Analitik In-App** tanpa menimbulkan `ERR_CONNECTION_REFUSED`.

---

## Setup Cepat Tim Setelah `git pull` (Lokal)

Panduan ringkas agar seluruh anggota tim (`Sandi Setianto`, `Gia Madem Monica`, `Haidar Azhar Bihaque Amrulloh`, `Danendra Hardjo Judanto`, dan `Raymond Leroy Tjen`) dapat langsung menjalankan seluruh layanan setelah melakukan `git clone` atau `git pull`:

1. **Salin seluruh templat `.env.example` menjadi `.env`** (jangan pernah commit `.env` ke Git):
   ```powershell
   Copy-Item backend\.env.example backend\.env
   Copy-Item frontend\.env.example frontend\.env
   Copy-Item ai-service\.env.example ai-service\.env
   Copy-Item data-science\.env.example data-science\.env
   ```
   Sesuaikan isi `backend/.env` (`JWT_SECRET`, `SEED_OWNER_PASSWORD`, `SEED_CASHIER_PASSWORD`) dan opsional `GEMINI_API_KEY` pada `ai-service/.env`.
2. **Nyalakan MySQL XAMPP (`127.0.0.1:3306`) & impor database**, lalu jalankan seed akun:
   ```powershell
   Get-Content -Raw -Encoding UTF8 "database/xampp/01_xampp_schema.sql" | & "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4
   Get-Content -Raw -Encoding UTF8 "database/xampp/02_xampp_seed_azrya_batik.sql" | & "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4
   npm --prefix backend install
   npm --prefix backend run seed:users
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

---

## Panduan Menjalankan Lokal (Per Layanan)

### 1. Tahap Database XAMPP (MySQL / MariaDB)
1. Nyalakan **MySQL (MariaDB)** di XAMPP Control Panel (pastikan port `3306` aktif).
2. Impor skema dan seed data melalui PowerShell (atau phpMyAdmin):
   ```powershell
   Get-Content -Raw -Encoding UTF8 "database/xampp/01_xampp_schema.sql" | & "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4
   Get-Content -Raw -Encoding UTF8 "database/xampp/02_xampp_seed_azrya_batik.sql" | & "C:\xampp\mysql\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4
   ```
   Lihat panduan lengkap dan penanganan bentrok port `3306`/`3307` pada [`database/xampp/README_XAMPP.md`](database/xampp/README_XAMPP.md).

### 2. Data Science & Golden Tests
```powershell
python data-science/generate_synthetic_data.py
pytest data-science/golden_test_hpp.py -v
```
Menjalankan Dashboard Analitik Lanjutan Streamlit (opsional):
```powershell
streamlit run data-science/streamlit_app.py --server.port 8501
```

### 3. AI Service (FastAPI, Port 8000)
Salin `.env.example` menjadi `.env` di folder `ai-service/` (isi `GEMINI_API_KEY` jika ingin mode Gemini aktif, atau biarkan kosong untuk mode fallback deterministik):
```powershell
cd ai-service
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Swagger UI AI Service: `http://localhost:8000/docs`

### 4. Backend Express API (Port 4000)
Salin `backend/.env.example` menjadi `backend/.env` dengan `DB_CLIENT=mysql` (default lokal XAMPP):
```powershell
cd backend
npm install
npm test
npm start
```
Health check: `http://localhost:4000/api/v1/health` | Swagger Docs: `http://localhost:4000/api/v1/docs`

### 5. Frontend React Vite (Port 5173)
Salin `frontend/.env.example` menjadi `frontend/.env`:
```powershell
cd frontend
npm install
npm run dev
```
Buka `http://localhost:5173/login` dan masuk menggunakan akun **Anik Suprapti** atau **Kasir Galeri Azrya**.

---

## Migrasi ke Supabase & Deploy ke Vercel

1. **Supabase (PostgreSQL)**:
   - Jalankan `database/supabase/01_supabase_schema.sql` dan `database/supabase/02_supabase_seed_azrya_batik.sql` di **Supabase SQL Editor** (detail di [`database/supabase/README_SUPABASE.md`](database/supabase/README_SUPABASE.md)).
   - Pada layanan backend (Render/Railway/Fly.io), ubah environment menjadi:
     ```env
     DB_CLIENT=postgres
     DATABASE_URL=postgresql://postgres.[PROJECT-REF]:[DB-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
     PG_SSL=true
     ```
2. **AI Service (Render / Railway)**:
   - Deploy folder `ai-service/` dengan start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT` dan set `GEMINI_API_KEY` di environment server (jangan pernah menaruh kunci API di front-end).
3. **Frontend (Vercel)**:
   - Hubungkan folder `frontend/` ke Vercel (sudah dilengkapi `vercel.json` untuk SPA routing).
   - Atur environment variables Vercel:
     - `VITE_API_BASE_URL=https://<domain-backend-anda>/api/v1`
     - `VITE_STREAMLIT_URL=https://<domain-streamlit-anda>`

### Skrip Migrasi In-Place Tambahan (Jika DB Sudah Terisi Data)
- **XAMPP (MySQL / MariaDB)**: [`database/xampp/03_alter_flexible_categories.sql`](database/xampp/03_alter_flexible_categories.sql), [`database/xampp/04_alter_transactions_pos.sql`](database/xampp/04_alter_transactions_pos.sql).
- **Supabase (PostgreSQL)**: [`database/supabase/03_alter_flexible_categories.sql`](database/supabase/03_alter_flexible_categories.sql), [`database/supabase/04_harden_supabase_rls.sql`](database/supabase/04_harden_supabase_rls.sql), [`database/supabase/05_alter_transactions_pos.sql`](database/supabase/05_alter_transactions_pos.sql).

---

## Ringkasan Evaluasi AI & Data Science (AE 1, AE 2, DS 1, DS 2)

### 1. Evaluasi Konfigurasi OCR Nota (`AE 1`)
Pipeline pra-pemrosesan gambar nota di [`ai-service/app/services/ocr_service.py`](ai-service/app/services/ocr_service.py) menjalankan tahap `Auto-orient -> Grayscale -> Denoise (MedianFilter) -> Autocontrast -> Resize (<=1600px)` sebelum ekstraksi:

| Konfigurasi | Mekanisme | Kondisi Aktif | Penanganan Skor Rendah / Kegagalan |
|---|---|---|---|
| `config_b_gemini_vision` | Gemini Vision REST API (ekstraksi JSON terstruktur langsung dari foto nota) | `GEMINI_API_KEY` tersedia dan kontras gambar memadai | Item dengan skor `< 75%` ditandai `perlu_verifikasi: true` (`OCR_LOW_CONFIDENCE`) |
| `config_a_tesseract` | Gambar terproses Pillow + `pytesseract` (`ind+eng`) + parser regex nota | Biner `tesseract` terpasang dan Gemini dilewati/kosong | Baris tidak yakin bertanda `perlu_verifikasi: true` untuk dikoreksi pengguna |
| Fallback & Input Manual | Draf terstruktur lokal (`node-fallback-structured-v1`) + tab Input Pengeluaran Manual | Layanan AI offline, timeout, atau foto buram | Pengguna melengkapi toko, item, qty, & harga di form sebelum disimpan |

### 2. Evaluasi RAG, Klasifikasi Intent, & Guardrail >= 10 Pertanyaan Luar Konteks (`AE 2`)
Asisten Keuangan di [`ai-service/app/services/insights_service.py`](ai-service/app/services/insights_service.py) memadukan TF-IDF + cosine similarity atas [`rag_knowledge_base.json`](ai-service/app/data/rag_knowledge_base.json), metrik database aktual dari backend, dan klasifikasi 5 kelas intent (`tanya_hpp`, `tanya_margin`, `laporan_keuangan`, `stok_bahan`, `panduan_aplikasi`) ditambah kelas penolakan `luar_konteks`:
- Suite pengujian [`ai-service/tests/test_ai_service.py`](ai-service/tests/test_ai_service.py) memuat pengujian **5 intent in-context** serta **12 pertanyaan di luar konteks** (cuaca, politik/pemilu, skor bola, resep ayam goreng, resep kue, film, bitcoin/kripto, chord gitar, zodiak, tempat wisata, game, klasemen liga) yang diverifikasi ditolak sopan dengan `ditolak_luar_konteks = True`:
  ```powershell
  Push-Location ai-service; .\.venv\Scripts\pytest.exe tests\test_ai_service.py -v; Pop-Location
  ```

### 3. Evaluasi HPP Dinamis & Forecasting Stok (`DS 1` & `DS 2`)
- **Konsistensi Formula HPP (`DS 1`)**: [`data-science/hpp_engine.py`](data-science/hpp_engine.py), [`backend/src/utils/hppCalculator.js`](backend/src/utils/hppCalculator.js), dan [`frontend/src/pages/HppCalculatorPage.jsx`](frontend/src/pages/HppCalculatorPage.jsx) menerapkan `HPP_unit = (BB + TKL + BOP) / Yield`, `Harga Saran = HPP_unit / (1 - m_target)`, dan WMA dinamis teruji di [`data-science/golden_test_hpp.py`](data-science/golden_test_hpp.py) serta [`backend/tests/integration.test.js`](backend/tests/integration.test.js).
- **Evaluasi Forecasting Tanpa Kebocoran Data (`DS 2`)**: [`ai-service/app/services/forecast_service.py`](ai-service/app/services/forecast_service.py) dan [`data-science/streamlit_app.py`](data-science/streamlit_app.py) meramalkan `kain_mori_meter` (meter), `lilin_malam_kg` (kg), dan `penjualan_mingguan` (Rp) menggunakan split kronologis `75%` latih / `25%` validasi (*time-based split*), mengevaluasi `Ridge(alpha=1.0)` dengan fitur tren + musiman (`sin/cos`) melawan baseline naif `Moving Average` memakai `MAE` & `RMSE`, serta menghitung `stok_pengaman` dan `rekomendasi_order`.

---

## Daftar Pustaka, Sumber Data & Catatan Keterbatasan (`C6` & `B.9`)

| Kategori | Sumber / Pustaka / Layanan | Keterangan & Label Provenance |
|---|---|---|
| Front-End (`frontend/`) | React `^18.3.1`, React Router `^6.28.0`, Vite `^5.4.11`, Tailwind CSS `^3.4.16`, Axios `^1.7.9` | SPA responsif ponsel-pertama (`390x844` s.d. desktop) siap build statis Vercel |
| Back-End (`backend/`) | Express `^4.21.2`, Joi `^17.13.3`, `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3`, `helmet`, `multer`, `mysql2`, `pg`, `swagger-ui-express`, `xlsx` | REST API `/api/v1/` pola berlapis dengan adaptor ganda MySQL (XAMPP) & PostgreSQL (Supabase) |
| AI Service (`ai-service/`) | FastAPI `>=0.115.0`, Pydantic `>=2.7.0`, Pillow `>=10.3.0`, `pytesseract >=0.3.10`, `scikit-learn >=1.3.0`, Google Gemini REST API (`google-generativeai`) | Pipeline pra-pemrosesan OCR, RAG TF-IDF + 5 intent + 12 guardrail test, & forecasting |
| Data Science (`data-science/`) | `pandas >=2.0.0`, `numpy >=1.24.0`, `scikit-learn >=1.3.0`, `streamlit >=1.30.0`, `openpyxl >=3.1.2`, `pytest >=8.0.0` | Formula HPP acuan (`11/11` golden tests), wrangling Zero Sensitive Data, & Streamlit |
| Data Operasional Primer (`ASLI`) | Wawancara PIC Ibu Anik Suprapti (katalog batik tulis, komponen biaya HPP, seed operasional awal Azrya Batik) | Berlabel `ASLI`; harga bahan baku aktual diperbarui via riwayat WMA |
| Data Transaksi Sintetis (`SINTETIS`) | Generator Python deterministik [`data-science/generate_synthetic_data.py`](data-science/generate_synthetic_data.py) (`seed=42`, `500` baris) | Dibuat berpola musiman (Hari Batik, Idulfitri, HUT RI, serapan B2G) dengan label eksplisit `SINTETIS` |
| Nota Simulasi & KB (`SIMULASI`, `PUBLIK`) | Nota contoh simulasi (`frontend/public/samples/nota-contoh.png`) & [`ai-service/app/data/rag_knowledge_base.json`](ai-service/app/data/rag_knowledge_base.json) | Dilarang mengklaim sebagai data omzet riil UMKM (patuh Klausul Integritas Pengujian Bab F.4) |

### Keterbatasan Sistem yang Diakui Secara Terbuka
- **OCR Nota (`AE 1`)**: Evaluasi fungsional berjalan (`pytest` + uji nota contoh `95,0%` confidence via Gemini Vision), namun evaluasi metrik F1-score/CER kuantitatif pada >= 50 foto nota fisik hold-out serta klasifikasi ketidakseimbangan kelas (`C12..C14`) belum dilaksanakan.
- **RAG & Kanal Eksternal (`AE 2`)**: Retrieval RAG saat ini memakai TF-IDF + cosine similarity atas JSON lokal dan rule intent matching (`INTENT_RULES`) tanpa vector database eksternal seperti ChromaDB/FAISS (`C18`) maupun bot Telegram/WhatsApp (`C26`).
- **Forecasting (`DS 2`)**: Model `Ridge` musiman sudah dipasangkan dengan split kronologis `75%/25%`, namun perbandingan dengan model kedua `Prophet`/tree-based serta pengumpulan data historis primer multi-tahun UMKM masih dalam pengembangan.
- **README Modul Terperinci**: Lihat [`frontend/README.md`](frontend/README.md), [`backend/README.md`](backend/README.md), [`ai-service/README.md`](ai-service/README.md), dan [`data-science/README.md`](data-science/README.md).
