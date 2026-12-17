# ARCHITECTURE.md: Azrya Batik ERP (WastraTech Dynamics, Tim A26-CS087)

> Dokumen arsitektur berbasis fakta kode per 16 Desember 2026. Seluruh komponen, endpoint, dan tabel di bawah terverifikasi langsung dari source code di monorepo ini.
>
> **Revisi 2.2 (12 Nov 2026):** Arsitektur backend ditetapkan menjadi **2 service**: Node.js Core (BFF, *single writer*) + FastAPI AI & Compute (*stateless*), termasuk pemilahan `data-science/`, keputusan HPP, struktur To-Be, dan rencana deploy IDCloudHost. Detail evaluasi & target ada di §9; detail kontrak internal di `API_CONTRACT_CLEAN_CODE.md` §8.
> **Amandemen 2.3 (12 Nov 2026):** **Opsi B HPP disetujui final** (HPP dihitung Node; `hpp_engine.py` hanya referensi & golden test). Tidak ada perubahan kode karena kondisi saat ini sudah sesuai. Pola deploy dan restrukturisasi folder masih menunggu keputusan.
> **Revisi 2.4 (12 Nov 2026):** Database distandarkan **PostgreSQL 15+ saja** (dual-DB MySQL/XAMPP dihentikan). Skema dikelola migrasi berversi di `backend/database/`; sumber kebenaran data: `docs/DATABASE.md`. Detail teknis: §6.1, §7, §8.1, §9.7–§9.8.
> **Revisi 2.5 (14 Des 2026):** Struktur To-Be §9.7 **diterapkan** (T-F8A-03, ARC-03): `ai-service/app/{api/v1, engines, schemas/}`, `backend/src/clients/computeClient.js`, alias endpoint deprecated dihapus, translator `?`→`$n` dan dependensi warisan MySQL/`google-generativeai` bersih.
> **Revisi 2.6 (16 Des 2026):** Penyelarasan dengan implementasi terbaru: **Modul F F01–F06** (pengguna, ganti sandi, retur, cicilan, notifikasi stok, audit trail) rilis, **18 tabel + 2 view** (migrasi `001..009`), **9 halaman**, seluruh endpoint AI **owner-only**, klien LLM tunggal kompatibel-OpenAI dengan validator semantik anti-placeholder.

## 1. Ringkasan Sistem

**Azrya Batik ERP** adalah platform digitalisasi UMKM batik tulis (Azrya Batik, Probolinggo) yang mencakup: **POS Penjualan**, **Kalkulator HPP dinamis (WMA)**, **Pengeluaran cerdas berbasis OCR nota**, **Dashboard finansial**, **AI Business Advisor (LLM kompatibel-OpenAI + RAG)**, **Forecasting stok bahan baku (Ridge regression)**, **Retur & cicilan penjualan**, **Kelola pengguna**, dan **Master data** (produk, bahan, kamus data, riwayat harga).

Sistem dibangun sebagai **monorepo dengan dua backend service** (bukan microservices penuh): satu SPA frontend, **Node.js Core Service** sebagai satu-satunya entry point/BFF (`/api/v1`) sekaligus *single writer* ke database, dan **FastAPI AI & Compute Service** yang *stateless* (OCR, forecast, RAG, wrangling) yang hanya dipanggil Node melalui `/internal/v1/*`. Aplikasi Streamlit dan generator data sintetis tetap **offline tools** (tidak masuk runtime). Backend berperan sebagai API Gateway ke AI service dan database; frontend tidak pernah memanggil AI service maupun database secara langsung. Detail keputusan: §9.

Pola arsitektur: **Layered Monolith (Express) + Satellite Microservice (FastAPI) + SPA Client-Server**, dengan pola pendukung: Repository pattern, middleware chain (auth → validate → controller), **single database PostgreSQL 15+ dengan migrasi berversi di `backend/database/migrations`**, graceful degradation/fallback berantai (LLM vision → Tesseract → draf lokal), dan provenance labeling (`ASLI`/`SINTETIS`) sesuai kebijakan Zero Sensitive Data.

## 2. Tech Stack

| Komponen | Teknologi | Fungsi Spesifik di Proyek Ini |
|---|---|---|
| **Frontend** (`frontend/`) | React 18.3, React Router 6.30, Vite 5, Tailwind CSS 3.4, Axios | SPA **9 halaman** (`/login`, `/dashboard`, `/pos`, `/pos/history`, `/expenses`, `/hpp`, `/inventory`, `/users`, `/guide`), tema terang berbasis token `DESIGN.md`, RBAC di sisi route (`ProtectedRoute`), sinkronisasi antar-tab via event `azrya:data-updated` |
| **Backend** (`backend/`) | Node.js (CommonJS), Express 4.21, Joi 17, jsonwebtoken 9, bcryptjs 2.4, helmet, morgan, cors, multer, `pg`, swagger-ui-express, xlsx, `ioredis`, S3 client | **Node.js Core Service (BFF) port 4000**: satu-satunya entry point `/api/v1`, Auth/CSRF, RBAC + ownership, *single writer* PostgreSQL (`withTransaction`, `audit_logs`), Redis (cache & rate limit), Object Storage, dan `clients/computeClient` ke FastAPI |
| **AI & Compute Service** (`ai-service/`) | Python, FastAPI 0.115+, Pydantic 2, Pillow, NumPy, scikit-learn, pytesseract, httpx, python-dotenv | **Stateless compute port 8000 (internal-only)**: `/internal/v1/ocr`, `/forecast`, `/insights`, `/chat`, `/wrangle`; mengembalikan hasil terstruktur tanpa menulis DB; dilindungi `X-Internal-Token` |
| **LLM Eksternal** | Provider LLM kompatibel-OpenAI (`LLM_BASE_URL`, default `https://api.dattioai.com/v1`; `LLM_MODEL`, default `deepseek-v4-flash-vision-exp`) | Ekstraksi nota (vision), ringkasan advisor mingguan, dan chat RAG; fallback deterministik saat kuota habis/timeout; kunci dikirim di header `Authorization` |
| **Database** (`backend/database/`) | PostgreSQL 15+ (satu-satunya DB operasional), driver `pg`, migrasi SQL berversi | **18 tabel + 2 view** (15 tabel inti + `sales_returns`, `sales_return_items`, `transaction_payments`); skema dikelola `migrations/001..009` (up/down) + seed idempoten; sumber kebenaran: `docs/DATABASE.md` |
| **Data Science** (`data-science/`) | pandas, NumPy, scikit-learn, Streamlit, pytest | Formula HPP acuan `hpp_engine.py` (11/11 golden test), wrangling, generator 500 baris data sintetis, dashboard analitik port 8501 |
| **Infra/Tools** | PowerShell (`start-dev.ps1`), npm scripts root (`npm run dev:all`), Vercel (`frontend/vercel.json`), Git | Orkestrasi 4 layanan lokal; frontend siap deploy statis Vercel |

## 3. High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Klien"]
        U["Pemilik (owner) / Kasir (cashier)<br/>Browser"]
    end

    subgraph Frontend["Frontend :5173 (Vite SPA, React 18)"]
        Pages["9 Halaman: Login, Laporan (Dashboard AI), POS,<br/>Riwayat Transaksi, Nota Belanja (OCR), HPP Calculator,<br/>Master & Kamus Data, Kelola Pengguna, Panduan"]
        Ctx["AuthContext / ThemeContext / ToastContext"]
        Pages --- Ctx
    end

    subgraph Backend["Backend :4000 (Express REST /api/v1)"]
        MW["Middleware: helmet, CORS allowlist,<br/>JWT authenticate, requireRole, Joi validate,<br/>rate limit login"]
        Routes["Routes: auth, dashboard, products, materials, prices,<br/>hpp, transactions (+returns/payments), expenses,<br/>forecasts, ai, users, audit-logs, dictionary, health"]
        Services["Services + Repositories<br/>(pattern berlapis)"]
        MW --> Routes --> Services
    end

    subgraph AIService["AI & Compute :8000 (FastAPI, internal-only)"]
        OCR["/internal/v1/ocr<br/>Pillow + LLM vision / Tesseract"]
        FC["/internal/v1/forecast<br/>Ridge vs Moving Average"]
        INS["/internal/v1/insights, /chat<br/>RAG TF-IDF + intent + LLM"]
        WR["/internal/v1/wrangle<br/>validasi & normalisasi impor"]
    end

    subgraph Offline["Offline tools (tidak masuk runtime)"]
        ST["Streamlit :8501 (analitik)"]
        GEN["Generator data sintetis"]
        GT["Golden test HPP (CI)"]
    end

    Gemini["LLM provider (OpenAI-compatible)<br/>default: DattioAI deepseek-v4-flash-vision-exp"]

    subgraph Data["Data & Analitik"]
        DB[("PostgreSQL 15+ (single DB)<br/>migrasi: backend/database<br/>18 tabel + 2 view")]
        Streamlit["Streamlit :8501 (opsional)"]
        XLSX["Unggah XLSX / CSV"]
        R[("Redis :6379<br/>cache + security (DB terpisah)")]
    end

    U -->|HTTPS| Pages
    Pages -->|HTTPS, cookie HttpOnly + CSRF /api/v1| MW
    Services -->|computeClient + X-Internal-Token| AIService
    Services -->|cache & rate limit| R
    OCR --> Gemini
    INS --> Gemini
    Services -->|SQL $n via pg Pool| DB
    Pages -.->|iframe/modal| Streamlit
    U -->|XLSX| XLSX
    XLSX -->|POST /dashboard/upload-data| Services
```


## 4. Struktur Direktori & Pemetaan Modul

```
WastraTech-Dynamics/
├── frontend/                 # SPA React 18 + Vite + Tailwind (port 5173)
│   └── src/
│       ├── pages/            # 9 halaman: LoginPage, DashboardAiPage (Laporan),
│       │                     #   PosPage, PosHistoryPage, ExpensesOcrPage,
│       │                     #   HppCalculatorPage, InventoryPage, UsersPage, GuidePage
│       ├── components/       # AppShell + Sidebar/Navbar/Footer, modal (OCR, transaksi,
│       │                     #   inventory, receipt print, Streamlit, upload data), ErrorBoundary
│       ├── features/         # per domain: pos/, expenses/, hpp/, inventory/, dashboard/,
│       │                     #   users/, guide/ (konten Panduan Pengguna)
│       ├── hooks/            # useAuth (sesi cookie+CSRF), useToast, useStockAlerts
│       └── services/         # apiClient.ts (axios + cookie + CSRF + peta error),
│                             #   *Service.ts per domain, mockData.ts (mode demo)
├── backend/                  # Express REST API (port 4000, CommonJS)
│   ├── src/
│   │   ├── app.js            # Komposisi middleware + pemasangan semua route + health check
│   │   ├── server.js         # Bootstrap: cek DB lalu listen
│   │   ├── config/           # env.js (validasi JWT_SECRET produksi), db.js (PostgreSQL Pool
│   │   │                     #   + withTransaction), swagger.js (spec OpenAPI manual)
│   │   ├── routes/           # 8 file route: auth, dashboard, product, material, hpp,
│   │   │                     #   transaction, expense, ai
│   │   ├── controllers/      # 9 controller (req/res shaping, panggil service)
│   │   ├── services/         # 8 service: logika bisnis (auth, transaction, expense/OCR,
│   │   │                     #   hpp, dashboard, ai, material, product)
│   │   ├── repositories/     # 8 repo: akses SQL murni per domain (user, product, material,
│   │   │                     #   expense, hpp, transaction, ai, dictionary)
│   │   ├── middleware/       # auth.js (JWT + RBAC + token_version), validate.js (Joi),
│   │   │                     #   ownership.js (24 jam), idempotency.js, csrf.js,
│   │   │                     #   rateLimit.js (Redis), errorHandler.js
│   │   ├── validators/       # skema Joi per domain
│   │   ├── clients/          # computeClient.js (HTTP ke /internal/v1 + retry idempoten)
│   │   └── utils/            # hppCalculator.js (formula HPP), response.js (envelope sukses/error)
│   ├── scripts/seed-users.js # Seed/upsert akun bcrypt cost 12
│   ├── database/             # config.js, migrate.js, migrations/001..009, seeds/seed.js
│   └── tests/                # integration, hardening, kpi-regression, users, auth-password,
│                             #   sales-returns, transaction-payments, stock-alerts, audit-trail,
│                             #   dashboard-period-wib, products-catalog
├── ai-service/               # FastAPI (port 8000, internal-only)
│   ├── app/
│   │   ├── main.py           # Entrypoint + CORS + middleware X-Request-ID (/health publik)
│   │   ├── config.py         # Dataclass Settings + dotenv
│   │   ├── api/v1/           # Router /internal/v1: ocr, forecast, insights, chat, wrangle, health
│   │   ├── core/             # security.py (X-Internal-Token)
│   │   ├── engines/          # Algoritma murni: ocr, forecast (Ridge), rag, wrangling
│   │   ├── services/         # Orkestrasi: ocr_service, forecast_service, insights_service,
│   │   │                     #   gemini_client (REST httpx kompatibel-OpenAI, LLM_* env)
│   │   ├── schemas/          # Kontrak Pydantic per domain + __init__ re-export
│   │   └── data/rag_knowledge_base.json  # Basis pengetahuan RAG
│   └── tests/test_ai_service.py          # pytest: OCR, forecast, insights anti-placeholder,
│                             #   guardrail out-of-context, pemetaan upstream
├── data-science/             # hpp_engine.py, golden_test_hpp.py, wrangling.py,
│                             #   generate_synthetic_data.py, streamlit_app.py, data_dictionary.md
├── database/                 # DIDEPREKASI (historis; skema aktif: backend/database/)
│   ├── xampp/                # Histori MySQL (01..04) - tidak dipakai runtime
│   └── supabase/             # Histori PostgreSQL/RLS (01..05) - referensi
├── laporan/                  # Audit kesesuaian fitur & bukti test (screenshot, evidence map)
├── start-dev.ps1             # Launcher 4 layanan (deteksi port, skip yang sudah jalan)
└── package.json              # Script root: dev:all, dev:core, test:backend, test:ai, test:ds
```

**Tanggung jawab lapisan backend** (satu arah): `routes` (definisi endpoint + middleware) → `controllers` (HTTP envelope) → `services` (aturan bisnis: timezone WIB, status pembayaran, guard jual di bawah HPP, orkestrasi AI) → `repositories` (SQL) → `config/db.js` (Pool `pg`, helper `withTransaction`). Semua respons dibungkus envelope seragam `{status, message, code, data}` oleh `utils/response.js`.

**Database & migrasi (Revisi 2.5):** skema PostgreSQL dikelola di `backend/database/` (`config.js`, `migrate.js`, `migrations/001..009`, `seeds/seed.js`, `README.md`). Folder `database/` di root **dideprekasi** (referensi historis MySQL/Supabase); sumber kebenaran data adalah [`DATABASE.md`](DATABASE.md).

## 5. Alur Kerja Utama (Core Flows)

### 5.1 Autentikasi + Transaksi POS (dengan guard HPP)

```mermaid
sequenceDiagram
    actor U as Kasir/Pemilik
    participant FE as React SPA (PosPage)
    participant BE as Express /api/v1
    participant RL as rateLimit.js (Redis)
    participant DB as PostgreSQL 15+

    U->>FE: Email + password
    FE->>BE: POST /auth/login (cookie HttpOnly + CSRF)
    BE->>RL: Cek 10 gagal/akun & 30 gagal/IP per 15 menit (Redis)
    RL-->>BE: Lolos (atau 429 RATE_LIMITED)
    BE->>BE: Joi validate, bcrypt.compare<br/>(dummy hash bila email tak ada, anti user-enumeration)
    BE->>DB: SELECT users BY email
    BE-->>FE: 201 Set-Cookie azrya_session (JWT HS256 12h) + csrf_token
    FE->>FE: csrf_token disimpan di memori (tidak ada token di localStorage)

    U->>FE: Checkout keranjang (item, qty, harga, status bayar)
    FE->>BE: POST /transactions (cookie + X-CSRF-Token + Idempotency-Key)
    BE->>BE: authenticate: verify JWT + cek token_version & is_active di DB
    BE->>BE: Joi validate createTransactionSchema
    BE->>DB: Lookup produk + hpp_unit_snapshot per item
    BE->>BE: Hitung total, total_hpp, laba_kotor;<br/>jika harga < HPP & tanpa confirm_below_hpp → 400 + rincian rugi
    BE->>BE: resolvePaymentAmounts: lunas / DP (default 50%) / belum_bayar, tanggal WIB
    BE->>DB: withTransaction: INSERT transactions + transaction_items<br/>(snapshot HPP per item), kode TRX-YYYY-xxxxxx, audit_logs
    BE-->>FE: 201 {transaction, below_hpp_warning}
    FE->>FE: emitDataUpdated('transactions') → refresh antar-tab + cetak struk
```

Catatan lanjutan POS:
- **Ubah status & pelunasan (UC-P04/F04):** `PATCH|PUT /transactions/:id/status` mengubah status; `POST /transactions/:id/payments` mencatat cicilan di `transaction_payments` (nominal > 0 dan ≤ sisa tagihan), menurunkan `sisa_tagihan`, dan otomatis menjadi `lunas` bila sisa 0.
- **Retur parsial (UC-F03, owner):** `POST /transactions/:id/returns` memvalidasi `qty_retur ≤ qty − Σ retur sebelumnya`, mengembalikan stok, serta menulis `sales_returns`/`sales_return_items` dengan snapshot harga & HPP + audit; transaksi asli tidak diubah.
- **Hapus transaksi** (`DELETE /transactions/:id`, owner) memulihkan stok produk secara atomik dan ditolak 409 bila transaksi sudah memiliki dokumen retur (FK `RESTRICT`).

### 5.2 Pengeluaran OCR Nota (rantai fallback 3 tingkat)

```mermaid
sequenceDiagram
    actor U as Pengguna
    participant FE as OcrExpensesPage
    participant BE as Express /expenses
    participant AI as FastAPI /internal/v1/ocr
    participant G as Provider LLM vision / Tesseract
    participant DB as Database

    U->>FE: Unggah foto nota (JPG/PNG/WEBP ≤ 5 MB)
    FE->>BE: POST /expenses/scan (multipart, multer memoryStorage)
    BE->>BE: Validasi mime + ukuran file
    loop 2 pass × kandidat URL (127.0.0.1 ↔ localhost, timeout 4-8 s)
        BE->>AI: fetch multipart /internal/v1/ocr (X-Internal-Token)
        AI->>AI: Pillow: auto-orient → grayscale → denoise → autocontrast → resize ≤1600px
        AI->>G: LLM vision terstruktur (JSON) bila LLM_API_KEY ada
        G-->>AI: Item + confidence per baris
        AI-->>BE: {toko, tanggal, items, confidence, perlu_verifikasi}
    end
    alt AI service aktif
        BE-->>FE: Hasil OCR (is_fallback: false)
    else AI timeout/nonaktif
        BE->>BE: draf fallback terstruktur<br/>code OCR_LOW_CONFIDENCE, confidence 45-55
        BE-->>FE: Draf (is_fallback: true) → pengguna wajib koreksi
    end
    U->>FE: Verifikasi baris bertanda "Perlu dicek" (<75%)
    FE->>BE: POST /expenses (payload terkoreksi)
    BE->>DB: withTransaction: INSERT expenses + material_prices,<br/>rekalkulasi harga_rata_rata_tertimbang (WMA), INSERT ocr_logs, audit_logs
    BE-->>FE: 201 expense tersimpan (sumber: ocr, status menunggu approve bila dari kasir)
```

Alur pendukung lain:
- **Ringkasan mingguan (UC-D04):** `POST /ai/insights/generate` (owner) → backend mengagregasi metrik live dari 4 repo → `POST /internal/v1/insights` → LLM (prompt versi `azrya-weekly-v4`) → **validasi semantik + 1× retry** → fallback deterministik bila gagal → simpan `ai_insights` hanya bila lolos validasi.
- **Forecast stok (UC-D03):** `POST /forecasts/run` (owner) → `POST /internal/v1/forecast` → Ridge regression vs Moving Average → UPSERT `forecasts` pada unique scope `(target, periode, data_origin)` (migrasi 010) → respons dibaca ulang via `DISTINCT ON (target)` sehingga 1 target = 1 kartu; status dihitung server (`estimasi_penjualan` untuk omzet, `Habis`/`Perlu Restock`/`Aman` untuk bahan).
- **HPP dinamis (UC-H01/H02):** `POST /hpp/calculate` → WMA dari `materials` → `hppCalculator.js`: biaya bahan × susut × jumlah celup + penyusutan alat + target margin `m_target` → harga saran → simpan resep + snapshot ke `products.hpp_unit_snapshot`.
- **Kelola pengguna & sesi (UC-F01/F02):** `POST /users`, `PATCH /users/:id/status`, `POST /users/:id/reset-password`, `POST /auth/password`; setiap perubahan menaikkan `token_version` sehingga sesi lama ditolak 401.

## 6. Desain Data & API

### 6.1 Entitas Database (18 tabel + 2 view)

Sumber kebenaran lengkap (kolom, constraint, indeks, normalisasi): [`docs/DATABASE.md`](DATABASE.md). Skema dikelola migrasi `backend/database/migrations/001..009` (up/down) dan seed idempoten.

| Tabel | Fungsi | Relasi Kunci |
|---|---|---|
| `users` | Akun owner/cashier, `password_hash` bcrypt, `is_active` | Dipakai FK `created_by` di expenses & transactions |
| `products` | Katalog (kode unik, kategori ENUM, stok, `hpp_unit_snapshot`, `image_url`) | 1 produk → N `hpp_recipes`, N `transaction_items` |
| `materials` | Master bahan baku + `harga_rata_rata_tertimbang` (WMA) + stok minimum | 1 bahan → N `material_prices`, N `hpp_recipe_items` |
| `expenses` | Pengeluaran (`sumber: manual/ocr`, `status_verifikasi`, `bukti_url`) | FK opsional ke users; 1 expense → N `material_prices`, N `ocr_logs` |
| `material_prices` | Riwayat harga belanja per satuan (input WMA) | FK `material_id` (CASCADE), `expense_id` (SET NULL) |
| `hpp_recipes` / `hpp_recipe_items` | Resep HPP per produk (yield, susut, celup, biaya, snapshot) | FK products (CASCADE) / materials (RESTRICT) |
| `transactions` | Penjualan POS anonim (segmen, total, total_hpp, laba_kotor, status bayar lunas/DP/belum) | FK `created_by` users; 1 → N `transaction_items` |
| `transaction_items` | Detail item terjual + `hpp_snapshot` | FK transactions (CASCADE), products (RESTRICT) |
| `ocr_logs` | Hasil ekstraksi OCR (`hasil_json`, confidence, `model_config`, koreksi pengguna) | FK `expense_id` SET NULL |
| `ai_insights` | Ringkasan advisor mingguan (`isi_json`, status success/fallback) | Mandiri, indexed per periode |
| `forecasts` | Prediksi stok/penjualan (target, MAE, RMSE, `model_version`) | Mandiri |
| `chat_logs` | Riwayat asisten RAG (intent, jawaban, `ditolak_luar_konteks`) | FK `user_id` SET NULL |
| `audit_logs` | Jejak aksi finansial/destruktif: `actor_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `ip`, `created_at` | FK `actor_id` users; hanya Pemilik dapat membaca; retensi 1–2 tahun |
| `idempotency_keys` | Kunci idempotensi `POST /transactions` & `POST /expenses`: `user_id`, `key`, `request_hash`, `status`, `response_json`, `expires_at` | UNIQUE (`user_id`, `key`); pembersihan berkala |
| `v_financial_summary_monthly`, `v_material_stock_alerts` | View ringkasan bulanan & alert stok | Di Supabase memakai `security_invoker = true` |
| `sales_returns` / `sales_return_items` | Dokumen retur penjualan parsial (`kode_retur`, snapshot harga/HPP per baris) | FK `transaction_id` **RESTRICT**, `transaction_item_id` **RESTRICT**, `product_id` **RESTRICT** |
| `transaction_payments` | Riwayat cicilan piutang (nominal, metode, catatan, pencatat) | FK `transaction_id` **CASCADE**, `created_by` **SET NULL** |

Kebijakan data: label provenance `data_origin ENUM('ASLI','SINTETIS')` di tabel operasional, nama pelanggan anonim (`nama_pelanggan_anonim`), tanpa data pribadi sensitif (Zero Sensitive Data).

### 6.2 Endpoint API Inti (prefix `/api/v1`)

| Domain | Endpoint | Akses |
|---|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/password` | Publik / sesi sendiri |
| Dashboard | `GET /dashboard/summary`, `POST /dashboard/upload-data` (XLSX/CSV) | owner |
| Produk | CRUD `/products`, `POST /products/upload-image` (≤3 MB) | baca: semua; tulis: owner |
| Bahan | CRUD `/materials`, `GET /materials/:id/prices`, `POST /materials/:id/prices`, CRUD `/prices/:id` | baca: semua; tulis: owner |
| HPP | `POST /hpp/calculate`, CRUD `/hpp/recipes` | calculate/recipes: owner; lihat: semua |
| Transaksi | CRUD `/transactions`, `PATCH/PUT /transactions/:id/status` | semua login; delete: owner; edit/status mengikuti ownership 24 jam |
| Retur penjualan | `GET/POST /transactions/:id/returns` | create: owner; baca: semua login |
| Cicilan piutang | `GET/POST /transactions/:id/payments` | create: owner & kasir (idempotent) |
| Pengeluaran | CRUD `/expenses`, `POST /expenses/scan` (OCR), `POST/GET /expenses/:id/receipt` | semua login; approve/delete: owner |
| AI | `GET /forecasts`, `POST /forecasts/run`, `GET/POST /ai/insights(/generate)`, `GET /ai/chat/history`, `POST /ai/chat` | **owner-only** (forecast, insight, chat, riwayat) |
| Pengguna | CRUD `/users`, `PATCH /users/:id/status`, `POST /users/:id/reset-password` | owner |
| Audit & kamus | `GET /audit-logs`, `GET /dictionary` | owner; kamus semua login |
| Health | `GET /health`, `GET /health/ai`, `GET /health/streamlit`, Swagger `/api/v1/docs` | publik (streamlit owner) |

Kontrak error seragam: kode mesin (`VALIDATION_ERROR`, `UNAUTHORIZED`, `RATE_LIMITED`, `FORBIDDEN`, `CONFLICT`, `AI_TIMEOUT`, `AI_QUOTA_EXCEEDED`, `OCR_LOW_CONFIDENCE`) dipetakan ke pesan + langkah pemulihan di `frontend/src/lib/api.js`.

**Kontrak lengkap & konvensi clean code** (envelope, pagination, DTO, error field-level, struktur lapisan, aturan FE): lihat [`API_CONTRACT_CLEAN_CODE.md`](API_CONTRACT_CLEAN_CODE.md).

### 6.3 Manajemen Environment Variable

| Layanan | File | Variabel Kunci |
|---|---|---|
| Backend | `backend/.env` | `PORT`, `NODE_ENV`, `DATABASE_URL` (wajib, PostgreSQL 15+), `PG_SSL`, `PG_POOL_MAX`, `JWT_SECRET` (wajib ≥32 karakter di produksi), `JWT_EXPIRES_IN` (12h), `LOGIN_RATE_LIMIT_*`, `SEED_*` (kredensial awal), `COMPUTE_SERVICE_URL`, `AI_REQUEST_TIMEOUT_MS`, `STREAMLIT_URL`, `CORS_ORIGIN` |
| Frontend | `frontend/.env` | `VITE_API_BASE_URL`, `VITE_STREAMLIT_URL`, `VITE_DEMO_MODE` (default `false`; `true` hanya untuk demo tanpa backend) |
| AI Service | `ai-service/.env` | `PORT`, `INTERNAL_API_TOKEN`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` (default `deepseek-v4-flash-vision-exp` di `https://api.dattioai.com/v1`), `AI_TIMEOUT_SECONDS`, `OCR_CONFIDENCE_THRESHOLD` (75), `ALLOWED_ORIGINS`. Nama `GEMINI_*` masih dibaca sebagai kompatibilitas mundur. |
| Data Science | `data-science/.env` | `DATABASE_URL` (baca-saja untuk analitik lokal) |

Semua `.env` di-gitignore (hanya `.env.example` yang ter-commit). Deploy: frontend statis via Vercel (`vercel.json` rewrite SPA); rencana backend + AI service ke Render dan database ke Supabase. **[Perlu Konfirmasi]** Belum ada bukti deployment aktif ke Vercel/Render/Supabase di repo (laporan audit menyatakan masih berjalan lokal).

## 7. Integrasi & Keamanan

- **Autentikasi**: sesi memakai **cookie `HttpOnly; Secure; SameSite=Strict`** (bukan `localStorage`), JWT HS256 12 jam, secret acak per-start di dev; produksi menolak `JWT_SECRET` < 32 karakter. Proteksi CSRF: token double-submit + verifikasi `Origin`. Pencabutan sesi: `users.token_version` (denylist `jti` di Redis) dinaikkan saat logout, ganti sandi, nonaktif akun, atau ubah role. Password `bcryptjs` (seed cost 12). Anti user-enumeration: dummy bcrypt hash saat email tidak ditemukan agar timing konsisten.
- **Otorisasi**: RBAC 2 peran (`owner`, `cashier`). Backend: middleware `authenticate` (verify token + cek `is_active` di DB setiap request), `requireRole('owner')`, dan **object-level policy** (`created_by` + batas waktu edit 24 jam untuk kasir; di luar itu wajib Approve Pemilik). Frontend: `ProtectedRoute allowedRoles` + redirect berbasis peran.
- **Rate limiting login & endpoint berat**: login 10/akun & 30/IP per 15 menit; **OCR 10/menit, AI generate 5/menit, chat 20/menit, impor 3/jam, upload 20/jam per akun**. Store di **Redis** (bukan in-memory) agar konsisten multi-instance; header `Retry-After` + `X-RateLimit-*`; mekanisme gagal **fail-closed** untuk kontrol keamanan.
- **Validasi input**: Joi di setiap route mutasi (`stripUnknown: true`, `abortEarly: false`), batas upload multer (produk 3 MB, OCR/XLSX 5 MB, mime allowlist), validasi ulang di service layer (tanggal WIB, DP < total, harga ≥ HPP kecuali konfirmasi eksplisit).
- **Header & CORS**: helmet (dengan `crossOriginResourcePolicy: cross-origin` untuk gambar `/uploads`), CORS allowlist: origin localhost bebas + `CORS_ORIGIN` env, kredensial aktif.
- **Database**: PostgreSQL 15+ satu-satunya DB; parameterized query `$n` di repository (placeholder `?` hanya sisa transisi di `config/db.js`, dihapus setelah konversi penuh); `withTransaction` untuk operasi multi-tabel (POS, expense+WMA, delete dengan pemulihan stok); skema via migrasi `backend/database/migrations` (up/down); RLS opsional bila memakai Supabase; sumber kebenaran: `docs/DATABASE.md`.
- **AI service**: **internal-only** (`127.0.0.1`/Docker network, port 8000 tidak dibuka), wajib header `X-Internal-Token` (secret env) pada setiap request; klien LLM tunggal `services/gemini_client.py` memanggil `{LLM_BASE_URL}/chat/completions` dengan kunci di header `Authorization` (bukan query string), `max_tokens` terbatas, dan **stripping blok ` thinking`** sebelum parsing JSON; timeout berantai (fetch/axios → FastAPI `AI_TIMEOUT_SECONDS` → provider timeout) dengan fallback deterministik; RAG menolak pertanyaan luar konteks (12 skenario guardrail).
- **Storage & upload**: object storage S3-compatible (iDCloudhost). Bucket katalog **public-read hanya untuk thumbnail**; **bukti nota privat** dengan presigned GET ≤ 5 menit. Validasi magic bytes + mime + 3 MB (gambar) / 5 MB (nota), nama UUID, `sharp` men-strip EXIF sebelum simpan. Object lama dihapus setelah object baru terverifikasi; pekerja harian membersihkan orphan/temp file.
- **Impor XLSX**: batas 10.000 baris, 30 kolom, dekompresi 50 MB, satu sheet; parse berbatas 30 detik & memori; baris diimpor per chunk 500; pelanggaran → 422 `VALIDATION_ERROR`.

## 8. Audit Ringan & Rekomendasi

### 8.1 Potensi Bottleneck / Technical Debt

1. **Rate limiter** — **selesai (Revisi 2.5/T-F8A-01):** store Redis (`config/redis.js`), login 10/akun & 30/IP, plus limit per route (OCR, AI, chat, impor, upload) dengan `fail-closed` untuk kontrol keamanan.
2. **Agregasi AI** — **selesai (T-F8A-02):** `buildLiveContextMetrics` memakai `getDashboardAggregates`/`getExpenseAggregates` (GROUP BY di SQL), bukan memuat ratusan baris mentah.
3. **Adaptor SQL `toPgPlaceholders`** — **selesai (Revisi 2.5 / T-F8A-03):** dual-DB MySQL dihapus, seluruh repository memakai `$n`, penerjemah `?`→`$n` dicabut dari `config/db.js`.
4. **Permukaan auth** — **selesai (C-01/C-02):** sesi cookie `HttpOnly` + CSRF + `token_version`; AI service internal-only (`127.0.0.1:8000` + `X-Internal-Token`); kunci LLM dikirim di header `Authorization`, bukan query string.
5. **Duplikasi & drift potensial** — **selesai (Revisi 2.5 / T-F8A-03):** OpenAPI publik dibangkitkan dari Joi, `app/schemas.py` dipecah per domain, algoritma murni di `app/engines/`, dependensi `google-generativeai` dihapus.
6. **Sisa risiko yang masih terbuka:** kualitas output LLM bergantung provider eksternal (dimigasi validator semantik + retry + fallback deterministik), dan `data-science/` tools tetap dijalankan manual di luar runtime.

### 8.2 Saran Perbaikan (status terkini)

1. **Agregasi dashboard/advisor di SQL** — **diterapkan (T-F8A-02)**: `getDashboardAggregates`/`getExpenseAggregates` memakai GROUP BY; `v_financial_summary_monthly` tersedia untuk laporan.
2. **Rate limiter terbagi + autentikasi internal** — **diterapkan**: Redis (`noeviction` untuk kontrol keamanan) dan `X-Internal-Token` pada semua `/internal/v1/*`.
3. **Kirim kunci LLM via header** — **diterapkan** (`Authorization: Bearer`), dependensi `google-generativeai` dihapus, klien tunggal `gemini_client.py`.
4. **Satu sumber kontrak API** — **diterapkan**: OpenAPI dibangkitkan dari Joi (`backend/scripts/generate-openapi.js`) + tipe FE generated + CI kontrak 4 sisi.
5. **Perkuat sesi frontend** — **diterapkan**: cookie `HttpOnly` + CSRF double-submit, idle timeout per peran, `token_version` untuk revoke; tidak ada token di `localStorage`.
6. **Kualitas output AI** — tambahkan validasi semantik + retry + fallback deterministik di setiap endpoint LLM (ringkasan mingguan sudah; OCR/chat memakai guardrail yang sama).

### 8.3 Keputusan Hasil Security Review (Revisi 2.1, 12 Nov 2026)

Perubahan desain berikut sudah **diterapkan di dokumen ini** (status temuan di `SECURITY_DESIGN_AUDIT.md` menjadi Resolved):

| ID | Keputusan | Lokasi |
|---|---|---|
| C-01 | AI service internal-only + `X-Internal-Token`; port 8000 tidak dibuka | §7 bullet AI; USE_CASE §8.5 |
| C-02 | Cookie `HttpOnly` + CSRF; `token_version` untuk revoke (logout/ganti sandi/nonaktif/role) | §7 bullet Autentikasi |
| H-01 | Object-level policy `created_by` + batas 24 jam; di luar itu wajib Approve Pemilik | §7 bullet Otorisasi; USE_CASE §2.1 |
| H-02 | Tabel `audit_logs` + kewajiban pencatatan aksi finansial/destruktif | §6.1; USE_CASE §1.2 butir 12 |
| H-03 | Rate limit per route (OCR/AI/impor/upload) berbasis Redis + `fail-closed` | §7 bullet Rate limiting |
| H-04 | Thumbnail publik, bukti nota privat + presigned ≤ 5 menit, strip EXIF | §7 bullet Storage & upload |
| H-05 | Batas baris/kolom/dekompresi/timeout impor XLSX | §7 bullet Impor XLSX |
| CACHE-03 | Data cache fail-open; kontrol keamanan fail-closed | §7 Rate limiting |
| ENV-01 | Validasi env fail-fast saat startup | §7 Autentikasi (JWT_SECRET) + USE_CASE §8.5 |

Temuan Medium/Low lainnya (M-01…M-10, CACHE-01/02/04/05, ENV-02/03/04, L-01…L-05) berstatus **Open** dan dijadwalkan pada P1/P2.

---

*Dokumen ini dihasilkan dari analisis statis source code: `frontend/src`, `backend/src`, `ai-service/app`, `data-science`, `database/xampp`, `database/supabase`, serta file konfigurasi root. Tidak ada file source code yang diubah.*

---

## 9. Arsitektur To-Be: Dua Backend Service (Revisi 2.2)

> **Status:** usulan desain final, menunggu persetujuan restrukturisasi folder/kode. Tidak ada file yang dipindah/dibuat pada revisi ini.

### 9.1 Evaluasi Kritis: Modular Monolith Core + Satellite Compute

| Aspek | Penilaian |
|---|---|
| **Kesesuaian skala** | Satu VPS IDCloudHost (2–4 vCPU, PM2.2) tidak ekonomis untuk banyak service. Dua service memberi isolasi beban Python/ML tanpa biaya koordinasi N service. |
| **Isolasi kegagalan** | OCR/forecast/RAG yang berat atau crash tidak mematikan POS/HPP karena proses terpisah; sebaliknya Node tetap menjadi *single writer* sehingga transaksi tidak pernah terbelah antar-service. |
| **Kesederhanaan transaksi** | Semua operasi multi-tabel (`withTransaction`, stok, ownership, audit) tetap di Node. Tidak ada transaksi terdistribusi atau saga. |
| **Kontrak** | Satu kontrak publik (`/api/v1`) untuk frontend; satu kontrak internal (`/internal/v1`) untuk compute. Frontend tidak pernah memanggil FastAPI. |
| **Biaya operasional** | Dua proses + Redis + Nginx pada satu VPS; observability cukup dengan `X-Request-ID` dan log JSON, tanpa service mesh/tracing cluster. |
| **Kapan TIDAK cocok** | Bila ke depan butuh multi-tenant/multi-cabang dengan tim terpisah, atau autoscaling independen per domain. Saat itu, pemecahan Core menjadi service domain dapat dipertimbangkan. |

**Kesimpulan:** pola 2 service adalah pilihan *right-sized*; memecah POS/HPP/Master menjadi microservice terpisah akan menambah kompleksitas tanpa manfaat pada skala UMKM ini.

### 9.2 Pemilahan `data-science/`: Runtime vs Offline

| Komponen | Keputusan | Alasan |
|---|---|---|
| `hpp_engine.py` | **Referensi & golden test (offline)**; **tidak** dipanggil runtime | Formula HPP dihitung Node (Opsi B, §9.3) agar alur inti tetap hidup tanpa FastAPI; engine Python menjaga paritas lewat 11/11 golden test |
| `golden_test_hpp.py` | **Offline / CI** | Mengunci paritas `hppCalculator.js` ↔ `hpp_engine.py`; bukan beban runtime |
| `wrangling.py` | **Runtime FastAPI** (`/internal/v1/wrangle`) untuk validasi/normalisasi impor besar | CPU-bound, cocok di Python; Node tetap pemilik validasi Joi & penulisan DB |
| `generate_synthetic_data.py` | **Offline** | Alat pengembangan/demo; tidak dibutuhkan produksi |
| `streamlit_app.py` | **Offline analytics** (:8501, opsional) | Dashboard interaktif berat; tidak boleh menambah attack surface runtime inti |
| `data_dictionary.md` | **Dokumentasi** | Kamus disajikan Node (`GET /dictionary`); bukan runtime Python |

**Prinsip:** runtime FastAPI ramping (hanya dependensi OCR/ML yang dipakai) dan tidak memiliki kredensial DB; alat eksperimen tetap di luar image produksi.

### 9.3 Keputusan HPP: Opsi A (FastAPI) vs Opsi B (Node)

| Kriteria | Opsi A — `hpp_engine.py` via FastAPI | Opsi B — `hppCalculator.js` di Node |
|---|---|---|
| **PRD §2.2 T3 (FastAPI mati)** | Alur HPP **lumpuh**; butuh fallback Node → duplikasi tetap ada | **100% berjalan**; FastAPI tidak terlibat |
| **Latensi** | +1 network hop (5–50 ms) untuk setiap preview/penyimpanan resep | Lokal, deterministik |
| **Paritas formula** | Satu engine, tetapi Node tetap butuh nilai untuk snapshot POS | Dijaga `golden_test_hpp.py` 11/11 di CI |
| **Kompleksitas** | Dua sumber kebenaran bila fallback dipasang | Satu implementasi runtime + satu referensi uji |
| **Deployment** | HPP bergantung pada uptime FastAPI | Tidak ada dependensi tambahan |

**Rekomendasi utama: Opsi B** — Node tetap menghitung HPP; FastAPI fokus OCR, forecast, RAG, wrangling. `hpp_engine.py` dipertahankan sebagai referensi & golden test. **Status: DISETUJUI (12 Nov 2026)** — Opsi B menjadi keputusan final; paritas dijaga 11/11 golden test di CI. Tidak ada perubahan kode karena `hppCalculator.js` sudah menjadi mesin runtime.

### 9.4 Penyelesaian Technical Debt §8.1

| Debt (lama) | Penyelesaian pada arsitektur 2 service |
|---|---|
| Rate limiter in-memory (poin 1) | Rate limit per route di **Redis**; `fail-closed` untuk kontrol keamanan (§7) |
| Agregasi AI memuat data ke memori (poin 2) | Agregasi dashboard dipindah ke SQL di Node; FastAPI hanya menerima payload agregat/terbatas untuk forecast/RAG |
| Adaptor `?`→`$n` rapuh (poin 3) | Query tetap di repository Node; uji integrasi dua dialek + batasi SQL dinamis |
| AI tanpa auth + JWT `localStorage` + kunci LLM di query string (poin 4) | AI internal-only + `X-Internal-Token`; cookie+CSRF+`token_version`; kunci LLM via header `Authorization` |
| Duplikasi `inferMaterialCategory` (poin 5) | **Satu pemilik: Node**. FastAPI menerima `kategori_bahan` yang sudah dinormalisasi di payload |
| Duplikasi fallback OCR (poin 5) | **Satu pemilik: Node** memutuskan fallback (LLM vision → Tesseract → draf lokal); FastAPI hanya melaporkan `confidence`/`engine` |
| Schema drift Joi ↔ Pydantic ↔ Swagger (poin 5) | OpenAPI dari Joi menjadi sumber; kontrak internal `/internal/v1` memiliki skema Pydantic eksplisit; CI membandingkan keduanya (`API_CONTRACT_CLEAN_CODE.md` §7–§8) |
| `google-generativeai` tak terpakai | Dihapus dari runtime image; hanya `httpx` yang dipakai (P1) |
| Beban impor/OCR pada PM2 single-process | Batas impor (10.000 baris/50 MB/30 dtk) + `wrangle` di FastAPI; opsi worker Node (P1) |

### 9.5 Service Boundary & Single Writer Principle

| Tanggung jawab | Node.js Core (BFF) | FastAPI AI & Compute |
|---|---|---|
| Auth, CSRF, `token_version`, RBAC, ownership | **Pemilik** | — (tidak tahu user) |
| Tulis PostgreSQL (`withTransaction`, stok, audit) | **Satu-satunya writer** | **Tidak boleh** akses DB |
| Redis | Cache data & rate limit | — |
| Object Storage (S3) | Pemilik upload/presigned | — |
| OCR/forecast/RAG/wrangling | Orkestrasi + validasi + fallback | **Stateless compute** |
| Kontrak publik `/api/v1` | **Pemilik** | — |
| Kontrak internal `/internal/v1` | Konsumen | **Penyedia** |
| Kredensial | DB, S3, Redis, internal token, LLM | Hanya `INTERNAL_API_TOKEN` bila diperlukan |

**Aturan:** FastAPI tidak pernah menulis ke DB operasional dan tidak menyimpan state sesi; seluruh otorisasi & keputusan bisnis ada di Node.

### 9.6 Ringkasan Kontrak Internal

Detail lengkap: `API_CONTRACT_CLEAN_CODE.md` §8. Ringkas: header `X-Internal-Token` + `X-Request-ID`; endpoint `/internal/v1/ocr|forecast|insights|chat|wrangle`; Pydantic sebagai skema; timeout berantai (Node 15 dtk → FastAPI 8 dtk → LLM 6 dtk); retry hanya untuk operasi idempoten (GET/analisis), bukan mutasi; error FastAPI dipetakan ke 15 `ApiCode`; fallback deterministik untuk OCR/advisor.

### 9.7 Struktur Direktori (To-Be Diterapkan — Revisi 2.5) & Pemetaan Migrasi

> **Status:** **Diterapkan — Revisi 2.5** (T-F8A-03, eksekusi ARC-03). Seluruh aksi di tabel pemetaan bawah sudah dieksekusi; test lintas layanan hijau.

**As-Is (ringkas):** struktur lama `backend/src/{routes,controllers,services,repositories,validators,middleware,utils,config}`, `ai-service/app/{routers,services,schemas}`, `data-science/` berisi engine + test + generator + Streamlit.

**To-Be (sudah diterapkan per Revisi 2.5):**
```text
backend/src/
├── app.js                    # komposisi middleware + route
├── config/                   # env (Joi fail-fast), db, redis, swagger (generated)
├── database/                 # config.js, migrate.js, migrations/001..009, seeds/ (PostgreSQL)
├── routes/
├── controllers/
├── services/
├── repositories/
├── validators/               # sumber kontrak OpenAPI
├── middleware/               # auth, csrf, ownership, idempotency, rateLimit, errorHandler
├── clients/computeClient.js  # HTTP internal ke FastAPI (token, request-id, timeout)
└── utils/                    # response, hppCalculator, pagination, dateWib, number, actor

ai-service/app/
├── api/v1/                   # router publik internal (/internal/v1/...)
├── core/                     # config, security (X-Internal-Token), logging, errors
├── services/                 # orkestrasi OCR/forecast/insights+chat/wrangle
├── engines/                  # ocr, forecast (Ridge), rag, wrangling
├── schemas/                  # Pydantic (kontrak internal)
└── tests/

data-science/                 # OFFLINE tools (di luar runtime image)
├── hpp_engine.py             # referensi formula + golden test
├── golden_test_hpp.py
├── generate_synthetic_data.py
├── streamlit_app.py
└── data_dictionary.md
```

| Path Lama | Path Usulan Baru | Aksi | Alasan |
|---|---|---|---|
| `ai-service/app/routers/{ocr,forecast,insights}.py` | `ai-service/app/api/v1/*` | Pindah | Pemisahan API internal vs service |
| `ai-service/app/services/*` | `ai-service/app/services/*` + `engines/*` | Pisah | Orkestrasi vs algoritma murni |
| `ai-service/app/schemas.py` | `ai-service/app/schemas/*` | Pecah | Kontrak Pydantic per domain |
| `data-science/wrangling.py` | `ai-service/app/engines/wrangling.py` | **Gabung** (runtime) | Dipakai endpoint `/wrangle`; sumber tunggal |
| `data-science/hpp_engine.py`, `golden_test_hpp.py` | tetap `data-science/` | Pertahankan | Referensi + CI; tidak di runtime |
| `data-science/streamlit_app.py`, `generate_synthetic_data.py` | tetap `data-science/` | Pertahankan | Offline tools |
| `backend/src/services/ai.service.js` | `backend/src/clients/computeClient.js` + service | Gabung/Pisah | Klien HTTP terisolasi dari aturan bisnis |
| `backend/src/config/swagger.js` (manual) | `backend/src/config/swagger` (generated dari Joi) | Ganti | OpenAPI sumber tunggal |
| `ai-service/requirements.txt` (google-generativeai) | hapus dependensi tak terpakai | Hapus (P1) | Runtime ramping |

> **Status:** **seluruh aksi sudah dieksekusi (Revisi 2.5)**; `app/routers/` dan `app/schemas.py` dihapus, `engines/` berisi `ocr.py`, `forecast.py`, `rag.py`, `wrangling.py`, dan alias endpoint lama dicabut.

### 9.8 Deployment IDCloudHost: Docker Compose vs PM2

| Kriteria | Docker Compose (bridge internal) | PM2 + systemd/uvicorn |
|---|---|---|
| Isolasi proses | Kuat (network bridge internal) | Sedang (proses terpisah, port localhost) |
| Risiko UFW | **Port publishing dapat melewati UFW**; wajib bind `127.0.0.1` atau network internal saja | Port internal tidak dibuka; lebih mudah diaudit |
| Operasional | Reproducible, rollback image | Familiar tim, tanpa image registry |
| Resource overhead | +image/docker daemon (~100–200 MB) | Minimal |
| Debug | Perlu `docker logs` | PM2 logs langsung |

**Rekomendasi:** **PM2 + uvicorn** untuk rilis ini (sederhana, aman UFW, cocok VPS kecil); Docker Compose menjadi opsi bila tim butuh reproduksibilitas/isolasi lebih kuat. `[PERLU KONFIRMASI]`.

**Matriks `.env`:** `backend/.env` (`DATABASE_URL`, `PG_SSL`, `PG_POOL_MAX`, `JWT_SECRET`, `REDIS_URL`, `S3_*`, `COMPUTE_SERVICE_URL=http://127.0.0.1:8000`, `INTERNAL_API_TOKEN`, `CORS_ORIGIN`), `ai-service/.env` (`LLM_API_KEY`/`LLM_BASE_URL`/`LLM_MODEL`, `AI_TIMEOUT_SECONDS`, `OCR_CONFIDENCE_THRESHOLD`, `INTERNAL_API_TOKEN`, `ALLOWED_ORIGINS`), `frontend/.env` (`VITE_API_BASE_URL`, `VITE_STREAMLIT_URL`, `VITE_DEMO_MODE`). Semua divalidasi fail-fast; tidak ada secret di image/repo.

**Health & chaos:** `/health` publik minimal (status agregat), `/internal/v1/health` detail untuk Node; uji chaos: matikan FastAPI → POS/HPP/input manual tetap jalan, OCR memakai draf fallback, forecast/chat menampilkan `AI_UNAVAILABLE`; matikan Redis → data cache dari DB, kontrol keamanan menolak sementara.

**Backup PostgreSQL:** `pg_dump --format=custom` harian via systemd timer dengan `PGPASSFILE` (chmod 600) + salinan off-site; uji `pg_restore` bulanan; RPO/RTO `[TARGET — PERLU KONFIRMASI]`. Detail: `docs/DATABASE.md` §7.

**Migrasi bertahap:** Fase 1 (kontrak & P0, tanpa pindah folder) → Fase 2 (pecah `ai-service` per `api/v1` + `engines`, pindah wrangling) → Fase 3 (rapikan `data-science` offline + hapus dependensi). Uji: `test:backend`, `test:ai`, golden 11/11, contract test; rollback: tag rilis + `pm2 reload`/image sebelumnya + feature flag `COMPUTE_ENABLED`.
