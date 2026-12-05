# Laporan Audit Menyeluruh (End-to-End): Kesesuaian Fitur Kode vs Project Plan & Tech Stack

**Proyek:** Azrya Batik (`A26-CS087` - WastraTech Dynamics)  
**Judul Use Case:** Digitalisasi Manajemen Keuangan dan Sistem Cerdas Analisis HPP serta Rekomendasi Stok pada UMKM Kerajinan Azrya Batik  
**Mitra UMKM & PIC:** Azrya Batik Probolinggo - Ibu Anik Suprapti  
**Tanggal Audit:** 29 November 2026  
**Dokumen Acuan:** `Asah 2026 Project Plan - A26-CS087.pdf`, `[Asah 2026] Worksheet Capstone - A26-CS087.xlsx` (sheet `Tech Stack`), dan inspeksi langsung kode aktual (`/frontend`, `/backend`, `/ai-service`, `/data-science`, `/database`).

---

## 1. Ringkasan Eksekutif Status Sistem vs. `Tech Stack`

Audit dilakukan secara ketat berbasis bukti aktual di kode sumber, skema database, dokumentasi, dan hasil eksekusi uji terautomasi **tanpa mengandalkan status centang di spreadsheet**. Dari total **62 butir** pada sheet `Tech Stack` (22 Full-Stack, 19 Gen AI, 21 Data Science):

| Learning Path | Total Butir | Terpenuhi Penuh (Layak `TRUE`) | Parsial / Perlu Dilengkapi | Belum Ada / Menunggu Eksternal (`FALSE`) | Kesiapan Teknis Lokal |
|---|---:|---:|---:|---:|---|
| **Full-Stack (`FS 1 & FS 2`)** | 22 | **19** | 0 | **3** (`A8`, `A29`, `A31`) | Aplikasi & API lokal selesai; menunggu `git init`/push GitHub dan deploy publik |
| **Gen AI (`AE 1 & AE 2`)** | 19 | **11** | **2** (`C8`, `C19`) | **6** (`C12`, `C13`, `C14`, `C15`, `C18`, `C26`) | Layanan FastAPI OCR, Advisor fallback & RAG guardrail berjalan; Side Quest ML/ChromaDB belum ada |
| **Data Science (`DS 1 & DS 2`)** | 21 | **19** | **2** (`E24`, `E26`) | 0 | Formula HPP 11/11 golden tests, Kamus 13 tabel, wrangling PII & Streamlit selesai |
| **Total Keseluruhan** | **62** | **49** | **4** | **9** | **79,0% Penuh / 6,5% Parsial / 14,5% Belum Terpenuhi** |

### Ketergantungan Eksternal (Milestone Non-Kode di `Asah 2026 Project Plan - A26-CS087.pdf`)
1. **Inisialisasi Git & Push ke GitHub (`A29`)**: Direktori `.git/` belum terdeteksi di folder workspace lokal.
2. **Deployment Publik Free Tier (`A8`, `A31`, `C9` akses online)**: Layanan saat ini berjalan lokal (`:5173`, `:4000`, `:8000`, `:8501`, XAMPP MariaDB `:3306`); deployment ke Vercel, Render, dan Supabase masih berstatus siap konfigurasi (`frontend/vercel.json`, `database/supabase/*.sql`).
3. **Validasi 3 Produk Contoh & UAT Lapangan PIC Azrya Batik (`B.1`, `B.9`, `C`)**: Verifikasi deviasi HPP < 5% langsung bersama Ibu Anik Suprapti serta kuesioner UAT (skor >= 4/5) dijadwalkan pada Sprint 2-4 (demo akhir 14-20 Desember 2026).

---

## 2. Daftar Fitur & Butir `Tech Stack` yang Sudah Ada dan Wajib Dicentang (`TRUE`)

### 2.1 Front End & Back End (Full-Stack) - 19 Butir Penuh (`TRUE`)

| Sel | Kriteria `Tech Stack` | Bukti Aktual di Kode, Endpoint & Uji |
|---|---|---|
| `A3` | Menyelesaikan satu masalah UMKM spesifik | 5 alur terintegrasi untuk Azrya Batik: Login RBAC, POS, OCR Nota + WMA, Kalkulator HPP, Dashboard Laba Rugi (`frontend/src/App.jsx`) |
| `A4` | Minimal 2 fitur utama menjawab masalah | Tersedia 5 fitur inti di `PosPage.jsx`, `OcrExpensesPage.jsx`, `HppCalculatorPage.jsx`, `DashboardPage.jsx`, `InventoryPage.jsx` |
| `A5` | Hasil sesuai aksi/input pengguna | Teruji 17/17 di `backend/tests/integration.test.js` (POS update stok atomik, hitung ulang WMA, simpan resep HPP) |
| `A6` | Tanda jelas berhasil, gagal, atau diproses | `StatePanel.jsx` (`LoadingState`, `ErrorState`, `EmptyState`), `ToastContext.jsx`, badge `Perlu Verifikasi`, peringatan harga di bawah HPP |
| `A7` | Mudah digunakan dengan panduan jelas | `frontend/src/pages/GuidePage.jsx` (`/guide`) memuat panduan 4 alur + tabel kode error standar + Zero Sensitive Data |
| `A12` | Front-End dan Back-End decoupled | SPA Vite (`frontend/`) berkomunikasi lewat REST `/api/v1/` ke Express (`backend/`) dengan CORS & token Bearer |
| `A13` | Front-End memakai module bundler (Vite) | `frontend/package.json`, `frontend/vite.config.js` (`vite build` menghasilkan 120 modul tanpa error) |
| `A14` | Back-End Express sesuai konvensi `/api/v1/resource` | `backend/src/app.js` & `backend/src/routes/*.js` (`/products`, `/materials`, `/material-prices`, `/transactions`, `/expenses`, `/hpp`, `/dashboard`, `/ai`) |
| `A15` | CSS framework & komponen UI modern | Tailwind CSS (`tailwind.config.js`, `index.css`) + modal/tab/toast kustom bergaya Azrya Batik & dukungan Light/Dark mode |
| `A16` | Networking calls memakai Axios | `frontend/src/lib/api.js` (single Axios instance + interceptor JWT) & `backend/src/services/ai.service.js` |
| `A18` | Data tersimpan persisten di database | Dual-DB 13 tabel: `database/xampp/01..04*.sql` (aktif MySQL/MariaDB) & `database/supabase/01..05*.sql` |
| `A19` | Gen AI diakses lewat Back-End, bukan FE langsung | `OcrExpensesPage.jsx` -> `/api/v1/expenses/scan`; `DashboardPage.jsx` -> `/api/v1/ai/*` -> `ai.service.js` (tidak ada key Gemini di `frontend/`) |
| `A20` | Hasil Data Science tampil di fitur terkait | Dashboard menampilkan KPI rekonsiliasi, Forecast Kain Mori/Malam (MAE/RMSE), HPP Dinamis, dan riwayat WMA |
| `A21` | Riwayat layanan Gen AI tersimpan di database | Tersimpan pada tabel `ocr_logs`, `ai_insights`, dan `chat_logs` via `backend/src/repositories/ai.repo.js` & `expense.repo.js` |
| `A23` | Backend memvalidasi input memakai schema (Joi) | `backend/src/validators/*.validator.js` + middleware `validate.js` terpasang di seluruh rute `POST`/`PUT`/`PATCH` |
| `A24` | Penanganan gagal aplikasi & AI/DS berpesan jelas | `errorHandler.js` & `response.js` mengembalikan `{ status, data, message, code }` standar (`VALIDATION_ERROR`, `UNAUTHORIZED`, `CONFLICT`, `AI_TIMEOUT`, dll.) |
| `A26` | Mockup dibuat sebelum pengembangan | Tersedia lengkap 7 layar + design system di `assets/stitch_azrya_batik_erp_platform/` dan `DESIGN.md` |
| `A27` | Antarmuka responsif dengan keputusan desain jelas | Tata letak *mobile-first* dengan bottom nav & tombol >= 44px (`AppShell.jsx`), diverifikasi di `390x844` dan `1440x900` |
| `A30` | Kontrak API/format data disepakati antar tim | Terkunci di Swagger Express `/api/v1/docs` (`backend/src/config/swagger.js`), FastAPI `/docs`, dan `dictionary.repo.js` |

### 2.2 Gen AI (`AE 1` & `AE 2`) - 11 Butir Penuh (`TRUE`)

| Sel | Kriteria `Tech Stack` | Bukti Aktual di Kode, Dokumentasi & Uji |
|---|---|---|
| `C3` | Menjelaskan masalah AI di README | Dijelaskan di `README.md` & `ai-service/README.md` (OCR nota fisik buram & Advisor keuangan tanpa halusinasi) |
| `C4` | Model AI disesuaikan data dari tim Data Science | OCR memetakan item ke master `materials`/`expenses`; Forecast menggunakan `kain_mori_meter` & `lilin_malam_kg`; RAG memuat formula HPP DS 1 |
| `C5` | Preprocessing sebelum model AI | `preprocess_receipt_image()` di `ocr_service.py`: `Auto-orient -> Grayscale -> MedianFilter Denoise -> Autocontrast -> Resize <= 1600px` |
| `C6` | Mencantumkan sumber data, library & dataset di README | Tercantum di `README.md` (seksi Daftar Pustaka, Sumber Data & Keterbatasan) serta `ai-service/README.md` & `data-science/README.md` |
| `C7` | Fitur AI generatif memakai API model proprietary | Integrasi Google Gemini REST API di `ai-service/app/services/gemini_client.py` (untuk Vision OCR, Advisor mingguan, & RAG chat) |
| `C9` | Serving model AI lewat FastAPI untuk backend | `ai-service/app/main.py` menyajikan `/ocr/*`, `/forecast/*`, `/insights/*`, dan `/health` (teruji lokal; perlu deploy online saat publikasi) |
| `C20` | Prompt terstruktur konsisten bahasa usaha | Prompt JSON & aturan persona Azrya Batik di `insights_service.py` (brs 97-103, 259-270) dan `ocr_service.py` (brs 182-188) |
| `C21` | Chatbot menolak luar konteks & uji >= 10 pertanyaan | 12 skenario pertanyaan luar konteks di `test_rag_guardrail_ten_plus_out_of_context_questions` (`test_ai_service.py`) lulus & tercantum di `README.md` |
| `C24` | Kontrak API endpoint/request/response/error disepakati | Skema Pydantic `ai-service/app/schemas.py` selaras dengan `backend/src/services/ai.service.js` & kode error `AI_TIMEOUT`/`OCR_LOW_CONFIDENCE` |
| `C25` | Penanganan input invalid, timeout & kuota habis jelas | Menolak file non-gambar/kebesaran (`400`), fallback `"Ringkasan otomatis tanpa AI"`, dan draf terstruktur OCR saat offline |
| `C27` | Dokumentasi API interaktif Swagger / OpenAPI | FastAPI OpenAPI 3.1 aktif di `/docs` (dan Express Swagger di `/api/v1/docs`) |

### 2.3 Data Science (`DS 1` & `DS 2`) - 19 Butir Penuh (`TRUE`)

| Sel | Kriteria `Tech Stack` | Bukti Aktual di Kode, Artefak & Uji |
|---|---|---|
| `E3` | Analisis masalah UMKM & peran data | Tertuang di Project Plan Bab B.1, `README.md`, `data-science/README.md`, & `data_dictionary.md` |
| `E4` | Rumusan pertanyaan bisnis terjawab analisis | 4 pertanyaan bisnis inti terjawab pada panel *Insight Bisnis & Data* di `DashboardPage.jsx` & tab Streamlit |
| `E5` | Tahapan pengolahan data (*data wrangling*) | `data-science/wrangling.py` (`clean_currency_value`, anonymize PII, drop kolom sensitif, deduplikasi) & terintegrasi di `/api/v1/dashboard/upload-data` |
| `E6` | Olah & analisis data beserta penjelasan proses/hasil | `streamlit_app.py` (tren bulanan, segmen B2G/B2B/B2C, sensitivitas HPP) dan `dashboard.service.js` |
| `E7` | Temuan & rekomendasi mudah dipahami | Kartu rekomendasi beli (`+24,6 meter` Kain Mori), status stok `Aman`/`Stok Menipis`/`Pesan Segera`, dan `Harga Saran` di Kalkulator HPP |
| `E8` | Data/hasil analisis dapat dipakai tim lain | `hpp_engine.py` direplikasi di `backend/src/utils/hppCalculator.js`; output `/forecast/run` dan `azrya_synthetic_500.csv` dikonsumsi Web & AI |
| `E9` | Pemeriksaan ketepatan data sebelum solusi akhir | Rekonsiliasi dashboard vs MySQL 13 tabel (`DB Rekonsiliasi OK`) dan **11/11** pengujian `data-science/golden_test_hpp.py` lulus |
| `E12` | Dasbor interaktif (Streamlit / visualisasi) | `data-science/streamlit_app.py` + `DashboardPage.jsx` + `StreamlitAnalyticsModal.jsx` |
| `E13` | Indikator bisnis & filter relevan | Filter provenance (`ASLI`/`SINTETIS`), rentang kalender, kategori produk, dan segmen pasar |
| `E14` | Pembaruan data lewat unggah file atau koneksi DB | Koneksi MySQL/PostgreSQL + CSV di `streamlit_app.py` **dan** `st.file_uploader` CSV/Excel + `UploadDataModal.jsx` di Web |
| `E15` | Prioritas data primer & pelabelan data non-primer | Default filter dashboard memprioritaskan data `ASLI`; dataset 500 baris berlabel eksplisit `SINTETIS` |
| `E16` | Integrasi dasbor ke aplikasi web | Tombol *Buka Analitik Lanjutan (Streamlit)* & *Analitik In-App* pada `DashboardPage.jsx` + endpoint `/api/v1/health/streamlit` |
| `E18` | Format data & label sumber/batasan disepakati | 4 label provenance baku (`ASLI`, `SINTETIS`, `SIMULASI`, `PUBLIK`) di `data_dictionary.md`, `dictionary.repo.js`, & `README.md` |
| `E19` | Pelabelan, transformasi, atau feature engineering | Pembuatan fitur tren waktu + siklikal `sin/cos`, kolom `est_kain_mori_meter`, dan pelabelan provenance |
| `E20` | Kamus data lengkap seluruh dataset/tabel | `data-science/data_dictionary.md` dan `dictionary.repo.js` mendokumentasikan 100% dari 13 tabel aktif database |
| `E21` | Pembagian data train/test mencegah kebocoran data | Split kronologis 75% awal latih / 25% akhir uji (`int(n * 0.75)`) di `forecast_service.py` dan `streamlit_app.py` |
| `E23` | Pengembangan model prediksi/forecasting | Model `Ridge(alpha=1.0)` di Scikit-learn untuk `kain_mori_meter`, `lilin_malam_kg`, dan `penjualan_mingguan` |
| `E27` | Integrasi hasil prediksi ke aplikasi web | `Forecast & Rekomendasi Stok` di `DashboardPage.jsx` memanggil `/api/v1/forecast/run` -> FastAPI `/forecast/run` |

---

## 3. Daftar Fitur yang Belum Ada, Parsial, atau Belum Terpenuhi (Jangan Dipaksa Centang `TRUE`)

| Kode / Area | Status Audit | Temuan Kekurangan / Kondisi Aktual di Repo | Tindakan Perbaikan yang Disarankan |
|---|---|---|---|
| `A8`, `A31`, `C9` (akses publik) | **Belum Terpenuhi (Lokal Saja)** | Aplikasi dan FastAPI belum memiliki URL publik aktif (baru berjalan lokal; konfigurasi deploy seperti `frontend/vercel.json` & skrip Supabase sudah siap, namun belum di-deploy ke Vercel/Render/Supabase). | Jalankan migrasi Supabase (`01..05*.sql`), deploy `ai-service` & `backend` ke Render, deploy `frontend` ke Vercel, lalu uji dari ponsel. |
| `A29` | **Belum Terpenuhi** | Folder `.git/` belum ada di root workspace (`Test-Path .git` mengembalikan `False`), sehingga riwayat commit & PR GitHub belum terhubung langsung di folder lokal ini. | Jalankan `git init`, hubungkan ke remote GitHub tim `A26-CS087`, buat branch `main`/`staging`/`feature/*`, lalu push seluruh modul sesuai `.gitignore`. |
| `C8` (`AE 1`) | **Parsial** | Kode & `README.md` membandingkan `config_b_gemini_vision` vs `config_a_tesseract` + fallback, **tetapi** belum ada dataset uji >= 50 foto nota fisik/simulasi tersisih dan tabel metrik kuantitatif F1-score / CER / waktu rata-rata per nota. | Kumpulkan minimal 50 nota uji berlabel JSON ground truth, jalankan skrip evaluasi kedua konfigurasi, lalu catat angka F1/CER nyata ke `README.md`. |
| `C12` (`AE 1`) | **Belum Ada (`FALSE`)** | Tidak ada pemeriksaan/penanganan *class imbalance* (sesuai Project Plan, AE 1 merencanakan klasifikasi kategori TF-IDF + Logistic Regression namun belum dibuat di kode). | Bila tetap ingin mengambil Side Quest ini, latih classifier kategori pengeluaran berlabel, laporkan distribusi kelas, & tangani imbalance jika ada. |
| `C13` (`AE 1`) | **Belum Ada (`FALSE`)** | Tidak ada laporan eksperimen augmentasi gambar (rotasi/blur/kecerahan) atau tuning hyperparameter beserta perbandingan skor sebelum vs sesudah di `README.md`. | Buat skrip evaluasi augmentasi OCR / parameter threshold di `ai-service/` dan dokumentasikan selisih skornya di `README.md`. |
| `C14` (`AE 1/2`) | **Belum Ada (`FALSE`)** | Pengujian `test_ai_service.py` masih bersifat uji fungsional API & guardrail, bukan evaluasi F1-score atau *precision@k* pada *hold-out test set* berlabel. | Evaluasi F1 per field nota (total, tanggal, item) serta *precision@k* retrieval RAG pada dataset uji terpisah dan catat hasilnya di `README.md`. |
| `C15` (`AE`) | **Belum Ada (`FALSE`)** | Tidak ada model tambahan pelengkap seperti klasifikasi sentimen ulasan pelanggan (>= 2 kelas positif/negatif). | Opsional (Side Quest): hanya dikerjakan jika seluruh kewajiban inti dan deploy selesai lebih awal. |
| `C18` (`AE 2`) | **Belum Ada (`FALSE`)** | RAG di `insights_service.py` memakai `TfidfVectorizer` + `cosine_similarity` atas file JSON lokal (`rag_knowledge_base.json`), **bukan** model *embedding* neural + *vector database* (ChromaDB/FAISS/Pinecone/Weaviate). | Jika mengejar Side Quest `C18`, indeks `rag_knowledge_base.json` ke ChromaDB/FAISS dengan model embedding (misal Gemini `text-embedding-004` / SentenceTransformers). |
| `C19` (`AE 2`) | **Parsial** | Mengklasifikasikan 5 intent (`tanya_hpp`, `tanya_margin`, `laporan_keuangan`, `stok_bahan`, `panduan_aplikasi`) + `luar_konteks`, tetapi memakai pencocokan kata kunci (`INTENT_RULES`), **bukan** model klasifikasi AI terlatih. | Tingkatkan dengan model klasifikasi teks ringan (`TfidfVectorizer` + `LogisticRegression`/`LinearSVC`) bila ingin memenuhi definisi model intent berbasis ML. |
| `C26` (`AE 2`) | **Belum Ada (`FALSE`)** | Integrasi kanal pesan Telegram / WhatsApp Cloud API berstatus *stretch goal* dan belum ada di repositori. | Tetap tandai `FALSE` kecuali ada waktu luang setelah demo utama selesai. |
| `E24` (`DS 2`) | **Parsial** | Fitur tren + siklikal `sin/cos` digunakan di `Ridge`, namun belum ada evaluasi kuantitatif membandingkan MAE model **tanpa** feature engineering vs **dengan** feature engineering di `README.md`/`streamlit_app.py`. | Tambahkan selisih MAE/RMSE ablasi fitur (misalnya `LinearRegression(trend)` vs `Ridge(trend + sin/cos)`) di tab Streamlit dan `README.md`. |
| `E25`, `E26` (`DS 2`) | **Parsial / Catatan Jujur** | Evaluasi `forecast_service.py` pada histori 12-periode mencatat `Ridge MAE 8.00 < MA-7 10.96`, **namun** pada 500 baris sintetis di `streamlit_app.py` tercatat `MAE Model ML 108.93 m > MAE Baseline 99.92 m`, serta model kedua (`Prophet` / `RandomForest` / `GradientBoosting`) belum ditambahkan. | Tambahkan model pembanding kedua (`RandomForestRegressor` atau `GradientBoostingRegressor`) beserta feature lag/rolling mean agar evaluasi 500 baris lebih kompetitif dan melengkapi syarat Project Plan. |

> **Catatan Penting Terhadap Excel `[Asah 2026] Worksheet Capstone - A26-CS087.xlsx`:**  
> Pada pengisian worksheet sebelumnya, `A8`, `A29`, `A31`, `C8`, `C19`, `E24`, `E25`, `E26` sempat dicentang `TRUE` dengan asumsi paket deploy & Git sudah dijalankan. Sebelum submisi akhir, tim wajib menyelesaikan deploy publik + `git push` GitHub atau menyesuaikan status centang worksheet agar 100% mencerminkan fakta rilis akhir.

---

## 4. Rekap Perbaikan Teknis yang Diterapkan & Verifikasi Akhir

Selama audit ini, kekurangan teknis yang dapat langsung diperbaiki telah ditangani tanpa mengganggu stabilitas fitur yang berjalan:
1. **`data-science/golden_test_hpp.py`**: Memperluas cakupan kasus uji emas dari **8 menjadi 11 kasus uji** (`>= 10` sesuai Project Plan Bab B.4) dengan menambah kategori **Selendang** (`test_hpp_selendang_batik_sutra_golden`), **Tas Etnik** (`test_hpp_tas_etnik_batik_kulit_golden`), dan guard peringatan margin negatif (`test_hpp_below_cost_margin_alert_golden`).
2. **`data-science/streamlit_app.py`**: Menambahkan `st.file_uploader` CSV/Excel di sidebar terhubung ke `wrangle_transactions_df()` (sanitasi kolom PII otomatis) serta catatan evaluasi & keterbatasan pembagian waktu `75%/25%` di tab *Evaluasi Forecast Bahan Baku*.
3. **Dokumentasi Sumber & README per Modul (`C6` & `B.9`)**: Melengkapi seksi *Daftar Pustaka, Sumber Data & Catatan Keterbatasan* pada `README.md` serta membuat [`frontend/README.md`](../frontend/README.md), [`backend/README.md`](../backend/README.md), [`ai-service/README.md`](../ai-service/README.md), dan [`data-science/README.md`](../data-science/README.md).

### Hasil Eksekusi Pengujian Pasca-Perubahan (29 November 2026)

| Perintah Uji | Cakupan | Hasil Aktual |
|---|---|---|
| `npm --prefix frontend run build` | Build produksi Vite (`frontend/`) | **LULUS** (`120 modules transformed`, `0` error) |
| `npm --prefix backend test` | 17 uji integrasi REST API + XAMPP MariaDB `azrya_batik_db` | **17/17 PASS** (`0` gagal, `0` dilewati) |
| `Push-Location ai-service; .\.venv\Scripts\pytest.exe tests\test_ai_service.py -v; Pop-Location` | Health, Swagger, OCR validation, Forecast, Advisor fallback, & 12 guardrail | **5/5 PASS** |
| `ai-service\.venv\Scripts\pytest.exe data-science\golden_test_hpp.py -v` | 11 golden test HPP (4 kategori produk), WMA, wrangling PII, & 500 baris sintetis | **11/11 PASS** |
| `python -m py_compile` | Pemeriksaan sintaks seluruh modul Python terkait | **LULUS** (`exit code 0`) |
