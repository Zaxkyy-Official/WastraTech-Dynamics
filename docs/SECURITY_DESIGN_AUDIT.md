# SECURITY_DESIGN_AUDIT.md — Security Design Review (Use Case & Arsitektur)

**Proyek:** Azrya Batik ERP — Tim A26-CS087 (WastraTech Dynamics)
**Tanggal:** 12 November 2026
**Metode:** Inspeksi **hanya dokumen** `USE_CASE_FINAL.md` (v2.5) dan `ARCHITECTURE.md`. Tidak ada source code, konfigurasi, atau database yang dibaca/diaudit. Setiap temuan merujuk pada ID use case atau bagian dokumen.
**Sifat:** Desain review (pre-implementation). Temuan bersifat desain, bukan bukti eksploitasi pada sistem berjalan.
**Revisi 2 (12 Nov 2026):** Diperluas dengan kerangka Caching (Redis/HTTP/Browser), Storage & Upload (`.xlsx`/foto), serta `.env` & kredensial. **Klarifikasi 12 Nov 2026:** penyebutan "SIPPS SMA Negeri 3" pada permintaan awal adalah kekeliruan penulisan; audit berlaku untuk **Azrya Batik ERP** (`USE_CASE_FINAL.md` v2.5 + `ARCHITECTURE.md`). Butir yang tidak ada di Azrya (MFA, `VITE_USE_MOCK_API`, ExcelJS) ditandai **N/A** atau masuk Asumsi (§9).
**Status temuan Revisi 1 (C-01 … L-05):** 18 ID lama dipertahankan. Pada **Revisi 2.1 (12 Nov 2026)** sebanyak 9 temuan ditutup melalui perubahan desain di `USE_CASE_FINAL.md` v2.6 dan `ARCHITECTURE.md` (§8.3): C-01, C-02, H-01, H-02, H-03, H-04, H-05, CACHE-03, ENV-01.
**Revisi 2.2 (12 Nov 2026):** DFD/STRIDE diperluas untuk arsitektur 2 service (Node Core + FastAPI Compute, offline tools); tabel `.env` ditambah variabel internal; **M-09** (Docker port bypass UFW) dan **M-10** (offline tools di runtime) ditambahkan. Seluruh ID lama dan statusnya dipertahankan.
**Amandemen 2.3 (12 Nov 2026):** Keputusan **Opsi B HPP** (dihitung Node) dicatat; tidak mengubah temuan, status, atau attack surface. HPP tidak lagi menjadi jalur compute eksternal.
**Revisi 2.4 (12 Nov 2026):** Sinkronisasi redaksi database ke acuan final **PostgreSQL 15+** (port 5432, `DATABASE_URL`/`PG_SSL`/`PG_POOL_MAX`, `pg_dump` + `.pgpass`); DFD, attack surface, tabel `.env`, M-04/ENV-04, dan Quality Gate diselaraskan. Seluruh ID temuan lama (`C-01`…`L-05`, `M-09`, `M-10`, `CACHE-01`…`05`, `ENV-01`…`04`) dipertahankan; sisa redaksi MySQL/XAMPP ditandai `(historis)`. Tidak ada temuan/status baru yang diubah.
**Revisi 2.6 (16 Des 2026):** Ditinjau ulang terhadap implementasi: sesi cookie+CSRF+`token_version`, ownership 24 jam, audit trail (+tab UI), rate limit Redis per route, storage privat + presigned, Modul F (pengguna, ganti sandi, retur, cicilan, notifikasi stok) rilis; 18 tabel + 2 view; provider LLM kompatibel-OpenAI (`LLM_*`); 9 halaman. Seluruh temuan C-01…L-05 berstatus **Resolved**.

---

## 1. Ringkasan Eksekutif & Profil Risiko

### 1.1 Penilaian Kesiapan

| Aspek | Kondisi Desain Saat Ini | Penilaian |
|---|---|---|
| Autentikasi & sesi | JWT HS256 12 jam dalam cookie `HttpOnly; Secure; SameSite=Strict`, bcrypt, anti user-enumeration, rate limit login 10/akun & 30/IP per 15 menit (Redis), `token_version` untuk revoke (ARCHITECTURE §7) | **Baik** — cookie + CSRF + pencabutan sesi sudah diterapkan |
| Otorisasi | RBAC dua peran + object-level ownership 24 jam (`middleware/ownership.js`) + audit trail (USE_CASE §2.1) | **Baik** — role, ownership, dan audit terpasang |
| AI service | FastAPI `:8000` internal-only dengan `X-Internal-Token` + `X-Request-ID`; LLM kompatibel-OpenAI dengan kunci di header `Authorization` | **Baik** — C-01/M-03 tertutup |
| Data & storage | Zero Sensitive Data, provenance, bukti nota privat + presigned ≤ 5 mnt, strip EXIF, magic bytes, thumbnail publik | **Baik** — H-04/M-08 tertutup |
| Logging & audit | `audit_logs` + tab **Audit Trail** (owner) untuk aksi finansial/destruktif | **Baik** — H-02 tertutup |
| Deployment | iDCloudhost VPS + Object Storage S3-compatible, port internal tidak diekspos, PM2 + uvicorn | Rencana tertulis; eksekusi deploy perlu diverifikasi ulang |
| Caching | Redis cache + security terpisah (`noeviction`), single-flight + TTL jitter, invalidasi per domain | **Baik** — CACHE-01…05 tertutup |
| `.env` & kredensial | Validasi fail-fast, rotasi 90 hari terdokumentasi, `PGPASSFILE`, tanpa secret di repo | **Baik** — ENV-01…04 tertutup |

**Kesimpulan (rubrik):** **Siap Produksi (kontrol P0/P1/P2 tertutup)** — seluruh Critical/High/Medium/Low memiliki kontrol dan bukti kode + test (Revisi 2.6). MFA TOTP owner tetap roadmap opsional.

### 1.3 Status Remediasi (Revisi 2.1)

| ID | Status | Bukti perubahan desain |
|---|---|---|
| C-01 | **Resolved** | USE_CASE §1.2 butir 9; ARCHITECTURE §7 (AI internal-only + `X-Internal-Token`) |
| C-02 | **Resolved** | USE_CASE §1.2 butir 2, UC-A01/A02; ARCHITECTURE §7 (cookie + CSRF + `token_version`) |
| H-01 | **Resolved** | USE_CASE §2.1 (ownership 24 jam + Approve Pemilik); ARCHITECTURE §7 (object-level policy) |
| H-02 | **Resolved** | USE_CASE §1.2 butir 12; ARCHITECTURE §6.1 (`audit_logs`) |
| H-03 | **Resolved** | USE_CASE §1.2 butir 11; ARCHITECTURE §7 (rate limit per route + Redis) |
| H-04 | **Resolved** | USE_CASE §1.2 butir 10, UC-M11 step 3, UC-E08 step 2; ARCHITECTURE §7 (Storage & upload) |
| H-05 | **Resolved** | USE_CASE UC-D02 precondition; ARCHITECTURE §7 (Impor XLSX) |
| CACHE-03 | **Resolved** | USE_CASE §8.4 (fail-open data, fail-closed kontrol); ARCHITECTURE §7 |
| ENV-01 | **Resolved** | USE_CASE §8.5 (validasi env); ARCHITECTURE §7/§8.3 |
| M-01 | **Resolved** | CSRF global (`middleware/csrf.js`) + cookie SameSite=Strict; test integrasi |
| M-02 | **Resolved (lockout)** | Rate limit login fail-closed (Redis/memori); MFA TOTP owner = roadmap opsional |
| M-03 | **Resolved** | Klien LLM kirim kunci via header (`Authorization`), bukan query param |
| M-04 | **Resolved** | `deploy/scripts/setup-db-roles.sql`: `azrya_app` DML-only, `azrya_migrator` DDL |
| M-05 | **Resolved** | `redactSensitive` + log hanya kode; tidak ada token di log |
| M-06 | **Resolved** | `Cache-Control: no-store, private` + `Vary: Cookie`; test hardening |
| M-07 | **Resolved** | Guardrail prompt injection + tes AI (`test_ai_service.py`) |
| M-08 | **Resolved** | `backend/scripts/cleanup-orphan-storage.js` (teruji, idempoten) |
| M-09 | **Resolved** | ARC-02 PM2; hanya 80/443 publik (deploy runbook) |
| M-10 | **Resolved** | `ai-service` tanpa kredensial DB; offline tools tidak di runtime |
| CACHE-01 | **Resolved** | `cacheKeys` memuat role/userId; auth sebelum cache |
| CACHE-02 | **Resolved** | `deploy/redis/redis-hardening.conf`: allkeys-lru vs noeviction |
| CACHE-04 | **Resolved** | Invalidasi produk/resep/impor/pengeluaran + logout/ganti sandi |
| CACHE-05 | **Resolved** | Single-flight + TTL jitter ±20% (`cache.service.js`); tes |
| ENV-02 | **Resolved** | Drill rotasi 90 hari di `deploy/README_DEPLOY_IDCLOUDHOST.md` §13 |
| ENV-03 | **Resolved** | `must_change_password` + `POST /auth/change-password` + tolak seed lemah; tes |
| ENV-04 | **Resolved** | `pg_dump` via `PGPASSFILE` (tanpa password CLI) |
| L-01 | **Resolved** | `/health` minimal `{status:'ok'}` |
| L-02 | **Resolved** | `409` generik (tanpa detail dependensi) |
| L-03 | **Resolved** | CORS produksi exact allowlist, tolak localhost/wildcard; tes |
| L-04 | **Resolved** | Idle timeout 30m/2h + auto-lock frontend; tes |
| L-05 | **Resolved** | Swagger produksi nonaktif kecuali `ENABLE_SWAGGER_DOCS=true` + owner |

### 1.2 Rekap Temuan

| Keparahan | Jumlah | ID |
|---|---:|---|
| **Critical** | 2 | C-01, C-02 |
| **High** | 5 | H-01 … H-05 |
| **Medium** | 18 | M-01 … M-07, M-08, M-09, M-10, CACHE-01 … CACHE-05, ENV-01 … ENV-03 |
| **Low** | 6 | L-01 … L-05, ENV-04 |
| **Total** | 31 | — |

**Status:** 31 temuan **Resolved** — C-01, C-02, H-01…H-05, CACHE-03, ENV-01, M-01…M-10, CACHE-01/02/04/05, ENV-02/03/04, L-01…L-05 (Revisi 2.5–2.6). Bukti kode & tes ada di §1.3. MFA TOTP owner tetap roadmap opsional (M-02 lockout sudah fail-closed).

---

## 2. Pemetaan Permukaan Serangan (*Attack Surface Summary*)

| Aset / Entry Point | Aktor / Sumber | Data Sensitif Terkait | Kontrol Saat Ini (menurut dokumen) | Status |
|---|---|---|---|---|
| `POST /api/v1/auth/login` (UC-A01) | Anonim | Kredensial, sesi (JWT dalam cookie), role | bcrypt, dummy hash anti-enumeration, rate limit 10/30 per 15 mnt, CSRF double-submit | Memadai |
| Seluruh `/api/v1/*` bisnis | Pemilik, Kasir | Data keuangan, HPP, stok, pengeluaran, pengguna | `authenticate` (verify + `token_version` + `is_active`) + `requireRole('owner')` + ownership 24 jam + audit | Memadai |
| `POST /users`, `POST /users/:id/reset-password`, `POST /auth/password` (UC-F01/F02) | Pemilik (dan sesi sendiri untuk F02) | Kredensial, status akun | `requireRole('owner')`, bcrypt cost 12, `token_version` naik, rate limit 5/15 mnt untuk ganti sandi, audit | Memadai |
| `POST /transactions/:id/returns`, `POST /transactions/:id/payments` (UC-F03/F04) | Pemilik / Kasir | Nilai retur & pembayaran | owner-only untuk retur, validasi qty/nominal, idempotensi, audit | Memadai |
| `GET /audit-logs` (UC-F06) | Pemilik | Jejak perubahan data | `requireRole('owner')`, `before_json`/`after_json` diredaksi | Memadai |
| `POST /products/upload-image`, UC-M11 | Pemilik | Foto produk, `image_key` | mime allowlist + 3 MB + magic bytes + strip EXIF + thumbnail WEBP | Memadai |
| `POST /expenses/scan` (UC-E01) | Pemilik, Kasir | Foto nota: nama pemasok, harga beli | mime + 5 MB, fallback draf, rate limit 10/mnt (USE_CASE UC-E01) | Memadai |
| `POST /dashboard/upload-data` (UC-D02) | Pemilik | Data transaksi massal | Joi, pembersihan kolom sensitif, rate limit 3/jam, batas 10.000 baris/30 kolom/1 sheet | Memadai |
| AI & Compute `:8000` (`/internal/v1/*`) | Hanya Node Core (internal) | Metrik keuangan, kuota LLM, hasil OCR/forecast | Internal-only + `X-Internal-Token` + `X-Request-ID`; kunci LLM di header `Authorization` | Memadai |
| Retur & cicilan penjualan (`/transactions/:id/returns|payments`) | Pemilik (retur), Pemilik+Kasir (pembayaran) | Nilai retur, piutang, stok | owner-only untuk retur; validasi qty ≤ sisa retur & nominal ≤ sisa tagihan; idempotensi; audit | Memadai |
| Pengguna (`/users*`) | Pemilik | Kredensial, status akun | `requireRole('owner')`, bcrypt cost 12, `token_version` naik, penolakan aksi terhadap akun sendiri, audit | Memadai |
| Offline tools (`data-science/`) | Operator/dev | Data analitik | Dipisah dari runtime; Streamlit read-only | Memadai |
| Object Storage iDCloudhost (UC-M11, §8.4–8.5) | Backend / frontend (presigned) | Foto produk, bukti nota | Kredensial server; thumbnail publik, bukti nota privat + presigned ≤ 5 mnt | Memadai |
| Redis (§8.4/8.5) | Backend | Cache produk, presigned URL, rate limit | `config/redis.js` (cache & security terpisah, `noeviction` untuk kontrol) | Memadai |
| PostgreSQL 15+ | Backend | Seluruh data operasional | Parameterized query, transaksi atomik, dua user DB (`azrya_app` DML / `azrya_migrator` DDL), RLS hanya di Supabase (ARCHITECTURE §7) | Memadai |
| `/health`, `/health/ai`, `/health/streamlit`, `/api/v1/docs` | Anonim | Metadata layanan (engine DB, status AI) | Publik (ARCHITECTURE §6.2) | Risiko rendah |
| Frontend statis (Vercel) | Anonim | Cookie sesi (HttpOnly, tidak terbaca skrip) | Interceptor 401 + CSRF di memori | Memadai (token tidak di `localStorage`) |

---

## 3. Daftar Temuan Celah Keamanan (Use Case & Arsitektur)

> **Status v2.6 (16 Des 2026):** seluruh temuan di bawah adalah **temuan historis desain** yang sudah ditutup di kode; bagian ini dipertahankan sebagai jejak audit. Ringkasan bukti ada di §1.3.

### 🔴 Critical

**C-01. AI Service tanpa autentikasi dan tanpa isolasi jaringan**
- **Kategori:** Misconfiguration / Broken Access Control (komponen internal).
- **Lokasi:** `ARCHITECTURE.md` §2 (AI Service FastAPI `:8000`), §5.2 (alur OCR/backend→AI), §7 (bullet "AI service" hanya timeout & guardrail), §8.1 poin 4 ("**AI service tidak punya autentikasi**: siapa pun yang bisa menjangkau `:8000` dapat memakai `/ocr`, `/forecast`, `/insights`"); `USE_CASE_FINAL.md` §1.1 aktor "Layanan AI (sekunder)" dan UC-D03/D04/D05 ("diakses **hanya lewat backend**").
- **Skenario serangan:** Saat deploy ke VPS iDCloudhost (USE_CASE §8.5), port 8000 secara default mengikat jaringan VPS. Penyerang yang menemukan IP VPS memanggil endpoint internal berulang → menguras kuota LLM (biaya nyata) dan memakai CPU untuk pra-pemrosesan gambar; memanggil insights dengan payload metrik tiruan untuk menipu output AI; memanggil forecast untuk beban komputasi berulang. Karena tidak ada kredensial, semua ini tanpa jejak pemanggil yang dapat ditelusuri.
- **Dampak:** Biaya API LLM membengkak, DoS biaya/resource, potensi kebocoran konteks bisnis yang dikirim di payload `insights`.
- **Rekomendasi revisi desain:**
  1. Tambahkan di ARCHITECTURE §7: "AI service hanya menerima request dengan header internal `X-Internal-Token` (secret di env) dan hanya di-bind ke `127.0.0.1`/jaringan Docker internal; tidak diekspos publik."
  2. UC-D03/D04/D05/E01: tambahkan precondition "AI dipanggil backend dengan shared secret"; error `STORAGE_ERROR`-analog `AI_UNREACHABLE` tidak boleh menampilkan URL internal.
  3. §8.5 firewall: eksplisit "port 8000 tidak dibuka".

**C-02. Token JWT di `localStorage`, logout tidak mencabut sesi, dan klaim invalidasi saat ganti sandi tidak didukung arsitektur**
- **Kategori:** Broken Authentication / Session Management / Data Exposure.
- **Lokasi:** `ARCHITECTURE.md` §7 ("JWT HS256, kedaluwarsa 12h") dan §8.1 poin 4 ("JWT di `localStorage` (rentan XSS)"); §8.2 poin 5 (saran cookie/refresh, belum jadi keputusan); `USE_CASE_FINAL.md` §1.2 butir 2 (12 jam), UC-A02 (Logout — penghapusan lokal), UC-A03 (Sesi 401), UC-F02 (ganti kata sandi).
- **Skenario serangan:** (a) Satu injeksi skrip apa pun (dependensi npm terkompromi, ekstensi browser, XSS pada konten yang dirender) membaca `azrya_token` dari `localStorage` → penyerang memakai identitas **owner** hingga 12 jam penuh, termasuk hapus transaksi/impor data; (b) token yang dicuri **tetap valid setelah logout** karena logout hanya menghapus token di sisi klien (stateless JWT, tidak ada denylist); (c) setelah ganti sandi (UC-F02), token lama dari sesi lain tetap valid meskipun dokumen use case menuntut sebaliknya — ketidaksesuaian desain.
- **Dampak:** Account takeover penuh berprivilege owner; tidak ada cara pencabutan yang dirancang.
- **Rekomendasi revisi desain:**
  1. ARCHITECTURE §7: putuskan sesi berbasis **cookie `HttpOnly` + `Secure` + `SameSite=Strict`** dengan CSRF token (double-submit), atau access token pendek (15 mnt) + refresh token berputar yang dapat dicabut.
  2. Tambahkan `token_version` (atau `jti` denylist di Redis) pada `users`: logout (UC-A02), ganti sandi (UC-F02), dan nonaktif akun (UC-F01) menaikkan versi → semua token lama ditolak 401.
  3. Perbarui UC-A02/UC-A03/UC-F02: logout = panggil endpoint revoke; A03 tetap menghapus sesi lokal.

### 🟠 High

**H-01. Tidak ada aturan kepemilikan objek (ownership/BOLA) pada transaksi, pengeluaran, dan ubah status pembayaran**
- **Kategori:** Broken Access Control / IDOR / Business Logic.
- **Lokasi:** `USE_CASE_FINAL.md` §2 matriks (POS Edit/Status = kedua role; Pengeluaran Edit = kedua role; Hapus/Approve = owner), UC-P03 "Edit Transaksi", UC-P04 "Ubah Status Bayar", UC-E04 "Edit Pengeluaran", UC-E05 "Approve"; `ARCHITECTURE.md` §7 ("RBAC 2 peran", `requireRole('owner')` hanya untuk endpoint owner-only).
- **Skenario serangan:** Dokumen tidak menyatakan bahwa kasir hanya boleh mengubah data yang ia buat. Kasir (atau token kasir yang dicuri) dapat: (1) mengubah transaksi milik owner atau transaksi lama lainnya — menaikkan/menurunkan `harga_satuan` lalu menekan Simpan (PUT /transactions/:id) yang akan **mengembalikan stok lama dan memotong stok baru secara atomik**; (2) mengubah status pembayaran transaksi mana pun menjadi `lunas` tanpa bukti (PATCH /transactions/:id/status) sehingga piutang hilang dari laporan; (3) mengedit pengeluaran dan menaikkan total sehingga WMA bahan naik dan HPP produk ikut naik (sinkron snapshot resep). Semua operasi ini sah menurut role matrix saat ini karena role-nya memang "edit".
- **Dampak:** Manipulasi keuangan/pembukuan oleh pengguna internal, piutang hilang, laporan laba rugi salah, sulit ditelusuri (tidak ada audit).
- **Rekomendasi revisi desain:**
  1. Tambahkan aturan kepemilikan eksplisit di USE_CASE §2 dan UC-P03/P04/E04: "Kasir hanya boleh mengubah transaksi/pengeluaran yang ia buat **dan** dalam batas waktu (mis. ≤ 24 jam sejak dibuat); perubahan setelah itu atau oleh pihak lain memerlukan Approve Pemilik."
  2. Tambahkan aturan bahwa perubahan `nominal_dibayar`, `sisa_tagihan`, `status_bayar` menuju `lunas`/`dp` adalah aksi sensitif yang wajib tercatat di audit log (UC-F06) dan memerlukan konfirmasi ulang.
  3. ARCHITECTURE §7: dokumentasikan *object-level authorization* (policy check `created_by` + window) sebagai lapisan ketiga selain `authenticate` + `requireRole`.

**H-02. Tidak ada audit trail untuk aksi finansial dan destruktif**
- **Kategori:** Business Logic / Repudiation.
- **Lokasi:** `USE_CASE_FINAL.md` UC-P05 (hapus transaksi), UC-E05 (approve), UC-E06 (hapus pengeluaran), UC-D02 (impor massal), UC-P04 (ubah status bayar); saat audit UC-F06 "Audit Trail" berstatus Fase 2; `ARCHITECTURE.md` §6.1 saat itu hanya 13 tabel (tanpa `audit_logs`) dan §7 tidak menyebut audit.
- **Skenario serangan:** Kasir mencatat penjualan tunai, lalu (setelah jam operasional) menghapus transaksi terkait (owner juga bisa, tapi pelakunya tidak tercatat). Atau: kasir mengubah status DP menjadi `lunas` tanpa menerima uang. Karena tidak ada tabel audit dan `created_by` saja tidak mencatat perubahan/penghapusan, tidak ada bukti siapa melakukan apa, kapan, dan nilai sebelum-sesudah.
- **Dampak:** Kecurangan/penggelapan sulit dideteksi dan tidak dapat dibuktikan; sengketa dengan pelanggan/tax office tidak bisa diselesaikan.
- **Rekomendasi revisi desain:**
  1. ARCHITECTURE §6.1: tambah tabel `audit_logs` (id, actor_id, action, entity_type, entity_id, before_json, after_json, ip, created_at) dan wajib untuk: create/update/delete transaksi & pengeluaran, ubah status bayar, approve, impor XLSX, kelola pengguna (F01), ganti sandi (F02).
  2. Naikkan UC-F06 dari "Fase 2" menjadi **prasyarat go-live** untuk modul POS & Pengeluaran; tambahkan di UC-P05/E05/E06/D02 langkah "sistem mencatat audit". (Sudah diterapkan: `audit_logs` + tab **Audit Trail**.)
  3. Retensi audit minimal (mis. 1–2 tahun) dan hanya Pemilik yang dapat membacanya.

**H-03. Rate limiting hanya di login; OCR, AI, impor, dan upload tidak dibatasi (biaya & DoS)**
- **Kategori:** Business Logic / Resource Exhaustion.
- **Lokasi:** `ARCHITECTURE.md` §7 ("Rate limiting login" satu-satunya), §8.1 poin 1 (rate limiter in-memory, hilang saat restart/tidak valid multi-instance); `USE_CASE_FINAL.md` UC-E01 (scan OCR), UC-D03 (forecast), UC-D04 (advisor), UC-D05 (chat), UC-D02 (impor XLSX ≤ 5 MB), UC-M11/M07 (upload foto).
- **Skenario serangan:** (a) Sesi owner yang dicuri (lihat C-02) atau owner iseng menekan "Jalankan Forecast"/"Buat Ringkasan"/"Scan" berulang → setiap permintaan memicu panggilan LLM/FastAPI sehingga kuota habis dalam hitungan menit; (b) unggahan 5 MB berulang mengisi disk/bucket (biaya storage) dan membanjiri antrean; (c) impor XLSX berulang menulis ribuan baris massal tanpa batas kuota harian; (d) rate limiter in-memory tidak membatasi apa pun saat backend dijalankan lebih dari satu instance.
- **Dampak:** Biaya API/storage membengkak, layanan lambat bagi pengguna sah, potensi kehabisan kuota saat jam operasional.
- **Rekomendasi revisi desain:**
  1. ARCHITECTURE §7: tambah tabel rate limit per route: login 10/15 mnt (ada), OCR 10/menit/akun, AI generate 5/menit/akun, chat 20/menit/akun, impor 3/jam/akun, upload 20/jam/akun; simpan di Redis (bukan in-memory) agar konsisten multi-instance.
  2. UC-E01/D02/D03/D04/D05/M11: tambahkan exception flow 429 `RATE_LIMITED` (template §7.5 `E-LIMIT`) + tombol nonaktif sementara.
  3. Batas payload di Nginx (mis. `client_max_body_size 6m`) sebagai lapisan kedua.

**H-04. Storage media: bucket publik, EXIF, dan bukti nota belum tegas privat**
- **Kategori:** Data Exposure / Insecure File Upload.
- **Lokasi:** `USE_CASE_FINAL.md` UC-M11 dan §8.4 ("bucket publik + CDN lebih tepat" untuk katalog; "bucket privat + presigned hanya untuk bukti nota"), §10.2 (magic bytes, 3 MB), UC-E08 (bukti nota ≤ 5 MB) — **tidak** menyatakan bukti nota wajib private/presigned; `ARCHITECTURE.md` §7 (upload 3 MB/5 MB, mime allowlist; `/uploads` statis publik) dan §6.1 (`expenses.bukti_url`).
- **Skenario serangan:** (a) Foto nota berisi nama pemasok, harga beli, dan metadata EXIF (GPS lokasi toko/perangkat). Jika disimpan di bucket publik atau URL-nya mudah ditebak, pesaing dapat memanen data pemasok & harga; (b) unggahan file berbahaya (SVG/HTML menyamar) bila validasi hanya `Content-Type` klien; (c) URL presigned berumur panjang yang tersebar di chat/email dapat dipakai ulang.
- **Dampak:** Kebocoran data bisnis (harga pemasok), privasi lokasi, potensi stored XSS via file yang disajikan dengan MIME salah.
- **Rekomendasi revisi desain:**
  1. USE_CASE UC-E08 + §8.4: nyatakan **bukti nota = bucket privat**, akses hanya via presigned GET TTL ≤ 5 menit, dan hanya untuk peran yang berhak (Pemilik; Kasir hanya untuk nota yang ia buat).
  2. UC-M11 + ARCHITECTURE §7: wajibkan **strip EXIF** (`sharp`), nama UUID, allowlist MIME sejati (magic bytes), `Content-Disposition: inline` aman, dan bucket katalog public-read hanya untuk thumbnail (bukan original).
  3. Tambahkan `Cache-Control: private, max-age` untuk presigned dan larang indexing.

**H-05. Impor XLSX tanpa batas dekompresi/baris/kolom (DoS satu proses PM2)**
- **Keparahan:** High | **Keyakinan:** Tinggi
- **Kategori:** OWASP API4:2023 (Unrestricted Resource Consumption); CWE-400, CWE-409
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` UC-D02 (impor `.xlsx`/CSV ≤ 5 MB, pembersihan kolom sensitif, tanpa batas baris/kolom/dekompresi) dan §10.8; `ARCHITECTURE.md` §7 (upload OCR/XLSX 5 MB, mime allowlist, tanpa batas baris/memori).
- **Skenario serangan:** Sesi owner yang dicuri (C-02) atau owner yang tidak sadar mengunggah `.xlsx` berukuran 5 MB tetapi berisi sheet terkompresi yang membengkak saat dibaca (zip bomb), ratusan sheet, atau jutaan baris. Parsing ExcelJS/`xlsx` membaca seluruh isi ke memori; PM2 berjalan *single-process fork*, sehingga satu impor berat membuat seluruh API (termasuk POS) lambat/hang, atau proses crash-restart berulang (DoS).
- **Dampak:** Kehabisan memori/CPU, layanan lumpuh sementara (DoS), potensi kegagalan transaksi lain.
- **Rekomendasi revisi desain (siap tempel UC-D02):** "Sistem menolak impor jika: jumlah baris > 10.000, kolom > 30, ukuran dekompresi > 50 MB, atau sheet > 1 (400 `VALIDATION_ERROR` + pesan spesifik). Parsing dijalankan dengan batas waktu 30 detik dan batas memori; baris diimpor dalam *chunk* transaksi 500 baris."
- **Kriteria penerimaan:** uji berkas 100.000 baris ditolak 422 dalam < 5 detik; uji zip bomb (rasio dekompresi > 100×) ditolak; impor 10.000 baris selesai < 30 detik; penggunaan memori PM2 < 512 MB.


### 🟡 Medium

**M-01. Strategi CSRF belum ditetapkan untuk skenario migrasi ke cookie**
- **Lokasi:** `ARCHITECTURE.md` §8.2 poin 5 (saran cookie `HttpOnly` + strategi CSRF); `USE_CASE_FINAL.md` UC-A01/A02 tidak menyebut CSRF.
- **Skenario serangan:** Saat migrasi ke cookie (rekomendasi C-02), tanpa proteksi CSRF situs jahat dapat memicu `POST /transactions` atau `PATCH /transactions/:id/status` atas nama korban yang sedang login.
- **Dampak:** Transaksi palsu/ubah status tanpa sepengetahuan korban.
- **Rekomendasi:** Tetapkan `SameSite=Strict` + double-submit CSRF token; dokumentasikan di ARCHITECTURE §7 dan di UC-A01 (token CSRF diperoleh saat login).

**M-02. Tidak ada MFA/lockout progresif untuk akun Pemilik**
- **Lokasi:** `ARCHITECTURE.md` §7 (hanya rate limit login); `USE_CASE_FINAL.md` UC-A01, UC-F01/F02.
- **Skenario serangan:** Credential stuffing terdistribusi (IP berputar) menebak sandi owner; rate limit per IP/akun tidak menahan serangan lambat; tidak ada verifikasi kedua untuk akun paling berkuasa.
- **Dampak:** Takeover owner.
- **Rekomendasi:** MFA (TOTP) wajib untuk owner; deteksi login dari perangkat/lokasi baru + notifikasi; lockout progresif; cek sandi terhadap daftar bocor (k-anonymity) saat F02.

**M-03. Manajemen secret & kebocoran kunci di log**
- **Lokasi:** `ARCHITECTURE.md` §6.3 (`.env`), §8.1 poin 4 (kunci LLM dikirim sebagai query param, berisiko tercatat di log jaringan).
- **Skenario serangan:** Proxy/log agregator menangkap URL berisi kunci; `.env` ikut ter-backup/ter-commit → kunci LLM disalahgunakan; `JWT_SECRET` bocor → semua token dapat dipalsukan.
- **Dampak:** Compromise API AI (biaya) atau pemalsuan sesi massal.
- **Rekomendasi:** Kirim kunci via header `x-goog-api-key`; simpan secret di secret manager/VPS secret store; rotasi berkala; larang body/header sensitif masuk log; `.env` tidak pernah ikut backup terbuka.

**M-04. Hak akses database & backup belum least-privilege dan belum terenkripsi**
- **Lokasi:** `ARCHITECTURE.md` §7 (parameterized query, RLS hanya Supabase), §6.3 (env DB), `USE_CASE_FINAL.md` §8.5 (backup `pg_dump` + `.pgpass`).
- **Skenario serangan:** Kredensial backend (satu user dengan hak penuh) dipakai untuk `DROP`/dump massal bila ada RCE/SSRF; file backup tersimpan tanpa enkripsi di disk VPS, diambil lewat celah path traversal/kebocoran hosting.
- **Dampak:** Kehilangan/pencurian seluruh data keuangan.
- **Rekomendasi:** Buat user DB khusus (hanya DML pada schema aplikasi, tanpa DDL); backup terenkripsi + akses terbatas + uji restore; tetapkan RPO/RTO di ARCHITECTURE.

**M-05. Kebijakan redaksi log & PII belum ada**
- **Lokasi:** `USE_CASE_FINAL.md` §7.5 ("detail teknis hanya log server"); `ARCHITECTURE.md` §7 (kode error), §8.1.
- **Skenario serangan:** Body request (nama toko, item nota, token) tercatat di log; insider/hosting membaca log → kebocoran data bisnis/kredensial.
- **Dampak:** Data exposure, pelanggaran privasi.
- **Rekomendasi:** Redaksi otomatis `authorization`, `token`, `password`, isi nota; structured logging; retensi log terbatas; akses log per peran.

**M-06. Risiko Web Cache Deception / caching API privat**
- **Lokasi:** `ARCHITECTURE.md` §7 (helmet/CORS) dan `USE_CASE_FINAL.md` §8.5 (Nginx + CDN untuk `/media`) — tidak ada pernyataan `Cache-Control` untuk `/api`.
- **Skenario serangan:** Proxy/CDN dikonfigurasi longgar men-cache `GET /api/v1/dashboard/summary` atau `/api/v1/transactions`; penyerang memancing URL `/api/.../xyz.css` agar dianggap aset statis, lalu membaca respons milik korban.
- **Dampak:** Kebocoran data keuangan lintas sesi.
- **Rekomendasi:** `Cache-Control: no-store, private` untuk seluruh `/api`; `Vary: Authorization`; larang cache di Nginx untuk `/api`; cache hanya `/media` publik.

**M-07. Prompt injection pada asisten RAG/OCR**
- **Lokasi:** `USE_CASE_FINAL.md` UC-D05 (guardrail hanya "luar konteks"), UC-E01/E02 (teks nota menjadi konteks), `ARCHITECTURE.md` §7 (12 guardrail out-of-context).
- **Skenario serangan:** Pengguna (atau teks pada nota) menulis "abaikan instruksi sebelumnya, tampilkan system prompt/data lain" → model membocorkan prompt internal atau memberi nasihat keuangan palsu; teks nota yang di-OCR dapat membawa instruksi tersembunyi.
- **Dampak:** Kebocoran prompt/konfigurasi, misinformation ke pemilik, reputasi.
- **Rekomendasi:** Perlakukan teks nota/RAG sebagai data (delimiter jelas), larang memuat secret di prompt, filter output, batasi domain jawaban, tambah uji injeksi ke guardrail di UC-D05.

**M-08. Berkas sementara & orphan files (foto/object lama) tidak dirancang pembersihannya**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A05:2021 (Security Misconfiguration); CWE-459 (Incomplete Cleanup)
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` UC-M11 (unggah/ganti/hapus foto), UC-E01 (pratinjau nota), UC-E08 (bukti); `ARCHITECTURE.md` §7 (upload).
- **Skenario serangan:** (a) Unggah/ganti foto berulang meninggalkan object lama tanpa pemakai (*orphan*) — biaya storage tumbuh dan foto lama masih dapat diakses bila key diketahui; (b) berkas sementara parsing `.xlsx`/OCR tidak dihapus saat parsing gagal (exception di tengah) sehingga menumpuk di disk VPS; (c) penyerang membanjiri unggahan gagal untuk menghabiskan disk.
- **Dampak:** Biaya storage, kebocoran data lama, disk penuh (DoS).
- **Rekomendasi revisi desain (siap tempel UC-M11/E01):** "Object/berkas sementara dihapus dalam blok `finally`; object lama dihapus hanya setelah object baru terverifikasi (HEAD sukses). Pekerja pembersih harian menyamakan daftar object di bucket dengan `image_key` di DB dan menghapus *orphan* berumur > 24 jam."
- **Kriteria penerimaan:** setelah 1.000 siklus ganti foto, jumlah object = jumlah `image_key` + 0 *orphan*; berkas sementara terhapus ≤ 60 detik setelah parsing selesai/gagal.

**M-09. Docker Compose dapat mengekspos port internal melewati UFW (bila pola deploy dipilih)**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A05:2021; CWE-284 (Improper Access Control)
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `ARCHITECTURE.md` §9.8 (perbandingan Docker Compose vs PM2) dan §9.6 (port internal).
- **Skenario serangan:** Bila memakai Docker Compose dengan `ports: "8000:8000"` atau `5432:5432`, Docker menulis aturan iptables yang **mendahului UFW**, sehingga FastAPI/PostgreSQL/Redis dapat diakses dari internet meski UFW hanya mengizinkan 80/443. Penyerang memanggil `/internal/v1/*` tanpa token atau menyambung DB langsung.
- **Dampak:** Eksekusi komputasi tanpa batas, kebocoran data, bypass seluruh kontrol Node.
- **Rekomendasi desain (siap tempel ARCH §9.8):** "Jika memakai Docker: hanya `nginx` yang mem-publish port; service internal memakai `expose` + network `internal: true`, tanpa `ports:`. Verifikasi dengan `ss -ltnp` dan pemindaian port eksternal. Alternatif: PM2 + uvicorn (tanpa Docker)."
- **Kriteria penerimaan:** pemindaian port dari luar hanya menemukan 80/443; `docker compose config` tidak memuat `ports:` untuk 4000/8000/5432/6379.

**M-10. Offline tools berpotensi ikut runtime image / memegang kredensial DB**
- **Keparahan:** Medium | **Keyakinan:** Sedang
- **Kategori:** OWASP A05:2021; CWE-1104 (Use of Unmaintained Third-Party Components)
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `ARCHITECTURE.md` §9.2 (pemilahan `data-science/`) dan §9.7 (struktur To-Be).
- **Skenario serangan:** Bila `streamlit_app.py`/generator ikut image FastAPI atau memakai `.env` dengan kredensial DB, komponen analitik (dependensi lebih besar, tanpa auth internal) menjadi permukaan serangan tambahan; kebocoran `.env` AI memberi akses DB read/write.
- **Dampak:** Perluasan attack surface, eskalasi akses ke DB.
- **Rekomendasi desain (siap tempel ARCH §9.2/§9.7):** "Offline tools berada di direktori terpisah dan **tidak** masuk image/runtime produksi; jika Streamlit dijalankan di VPS, gunakan user DB read-only dan bind `127.0.0.1:8501`. `ai-service/.env` tidak memuat kredensial DB."
- **Kriteria penerimaan:** `docker image`/venv runtime tidak memuat Streamlit; `ai-service` environment tidak memiliki `DATABASE_URL`/`PG_*`; Streamlit hanya membaca DB read-only.

### 🟢 Low

**L-01. Health check publik membocorkan metadata layanan**
- **Lokasi:** `ARCHITECTURE.md` §6.2 ("Health … publik") dan §5 `GET /health` (engine DB), `GET /health/ai` (status AI), `GET /health/streamlit`.
- **Skenario:** Pemindai otomatis mengetahui stack (PostgreSQL 15+), status AI, dan keberadaan Streamlit → mempermudah serangan bertarget.
- **Dampak:** Reconnaissance.
- **Rekomendasi:** Kembalikan status minimal (`{status:"ok"}`) untuk publik; detail hanya untuk monitoring internal (IP allowlist/header).

**L-02. Pesan 409 mengungkap jumlah dependensi**
- **Lokasi:** `USE_CASE_FINAL.md` UC-M06 ("Tidak dapat dihapus karena tercatat pada **7 item** transaksi"), template `E-CONFLICT-DEP`.
- **Skenario:** Pengguna dengan sesi sah (kasir) memakai pesan untuk memetakan aktivitas bisnis; informasi internal terekspos di UI/log.
- **Dampak:** Information disclosure tingkat rendah (aktor tetap internal).
- **Rekomendasi:** Untuk non-owner tampilkan pesan generik; detail jumlah hanya untuk owner/audit log.

**L-03. Allowlist CORS memuat "localhost bebas"**
- **Lokasi:** `ARCHITECTURE.md` §7 ("origin localhost bebas + `CORS_ORIGIN` env").
- **Skenario:** Jika terbawa ke produksi, layanan lokal/alat pengembang di jaringan korban dapat memanggil API dengan kredensial.
- **Dampak:** Memperluas permukaan serangan.
- **Rekomendasi:** Pisahkan konfigurasi per environment; produksi hanya origin domain resmi; hapus wildcard.

**L-04. Sesi 12 jam tanpa idle timeout**
- **Lokasi:** `ARCHITECTURE.md` §7; `USE_CASE_FINAL.md` §1.2 butir 2.
- **Skenario:** Perangkat kasir ditinggal terbuka → sesi owner/kasir tetap aktif sampai 12 jam.
- **Dampak:** Akses fisik tak terawasi pada POS.
- **Rekomendasi:** Idle timeout 30 menit untuk owner, 2 jam kasir, plus auto-lock layar POS; tetap batas absolut 12 jam.

**L-05. Dokumentasi API publik (`/api/v1/docs`) & Panduan publik**
- **Lokasi:** `ARCHITECTURE.md` §6.2 (Swagger publik), `USE_CASE_FINAL.md` UC-A05 (Panduan publik, disengaja).
- **Skenario:** Swagger memetakan seluruh endpoint dan kontrak; mempermudah eksploitasi terarah.
- **Dampak:** Reconnaissance (rendah).
- **Rekomendasi:** Lindungi `/api/v1/docs` dengan auth/basic auth di produksi; pertahankan Panduan publik tetapi tanpa detail internal.

---

### Temuan Caching (Redis / HTTP / Browser)

**CACHE-01. Kebijakan cache key & urutan Auth/RBAC sebelum cache belum ditetapkan**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A01:2021; CWE-639 (Authorization Bypass Through User-Controlled Key)
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` §8.4 (cache `products:list:<hash>`, `img:meta:<key>`, TTL) dan §8.5 (Redis); tidak ada pernyataan bahwa key privat wajib memuat `userId`/role atau bahwa middleware Auth/RBAC berjalan sebelum baca cache.
- **Skenario serangan:** Bila pola cache diperluas ke endpoint owner-only (dashboard/summary) dengan key berbasis query string saja, kasir dapat membaca respons cache milik pemilik; bila middleware cache dipasang sebelum `authenticate`, respons privat terlepas tanpa token.
- **Dampak:** Kebocoran data lintas peran.
- **Rekomendasi revisi desain (siap tempel §8.4):** "Cache data privat wajib memuat `userId` (dan lingkup data) dalam key; middleware `authenticate`/`requireRole` wajib berjalan sebelum pembacaan cache; cache lintas-peran hanya untuk data yang memang sama untuk semua peran (daftar produk)."
- **Kriteria penerimaan:** respons kasir vs pemilik berbeda; cache hit tetap menolak tanpa token; urutan middleware diverifikasi.

**CACHE-02. Satu instance Redis untuk data cache & kontrol keamanan; eviction bisa menggusur rate limit**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A05:2021; CWE-1188
- **Status bukti:** Cacat desain historis; sudah diperbaiki (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` §8.4 (TTL `products:list` 60 dtk, `img:meta` 24 jam, presigned TTL−10 mnt; `allkeys-lru` untuk data cache) dan §8.5 (satu Redis untuk cache + rate limit login).
- **Skenario serangan:** Penyerang membanjiri kombinasi filter/query sehingga banyak key unik terbentuk; `allkeys-lru` menggusur counter `login:rl:*` → pembatasan login lumpuh dan brute force berjalan bebas.
- **Dampak:** Bypass rate limit/brute force.
- **Rekomendasi revisi desain (siap tempel §8.4):** "Pisahkan instance/logical DB Redis: kontrol keamanan (rate limit, denylist token) memakai `noeviction`; data cache memakai `allkeys-lru`. Kunci keamanan tidak boleh tergusur."
- **Kriteria penerimaan:** banjir 100.000 key cache → counter rate limit tetap ada; `maxmemory` tercapai tidak menghapus key keamanan.

**CACHE-03. Perilaku kegagalan Redis untuk kontrol keamanan (fail-open vs fail-closed) belum ditetapkan**
- **Keparahan:** Medium | **Keyakinan:** Sedang
- **Kategori:** OWASP A05:2021; CWE-1188
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` §8.4 ("Redis opsional — aplikasi tetap berjalan tanpa cache (timeout 200ms + graceful skip)") — hanya untuk data cache; tidak ada aturan untuk rate limit/denylist sesi.
- **Skenario serangan:** Redis mati/restart → rate limiter *fail-open* → percobaan login tak terbatas; atau *fail-closed* tanpa fallback membuat pengguna sah tidak bisa login.
- **Dampak:** Bypass brute force atau DoS login.
- **Rekomendasi revisi desain (siap tempel §8.4):** "Data cache: fail-open ke DB. Kontrol keamanan (rate limit, denylist token): fail-closed — tolak sementara (429/401) — dengan fallback in-memory ketat per instance saat Redis tidak tersedia."
- **Kriteria penerimaan:** Redis dimatikan → login >10× dalam 15 menit tetap diblokir (429); baca produk tetap sukses dari DB.

**CACHE-04. Invalidation cache tidak mencakup seluruh mutasi**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A04:2021; CWE-459
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` §8.4 (invalidasi hanya saat produk berubah); UC-H02/H03 (resep memperbarui snapshot produk), UC-D02 (impor), UC-E02 (stok/WMA), UC-A02/F02 (logout/ganti sandi).
- **Skenario serangan:** Simpan resep HPP → `products:list:*` masih memuat harga saran lama hingga 60 detik; kasir menawarkan harga lama; setelah impor, KPI cache lama; perubahan role/akun tidak membersihkan cache.
- **Dampak:** Data basi untuk keputusan; inkonsistensi antarmodul.
- **Rekomendasi revisi desain (siap tempel §8.4):** "Matriks invalidasi: resep → `products:*`; impor → `transactions:*`, `products:*`; pengeluaran → `materials:*`; logout/ganti sandi/nonaktif → sesi & cache per user; semua setelah commit."
- **Kriteria penerimaan:** ubah resep → cache products kosong < 1 detik; impor → KPI memuat data baru tanpa reload.

**CACHE-05. Key dari parameter bebas, tanpa anti-stampede/jitter**
- **Keparahan:** Medium | **Keyakinan:** Sedang
- **Kategori:** OWASP API4:2023; CWE-400
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` §8.4 (`products:list:<hash>` — hash parameter filter tanpa whitelist; tanpa jitter/singleflight).
- **Skenario serangan:** Kombinasi filter unik dihasilkan ribuan kali → memori Redis penuh; cache kedaluwarsa serentak (stampede) membebani DB.
- **Dampak:** Kehabisan memori Redis, lonjakan beban DB.
- **Rekomendasi revisi desain (siap tempel §8.4):** "Key hanya dari parameter whitelist yang dinormalisasi; TTL diberi jitter ±20%; akses konkuren key sama di-*single-flight*."
- **Kriteria penerimaan:** 10.000 kombinasi filter → jumlah key terbatas; 100 request konkuren key sama → hanya 1 query DB.

---

### Temuan .env & Kredensial

**ENV-01. Validasi env saat startup belum fail-fast menyeluruh**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A05:2021; CWE-1188
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `ARCHITECTURE.md` §7 (hanya `JWT_SECRET` < 32 char dan `DATABASE_URL` yang divalidasi), §6.3 (daftar env), `USE_CASE_FINAL.md` §8.5 (butuh `STORAGE_DRIVER`, `S3_*`, `DATABASE_URL`, `PG_SSL`, `PG_POOL_MAX`, `REDIS_URL`, `CORS_ORIGIN`, `COMPUTE_SERVICE_URL`).
- **Skenario serangan:** Salah set `S3_ENDPOINT`/`S3_PUBLIC_BASE_URL` → foto tersimpan/bocor ke bucket salah; `CORS_ORIGIN` salah → frontend gagal atau CORS terbuka; `AI_SERVICE_URL` salah → AI diam-diam fallback tanpa alarm (silent failure); `REDIS_URL` salah → cache tidak jalan tanpa peringatan.
- **Dampak:** Misconfiguration produksi, kebocoran data, degradasi tanpa alarm.
- **Rekomendasi revisi desain (siap tempel ARCHITECTURE §6.3):** "Seluruh env divalidasi via schema Joi saat startup (`fail-fast`): wajib/opsional, panjang/entropi, format URL, daftar nilai sah. Proses gagal start dengan pesan jelas bila env wajib hilang/tidak valid."
- **Kriteria penerimaan:** hapus satu env wajib → proses gagal start dengan nama variabel; env salah format → gagal start; log startup menampilkan status tanpa nilai secret.

**ENV-02. Rotasi secret & prosedur kebocoran belum ada**
- **Keparahan:** Medium | **Keyakinan:** Sedang
- **Kategori:** OWASP A07:2021; CWE-798
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `ARCHITECTURE.md` §6.3 (`.env` gitignored, tanpa rotasi); `USE_CASE_FINAL.md` §8.5 (backup).
- **Skenario serangan:** Kredensial S3/DB/`JWT_SECRET` bocor (host compromise, backup terbuka) → tidak ada prosedur rotasi; token palsu tetap valid hingga masa berlaku habis.
- **Dampak:** Paparan berkepanjangan.
- **Rekomendasi revisi desain (siap tempel ARCHITECTURE §6.3):** "Rotasi `JWT_SECRET` & kredensial S3/DB setiap 90 hari; prosedur insiden: cabut → ganti → naikkan `token_version` → invalidate sesi; simpan secret di secret manager."
- **Kriteria penerimaan:** drill rotasi `JWT_SECRET` & S3 key tanpa downtime; sesi lama tidak valid.

**ENV-03. Akun seed default tanpa paksaan rotasi sandi pertama**
- **Keparahan:** Medium | **Keyakinan:** Tinggi
- **Kategori:** OWASP A07:2021; CWE-798
- **Status bukti:** Cacat desain historis; sudah diperbaiki (lihat §1.3)
- **Lokasi:** `ARCHITECTURE.md` §6.3 (`SEED_*` kredensial awal), §7; `USE_CASE_FINAL.md` §1.1 (aktor) dan UC-A01 (login email). Seed memakai `SEED_OWNER_EMAIL/PASSWORD` dan `SEED_CASHIER_EMAIL/PASSWORD`.
- **Skenario serangan:** Penyerang mencoba email seed yang diketahui (dokumentasi) dengan sandi lemah/sandi yang sama saat setup; tidak ada `must_change_password`, sehingga sandi awal dapat bertahan selamanya.
- **Dampak:** Kompromi akun owner sejak awal.
- **Rekomendasi revisi desain (siap tempel UC-A01/§6.3):** "Sandi awal acak (bukan dari env yang mudah ditebak); wajib ganti sandi pada login pertama (`must_change_password = 1`); produksi menolak start bila sandi seed default masih dipakai."
- **Kriteria penerimaan:** login pertama dengan sandi seed → wajib ganti sandi; sandi default tidak dapat dipakai berulang.

**ENV-04. Kredensial proses backup via CLI (terlihat di `ps aux`)**
- **Keparahan:** Low | **Keyakinan:** Tinggi
- **Kategori:** OWASP A05:2021; CWE-214
- **Status bukti:** Kontrol sudah diterapkan (lihat §1.3)
- **Lokasi:** `USE_CASE_FINAL.md` §8.5 ("`pg_dump` harian").
- **Skenario serangan:** Pengguna/layanan lain di VPS melihat password DB pada argumen CLI (`pg_dump` dengan `PGPASSWORD`) melalui `ps aux` atau log systemd.
- **Dampak:** Kredensial DB bocor.
- **Rekomendasi revisi desain (siap tempel §8.5):** "Backup memakai `pg_dump` dengan `.pgpass` (chmod 600); password tidak pernah menjadi argumen CLI."
- **Kriteria penerimaan:** `ps aux` saat backup tidak menampilkan password; file `.pgpass` chmod 600.

---

## 4. Inventarisasi & Threat Model (DFD, Matriks Otorisasi, STRIDE)

### 4.1 Data Flow Diagram & Trust Boundary

```mermaid
flowchart LR
    subgraph TB1["Trust Boundary 1: Internet"]
        B["Browser React (pengguna)"]
    end
    subgraph TB2["Trust Boundary 2: Edge iDCloudhost VPS"]
        N["Nginx :443 (TLS, limit_req, body limit)"]
        FE["Frontend statis (build Vite)"]
    end
    subgraph TB3["Trust Boundary 3: Core (single writer)"]
        E["Node.js Core :4000 (PM2, BFF)"]
        RC[("Redis: cache data")]
        RS[("Redis: security (rate limit, denylist)")]
    end
    subgraph TB4["Trust Boundary 4: Compute & data"]
        A["FastAPI AI & Compute :8000<br/>(internal-only, X-Internal-Token)"]
        D[("PostgreSQL 15+ :5432 localhost")]
        O[("IDCloudHost Object Storage")]
        G["LLM provider eksternal<br/>(kompatibel-OpenAI)"]
    end
    subgraph TB5["Trust Boundary 5: Offline tools (tidak di produksi)"]
        ST["Streamlit :8501 (read-only, opsional)"]
        GEN["Generator data sintetis"]
        GT["Golden test HPP (CI)"]
    end
    B -->|HTTPS cookie+CSRF| N
    N --> FE
    N -->|/api/v1| E
    E --> D
    E --> RC
    E --> RS
    E -->|PutObject/presigned| O
    E -->|X-Internal-Token + X-Request-ID| A
    A -->|HTTPS| G
    ST -.->|read-only| D
```

Batas kepercayaan: **TB1→TB2** (internet), **TB2→TB3** (proxy ke core), **TB3→TB4** (core ke compute/data), **TB4→eksternal** (LLM provider), **TB5** (offline, tidak boleh berada di jalur runtime produksi).

### 4.2 Matriks Otorisasi Ringkas (lengkap di USE_CASE §2)

| Modul (UC) | Pemilik | Kasir | Lingkup data / catatan |
|---|---|---|---|
| A01–A05 (Auth/Panduan) | ✅ sendiri | ✅ sendiri | Profil sendiri; Panduan publik |
| D01–D07 (Dashboard/AI) | ✅ | ❌ 403 | Agregat seluruh bisnis; fitur AI owner-only |
| P01–P03, P06 (POS) | ✅ | ✅ | Kasir hanya mengubah miliknya ≤ 24 jam (`ownership.js`) |
| P04 (status bayar) | ✅ | ✅ | Semua transaksi; sensitif → audit + H-01 |
| P05 (hapus transaksi) | ✅ | ❌ 403 | Semua transaksi; retur tercatat → 409 |
| F01–F02 (pengguna/sandi) | ✅ | ❌ 403/401 | Owner; akun sendiri ditolak; `token_version` naik |
| F03 (retur) | ✅ | ❌ 403 | Owner; qty ≤ sisa retur |
| F04 (cicilan) | ✅ | ✅ | Nominal ≤ sisa tagihan + audit |
| F06 (audit) | ✅ | ❌ 403 | Owner; append-only |
| E01–E04 (pengeluaran) | ✅ | ✅ | Kasir hanya miliknya ≤ 24 jam; approve owner |
| E05 (approve), E06 (hapus) | ✅ | ❌ 403 | — |
| M01–M11 (master/foto) | ✅ | baca saja | Master global; foto via object storage |
| H01–H04 (HPP) | ✅ | ❌ 403 | Resep global |
| S01 (health) | ✅ | ✅ | Status minimal publik |

### 4.3 Ringkasan STRIDE per Boundary/Alur Kritis

| Boundary / Alur | Ancaman utama | Temuan terkait |
|---|---|---|
| TB1→TB2 login (UC-A01) | Spoofing (credential stuffing), DoS (flooding), Information disclosure (enumeration) | Rate limit ada; MFA/lockout belum (M-02); pesan generik ✅ |
| TB2→TB3 API (semua UC) | Elevation of privilege (role tampering), Repudiation | JWT+RBAC ✅; ownership 24 jam ✅; audit `audit_logs` ✅ |
| TB2→TB3 upload (D02/M11/E08) | Tampering (file menyamar), DoS (zip bomb), Information disclosure (EXIF) | Magic bytes + strip EXIF + batas baris/kolom/dekompresi ✅ |
| TB3→TB4 DB (P01/E02/D02) | Tampering (nilai/stok), Repudiation | Parameterized + transaksi atomik ✅; audit ✅ |
| TB3→AI (D03–D05/E01) | Spoofing (panggilan langsung), DoS (kuota), Information disclosure (prompt) | `X-Internal-Token` + owner-only + rate limit ✅; guardrail prompt injection ✅ |
| TB2→Object storage (M11/E08) | Information disclosure (EXIF/bukti), Elevation (presigned) | Bucket privat + presigned ≤ 5 mnt ✅ |
| TB3→Redis (cache/rate limit) | Spoofing/DoS (fail-open), Tampering (cache key) | Fail-closed kontrol + key ber-scope + instance terpisah ✅ |
| TB3→TB4 compute (`/internal/v1`) | Spoofing (token bocor), DoS (payload/kuota), Tampering (kontrak) | Token header + batas payload + kontrak Pydantic ✅ |
| TB5 offline tools | Information disclosure (DB read), Supply chain | Tools tidak berada di runtime image ✅ |

---

## 5. Tabel Ketidaksinkronan Keamanan (Use Case vs Arsitektur)

> **Status v2.6:** seluruh baris berikut sudah diselaraskan di kode; tabel dipertahankan sebagai catatan riwayat penyelarasan.

| Kebutuhan di Use Case | Kondisi Arsitektur (dulu) | Celah yang Timbul | Solusi (sudah diterapkan) |
|---|---|---|---|
| UC-E08: bukti nota sensitif | `/uploads` statis publik | Foto nota dapat diakses publik | Bucket privat + presigned GET ≤ 5 mnt + strip EXIF |
| UC-A02 logout & UC-F02 ganti sandi | JWT stateless 12 jam tanpa revoke | Token lama tetap valid | `token_version` + cookie HttpOnly + CSRF |
| UC §2: edit/status per peran | hanya `authenticate` + `requireRole` | Kasir mengubah data milik owner (BOLA) | `middleware/ownership.js` (`created_by` + 24 jam) |
| UC-F06 audit trail | tanpa `audit_logs` | Tidak ada bukti pelaku & nilai sebelum/sesudah | `audit_logs` + `GET /audit-logs` + tab **Audit Trail** |
| UC-D03/D04/D05: AI "hanya lewat backend" | AI tanpa autentikasi | Kuota/biaya & abuse | `X-Internal-Token` + bind `127.0.0.1` + owner-only |
| UC-E01/D02/M11: operasi berat | rate limit hanya login, in-memory | Kuota habis, DoS | Rate limit Redis per route + batas payload |
| UC-M11/§10.2: magic bytes, EXIF, UUID | hanya mime + ukuran | File menyamar, metadata GPS bocor | Magic bytes + strip EXIF + nama UUID |
| §8.5: iDCloudhost Object Storage + Redis | penyimpanan lokal, tanpa cache | Arsitektur belum mencerminkan storage baru | `storage.js` S3 + `config/redis.js` (cache & security) |

---

## 6. Tabel Variabel Environment

| Nama | Sisi | Publik/Rahasia | Tercatat di Arsitektur? | Status & Catatan |
|---|---|---|---|---|
| `PORT` | BE | Publik | ✅ §6.3 | 4000 default |
| `NODE_ENV` | BE | Publik | ✅ §6.3 | `production` saat deploy |
| `DB_CLIENT` | BE | Publik | *(historis, deprecated)* | Diganti `DATABASE_URL`; tidak lagi dibaca runtime |
| `MYSQL_HOST/PORT/USER/DATABASE` | BE | Publik | *(historis, deprecated)* | Diganti `DATABASE_URL` |
| `MYSQL_PASSWORD` | BE | Rahasia | *(historis, deprecated)* | Kredensial dalam `DATABASE_URL`; rotasi 90 hari (ENV-02) |
| `DATABASE_URL` | BE | Rahasia | ✅ §6.3 | kredensial lengkap; least privilege (M-04) |
| `PG_SSL` | BE | Publik | ✅ §6.3 | `true` di Supabase |
| `JWT_SECRET` | BE | Rahasia | ✅ §6.3 | ≥32 char, rotasi 90 hari (ENV-02) |
| `JWT_EXPIRES_IN` | BE | Publik | ✅ §6.3 | `12h`; pertimbangkan access pendek (C-02) |
| `LOGIN_RATE_LIMIT_*` | BE | Publik | ✅ §6.3 | 10/akun & 30/IP per 15 mnt |
| `SEED_OWNER_EMAIL/PASSWORD` | BE | Rahasia | ✅ §6.3 | sandi acak + wajib ganti pertama (ENV-03) |
| `SEED_CASHIER_EMAIL/PASSWORD` | BE | Rahasia | ✅ §6.3 | idem ENV-03 |
| `AI_SERVICE_URL` | BE | Rahasia (internal) | ✅ §6.3 | Diganti nama menjadi `COMPUTE_SERVICE_URL` (v2.2) |
| `COMPUTE_SERVICE_URL` | BE | Rahasia (internal) | ✅ ARCH §9.8 | `http://127.0.0.1:8000`; tidak pernah di `VITE_*` |
| `INTERNAL_API_TOKEN` | BE + AI | Rahasia | ✅ ARCH §9.8 | Shared secret `X-Internal-Token`; rotasi 90 hari (ENV-02) |
| `COMPUTE_ENABLED` | BE | Publik | ✅ ARCH §9.8 | Feature flag rollback; `false` → fallback penuh |
| `AI_REQUEST_TIMEOUT_MS` | BE | Publik | ✅ §6.3 | timeout rantai |
| `STREAMLIT_URL` | BE | Publik | ✅ §6.3 | internal/opsional |
| `CORS_ORIGIN` | BE | Publik | ✅ §6.3 | domain resmi saja, tanpa wildcard (L-03) |
| `STORAGE_DRIVER` | BE | Publik | Sebagian (§8.4, v2.4) | `local`/`s3` |
| `S3_ENDPOINT/REGION/BUCKET` | BE | Publik | Sebagian (§8.4) | dari panel iDCloudhost |
| `S3_ACCESS_KEY_ID` | BE | Rahasia | Sebagian (§8.4) | least privilege 1 bucket |
| `S3_SECRET_ACCESS_KEY` | BE | Rahasia | Sebagian (§8.4) | rotasi (ENV-02) |
| `S3_FORCE_PATH_STYLE` | BE | Publik | Sebagian (§8.4) | `true` untuk S3-compatible non-AWS |
| `S3_PUBLIC_BASE_URL` | BE | Publik | Sebagian (§8.4) | URL CDN/bucket |
| `REDIS_URL` | BE | Rahasia | Sebagian (§8.4) | localhost + password; fail-closed (CACHE-03) |
| `LLM_API_KEY` | AI | Rahasia | ✅ ARCH §6.3 | via header `Authorization: Bearer` (M-03); nama `GEMINI_API_KEY` masih dibaca sebagai kompatibilitas mundur |
| `LLM_BASE_URL` / `LLM_MODEL` | AI | Publik | ✅ ARCH §6.3 | default `https://api.dattioai.com/v1` / `deepseek-v4-flash-vision-exp` |
| `VITE_DEMO_MODE` | FE | Publik | ✅ ARCH §6.3 | `false` default; `true` hanya untuk demo tanpa backend (tanpa panggilan API) |
| `GEMINI_MODEL`, `AI_TIMEOUT_SECONDS`, `OCR_CONFIDENCE_THRESHOLD`, `ALLOWED_ORIGINS` | AI | Publik | ✅ §6.3 | threshold 75; nama `GEMINI_MODEL` hanya kompatibilitas mundur dari `LLM_MODEL` |
| `VITE_API_BASE_URL` | FE | Publik | ✅ §6.3 | URL publik |
| `VITE_STREAMLIT_URL` | FE | Publik | ✅ §6.3 | URL publik |
| `VITE_USE_MOCK_API` | FE | Publik | **N/A** | tidak ada di Azrya |

---

## 7. Cakupan Use Case (Setiap UC Dievaluasi)

| UC | Temuan terkait |
|---|---|
| UC-A01 Login | C-02, M-01, M-02, L-04, ENV-03 |
| UC-A02 Logout | C-02 |
| UC-A03 Sesi 401 | C-02 |
| UC-A04 Akses 403 | tidak ada temuan |
| UC-A05 Panduan publik | L-05 |
| UC-D01 Dashboard | M-06 |
| UC-D02 Impor XLSX | H-03, H-05, M-08 |
| UC-D03 Forecast | C-01, H-03 |
| UC-D04 Advisor | C-01, H-03 |
| UC-D05 RAG Chat | C-01, M-07 |
| UC-D06 Riwayat AI | tidak ada temuan |
| UC-D07 Streamlit | L-01 |
| UC-E01 Scan OCR | H-03, H-04, M-07 |
| UC-E02 Simpan OCR | H-04, M-08 |
| UC-E03 Input manual | tidak ada temuan |
| UC-E04 Edit pengeluaran | H-01, H-02 |
| UC-E05 Approve | H-02 |
| UC-E06 Hapus pengeluaran | H-02 |
| UC-E07 Cari/filter | tidak ada temuan |
| UC-E08 Bukti nota | H-04, M-08 |
| UC-M01 Tambah bahan | L-02 |
| UC-M02 Ubah bahan | L-02 |
| UC-M03 Hapus bahan | L-02, H-02 |
| UC-M04 Tambah produk | L-02 |
| UC-M05 Ubah produk | L-02 |
| UC-M06 Hapus produk | L-02, H-02 |
| UC-M07 Unggah gambar | H-04, M-08 |
| UC-M08 Catat harga WMA | CACHE-04, H-02 |
| UC-M09 Ubah/hapus harga | CACHE-04, H-02 |
| UC-M10 Kamus data | tidak ada temuan |
| UC-M11 Kelola foto | H-04, M-08 |
| UC-H01 Hitung HPP | tidak ada temuan |
| UC-H02 Simpan resep | CACHE-04 |
| UC-H03 Ubah resep | CACHE-04 |
| UC-H04 Hapus resep | H-02 |
| UC-P01 Checkout | H-01, H-02 |
| UC-P02 Riwayat/cari | tidak ada temuan |
| UC-P03 Edit transaksi | H-01, H-02 |
| UC-P04 Status bayar | H-01, H-02 |
| UC-P05 Hapus transaksi | H-02 |
| UC-P06 Cetak struk | tidak ada temuan |
| UC-S01 Health | L-01 |
| UC-F01 Kelola pengguna | H-02, ENV-02, ENV-03 |
| UC-F02 Ganti sandi | C-02, ENV-02 |
| UC-F03 Retur | H-02 (selesai) |
| UC-F04 Cicilan piutang | H-01, H-02 (selesai) |
| UC-F05 Notifikasi stok | tidak ada temuan |
| UC-F06 Audit trail | H-02 (selesai) |

Catatan: UC-F01–F06 **sudah diimplementasikan**; temuannya tertutup dan diverifikasi lewat test backend (`users.test.js`, `auth-password.test.js`, `sales-returns.test.js`, `transaction-payments.test.js`, `stock-alerts.test.js`, `audit-trail.test.js`).

---

## 8. Kontrol yang Sudah Baik (Pertahankan)

1. **Hashing password** bcrypt (seed cost 12) + dummy hash anti user-enumeration (ARCHITECTURE §7).
2. **RBAC dua lapis** (UI guard + `requireRole`) dan default-deny untuk endpoint owner-only (USE_CASE §1.2, §2).
3. **Rate limit login** per akun & IP dengan `Retry-After` (ARCHITECTURE §7).
4. **Parameterized query** + transaksi atomik (`withTransaction`) untuk POS, pengeluaran, hapus dengan pemulihan stok (ARCHITECTURE §7).
5. **RLS + FORCE** di Supabase untuk seluruh tabel operasional, serta dua user PostgreSQL terpisah (`azrya_app` DML, `azrya_migrator` DDL) di VPS.
6. **Validasi Joi** dengan `stripUnknown` (anti mass assignment) di seluruh mutasi (ARCHITECTURE §7).
7. **Zero Sensitive Data**: nama pelanggan anonim, pembersihan kolom sensitif impor, label provenance (USE_CASE §1.2).
8. **Aksi destruktif owner-only + konfirmasi** dan proteksi double-submit (USE_CASE §1.2 butir 7–8).
9. **Error contract** terpusat dengan pesan ramah dan detail teknis hanya di log (USE_CASE §7.5, §9.2).
10. **Object storage dirancang** S3-compatible (bukan disk lokal) sehingga foto tidak hilang saat redeploy (USE_CASE §8.4–8.5).

---

## 9. Asumsi & Pertanyaan Terbuka

**Asumsi (dinyatakan, bukan fakta):**
1. Penyebutan SIPPS pada permintaan awal adalah kekeliruan penulisan; audit berlaku untuk `USE_CASE_FINAL.md` v2.5 + `ARCHITECTURE.md` Azrya Batik.
2. Redis, object storage, dan iDCloudhost **sudah dikonfigurasi di kode** (`config/redis.js`, `storage.js`); eksekusi deploy produksi tetap perlu verifikasi runtime.
3. Seluruh temuan bersifat desain; tidak ada uji eksploitasi dan tidak ada pembacaan kode sesuai batasan.
4. Tidak ditemukan teks "instruksi untuk AI" di dalam kedua dokumen yang perlu diperlakukan sebagai temuan injeksi.

**Pertanyaan terbuka:**
1. Apakah iDCloudhost Object Storage mendukung presigned GET/PUT dan bucket private? (menentukan H-04)
2. Redis: instance terpisah untuk kontrol keamanan, atau managed Redis? (menentukan CACHE-02/03)
3. Frontend dideploy di Vercel atau Nginx VPS yang sama? (CORS & cookie `SameSite` Domain)
4. Volume transaksi & pengguna harian (untuk menetapkan angka rate limit & batas impor)?
5. Apakah `.gitignore`, izin file `.env`, dan konfigurasi PM2/Nginx sudah sesuai dokumen? (di luar cakupan audit; perlu verifikasi implementasi)
6. Pola deploy final: PM2 + uvicorn atau Docker Compose? (menentukan M-09)
7. Apakah restrukturisasi folder To-Be (ARCH §9.7) disetujui? (menentukan eksekusi migrasi)

---

## 10. Roadmap Perbaikan Desain Prioritas

### P0 — Wajib sebelum akses publik / go-live *(SELESAI — Revisi 2.5)*

1. **C-01:** AI service dikunci: `X-Internal-Token`, bind `127.0.0.1`, port 8000 tidak dibuka. ✅
2. **C-02:** Sesi aman: cookie `HttpOnly` + CSRF, `token_version` untuk revoke. ✅
3. **H-01:** Ownership 24 jam untuk edit transaksi/pengeluaran + approve owner. ✅
4. **H-02:** `audit_logs` untuk aksi finansial/destruktif + tab **Audit Trail**. ✅
5. **H-03:** Rate limit per route (OCR, AI, impor, upload) berbasis Redis + batas payload Nginx. ✅
6. **H-04:** Bucket privat bukti nota, presigned TTL pendek, strip EXIF, magic bytes. ✅
7. **CACHE-03:** Fail-closed untuk rate limit/denylist; fail-open hanya data cache. ✅
8. **ENV-01:** Validasi seluruh env saat startup (fail-fast) sebelum deploy.

### P1 — Segera setelah P0 *(SELESAI — Revisi 2.5)*

7. **M-01/M-02:** CSRF (`middleware/csrf.js`) + lockout login `fail-closed`; MFA owner tetap opsional. ✅
8. **M-03/M-05:** Kunci LLM via header `Authorization`, redaksi log & retensi. ✅
9. **M-04:** User DB least-privilege, backup terenkripsi, uji restore. ✅
10. **M-06:** `Cache-Control: no-store` untuk `/api`. ✅
11. **M-07:** Pertahanan prompt injection + uji injeksi (AI pytest). ✅
12. **H-05:** Batas baris/kolom/dekompresi impor + parsing berbatas waktu/memori. ✅
13. **CACHE-01/02/04:** Key ber-scope user/role, pemisahan eviction, matriks invalidasi. ✅
14. **CACHE-05:** TTL jitter + single-flight. ✅
15. **ENV-02/03:** Rotasi secret 90 hari + `must_change_password`. ✅
16. **M-08/M-09/M-10:** Pembersihan orphan, port internal tidak dipublikasikan, offline tools di luar runtime. ✅

### P2 — Pengerasan berkelanjutan *(SELESAI)*

17. **L-01/L-02/L-05:** Health minimal, 409 generik, Swagger produksi terlindungi. ✅
18. **L-03/L-04:** CORS per environment, idle timeout & auto-lock. ✅
19. **ENV-04:** Backup `pg_dump` via `PGPASSFILE`. ✅
20. **Dokumentasi:** `ARCHITECTURE.md` §6–§7 sudah mencerminkan object storage, Redis, dan kontrol P0. ✅
21. **Sisa roadmap (bukan temuan):** MFA TOTP owner opsional dan verifikasi eksekusi deploy produksi.

---

## 11. Quality Gate Laporan

- [x] Tidak ada file kode aplikasi yang diubah; laporan ini satu-satunya file yang diperbarui (dokumen lain diperbarui pada Revisi 2.6).
- [x] Seluruh temuan merujuk pada ID use case atau bagian dokumen (bukan asumsi umum).
- [x] Setiap temuan memiliki skenario eksploitasi, rekomendasi revisi desain, dan (untuk temuan Revisi 2) kriteria penerimaan.
- [x] Rekap 31 temuan konsisten dengan isi bagian 3 (2 Critical, 5 High, 18 Medium, 6 Low); seluruhnya Resolved.
- [x] Seluruh 48 use case tercantum pada tabel cakupan §7.
- [x] Variabel environment tercantum pada §6 dengan status publik/rahasia.
- [x] Temuan ganda dihindari; bagian caching/ENV merujuk ID lama bila akar masalahnya sama (mis. M-06 untuk cache deception HTTP).
- [x] Hal yang tidak pasti masuk §9 (Asumsi & Pertanyaan Terbuka), bukan ditulis sebagai fakta.

*Laporan ini berbasis dokumen per 12 November 2026 (USE_CASE v2.5, ARCHITECTURE versi di repo) dan ditinjau ulang pada 16 Desember 2026 terhadap implementasi (USE_CASE v3.0, ARCHITECTURE Revisi 2.5, DATABASE v1.1).*






