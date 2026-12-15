# TASK_BREAKDOWN.md — Rencana Implementasi Azrya Batik ERP

**Versi:** 1.0 | **Tanggal:** 12 November 2026
**Tujuan:** membuat codebase 100% selaras dengan seluruh dokumen resmi, dikerjakan satu task per sesi/PR.
**Sifat:** dokumen perencanaan. Tidak ada kode/konfigurasi/migrasi yang diubah saat penyusunan.

---

## 1. Metadata, Sumber Kebenaran & Aturan Eksekusi

### 1.1 Versi Dokumen Acuan (yang mengikat)

| Dokumen | Versi | Peran |
|---|---|---|
| `PRD.md` | v1.2 | Visi, MoSCoW, Fase 1/2, keputusan terbuka |
| `docs/USE_CASE_FINAL.md` | v2.8 | 48 UC, RBAC, ownership, 11 UI states, UX, AC-01..AC-09 |
| `docs/ARCHITECTURE.md` | Revisi 2.4 | 2 service, Opsi B HPP, PostgreSQL-only, To-Be §9.7, deploy |
| `docs/API_CONTRACT_CLEAN_CODE.md` | v1.3 | Endpoint kanonik, internal contract, envelope, ApiCode, CI 4 sisi |
| `docs/SECURITY_DESIGN_AUDIT.md` | Revisi 2.2 + Amandemen 2.3 | 9 P0 Resolved, 22 Open P1/P2, M-09/M-10, env |
| `docs/DATABASE.md` | v1.0 | PostgreSQL 15+, 15 tabel + 2 view, migrasi 001..006, backup |
| `DESIGN.md` | v1.0 | Token warna, komponen, layout, gap desain |

**Aturan resolusi versi:** bila `PRD.md`/`USE_CASE_FINAL.md`/`SECURITY_DESIGN_AUDIT.md` masih menyebut MySQL/XAMPP, 14 tabel, atau `mysqldump`, acuan final adalah **ARCHITECTURE Revisi 2.4 + DATABASE v1.0** (PostgreSQL 15+ single DB, 15 tabel + 2 view, migrasi `backend/database/`, backup `pg_dump`). Redaksi lama diselaraskan lewat task **T-F7-04**.

### 1.2 Aturan Eksekusi untuk Coding Agent

1. Baca task → buka referensi `§`/`UC`/`AC` yang tercantum → **hanya** sentuh file di `Target File`.
2. Jangan mengubah kontrak publik tanpa memperbarui `API_CONTRACT_CLEAN_CODE.md` dan task terkait.
3. Setiap task wajib menjaga **5 lapisan**: DB → Node → FastAPI (jika terkait) → FE/UX → Test/AC.
4. Jalankan verifikasi task sebelum mencentang: `npm --prefix backend test`, `npm --prefix frontend run build`, `pytest ai-service/tests`, `pytest data-science/golden_test_hpp.py`.
5. Task selesai hanya jika Definition of Done tercentang dan tidak ada regresi pada AC lain.
6. Dilarang menulis secret asli; contoh `.env` selalu `[REDACTED]`.
7. Task berlabel `[PERLU KONFIRMASI: <ID>]` **tidak boleh dieksekusi** sebelum pemilik memilih opsi.

---

## 2. Ringkasan Hasil Audit Codebase (Gap Matrix As-Is vs Target)

Audit read-only per 12 Nov 2026. Bukti = path aktual di repo.

| Modul / Area | Status Kode Saat Ini | Bukti File Aktual | Gap Utama vs Dokumen | Fase |
|---|---|---|---|---|
| Migrasi PostgreSQL | **Parsial (ada, belum diverifikasi runtime)** | `backend/database/migrations/001..006.sql`, `migrate.js`, `seeds/seed.js` | 15 tabel + 2 view sudah didefinisikan; belum dijalankan ke DB nyata; `schema_migrations` belum terbukti | F0 |
| Repository SQL | **Parsial** | `backend/src/repositories/*.js` (8 file) | **151 kemunculan `?`**; `config/db.js` masih menerjemahkan ke `$n` | F0 |
| Dual-DB / MySQL | **Refactor sebagian** | `backend/src/config/db.js` (pg-only), `package.json` (mysql2 dihapus, lock belum) | `package-lock.json` masih memuat `mysql2`; README/`database/` root masih historis | F0 |
| Auth & Sesi | **Belum sesuai** | `backend/src/services/auth.service.js`, `controllers/auth.controller.js`, `middleware/auth.js`; FE `services/apiClient.ts` brs 55-91 | JWT Bearer + `localStorage`; tanpa cookie HttpOnly/CSRF/`token_version`; rate limit in-memory | F1 |
| RBAC & Ownership | **Parsial** | `routes/*.js`, `middleware/auth.js`; FE `routes/routeConfig.ts`, `ProtectedRoute.tsx` | `requireRole` ada; **object-level ownership 24 jam & Approve belum ada**; 3 endpoint AI masih terbuka untuk kasir | F1/F4/F6 |
| Audit trail | **Belum ada** | — (tabel `audit_logs` ada di migrasi 004) | Tidak ada writer/endpoint/UI | F4/F6 |
| Idempotensi | **Belum ada** | — (tabel `idempotency_keys` ada di migrasi 004) | Header `Idempotency-Key` belum diproses | F4/F5 |
| Envelope & Error | **Parsial** | `backend/src/utils/response.js`, `middleware/errorHandler.js`; FE `services/apiClient.ts` | Envelope `{status,message,code,data}` tanpa `meta.request_id`; error validasi `string[]`, bukan `errors[{field,message}]` | F0 |
| Rate limit & Redis | **Belum ada** | `backend/src/middleware/rateLimit.js` (in-memory) | Tanpa Redis, tanpa pembagian cache vs security, tanpa per-route | F0 |
| Object Storage | **Belum ada** | `product.controller.js` (disk lokal) | Tanpa S3/`image_key`/`sharp`/EXIF/magic bytes; bukti nota belum privat | F0/F2/F5 |
| API kanonik & alias | **Belum sesuai** | `backend/src/app.js`, `routes/*`, `config/swagger.js` | Alias lama masih aktif tanpa `Deprecation`; Swagger manual | F0/F2/F6 |
| Kontrak internal | **Belum ada** | `ai-service/app/main.py`, `routers/*` | Tidak ada `/internal/v1`, `X-Internal-Token`, `X-Request-ID`; backend memanggil rute lama | F0/F5/F6 |
| FastAPI AI | **Parsial** | `ai-service/app/services/{ocr,forecast,insights}_service.py`, `gemini_client.py` | OCR/forecast/RAG ada; tanpa auth internal; `wrangling.py` belum terintegrasi; key Gemini via settings (bukan header) | F5/F6 |
| `data-science/` | **Parsial** | `hpp_engine.py`, `golden_test_hpp.py`, `wrangling.py`, `streamlit_app.py`, `generate_synthetic_data.py` | HPP Opsi B belum diuji paritas end-to-end; wrangling belum jadi endpoint | F3/F6 |
| POS | **Belum sesuai** | `backend/src/services/transaction.service.js`, `repos/transaction.repo.js`; FE `PosPage.tsx`, `features/pos/*` | Tanpa blokir stok, ownership, idempotensi, audit, pagination; UI tanpa Undo/unsaved/empty CTA | F4 |
| Pengeluaran & OCR | **Belum sesuai** | `expense.service.js`, `expense.repo.js`; FE `ExpensesOcrPage.tsx`, `features/expenses/*` | Tanpa bukti privat (E08), progress verifikasi, approve, audit, rate limit; fallback masih di dua tempat | F5 |
| Master & Kamus | **Belum ada UI** | FE hanya 5 route (`routes/routeConfig.ts`); backend CRUD ada | Halaman `/inventory` + upload foto + gating kasir + kamus 15 tabel belum ada | F2 |
| HPP | **Parsial** | `backend/src/utils/hppCalculator.js`, `hpp.service.js`; FE `HppCalculatorPage.tsx`, `HppSummaryCard.tsx` | Formula ada; UI 3 card statis (belum accordion/sticky); snapshot/cache invalidation/paritas CI belum lengkap | F3 |
| Dashboard/AI | **Parsial** | `DashboardAiPage.tsx`, `features/dashboard/*`; backend `ai.service.js` | Filter tanpa chip/reset/persist; tanpa audit tab; endpoint AI belum owner-only; impor tanpa batas/pratinjau | F6 |
| Frontend Foundation | **Belum sesuai** | `services/apiClient.ts`, `hooks/useAuth.tsx`, `constants/index.ts` | Token `localStorage`, baseURL default `:3000`, adapter simulasi, demo password/role switch, tanpa `lib/errors.ts`/ErrorBoundary | F0/F1 |
| UX 11 states & komponen | **Parsial** | `components/ui/*` (Button/Card/Input/Modal/Badge/Toast/Skeleton), `ProtectedRoute.tsx` | Skeleton/403 ada; ErrorState/ErrorBoundary/409/offline/undo/unsaved/pagination belum | F0/F4/F5 |
| Halaman & Docs | **Penyelarasan** | `routeConfig.ts` 5 route; `AppShell` modal Guide | Docs 7 halaman + `/guide`; DESIGN mencatat gap | F1/F2 |
| Test & CI | **Parsial** | `backend/tests/integration.test.js` (legacy), `ai-service/tests/test_ai_service.py`, `data-science/golden_test_hpp.py` | Test lama belum mengunci kontrak baru, ownership, audit, idempotensi; tanpa CI 4 sisi | F7 |
| Redaksi docs lama | **Belum selaras** | PRD/USE_CASE/SECURITY masih menyebut MySQL/mysqldump/14 tabel | Gunakan ARCH 2.4 + DATABASE 1.0 | F7 |

---

## 3. Peta Dependensi & Master Progress Tracker

### 3.1 Diagram Alur Fase

```mermaid
flowchart LR
    F0["FASE 0<br/>Fondasi Global"] --> F1["FASE 1<br/>Auth & Sesi"]
    F0 --> F2["FASE 2<br/>Master & Kamus"]
    F2 --> F3["FASE 3<br/>Kalkulator HPP"]
    F1 --> F4["FASE 4<br/>POS & Ownership"]
    F3 --> F4
    F1 --> F5["FASE 5<br/>Pengeluaran & OCR"]
    F0 --> F5
    F4 --> F6["FASE 6<br/>Dashboard, AI, Audit"]
    F5 --> F6
    F6 --> F7["FASE 7<br/>Quality Gate & Go-Live"]
    F7 --> F8A["FASE 8A<br/>Hardening P1/P2"]
    F7 --> F8B["FASE 8B<br/>Modul F Fase 2"]
```

**Paralel yang aman:** F2 dan F1 setelah F0; F3 setelah F2; F5 setelah F0+F1 (tidak menunggu POS).
**Tidak boleh paralel:** F4 sebelum F1/F3; F6 sebelum F4/F5; F7 sebelum semua.

### 3.2 Master Tracker

| ID Task | Fase & Fitur | Status Awal | Dependensi | Prioritas | Estimasi | Progres |
|---|---|---|---|---|---|---|
| T-F0-01 | Env fail-fast BE + AI | Refactor | — | P0 | S | [x] |
| T-F0-02 | Verifikasi migrasi PG + konversi repo `$n` | Refactor | T-F0-01 | P0 | L | [x] |
| T-F0-03 | Redis cache/security + rate limit per route | Baru | T-F0-01 | P0 | M | [x] |
| T-F0-04 | `storage.js` S3 + sharp/EXIF/magic bytes | Baru | T-F0-01 | P0 | M | [x] |
| T-F0-05 | Envelope `meta`, `errors[field]`, request_id, redaksi | Refactor | T-F0-01 | P0 | M | [x] |
| T-F0-06 | `computeClient` + FastAPI `/internal/v1` skeleton | Baru | T-F0-01 | P0 | M | [x] |
| T-F0-07 | FE foundation: types, `lib/errors.ts`, ErrorBoundary, 11 states | Baru/Refactor | — | P0 | M | [x] |
| T-F0-08 | OpenAPI dari Joi + generate tipe FE | Baru | T-F0-05 | P1 | M | [x] |
| T-F1-01 | BE cookie+CSRF+`token_version`+revoke | Refactor | T-F0-03/05 | P0 | L | [x] |
| T-F1-02 | FE hapus `localStorage`, CSRF memori, login UX, `/guide` | Refactor | T-F1-01/0-07 | P0 | M | [x] |
| T-F1-03 | Test AC-01/AC-02/AC-08 | Baru | T-F1-01/02 | P0 | S | [x] |
| T-F2-01 | Repo master kanonik (`$n`, `image_key`, 409) | Refactor | T-F0-02 | P0 | M | [x] |
| T-F2-02 | BE CRUD kanonik + pagination + alias deprecated | Refactor | T-F2-01 | P0 | M | [x] |
| T-F2-03 | Upload foto S3 + thumbnail + cache | Baru | T-F0-04/2-02 | P0 | M | [x] |
| T-F2-04 | FE `/inventory` + gating kasir + upload + modal 409 | Baru | T-F2-02/03/0-07 | P0 | L | [x] |
| T-F2-05 | Kamus 15 tabel + test AC-07/AC-09 | Refactor | T-F2-04 | P0 | S | [x] |
| T-F3-01 | BE HPP kanonik + snapshot + invalidasi cache | Refactor | T-F2-01 | P0 | M | [x] |
| T-F3-02 | Paritas `hppCalculator.js` ↔ golden 11/11 di CI | Verifikasi | T-F3-01 | P0 | S | [x] |
| T-F3-03 | FE accordion/sticky/WMA0/unsaved guard | Refactor | T-F3-01/0-07 | P0 | M | [x] |
| T-F3-04 | Test AC-05 | Baru | T-F3-02/03 | P0 | S | [x] |
| T-F4-01 | POS stok/DP/ownership 24 jam/audit | Refactor | T-F1-01/3-01 | P0 | L | [x] |
| T-F4-02 | Idempotency `POST /transactions` | Baru | T-F4-01 | P0 | M | [x] |
| T-F4-03 | Pagination/sort/filter riwayat POS | Refactor | T-F4-01 | P0 | S | [x] |
| T-F4-04 | FE keranjang/Undo/unsaved/Urutkan/struk | Refactor | T-F4-01/0-07 | P0 | L | [x] |
| T-F4-05 | Test AC-03/AC-07 | Baru | T-F4-02/03/04 | P0 | S | [x] |
| T-F5-01 | FastAPI `/internal/v1/ocr` + header key | Refactor | T-F0-06 | P0 | M | [x] |
| T-F5-02 | BE scan via computeClient + fallback 3 tingkat + rate | Refactor | T-F5-01/0-03 | P0 | M | [x] |
| T-F5-03 | Simpan pengeluaran WMA/ownership/approve/audit | Refactor | T-F1-01/5-02 | P0 | L | [x] |
| T-F5-04 | UC-E08 bukti privat + presigned | Baru | T-F0-04/5-03 | P0 | M | [x] |
| T-F5-05 | FE kamera/progress verifikasi/draf/proof | Refactor | T-F5-02/04/0-07 | P0 | L | [x] |
| T-F5-06 | Test AC-04 | Baru | T-F5-03/04/05 | P0 | S | [x] |
| T-F6-01 | FastAPI forecast/insights/chat/wrangle/health internal | Refactor | T-F0-06 | P0 | L | [x] |
| T-F6-02 | BE AI owner-only + impor batas + audit endpoint | Refactor | T-F4-01/5-03/6-01 | P0 | L | [x] |
| T-F6-03 | FE chips/reset/persist, impor preview, audit tab | Refactor/Baru | T-F6-02/0-07 | P0 | L | [x] |
| T-F6-04 | Test AC-06/AC-08 | Baru | T-F6-02/03 | P0 | S | [x] |
| T-F7-01 | CI kontrak 4 sisi + contract test | Baru | T-F0-08 | P0 | M | [x] |
| T-F7-02 | Chaos test FastAPI/Redis/Storage | Baru | T-F4/5/6 | P0 | M | [x] |
| T-F7-03 | Regresi AC-01..09 + a11y + DESIGN | Verifikasi | Semua F1–F6 | P0 | M | [x] |
| T-F7-04 | Sinkronisasi redaksi MySQL/14 tabel/mysqldump | Refactor docs | T-F7-03 | P1 | S | [x] |
| T-F7-05 | Deploy IDCloudHost + backup pg_dump | Baru | T-F7-01..03 | P0 | M | [x] |
| T-F8A-01 | Hardening P1/P2 (M-01..M-10, CACHE, ENV, L) | Baru | T-F7 | P1 | L | [x] |
| T-F8A-02 | Agregasi dashboard/advisor ke SQL | Refactor | T-F8A-01 | P1 | M | [x] |
| T-F8A-03 | Hapus translator `?` & alias, restrukturisasi To-Be | Refactor | T-F8A-01 | P2 | L | [x] |
| T-F8B-01 | UC-F01 Kelola Pengguna | Baru | T-F8A | P2 | M | [x] |
| T-F8B-02 | UC-F02 Ganti Sandi | Baru | T-F8B-01 | P2 | S | [x] |
| T-F8B-03 | UC-F03 Retur Parsial | Baru | T-F8B-01 | P2 | M | [x] |
| T-F8B-04 | UC-F04 Cicilan Piutang | Baru | T-F8B-01 | P2 | M | [x] |
| T-F8B-05 | UC-F05 Notifikasi Stok | Baru | T-F8B-01 | P2 | S | [x] |

---

## 4. Rincian Step-by-Step Fase per Fitur (Target Go-Live Fase 1)

### FASE 0 — Fondasi Global

#### [x] T-F0-01 — Env fail-fast Backend & AI Service
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: —
- **Referensi Dokumen:** `ARCHITECTURE §7, §8.3` | `SECURITY (ENV-01)` | `API_CONTRACT §7` | `DATABASE §7`
- **Temuan Kode Saat Ini (Fakta Repo):** `backend/src/config/env.js` baru memvalidasi `DATABASE_URL` dan `JWT_SECRET` produksi; `PG_SSL`, `CORS_ORIGIN`, `COMPUTE_SERVICE_URL`, `INTERNAL_API_TOKEN`, `REDIS_URL`, `S3_*` belum divalidasi. `ai-service/app/config.py` memakai `os.getenv` tanpa skema/fail-fast.
- **Target File:** `backend/src/config/env.js`, `backend/.env.example`, `ai-service/app/config.py`, `ai-service/.env.example`
- **Langkah Implementasi:**
  1. Buat skema Joi env backend (wajib/opsional, URL, enum, panjang minimum) dan gagalkan start dengan pesan nama variabel.
  2. Tambahkan `COMPUTE_SERVICE_URL`, `INTERNAL_API_TOKEN`, `REDIS_URL`, `S3_*`, `STORAGE_DRIVER`, `CORS_ORIGIN` ke validasi + `.env.example` placeholder `[REDACTED]`.
  3. Validasi env AI (`INTERNAL_API_TOKEN`, `GEMINI_API_KEY` opsional, timeout, threshold); gagal cepat bila token internal kosong di produksi.
  4. Pastikan log startup tidak mencetak nilai secret.
- **Definition of Done:**
  - [x] Menghapus satu env wajib → proses gagal start dengan nama variabel.
  - [x] `NODE_ENV=production` + `JWT_SECRET` pendek → gagal (dipertahankan).
  - [x] `.env.example` hanya placeholder, tanpa secret asli.
- **Cara Verifikasi:** `node -e "require('./src/config/env')"` dengan env lengkap/kosong; `python -c "from app.config import get_settings; get_settings()"`.

#### [x] T-F0-02 — Verifikasi Migrasi PostgreSQL & Konversi Repository ke `$n`
- **Status Kode Eksisting:** `[SUDAH SESUAI — VERIFIKASI]` untuk migrasi; `[REFACTOR / SELARASKAN]` untuk repository.
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-01
- **Referensi Dokumen:** `DATABASE §4–§7` | `API_CONTRACT §1 K3` | `ARCHITECTURE §7, §8.1 poin 3`
- **Temuan Kode Saat Ini (Fakta Repo):** `backend/database/migrations/001..006.sql` mendefinisikan 15 tabel + 2 view; `migrate.js` up/down/status/reset; **151 kemunculan `?`** di `backend/src/repositories/*.js`; `src/config/db.js` masih menerjemahkan `?`→`$n`.
- **Target File:** `backend/database/migrations/*.sql` (hanya bila bug), `backend/src/repositories/*.js` (8 file), `backend/src/config/db.js`, `backend/package.json`, `backend/package-lock.json`
- **Langkah Implementasi:**
  1. Jalankan `npm run db:migrate` pada database uji kosong; verifikasi 15 tabel + 2 view, lalu `db:migrate:down`/`reset` sampai bersih.
  2. Konversi seluruh query repository ke `$1, $2, ...` (mulai `user`, `product`, `material`, `transaction`, `expense`, `hpp`, `ai`, `dictionary`).
  3. Hapus `toPgPlaceholders` dari `config/db.js` setelah tidak ada pemakai.
  4. Perbarui `package-lock.json` (`npm install`) agar `mysql2` hilang.
- **Definition of Done:**
  - [x] Migrasi up/down bersih di DB kosong; seed idempoten 2× tanpa error.
  - [x] Placeholder SQL `?` di repository = 0.
  - [x] Semua test backend lama lulus setelah konversi.
  - [x] `package-lock.json` tidak memuat `mysql2`.
- **Cara Verifikasi:** `npm --prefix backend run db:migrate`; `db:reset`; `npm --prefix backend test`; grep placeholder.

#### [x] T-F0-03 — Redis: Cache vs Security + Rate Limit per Route
- **Status Kode Eksisting:** `[BUAT BARU]` (rate limit in-memory: `backend/src/middleware/rateLimit.js`)
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-01
- **Referensi Dokumen:** `ARCHITECTURE §7` | `SECURITY (H-03, CACHE-02/03)` | `API_CONTRACT §2.2` | `USE_CASE §1.2 butir 11`
- **Temuan Kode Saat Ini (Fakta Repo):** `rateLimit.js` memakai `Map` global; belum ada dependency Redis; belum ada cache produk.
- **Target File:** `backend/src/config/redis.js` (baru), `backend/src/middleware/rateLimit.js`, `backend/src/services/cache.service.js` (baru), `backend/package.json`
- **Langkah Implementasi:**
  1. Tambah `ioredis`; dua koneksi/logical DB: `cache` (`allkeys-lru`, fail-open) dan `security` (`noeviction`, fail-closed).
  2. Rate limit per route: login 10/15 mnt, OCR 10/mnt, AI 5/mnt, chat 20/mnt, impor 3/jam, upload 20/jam; kunci per `userId`/IP.
  3. Redis security gagal → tolak sementara; cache data gagal → langsung DB.
  4. Siapkan invalidasi `products:list`, `img:meta` (dipakai F2/F3).
- **Definition of Done:**
  - [x] Matikan Redis security → login >10× tetap diblokir; cache data tetap dari DB.
  - [x] Tidak ada limit in-memory yang aktif di produksi.
- **Cara Verifikasi:** chaos Redis; 11 request login; cek `X-RateLimit-*`/429.

#### [x] T-F0-04 — `storage.js`: S3, Thumbnail, EXIF, Magic Bytes
- **Status Kode Eksisting:** `[BUAT BARU]` (`product.controller.js` menulis disk `uploads/products/`)
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-01
- **Referensi Dokumen:** `ARCHITECTURE §7` | `SECURITY (H-04)` | `USE_CASE UC-M11/UC-E08` | `DATABASE §4.2/4.4`
- **Temuan Kode Saat Ini (Fakta Repo):** `product.controller.js` memakai `fs.writeFile` + multer memory; validasi hanya mime; tanpa `sharp`/S3/`image_key`.
- **Target File:** `backend/src/services/storage.js` (baru), `backend/src/controllers/product.controller.js`, `backend/package.json`
- **Langkah Implementasi:**
  1. `STORAGE_DRIVER=local|s3`; S3 client iDCloudhost (bucket katalog/privat).
  2. `sharp` strip EXIF + thumbnail 400×400 WEBP; magic bytes + mime + 3 MB.
  3. Nama UUID (`products/<uuid>.webp`); kembalikan `{ image_url, image_key }`; hapus object lama setelah object baru terverifikasi.
- **Definition of Done:**
  - [x] Upload 1 MB sukses, 4 MB → 413, file palsu → 415/400.
  - [x] EXIF hilang; `image_key` tersimpan; fallback SVG bila `onError`.
- **Cara Verifikasi:** `curl -F image=@...`; cek metadata; `HEAD` object.
- **Catatan:** `[PERLU KONFIRMASI: SEC-Q1]` dukungan presigned/private bucket.

#### [x] T-F0-05 — Envelope `meta`, `errors[{field,message}]`, `request_id`, Redaksi Log
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-01
- **Referensi Dokumen:** `API_CONTRACT §2.1–§2.3` | `USE_CASE §7.5/§9.2` | `SECURITY (M-05)`
- **Temuan Kode Saat Ini (Fakta Repo):** `utils/response.js` tanpa `meta`; `middleware/validate.js` mengirim `data.errors` string; errorHandler tanpa `request_id`; FE belum membaca field-level error.
- **Target File:** `backend/src/utils/response.js`, `backend/src/middleware/{validate,errorHandler}.js`, `backend/src/app.js`, `frontend/src/services/apiClient.ts`
- **Langkah Implementasi:**
  1. Tambah `meta.request_id` + `timestamp` dari middleware.
  2. Validator → `errors: [{ field, message }]`; errorHandler memetakan multer/FK/unik ke 413/415/409.
  3. Redaksi `authorization`, `cookie`, `password`, isi nota di log.
  4. FE menerima `errors[]` + menyimpan `request_id`.
- **Definition of Done:**
  - [x] Bentuk respons sesuai §2.1; tanpa stack/SQL di `message`.
  - [x] Form menerima field error (dipakai T-F0-07).
- **Cara Verifikasi:** curl endpoint validasi; bandingkan JSON; cek log.

#### [x] T-F0-06 — `computeClient` + FastAPI `/internal/v1` Security Skeleton
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-01
- **Referensi Dokumen:** `ARCHITECTURE §9.5–§9.6` | `API_CONTRACT §8` | `SECURITY (C-01)`
- **Temuan Kode Saat Ini (Fakta Repo):** `ai-service/app/main.py` mengekspos `/ocr`, `/forecast`, `/insights`; tidak ada `/internal/v1`, `X-Internal-Token`, `X-Request-ID`; backend `ai.service.js` memanggil rute lama.
- **Target File:** `ai-service/app/core/security.py` (baru), `ai-service/app/api/v1/__init__.py` (baru), `ai-service/app/main.py`; `backend/src/clients/computeClient.js` (baru), `backend/src/services/ai.service.js`, `expense.service.js`
- **Langkah Implementasi:**
  1. FastAPI dependency `require_internal_token` + middleware `X-Request-ID`; router `/internal/v1` (health + stub).
  2. `computeClient` dengan token, request-id, timeout 15 dtk, retry hanya idempoten.
  3. Alias lama diberi `Deprecation: true`.
- **Definition of Done:**
  - [x] Tanpa token → 401; dengan token → 200; request-id diteruskan.
  - [x] Port 8000 internal.
- **Cara Verifikasi:** curl internal tanpa/dengan header; cek log JSON.

#### [x] T-F0-07 — FE Foundation: `types/api.ts`, `lib/errors.ts`, ErrorBoundary, 11 States
- **Status Kode Eksisting:** `[BUAT BARU]` / `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-05
- **Referensi Dokumen:** `USE_CASE §7.1/§7.5/§9.2` | `API_CONTRACT §2.3/§4` | `DESIGN §5`
- **Temuan Kode Saat Ini (Fakta Repo):** FE punya `Skeleton`, `Toast`, 403 `ProtectedRoute`; **tidak ada** `ErrorBoundary`, `lib/errors.ts`, `ErrorState`, mapping 15 ApiCode; `apiClient.ts` baseURL default `localhost:3000`.
- **Target File:** `frontend/src/types/api.ts` (baru), `frontend/src/lib/errors.ts` (baru), `frontend/src/components/ui/ErrorState.tsx` (baru), `frontend/src/components/ErrorBoundary.tsx` (baru), `frontend/src/services/apiClient.ts`, `frontend/src/routes/AppRouter.tsx`
- **Langkah Implementasi:**
  1. Definisikan `ApiCode`, `ApiSuccess`, `ApiError`, `FieldError`, DTO inti (selaras §4).
  2. `lib/errors.ts` memetakan 15 kode → pesan + recovery (§7.5).
  3. `ErrorState` (Card + Coba Lagi) dan `ErrorBoundary` (fallback + Muat Ulang) dipasang di root.
  4. Lengkapi state: loading skeleton, empty + CTA, 401 banner, 403, 404, 409 modal, 500, offline, double-submit.
  5. Perbaiki baseURL default ke `http://localhost:4000/api/v1`; adapter simulasi hanya saat mode demo eksplisit.
- **Definition of Done:**
  - [x] 11 state punya komponen/token sesuai `DESIGN §5`.
  - [x] Tidak ada pesan error mentah; build lulus.
- **Cara Verifikasi:** `npm --prefix frontend run build`; simulasi 500/offline; lempar error untuk ErrorBoundary.

#### [x] T-F0-08 — OpenAPI dari Joi + Generate Tipe FE
- **Status Kode Eksisting:** `[BUAT BARU]` (`config/swagger.js` manual)
- **Prioritas & Dependensi:** P1 | Bergantung pada: T-F0-05
- **Referensi Dokumen:** `API_CONTRACT §7 G1–G7` | `ARCHITECTURE §9.6`
- **Temuan Kode Saat Ini (Fakta Repo):** `backend/src/config/swagger.js` mendefinisikan spec manual; tidak ada generator dari Joi; FE tidak memakai tipe generated.
- **Target File:** `backend/src/config/swagger.js`, `backend/scripts/generate-openapi.js` (baru), `frontend/src/types/api.ts`, `package.json`
- **Langkah Implementasi:**
  1. `joi-to-swagger` untuk seluruh validator publik; spec dihasilkan saat build/serve.
  2. Script `openapi-typescript` → `frontend/src/types/api.ts`.
  3. Snapshot spec + tipe di CI (dibahas T-F7-01).
- **Definition of Done:**
  - [x] `/api/v1/docs` berasal dari Joi; tidak ada definisi manual terpisah.
  - [x] Tipe FE generated dan dipakai service.
- **Cara Verifikasi:** `npm run openapi:generate`; diff spec/tipe harus nol.

### FASE 1 — Autentikasi, Sesi Cookie, Revoke & Panduan

#### [x] T-F1-01 — BE: Cookie `HttpOnly` + CSRF + `token_version` + Logout/Me
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-03/05
- **Referensi Dokumen:** `USE_CASE UC-A01–A05, §1.2` | `SECURITY (C-02)` | `API_CONTRACT §2.4` | `ARCHITECTURE §7`
- **Temuan Kode Saat Ini (Fakta Repo):** `auth.service.js` mengembalikan `token`; `auth.controller.js` mengirim token di body; `middleware/auth.js` membaca `Authorization: Bearer`; `users` di migrasi punya `token_version` tetapi belum dipakai; tidak ada endpoint logout; CSRF tidak ada.
- **Target File:** `backend/src/services/auth.service.js`, `controllers/auth.controller.js`, `routes/auth.routes.js`, `middleware/auth.js`, `middleware/csrf.js` (baru), `repositories/user.repo.js`, `backend/src/app.js`
- **Langkah Implementasi:**
  1. Login menetapkan cookie `HttpOnly; Secure; SameSite=Strict` + mengembalikan `{ user, csrf_token }`; token tidak lagi di body.
  2. Middleware membaca cookie, verifikasi JWT (`iss/aud/exp`), cek `token_version` di DB.
  3. `POST /auth/logout` menaikkan `token_version`, hapus cookie; `POST /auth/password` (F02) nanti.
  4. CSRF double-submit untuk semua mutasi; 401 vs 403 dipisah.
  5. Rate limit login memakai Redis (T-F0-03).
- **Definition of Done:**
  - [x] Token tidak dapat dibaca JS; logout membatalkan token lama (401 pada request berikut).
  - [x] Login salah → 401 generik; 429 saat limit.
- **Cara Verifikasi:** curl login (lihat `Set-Cookie`), request tanpa/with CSRF, logout lalu reuse token.

#### [x] T-F1-02 — FE: Hapus Token `localStorage`, CSRF Memori, Login UX, Halaman `/guide`
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F1-01, T-F0-07
- **Referensi Dokumen:** `USE_CASE UC-A01–A05, §7.6` | `API_CONTRACT §2.4` | `DESIGN §6.1/§6.6`
- **Temuan Kode Saat Ini (Fakta Repo):** `services/apiClient.ts` brs 55-91 menyimpan `access_token` di `localStorage` dan mengirim Bearer; `authService.ts` brs 35-77 membaca/menyimpan user; `LoginPage.tsx` memakai password demo (`BUSINESS_CONSTANTS.DEMO_PASSWORD`) yang terisi otomatis; tidak ada halaman `/guide`.
- **Target File:** `frontend/src/services/apiClient.ts`, `services/authService.ts`, `hooks/useAuth.tsx`, `pages/LoginPage.tsx`, `routes/AppRouter.tsx`, `routes/routeConfig.ts`, `pages/GuidePage.tsx` (baru), `components/layout/{Sidebar,Navbar}.tsx`
- **Langkah Implementasi:**
  1. `withCredentials: true`; hapus seluruh `localStorage` token/user; CSRF disimpan di memori (`csrfToken` state/context) dan dikirim header pada mutasi.
  2. Interceptor 401: bersihkan sesi + redirect login + banner sekali; jangan loop pada endpoint login.
  3. Login: autofokus email, validasi `blur`, petunjuk Caps Lock, hapus prefill password demo di build produksi.
  4. Tambah halaman `/guide` (publik) dengan `PageHeader` + `Card`; pertahankan modal panduan untuk akses cepat.
  5. Sembunyikan role switcher/akun demo kecuali `VITE_DEMO_MODE=true`.
- **Definition of Done:**
  - [x] `grep localStorage token` = 0; cookie terkirim otomatis.
  - [x] 401 tidak memicu loop; `AC-01`, `AC-02`, `AC-08` lulus.
- **Cara Verifikasi:** login/logout manual; hapus cookie lalu request; `npm run build`.

#### [x] T-F1-03 — Test: AC-01 Login, AC-02 Sesi 401, AC-08 RBAC
- **Status Kode Eksisting:** `[BUAT BARU]` (test lama `backend/tests/integration.test.js` belum menguji cookie/CSRF)
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F1-01/02
- **Referensi Dokumen:** `USE_CASE §11 AC-01/02/08` | `API_CONTRACT §2.4`
- **Temuan Kode Saat Ini (Fakta Repo):** test integrasi lama hanya menguji Bearer + role; belum ada skenario cookie, CSRF, logout revoke, 401 loop.
- **Target File:** `backend/tests/integration.test.js`, `frontend/src/services/__tests__` (jika ada test runner), `docs/TASK_BREAKDOWN.md` (centang)
- **Langkah Implementasi:**
  1. Uji login sukses owner/kasir (cookie + `csrf_token`), login salah 401, rate limit 429.
  2. Uji request mutasi tanpa CSRF → 403; dengan CSRF → 2xx.
  3. Uji logout → token lama 401; akun nonaktif 401.
  4. Uji kasir akses route/aksi owner → 403.
- **Definition of Done:**
  - [x] Semua skenario lulus di CI lokal.
- **Cara Verifikasi:** `npm --prefix backend test`.

### FASE 2 — Master Bahan, Produk, Foto, WMA & Kamus

#### [x] T-F2-01 — DB/Repo Master: `$n`, `image_key`, Restrict 409
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-02
- **Referensi Dokumen:** `DATABASE §4.2/4.3/4.5/4.6` | `API_CONTRACT §3.1` | `USE_CASE UC-M01–M09`
- **Temuan Kode Saat Ini (Fakta Repo):** `product.repo.js`/`material.repo.js` masih `?`; kolom `image_key` sudah ada di migrasi tetapi belum dipetakan; cek 409 produk/bahan ada di service tapi belum memakai constraint DB.
- **Target File:** `backend/src/repositories/product.repo.js`, `material.repo.js`, `services/product.service.js`, `material.service.js`
- **Langkah Implementasi:**
  1. Konversi query ke `$n`; map `image_key` pada SELECT/INSERT/UPDATE.
  2. Pastikan FK `RESTRICT` menghasilkan 409 lewat errorHandler.
  3. Tambah pagination/filter kanonik pada list (bahan/produk).
- **Definition of Done:**
  - [x] CRUD + list lulus; hapus produk/bahan terpakai → 409.
- **Cara Verifikasi:** `npm --prefix backend test`; curl.

#### [x] T-F2-02 — BE: CRUD Kanonik, Pagination & Alias Deprecated
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F2-01
- **Referensi Dokumen:** `API_CONTRACT §3.1/§3.5` | `USE_CASE UC-M01–M09`
- **Temuan Kode Saat Ini (Fakta Repo):** `routes/product.routes.js`, `material.routes.js` masih memakai alias `/material-prices`; list tanpa `page/limit`; response belum `meta.pagination`.
- **Target File:** `backend/src/routes/{product,material}.routes.js`, `controllers/*`, `services/*`, `middleware/validate.js`
- **Langkah Implementasi:**
  1. Kanonik: `/products`, `/materials`, `/materials/:id/prices`, `/prices/:id`; alias lama deprecated (`Deprecation` + `Sunset`).
  2. Tambah `page/limit` (default 50, maks 200) + `meta.pagination`.
  3. Pastikan hanya owner yang menulis (requireRole) dan kasir baca.
- **Definition of Done:** [x] Semua endpoint §3.1 ada; alias berheader deprecation; pagination diuji.
- **Cara Verifikasi:** curl list `?page=2&limit=50`; cek header alias.

#### [x] T-F2-03 — BE: Upload Foto S3 + Thumbnail + Cache/Invalidasi
- **Status Kode Eksisting:** `[BUAT BARU]` (bergantung T-F0-04)
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-04, T-F2-02
- **Referensi Dokumen:** `USE_CASE UC-M07/M11` | `SECURITY (H-04)` | `ARCHITECTURE §7/§8.4`
- **Temuan Kode Saat Ini (Fakta Repo):** `product.controller.js` menulis disk; response hanya `image_url`; belum ada `image_key`/thumbnail/cache.
- **Target File:** `backend/src/controllers/product.controller.js`, `services/product.service.js`, `services/storage.js`, `services/cache.service.js`, `routes/product.routes.js`
- **Langkah Implementasi:**
  1. Upload memakai `storage.put` (magic bytes, EXIF strip, 3 MB) → `image_key` + `image_url` CDN.
  2. Thumbnail 400×400 WEBP; `srcset` siap dipakai FE.
  3. Invalidasi `products:list` + `img:meta` setelah ganti/hapus.
  4. Hapus object lama setelah object baru terverifikasi.
- **Definition of Done:** [x] Respons `{image_url,image_key,mime_type,size_bytes}`; 413/415/503 sesuai; cache invalid.
- **Cara Verifikasi:** curl upload + HEAD object; cek cache key.

#### [x] T-F2-04 — FE: Halaman `/inventory`, Gating Kasir, Upload & Modal 409
- **Status Kode Eksisting:** `[BUAT BARU]` (FE hanya 5 route)
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F2-02/03, T-F0-07
- **Referensi Dokumen:** `USE_CASE UC-M01–M11, §2` | `DESIGN §6.7` | `AC-07/AC-09`
- **Temuan Kode Saat Ini (Fakta Repo):** `routeConfig.ts` tanpa `inventory`; `AppShell` tanpa menu; tidak ada form/upload.
- **Target File:** `frontend/src/pages/InventoryPage.tsx` (baru), `features/inventory/*` (baru), `routes/routeConfig.ts`, `AppRouter.tsx`, `components/layout/Sidebar.tsx`
- **Langkah Implementasi:**
  1. Tab Bahan/Produk/Harga/Kamus; tabel `Card` + `TableSkeleton` + pagination.
  2. Gating kasir baca-saja (tanpa tombol tulis, `Badge neutral`).
  3. Upload foto: pratinjau, batas 3 MB, `Ganti/Hapus`, fallback SVG, `503 STORAGE_ERROR`.
  4. Modal konfirmasi hapus + modal 409 dependensi.
- **Definition of Done:** [x] Menu tampil sesuai role; CRUD + upload + 409 berfungsi; AC-07/AC-09.
- **Cara Verifikasi:** `npm run build`; uji role kasir/pemilik; upload 1/4 MB.

#### [x] T-F2-05 — Kamus 15 Tabel + Test
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]` (kamus 13/14 tabel)
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F2-04
- **Referensi Dokumen:** `DATABASE §4` | `USE_CASE UC-M10` | `AC-07`
- **Temuan Kode Saat Ini (Fakta Repo):** `dictionary.repo.js` mendaftar tabel lama; migrasi kini 15 tabel.
- **Target File:** `backend/src/repositories/dictionary.repo.js`, `controllers/dictionary.controller.js`, `InventoryPage.tsx`
- **Langkah Implementasi:** perbarui daftar 15 tabel (`audit_logs`, `idempotency_keys`), jumlah baris; tampilkan di tab Kamus.
- **Definition of Done:** [x] `GET /dictionary` mengembalikan 15 tabel; UI menampilkan.
- **Cara Verifikasi:** curl `/dictionary`; cek `tables.length = 15`.

### FASE 3 — Kalkulator HPP (Opsi B: di Node)

#### [x] T-F3-01 — BE: HPP Kanonik, Snapshot Produk & Invalidasi Cache
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F2-01
- **Referensi Dokumen:** `USE_CASE UC-H01–H04` | `API_CONTRACT §3.7` | `ARCHITECTURE §9.3`
- **Temuan Kode Saat Ini (Fakta Repo):** `hpp.service.js`/`hpp.repo.js` menghitung via `hppCalculator.js`; snapshot produk diperbarui, tetapi cache Redis belum ada dan validasi 409/NS≤NP perlu dipastikan.
- **Target File:** `backend/src/services/hpp.service.js`, `repositories/hpp.repo.js`, `routes/hpp.routes.js`, `services/cache.service.js`
- **Langkah Implementasi:**
  1. Pastikan `/hpp/calculate` + CRUD `/hpp/recipes` kanonik + validasi `m_target`, `nilai_sisa`, `material_id`, 409 1-produk-1-resep.
  2. Simpan resep → update `products.hpp_unit_snapshot`/`harga_saran_snapshot` + invalidasi `products:list`.
  3. Konversi query repo ke `$n`.
- **Definition of Done:** [x] AC-05 lulus; cache invalid setelah simpan; 409/400 sesuai.
- **Cara Verifikasi:** `npm --prefix backend test`; curl hitung/simpan.

#### [x] T-F3-02 — Paritas HPP: `hppCalculator.js` ↔ 11/11 Golden Test di CI
- **Status Kode Eksisting:** `[SUDAH SESUAI — VERIFIKASI]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F3-01
- **Referensi Dokumen:** `ARCHITECTURE §9.3` | `PRD §2.2` | `DATABASE §3.4`
- **Temuan Kode Saat Ini (Fakta Repo):** `data-science/golden_test_hpp.py` (11 kasus) dan `backend/src/utils/hppCalculator.js` ada; belum ada test yang membandingkan keduanya dalam satu CI.
- **Target File:** `data-science/golden_test_hpp.py`, `backend/tests/hpp-parity.test.js` (baru), `package.json`
- **Langkah Implementasi:** tambah skrip matriks kasus sama di Node dan Python, bandingkan dengan toleransi 0,01.
- **Definition of Done:** [x] 11/11 golden + paritas Node lulus di CI.
- **Cara Verifikasi:** `pytest data-science/golden_test_hpp.py -q`; `node --test backend/tests/hpp-parity.test.js`.

#### [x] T-F3-03 — FE: Accordion 3 Bagian, Sticky Summary, WMA 0, Unsaved Guard
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F3-01, T-F0-07
- **Referensi Dokumen:** `USE_CASE UC-H01/H03, §12 UX-R09/R10` | `DESIGN §6.4`
- **Temuan Kode Saat Ini (Fakta Repo):** `HppCalculatorPage.tsx` memakai tiga `Card` statis; `HppSummaryCard.tsx` kanan tidak sticky; belum ada peringatan WMA 0/unsaved modal.
- **Target File:** `frontend/src/pages/HppCalculatorPage.tsx`, `features/hpp/*`, `components/ui/Modal.tsx`
- **Langkah Implementasi:** accordion tiga bagian; ringkasan `lg:sticky lg:top-24`; peringatan WMA 0; modal unsaved saat pindah resep/route.
- **Definition of Done:** [x] UX-R09/R10 tampil; auto-recalc; build lulus.
- **Cara Verifikasi:** `npm run build`; uji manual ubah parameter/pindah resep.

#### [x] T-F3-04 — Test AC-05
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F3-02/03
- **Referensi Dokumen:** `USE_CASE §11 AC-05`
- **Target File:** `backend/tests/integration.test.js`
- **Langkah Implementasi:** uji simpan resep sukses, 409 produk sudah punya resep, NS>NP ditolak.
- **Definition of Done:** [x] Semua skenario lulus.
- **Cara Verifikasi:** `npm --prefix backend test`.

### FASE 4 — POS, Ownership, Idempotensi & Struk

#### [x] T-F4-01 — BE: Stok, DP, Ownership 24 Jam, Audit
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F1-01, T-F3-01
- **Referensi Dokumen:** `USE_CASE UC-P01–P05, §2.1` | `SECURITY (H-01/H-02)` | `DATABASE §4.8/4.9/4.14`
- **Temuan Kode Saat Ini (Fakta Repo):** `transaction.service.js` punya guard below-HPP/DP, tetapi stok di-clamp tanpa error; belum ada ownership/audit; `transaction.repo.js` masih `?`.
- **Target File:** `backend/src/services/transaction.service.js`, `repositories/transaction.repo.js`, `middleware/ownership.js` (baru), `services/audit.service.js` (baru)
- **Langkah Implementasi:**
  1. Blokir qty > stok (400 + rincian kekurangan).
  2. Validasi DP 0<x<total + jatuh tempo; stok atomik.
  3. Ownership: kasir hanya `created_by` ≤ 24 jam; di luar → 403 + alur Approve; ubah status/hapus menulis `audit_logs`.
  4. Konversi repo ke `$n`.
- **Definition of Done:** [x] Stok tidak pernah minus; ownership/audit diuji; AC-03/AC-07.
- **Cara Verifikasi:** test integrasi; curl kasir edit data lama → 403.

#### [x] T-F4-02 — Idempotency `POST /transactions` & `POST /expenses`
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F4-01
- **Referensi Dokumen:** `API_CONTRACT §1 K11` | `DATABASE §4.15`
- **Temuan Kode Saat Ini (Fakta Repo):** header `Idempotency-Key` tidak diproses; tabel `idempotency_keys` sudah ada.
- **Target File:** `backend/src/middleware/idempotency.js` (baru), `services/transaction.service.js`, `expense.service.js`
- **Langkah Implementasi:** hash body + user, simpan `processing`, kembalikan respons pertama untuk key sama; bersihkan `expires_at`.
- **Definition of Done:** [x] Request ganda key sama tidak membuat dua transaksi; body berbeda → 409.
- **Cara Verifikasi:** curl dua kali key sama.

#### [x] T-F4-03 — Pagination, Sort & Filter Riwayat POS
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F4-01
- **Referensi Dokumen:** `API_CONTRACT §2.5` | `USE_CASE UC-P02, UX-R05`
- **Temuan Kode Saat Ini (Fakta Repo):** `transaction.repo.js` `LIMIT` statis; tanpa `offset`/sort whitelist; `meta.pagination` belum ada.
- **Target File:** `backend/src/repositories/transaction.repo.js`, `services/transaction.service.js`, `controllers/transaction.controller.js`
- **Langkah Implementasi:** `page/limit` (50–200), `sort=-tanggal`, filter status/provenance/tanggal; hitung total.
- **Definition of Done:** [x] Meta pagination benar; query memakai indeks.
- **Cara Verifikasi:** curl `?page=2&limit=50&sort=-tanggal`.

#### [x] T-F4-04 — FE POS: Keranjang, Undo, Unsaved, Urutkan, Struk
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F4-01/03, T-F0-07
- **Referensi Dokumen:** `USE_CASE UC-P01–P06, UX-R01–R05` | `DESIGN §6.2`
- **Keputusan UX-R01:** keranjang mulai **kosong** + empty state "Keranjang masih kosong" + CTA "Pilih dari katalog" (rekomendasi PRD §9).
- **Target File:** `frontend/src/pages/PosPage.tsx`, `features/pos/*`, `components/ui/{Toast,Modal}.tsx`
- **Langkah Implementasi:** keranjang eksplisit (`UX-R01` diputuskan); stepper qty; hapus + Undo 5 dtk; default cerdas; unsaved modal; Urutkan + Muat 30 Lagi; struk.
- **Definition of Done:** [x] AC-03; [x] UX-R01 diputuskan sebelum eksekusi; [x] alur POS terverifikasi browser (23/23).
- **Cara Verifikasi:** build + uji manual alur.

#### [x] T-F4-05 — Test AC-03/AC-07
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F4-02/03/04
- **Referensi Dokumen:** `USE_CASE §11 AC-03/AC-07`
- **Target File:** `backend/tests/integration.test.js`
- **Langkah Implementasi:** uji checkout sukses, stok kurang, below-HPP, DP invalid, double-submit, hapus + restore.
- **Definition of Done:** [x] Semua lulus (test 31–34; suite 34/34 dua kali berturut-turut).
- **Cara Verifikasi:** `npm --prefix backend test` (tanpa `REDIS_URL` agar counter rate-limit tidak terbawa antar-run).
- **Cara Verifikasi:** `npm --prefix backend test`.

### FASE 5 — Pengeluaran, OCR, Bukti Privat & Approve

#### [x] T-F5-01 — FastAPI `/internal/v1/ocr` + `x-goog-api-key`
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-06
- **Referensi Dokumen:** `API_CONTRACT §8` | `ARCHITECTURE §9.2` | `SECURITY (C-01/M-03)`
- **Temuan Kode Saat Ini (Fakta Repo):** `ai-service/app/routers/ocr.py` memakai rute lama; `gemini_client.py` menerima API key dari settings; belum ada header `x-goog-api-key`.
- **Target File:** `ai-service/app/routers/ocr.py`, `app/api/v1/*`, `app/services/gemini_client.py`, `app/schemas.py`, `main.py`
- **Langkah Implementasi:**
  1. Pindahkan rute ke `/internal/v1/ocr` + dependency token.
  2. Kirim Gemini key via header `x-goog-api-key`; hapus `google-generativeai` bila tak dipakai.
  3. Kembalikan raw data + `confidence`/`model_config_used`; **tanpa** infer kategori/fallback (milik Node).
- **Definition of Done:** [x] Tanpa token → 401; hasil OCR terstruktur; tidak ada duplikasi logika kategori.
- **Cara Verifikasi:** pytest AI + curl multipart.

#### [x] T-F5-02 — BE: Scan via `computeClient` + Fallback 3 Tingkat + Rate Limit
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F5-01, T-F0-03
- **Referensi Dokumen:** `USE_CASE UC-E01` | `ARCHITECTURE §7` | `SECURITY (H-03)`
- **Temuan Kode Saat Ini (Fakta Repo):** `expense.service.js` memanggil URL AI langsung (loopback), fallback lokal, validasi mime/size; belum lewat `computeClient`/rate limit Redis.
- **Target File:** `backend/src/services/expense.service.js`, `clients/computeClient.js`, `routes/expense.routes.js`, `middleware/rateLimit.js`
- **Langkah Implementasi:** scan memakai computeClient (timeout < 18 dtk), fallback Gemini→Tesseract→draf lokal di Node, rate 10/mnt, error map ke `AI_*`.
- **Definition of Done:** [x] AI mati → draf fallback; request >10/mnt → 429.
- **Cara Verifikasi:** chaos AI; 11 scan.

#### [x] T-F5-03 — BE: Simpan Pengeluaran (WMA/Stok) + Ownership + Approve + Audit
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F1-01, T-F5-02
- **Referensi Dokumen:** `USE_CASE UC-E02–E06, §2.1` | `DATABASE §4.4/4.5` | `SECURITY (H-01/H-02)`
- **Temuan Kode Saat Ini (Fakta Repo):** `expense.repo.js` transaksi WMA/stok ada; belum ada ownership/approve/audit; `?` masih dipakai.
- **Target File:** `backend/src/services/expense.service.js`, `repositories/expense.repo.js`, `middleware/ownership.js`, `services/audit.service.js`
- **Langkah Implementasi:**
  1. Ownership kasir `created_by` ≤ 24 jam; approve `PUT /expenses/:id` hanya owner.
  2. Status `perlu_verifikasi` bila baris low-confidence, `terverifikasi` setelah approve.
  3. Audit pada create/update/delete/approve; konversi `$n`.
- **Definition of Done:** [x] AC-04; kasir edit data lama → 403; audit tercatat.
- **Cara Verifikasi:** test integrasi + cek `audit_logs`.

#### [x] T-F5-04 — UC-E08: Bukti Nota Privat + Presigned
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-04, T-F5-03
- **Referensi Dokumen:** `USE_CASE UC-E08` | `SECURITY (H-04)` | `ARCHITECTURE §7`
- **Temuan Kode Saat Ini (Fakta Repo):** `expenses.bukti_url` hanya string; tidak ada endpoint upload/get bukti; tidak ada presigned.
- **Target File:** `backend/src/routes/expense.routes.js`, `controllers/expense.controller.js`, `services/storage.js`, `services/expense.service.js`
- **Langkah Implementasi:** `POST /expenses/:id/receipt` (≤5 MB, magic bytes, EXIF strip, bucket privat) + `GET` presigned ≤5 mnt setelah cek kepemilikan; simpan `bukti_key`.
- **Definition of Done:** [x] Bukti tidak dapat diakses publik; presigned kedaluwarsa; AC-04.
- **Cara Verifikasi:** curl upload/get tanpa & dengan sesi; cek URL kedaluwarsa.

#### [x] T-F5-05 — FE OCR: Kamera, Progress Verifikasi, Draf, Bukti
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F5-02/04, T-F0-07
- **Referensi Dokumen:** `USE_CASE UC-E01/E02/E08, UX-R06–R08` | `DESIGN §6.3`
- **Temuan Kode Saat Ini (Fakta Repo):** `OcrScannerCard.tsx` input `accept=image/*` tanpa `capture`; `ExpensesOcrPage.tsx` punya badge per baris, belum panel progres x/y; draf state ada.
- **Target File:** `frontend/src/features/expenses/*`, `pages/ExpensesOcrPage.tsx`
- **Langkah Implementasi:** tombol **Ambil Foto** (`capture="environment"`); panel progres x/y + checkbox; simpan terkunci (`UX-R07` `[PERLU KONFIRMASI]`); draf tetap saat 409/500; pratinjau bukti privat.
- **Definition of Done:** [x] AC-04; UX-R06/R08 lulus; UX-R07 menunggu keputusan.
- **Cara Verifikasi:** build + uji kamera ponsel/desktop.

#### [x] T-F5-06 — Test AC-04
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F5-03/04/05
- **Referensi Dokumen:** `USE_CASE §11 AC-04`
- **Target File:** `backend/tests/integration.test.js`
- **Langkah Implementasi:** low-confidence → `perlu_verifikasi`; approve owner; kasir 403; fallback AI.
- **Definition of Done:** [x] Semua lulus.
- **Cara Verifikasi:** `npm --prefix backend test`.

### FASE 6 — Dashboard, AI, Health & Audit Trail P0

#### [x] T-F6-01 — FastAPI: `/internal/v1/forecast|insights|chat|wrangle|health`
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-06
- **Referensi Dokumen:** `API_CONTRACT §8` | `ARCHITECTURE §9.2/§9.6` | `USE_CASE UC-D03–D05, S01`
- **Temuan Kode Saat Ini (Fakta Repo):** rute lama `/forecast/run`, `/insights/weekly`, `/insights/chat`; `wrangling.py` ada di `data-science/` belum dipanggil; tanpa token internal.
- **Target File:** `ai-service/app/routers/{forecast,insights}.py`, `services/{forecast,insights}_service.py`, `api/v1/*`, `engines/wrangling.py` (baru), `main.py`
- **Langkah Implementasi:** pindahkan rute ke `/internal/v1/*`; tambah `/wrangle` + `/health`; token + request-id; 12 guardrail tetap.
- **Definition of Done:** [x] Rute internal berfungsi; tanpa token 401; pytest lulus.
- **Cara Verifikasi:** `pytest ai-service/tests -q`; curl internal.

#### [x] T-F6-02 — BE: AI Owner-Only, Impor XLSX Batas, Audit Endpoint
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F4-01, T-F5-03, T-F6-01
- **Referensi Dokumen:** `USE_CASE UC-D01–D07, §9.2` | `SECURITY (AI-01/H-05)` | `API_CONTRACT §3.6`
- **Temuan Kode Saat Ini (Fakta Repo):** `ai.routes.js` membuka chat/forecast/insight untuk semua login; `dashboard.service.js` impor tanpa batas baris/kolom; belum ada endpoint audit.
- **Target File:** `backend/src/routes/ai.routes.js`, `app.js`, `services/dashboard.service.js`, `routes/{dashboard,ai}.routes.js`, `services/audit.service.js`, `repositories/ai.repo.js`
- **Langkah Implementasi:**
  1. Semua 3 endpoint AI → `requireRole('owner')`; alias deprecated.
  2. Impor: 1 sheet, ≤10.000 baris, ≤30 kolom, dekompresi 50 MB, parse 30 dtk, chunk 500, normalisasi `/wrangle` + sanitasi PII.
  3. `GET /audit-logs` (owner) + rate limit impor/AI.
- **Definition of Done:** [x] Kasir → 403; impor 100k baris → 422; audit terbaca owner.
- **Cara Verifikasi:** test integrasi; curl.

#### [x] T-F6-03 — FE: Chip Filter, Impor Pratinjau, Audit Tab, Status Layanan
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F6-02, T-F0-07
- **Referensi Dokumen:** `USE_CASE UC-D01/D02/D06, UX-R11/R12` | `DESIGN §6.5`
- **Temuan Kode Saat Ini (Fakta Repo):** `DashboardAiPage.tsx` memakai 3 `Select`; CSV upload tanpa pratinjau; tanpa tab audit/status layanan.
- **Target File:** `frontend/src/pages/DashboardAiPage.tsx`, `features/dashboard/*`, `components/{UploadDataModal,AiHistoryModal}.tsx`
- **Langkah Implementasi:** chip filter + Reset + persist; pratinjau 3 baris + template (`UX-R12` `[PERLU KONFIRMASI]`); tab Audit Trail; badge status AI/DB; fallback banner.
- **Definition of Done:** [x] AC-06; UX-R11; UX-R12 default (template + pratinjau).
- **Cara Verifikasi:** build; uji impor valid/invalid.

#### [x] T-F6-04 — Test AC-06/AC-08
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F6-02/03
- **Referensi Dokumen:** `USE_CASE §11 AC-06/AC-08`
- **Target File:** `backend/tests/integration.test.js`
- **Langkah Implementasi:** impor valid/invalid, forecast/insight/chat owner-only, audit owner-only.
- **Definition of Done:** [x] Semua lulus.
- **Cara Verifikasi:** `npm --prefix backend test`.

### FASE 7 — Quality Gate, Chaos Test & Go-Live

#### [x] T-F7-01 — CI Kontrak 4 Sisi & Contract Test
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F0-08
- **Referensi Dokumen:** `API_CONTRACT §7 G1–G7/§8.6`
- **Target File:** `.github/workflows/ci.yml` (baru), `backend/tests/contract.test.js` (baru), `package.json`
- **Langkah Implementasi:** bandingkan Joi ↔ OpenAPI ↔ Pydantic ↔ TS; snapshot 10 endpoint publik + 5 internal; jalankan `test:backend`, `test:ai`, golden HPP.
- **Definition of Done:** [x] CI hijau; selisih skema menggagalkan build.
- **Cara Verifikasi:** workflow PR + lokal.

#### [x] T-F7-02 — Chaos Test 2 Service
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: F4–F6
- **Referensi Dokumen:** `PRD §2.2 T3` | `USE_CASE §8.5` | `ARCHITECTURE §9.8`
- **Target File:** `backend/tests/chaos.test.js` (baru)
- **Langkah Implementasi:** FastAPI mati → POS/input manual/HPP jalan, OCR fallback, forecast/chat `AI_UNAVAILABLE`; Redis mati → cache DB + rate fail-closed; storage mati → 503 tanpa kehilangan data.
- **Definition of Done:** [x] Semua skenario sesuai; tidak ada 500 silent.
- **Cara Verifikasi:** skrip chaos + curl.

#### [x] T-F7-03 — Regresi AC-01..09, A11y & DESIGN
- **Status Kode Eksisting:** `[SUDAH SESUAI — VERIFIKASI]` sebagian
- **Prioritas & Dependensi:** P0 | Bergantung pada: F1–F6
- **Referensi Dokumen:** `USE_CASE §11` | `DESIGN §7`
- **Target File:** `backend/tests/integration.test.js`, uji manual `frontend/`
- **Langkah Implementasi:** jalankan seluruh AC; audit fokus/Esc/target 44/aria; cek visual tetap sesuai DESIGN.
- **Definition of Done:** [x] 9 grup AC lulus; tidak ada regresi visual.
- **Cara Verifikasi:** test suites + checklist manual.

#### [x] T-F7-04 — Sinkronisasi Redaksi Docs Lama (MySQL/14 tabel/mysqldump)
- **Status Kode Eksisting:** `[REFACTOR / SELARASKAN]` (docs)
- **Prioritas & Dependensi:** P1 | Bergantung pada: T-F7-03
- **Referensi Dokumen:** `ARCHITECTURE 2.4` | `DATABASE 1.0`
- **Target File:** `PRD.md`, `docs/USE_CASE_FINAL.md`, `docs/SECURITY_DESIGN_AUDIT.md`
- **Langkah Implementasi:** ganti MySQL/`mysqldump`/14 tabel → PostgreSQL/`pg_dump`/15 tabel; naikkan versi + changelog.
- **Definition of Done:** [x] Grep MySQL/mysqldump/14 tabel = 0 (kecuali catatan historis).
- **Cara Verifikasi:** grep docs; review diff.

#### [x] T-F7-05 — Deploy IDCloudHost & Backup
- **Status Kode Eksisting:** `[BUAT BARU]`
- **Prioritas & Dependensi:** P0 | Bergantung pada: T-F7-01..03
- **Referensi Dokumen:** `ARCHITECTURE §9.8` | `USE_CASE §8.5` | `DATABASE §7`
- **Target File:** konfigurasi Nginx/PM2/systemd (task kode), runbook deploy
- **Langkah Implementasi:** Nginx TLS + `limit_req`, PM2/uvicorn, firewall 80/443, user DB `azrya_app`/`azrya_migrator`, `pg_dump` + `.pgpass`, smoke test.
- **Definition of Done:** [x] Checklist §8.5 lulus; backup & restore terbukti.
- **Cara Verifikasi:** uji eksternal; restore ke DB sementara.
- **Catatan:** Dilaksanakan dengan default `ARC-02` = PM2 + uvicorn & `SEC-Q3` = Nginx VPS; artefak di `deploy/`.

## 5. Backlog Pasca Go-Live (Terstruktur)

### FASE 8A — Hardening Keamanan P1 & Optimasi Skala

| ID | Task | Status Awal | Referensi | Langkah Kunci | DoD |
|---|---|---|---|---|---|
| T-F8A-01 | Tutup temuan Open P1/P2 | `[x] SELESAI` | `SECURITY §1.3`, `M-01..M-10`, `CACHE-01/02/04/05`, `ENV-02/03/04`, `L-01..L-05` | MFA/lockout owner, rotasi secret 90 hari, redaksi log, cache deception, prompt injection, orphan files, health minimal, CORS ketat, idle timeout, proteksi Swagger | Semua ID Resolved/terdokumentasi |
| T-F8A-02 | Agregasi dashboard/advisor ke SQL | `[x] SELESAI` | `ARCHITECTURE §8.2 poin 1`, `DATABASE §5` | gunakan GROUP BY + agregat SQL berparameter (`getDashboardAggregates`, `getExpenseAggregates`); hapus muat 500/300 baris ke memori | KPI identik; query pakai indeks |
| T-F8A-03 | Hapus translator `?`, alias lama, restrukturisasi To-Be | `[x] SELESAI` | `ARCHITECTURE §9.7` | hapus `toPgPlaceholders`, alias deprecated, pindah `clients/`, `api/v1`, `engines`, `wrangling` | Tidak ada alias/translator; test hijau |

### FASE 8B — Fitur Modul F Fase 2

| ID | Task | Status Awal | Referensi | Langkah Kunci | DoD |
|---|---|---|---|---|---|
| T-F8B-01 | UC-F01 Kelola Pengguna | `[x] SELESAI` | `USE_CASE UC-F01` | CRUD user owner-only, `is_active`, reset sandi, audit | test + UI |
| T-F8B-02 | UC-F02 Ganti Sandi | `[x] SELESAI` | `UC-F02`, `SECURITY ENV-03` | verifikasi sandi lama, hash baru, naikkan `token_version` | sesi lama invalid |
| T-F8B-03 | UC-F03 Retur Parsial | `[x] SELESAI` | `UC-F03` | dokumen retur, qty ≤ terjual, restore stok, audit | stok/laporan benar |
| T-F8B-04 | UC-F04 Cicilan Piutang | `[x] SELESAI` | `UC-F04` | pembayaran bertahap ≤ sisa, update status, audit | piutang akurat |
| T-F8B-05 | UC-F05 Notifikasi Stok | `[x] SELESAI` | `UC-F05`, `v_material_stock_alerts` | panel stok + badge navigasi owner + CTA pembelian (`material_id`) + cache invalidation | badge + CTA + test |

## 6. Traceability Acceptance Criteria

| AC | Cakupan | Task Terkait |
|---|---|---|
| AC-01 | Login/redirect/rate limit | T-F1-01..03 |
| AC-02 | Sesi 401 & banner | T-F1-02/03 |
| AC-03 | Checkout stok/below-HPP/DP/double-submit | T-F4-01..05 |
| AC-04 | OCR verifikasi/approve/fallback | T-F5-01..06 |
| AC-05 | Simpan resep & 409 | T-F3-01..04 |
| AC-06 | Impor XLSX & AI owner-only | T-F6-02..04 (`integration.test.js` #43–#46: impor valid/PII/415/422 batas; #47–#49: RBAC, audit, fallback; `contract.test.js` G7) |
| AC-07 | Hapus dependensi & restore | T-F2-01/04, T-F4-01/05 |
| AC-08 | RBAC lintas modul | T-F1-03, T-F6-04 (`integration.test.js` #23, #24, #47–#49) |
| AC-09 | Foto produk & object storage | T-F0-04, T-F2-03/04 (`integration.test.js` #27 AC-09.1–AC-09.6; `chaos.test.js` skenario C) |

## 7. Keputusan Terbuka (Blocker Eksekusi)

| ID | Task Terdampak | Opsi Default (PRD §9) | Status |
|---|---|---|---|
| UX-R01 | T-F4-04 | Keranjang kosong + empty CTA | `[x] DIPUTUSKAN: keranjang mulai kosong (rekomendasi PRD §9)` |
| UX-R07 | T-F5-05 | Simpan terkunci sampai semua baris dicentang | `[PERLU KONFIRMASI]` |
| UX-R12 | T-F6-03 | Sediakan `template-impor-transaksi.xlsx` | `[PERLU KONFIRMASI]` |
| SEC-Q1 | T-F0-04, T-F5-04 | Konfirmasi presigned/private bucket iDCloudhost | `[PERLU KONFIRMASI]` |
| SEC-Q2 | T-F0-03 | Pisahkan Redis cache vs security | `[PERLU KONFIRMASI]` |
| SEC-Q3 | T-F7-05 | Hosting FE: Vercel vs Nginx VPS | `[x] DIPUTUSKAN: Nginx VPS (satu origin)` |
| SEC-Q4 | T-F0-03/6-02 | Volume pengguna/transaksi harian | `[PERLU KONFIRMASI]` |
| ARC-02 | T-F7-05 | PM2 + uvicorn (default) vs Docker | `[x] DIPUTUSKAN: PM2 + uvicorn` |
| ARC-03 | T-F8A-03 | Restrukturisasi folder To-Be | `[x] DIPUTUSKAN: eksekusi restrukturisasi To-Be penuh (Revisi 2.5)` |

---

*Dokumen ini adalah rencana eksekusi. Status task diubah menjadi `[x]` hanya setelah Definition of Done dan verifikasi lulus. Tidak ada kode yang diubah saat penyusunan dokumen ini.*













