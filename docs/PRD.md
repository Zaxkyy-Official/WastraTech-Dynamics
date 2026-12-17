# PRD.md — Product Requirements Document Final Azrya Batik ERP

## 1. Informasi Dokumen & Ringkasan Eksekutif

### 1.1 Metadata

| Item | Keterangan |
|---|---|
| **Nama produk** | Azrya Batik ERP (POS, HPP, OCR Nota, Dashboard & AI) |
| **Mitra UMKM** | Azrya Batik, Probolinggo — PIC Ibu Anik Suprapti |
| **Tim** | A26-CS087 — WastraTech Dynamics |
| **Versi PRD** | v1.4 (final; Modul F F01–F06 terimplementasi) |
| **Tanggal** | 16 Desember 2026 |
| **Target deployment** | Cloud VPS IDCloudHost (Ubuntu), IDCloudHost Object Storage, Redis lokal |
| **Dokumen acuan resmi** | `docs/USE_CASE_FINAL.md` v3.0; `docs/ARCHITECTURE.md` (revisi 2.5, §9); `docs/API_CONTRACT_CLEAN_CODE.md` v1.5; `docs/SECURITY_DESIGN_AUDIT.md` revisi 2.5; `docs/DATABASE.md` v1.1; `DESIGN.md` v1.0 |

**Aturan dokumen:** PRD ini adalah spesifikasi produk resmi. Bila ada perbedaan dengan catatan kondisi kode lama, **target desain final yang berlaku**; gap transisi dicatat pada §10. Detail langkah 48 use case tidak disalin, tetapi dirujuk per nomor bagian.

**Changelog v1.4:** Modul F (F01–F06) dipindahkan dari "Fase 2" ke **rilis aktif** (kelola pengguna, ganti sandi, retur parsial, cicilan piutang, notifikasi stok, audit trail); skala data menjadi **18 tabel + 2 view** (migrasi `001..009`); provider AI dinyatakan sebagai **LLM kompatibel-OpenAI** (default `deepseek-v4-flash-vision-exp`) dengan validator semantik + retry + fallback deterministik; navigasi menjadi **9 halaman** (termasuk Riwayat Transaksi, Kelola Pengguna, Panduan `/guide`); seluruh fitur AI dikunci **owner-only**.

**Changelog v1.3:** Sinkronisasi redaksi database ke acuan final **PostgreSQL 15+**, port 5432, `DATABASE_URL`/`PG_SSL`/`PG_POOL_MAX`, `pg_dump` + `.pgpass`, single DB; risiko dual-DB diganti risiko performa query.

### 1.2 Latar Belakang Masalah Operasional

1. **Pencatatan penjualan & piutang tersebar.** Transaksi galeri dan pesanan instansi (B2G/B2B/B2C) dicatat manual; DP, sisa tagihan, dan jatuh tempo sulit dilacak sehingga piutang berisiko hilang dari laporan.
2. **Harga bahan fluktuatif, HPP tidak akurat.** Harga kain mori, lilin malam, dan pewarna berubah; tanpa harga rata-rata tertimbang (WMA), HPP dan harga jual dihitung dengan asumsi usang.
3. **Input nota belanja manual.** Nota pemasok diketik ulang; rawan salah angka, lambat, dan tidak ada verifikasi silang antara nota dan stok/WMA.
4. **Analisis stok & keuangan terbatas.** Pemilik sulit mengetahui bahan yang harus dipesan, margin per segmen, dan proyeksi kebutuhan produksi.
5. **Risiko kehilangan data & penyalahgunaan.** Data operasional harus tahan redeploy, memiliki jejak audit, dan tidak membocorkan data sensitif (Zero Sensitive Data).

### 1.3 Visi Produk & Proposisi Nilai

**Visi:** menjadikan operasional harian Azrya Batik tercatat rapi dalam satu sistem yang cepat dipakai kasir, akurat untuk HPP, dan dapat dipercaya pemilik untuk mengambil keputusan.

| Proposisi nilai | Wujud di produk | Rujukan |
|---|---|---|
| **POS cepat & tercatat** | Checkout ≤ 5 detik untuk transaksi berulang, DP/piutang otomatis, struk instan | `USE_CASE_FINAL.md` UC-P01–P06 |
| **HPP dinamis berbasis WMA** | HPP unit = (BB+TKL+BOP)/yield; harga saran = HPP/(1−m_target); snapshot per transaksi | UC-H01–H04 |
| **OCR nota 3 tingkat fallback** | LLM vision kompatibel-OpenAI → Tesseract → draf lokal; confidence < 75% ditandai | UC-E01–E02 |
| **Dashboard & forecast** | KPI keuangan, tren, rekomendasi stok, Ridge regression vs baseline MA | UC-D01, UC-D03 |
| **Business Advisor + RAG** | Ringkasan mingguan & tanya jawab dengan guardrail luar konteks | UC-D04–D06 |
| **Aman & dapat diaudit** | Cookie HttpOnly+CSRF, ownership 24 jam, `audit_logs`, storage privat bukti nota | USE_CASE §1.2; SECURITY rev 2.1 |

> **Sumber kebenaran:** aktor & RBAC (`docs/USE_CASE_FINAL.md` §1–§2.1), arsitektur & tabel (`docs/ARCHITECTURE.md` §1–§7), kontrak API (`docs/API_CONTRACT_CLEAN_CODE.md` §2–§3), status keamanan (`docs/SECURITY_DESIGN_AUDIT.md` §1.3).

---

## 2. Tujuan Produk & Metrik Keberhasilan (KPI)

### 2.1 Tujuan

1. **T1 — Operasional harian tuntas di sistem:** seluruh penjualan, pengeluaran, dan stok tercatat tanpa rekap manual terpisah.
2. **T2 — HPP akurat dan konsisten:** formula sama di backend, frontend, dan data science (golden test).
3. **T3 — Tahan gangguan:** operasi inti tetap berjalan saat layanan AI, Redis, atau Streamlit tidak tersedia (fallback terdokumentasi).
4. **T4 — Aman & patuh:** RBAC + ownership, audit trail, storage privat, Zero Sensitive Data.
5. **T5 — Siap dioperasikan di IDCloudHost** dengan kontrak API tunggal dan CI yang menjaga sinkronisasi.

### 2.2 Tabel KPI

| Kategori | Metrik | Target | Cara Pengukuran |
|---|---|---|---|
| Operasional | Waktu transaksi berulang POS (pilih produk → simpan → struk) | **≤ 5 detik** | Uji manual stopwatch pada perangkat kasir; event timing di frontend |
| Operasional | Akurasi formula HPP terhadap kasus emas | **11/11 golden test lulus** | `data-science/golden_test_hpp.py`; kesesuaian `hppCalculator` |
| Operasional | Penurunan waktu pencatatan nota vs manual | `[TARGET — PERLU KONFIRMASI]` | Wawancara PIC sebelum/sesudah; sampel 10 nota |
| Operasional | Akurasi stok bahan setelah pencatatan | `[TARGET — PERLU KONFIRMASI]` | Rekonsiliasi fisik vs sistem mingguan |
| Teknis | Ketersediaan operasi inti saat AI/Redis/Streamlit mati | **100% alur inti tetap tersedia** (fallback) | Uji chaos: matikan layanan, jalankan UC-P01/E01/E03/H01 |
| Teknis | Fallback OCR saat layanan AI gagal | **Selalu menghasilkan draf terstruktur** | Uji E01 dengan AI dimatikan; cek `is_fallback: true` |
| Teknis | Konsistensi kontrak FE↔BE | **0 drift** pada CI contract test | `docs/API_CONTRACT_CLEAN_CODE.md` G1–G3 |
| Teknis | Kinerja daftar & dashboard | Pagination default 50, maks 200; agregasi pindah ke SQL | Load test `[TARGET — PERLU KONFIRMASI]` transaksi |
| Adopsi | Pengguna aktif harian (Pemilik + Kasir) | `[TARGET — PERLU KONFIRMASI]` | Log login & aktivitas |
| Adopsi | Jumlah transaksi tercatat per hari | `[TARGET — PERLU KONFIRMASI]` | Query `transactions` per hari |
| Keamanan | Temuan Critical/High terbuka | **0** (saat ini 0; 9 P0 Resolved) | `docs/SECURITY_DESIGN_AUDIT.md` §1.3 |
| Keamanan | Data PII pelanggan tersimpan | **0 field** (Zero Sensitive Data) | Audit skema & impor XLSX |
| Keamanan | Aksi finansial/destruktif tercatat di audit | **100%** aksi terdaftar | Uji `audit_logs` untuk P05/E05/E06/D02 |
| Keamanan | Login brute force tertahan | 10/akun & 30/IP per 15 menit → 429 | Uji rate limit; log 429 |

> Angka bisnis (adopsi, volume, penurunan waktu) belum ditetapkan pada dokumen acuan sehingga ditandai `[TARGET — PERLU KONFIRMASI]`; tidak diisi asumsi.

---

## 3. Pengguna Target, Persona & Model Akses

### 3.1 Persona

| Persona | Profil | Tujuan | Pain Points | Konteks Penggunaan |
|---|---|---|---|---|
| **Pemilik — Anik Suprapti** (`owner`) | Pemilik UMKM; pengambil keputusan harga, stok, dan laporan | Melihat laba/piutang, memutuskan HPP & harga jual, mengawasi data | Rekap manual, harga bahan berubah, sulit memverifikasi nota | Desktop/tablet di galeri; sesekali ponsel |
| **Kasir Galeri** (`cashier`) | Admin harian; melayani penjualan dan memindai nota | Menyelesaikan transaksi cepat & benar, mencatat belanja | Salah input, nota buram, antrean pelanggan | Ponsel untuk foto nota; desktop POS |
| **Anonim** | Calon pengguna/PIC saat demo | Melihat panduan & status layanan tanpa data | Tidak tahu alur/arti error | Ponsel/desktop |

### 3.2 Model Akses (Ringkas)

- **RBAC 2 peran:** `owner` (semua modul, CRUD penuh, Approve, hapus) dan `cashier` (POS, OCR, baca master, panduan; tanpa HPP/AI/dashboard/hapus/approve). Matriks lengkap: `docs/USE_CASE_FINAL.md` §2.
- **Object-Level Ownership:** kasir hanya boleh **mengubah** transaksi/pengeluaran miliknya (`created_by`) dan berumur **≤ 24 jam**; di luar itu wajib **Approve Pemilik**. Detail: `docs/USE_CASE_FINAL.md` §2.1.
- **Penegakan dua lapis:** route guard frontend + `authenticate`/`requireRole`/ownership di backend; UI menyembunyikan, API tetap menolak 403.
- **Sesi:** cookie `HttpOnly; Secure; SameSite=Strict` + CSRF double-submit + `token_version` (revoke saat logout/ganti sandi/nonaktif/role). Detail: `docs/USE_CASE_FINAL.md` §1.2; `docs/ARCHITECTURE.md` §7.

---

## 4. Ruang Lingkup Produk (In-Scope, Release Phasing & Out-of-Scope)

### 4.1 Fase 1 — MVP & Go-Live Production

**Modul & use case:**
- **A. Autentikasi & Sesi:** UC-A01–A05.
- **P. POS Penjualan:** UC-P01–P06.
- **E. Pengeluaran & OCR:** UC-E01–E07 + **UC-E08 (bukti nota privat) — prasyarat P0**.
- **M. Master, Media & Kamus:** UC-M01–M11 (termasuk **UC-M11 object storage**).
- **H. Kalkulator HPP:** UC-H01–H04.
- **D. Dashboard & AI:** UC-D01–D07.
- **S. Kesehatan Sistem:** UC-S01.
- **F. Audit & Pengguna:** **UC-F06 (`audit_logs`)** prasyarat P0; **UC-F01–F05** sudah rilis (kelola pengguna, ganti sandi, retur, cicilan, notifikasi stok).

**Prasyarat keamanan P0 (sudah ditutup di desain v2.6 / ARCHITECTURE §8.3):** cookie+CSRF+`token_version`, ownership 24 jam, `audit_logs`, AI internal-only (`X-Internal-Token`), rate limit Redis `fail-closed`, storage privat + presigned + EXIF, batas impor XLSX, validasi env fail-fast.

### 4.2 Fitur Lanjutan yang Sudah Rilis (Modul F, v1.4)

- **UC-F01** Kelola Pengguna (tambah/ubah/aktifkan/nonaktifkan/reset sandi/hapus) — `owner`.
- **UC-F02** Ganti Kata Sandi mandiri (wajib sandi lama; sesi lama dicabut).
- **UC-F03** Retur Penjualan Parsial — `owner`, dokumen append-only + stok kembali.
- **UC-F04** Catat Pelunasan Cicilan Piutang (`transaction_payments`, otomatis `lunas` saat sisa 0).
- **UC-F05** Notifikasi Stok Menipis + CTA **Catat Pembelian**.
- **UC-F06** Audit Trail aksi finansial/destruktif (`GET /audit-logs`, owner).
- **Pengerasan keamanan P1/P2** sudah ditutup (lihat `SECURITY_DESIGN_AUDIT.md` §1.3): rate limit Redis `fail-closed`, idle timeout, `must_change_password`, Swagger terlindungi, CORS ketat, orphan cleanup, drill rotasi secret, uji prompt injection.

### 4.3 Out-of-Scope (Tidak Dibangun pada Rilis Ini)

1. Penyimpanan PII pelanggan (nama asli, NIK, telepon, rekening).
2. Integrasi payment gateway otomatis / rekonsiliasi bank.
3. Multi-cabang / multi-tenant / multi-gudang.
4. Akuntansi jurnal umum penuh (buku besar, neraca lajur).
5. Aplikasi mobile native (produk berbasis web responsif).
6. Model AI tambahan di luar LLM kompatibel-OpenAI (OCR vision/ringkasan/chat), Ridge forecast, Tesseract, dan RAG (mis. vector database eksternal).

---

## 5. Kebutuhan Fungsional per Modul

> Format tabel: **FR ID** | Nama fitur | MoSCoW | Aktor | Rujukan UC & endpoint kanonik. Detail alur & error: `docs/USE_CASE_FINAL.md` §6; kontrak payload: `docs/API_CONTRACT_CLEAN_CODE.md` §3.

### 5.1 Modul A — Autentikasi & Sesi

**Aturan kunci:** login rate-limited (10/akun & 30/IP per 15 mnt), pesan generik anti-enumerasi, sesi cookie+CSRF, `401` membersihkan sesi, `403` memberi jalan kembali, Panduan publik.

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-A01 | Login & pembentukan sesi (cookie + CSRF) | Must | Pemilik, Kasir | UC-A01; `POST /auth/login` |
| FR-A02 | Logout & pencabutan sesi (`token_version`) | Must | Pemilik, Kasir | UC-A02; `POST /auth/logout` |
| FR-A03 | Penanganan sesi berakhir (401 → login + banner) | Must | Pemilik, Kasir | UC-A03 |
| FR-A04 | Penanganan akses ditolak (403 + kembali ke halaman sah) | Must | Kasir | UC-A04 |
| FR-A05 | Panduan pengguna publik (alur, kode error, privasi) | Should | Anonim, semua | UC-A05; `/guide` |

### 5.2 Modul P — POS Penjualan

**Aturan kunci:** keranjang kosong + CTA, blokir qty > stok, konfirmasi harga < HPP, DP 0<x<total + jatuh tempo, stok & snapshot HPP atomik (`withTransaction`), status bayar lunas/DP/belum, hapus owner-only + restore stok, struk instan, idempotensi `POST /transactions`.

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-P01 | Checkout penjualan (keranjang, DP, below-HPP, stok) | Must | Pemilik, Kasir | UC-P01; `POST /transactions` |
| FR-P02 | Riwayat, cari, urutkan, muat bertahap & detail | Must | Pemilik, Kasir | UC-P02; `GET /transactions` |
| FR-P03 | Edit transaksi (item/segmen/metode) + stok atomik | Must | Pemilik, Kasir (ownership 24 jam) | UC-P03; `PUT /transactions/:id` |
| FR-P04 | Ubah status bayar (lunas/DP/belum) | Must | Pemilik, Kasir (ownership) | UC-P04; `PATCH /transactions/:id/status` |
| FR-P05 | Hapus transaksi + restore stok | Must | Pemilik | UC-P05; `DELETE /transactions/:id` |
| FR-P06 | Cetak struk | Must | Pemilik, Kasir | UC-P06 |

### 5.3 Modul E — Pengeluaran & OCR Nota

**Aturan kunci:** OCR 3 tingkat fallback (LLM vision → Tesseract → draf lokal); confidence < 75% → baris kuning & `perlu_verifikasi`; verifikasi per baris dengan progres x/y; Approve Pemilik; simpan memicu stok + WMA + sinkron resep; koreksi nota rollback stok/WMA; bukti nota **privat** (presigned ≤ 5 mnt, strip EXIF, magic bytes); filter sumber/status/kategori/tanggal.

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-E01 | Scan nota OCR (foto/berkas/contoh) | Must | Pemilik, Kasir | UC-E01; `POST /expenses/scan` |
| FR-E02 | Verifikasi baris & simpan pengeluaran | Must | Pemilik, Kasir | UC-E02; `POST /expenses` |
| FR-E03 | Input pengeluaran manual (mode AI offline) | Must | Pemilik, Kasir | UC-E03; `POST /expenses` |
| FR-E04 | Edit/koreksi pengeluaran + WMA | Must | Pemilik, Kasir (ownership) | UC-E04; `PUT /expenses/:id` |
| FR-E05 | Approve verifikasi pengeluaran | Must | Pemilik | UC-E05; `PUT /expenses/:id` (`status_verifikasi`) |
| FR-E06 | Hapus pengeluaran + stok/WMA | Must | Pemilik | UC-E06; `DELETE /expenses/:id` |
| FR-E07 | Cari/filter riwayat pengeluaran | Must | Pemilik, Kasir | UC-E07; `GET /expenses` |
| FR-E08 | **Unggah bukti nota privat (P0 Go-Live)** | Must (P0) | Pemilik, Kasir | UC-E08; `POST /expenses/:id/receipt` |

---

### 5.4 Modul M — Master Data, Media & Kamus

**Aturan kunci:** master global (kasir baca saja), kode unik, hapus diblokir bila dipakai transaksi/resep (409), gambar produk ≤ 3 MB (magic bytes, UUID, strip EXIF), katalog publik hanya thumbnail; riwayat harga memicu WMA + stok + sinkron snapshot resep; kamus 18 tabel.

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-M01 | Tambah bahan baku | Must | Pemilik | UC-M01; `POST /materials` |
| FR-M02 | Ubah bahan baku | Must | Pemilik | UC-M02; `PUT /materials/:id` |
| FR-M03 | Hapus bahan baku (409 bila dipakai resep) | Must | Pemilik | UC-M03; `DELETE /materials/:id` |
| FR-M04 | Tambah produk (4 kategori) | Must | Pemilik | UC-M04; `POST /products` |
| FR-M05 | Ubah produk | Must | Pemilik | UC-M05; `PUT /products/:id` |
| FR-M06 | Hapus produk (409 bila dipakai transaksi) | Must | Pemilik | UC-M06; `DELETE /products/:id` |
| FR-M07 | Unggah gambar produk (≤3 MB, JPG/PNG/WEBP) | Must | Pemilik | UC-M07; `POST /products/upload-image` |
| FR-M08 | Catat harga beli & hitung WMA otomatis | Must | Pemilik | UC-M08; `POST /materials/:id/prices` |
| FR-M09 | Ubah/hapus riwayat harga + rekalkulasi WMA | Must | Pemilik | UC-M09; `PUT/DELETE /prices/:id` |
| FR-M10 | Kamus data 18 tabel | Should | Pemilik, Kasir | UC-M10; `GET /dictionary` |
| FR-M11 | Kelola foto produk via object storage (EXIF, thumbnail publik) | Must | Pemilik | UC-M11; `POST /products/upload-image` |

### 5.5 Modul H — Kalkulator HPP Dinamis

**Aturan kunci:** HPP = (BB+TKL+BOP)/yield; harga saran = HPP/(1−m_target); m_target 0–0,95; susut 0–99,99; NS ≤ NP; item resep tersimpan wajib `material_id`; 1 produk = 1 resep (409); snapshots produk diperbarui otomatis. **Opsi B final:** HPP dihitung di Node (`hppCalculator.js`), FastAPI tidak menangani HPP; paritas dijaga golden test 11/11 (`docs/ARCHITECTURE.md` §9.3).

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-H01 | Hitung HPP (preview, auto-recalc, ringkasan sticky) | Must | Pemilik | UC-H01; `POST /hpp/calculate` |
| FR-H02 | Simpan resep + snapshot produk | Must | Pemilik | UC-H02; `POST /hpp/recipes` |
| FR-H03 | Ubah resep + snapshot | Must | Pemilik | UC-H03; `PUT /hpp/recipes/:id` |
| FR-H04 | Hapus resep | Must | Pemilik | UC-H04; `DELETE /hpp/recipes/:id` |

### 5.6 Modul D — Dashboard Finansial & AI

**Aturan kunci:** dashboard owner-only; filter provenance ASLI/SINTETIS, periode, kategori, segmen; forecast Ridge vs baseline MA; advisor fallback deterministik; chat guardrail luar konteks; riwayat AI tersimpan; Streamlit opsional dengan modal in-app.

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-D01 | Dashboard KPI, tren, stok, rekomendasi + filter | Must | Pemilik | UC-D01; `GET /dashboard/summary` |
| FR-D02 | Impor XLSX/CSV (batas baris/kolom/dekompresi) | Must | Pemilik | UC-D02; `POST /dashboard/upload-data` |
| FR-D03 | Jalankan forecast stok | Must | Pemilik | UC-D03; `POST /forecasts/run` |
| FR-D04 | Generate AI Advisor mingguan | Must | Pemilik | UC-D04; `POST /ai/insights/generate` |
| FR-D05 | Asisten RAG chat | Must | Pemilik | UC-D05; `POST /ai/chat` |
| FR-D06 | Riwayat AI (insight/chat/OCR) | Should | Pemilik | UC-D06; `GET /ai/insights`, `GET /ai/chat/history` |
| FR-D07 | Analitik Streamlit / modal in-app | Could | Pemilik | UC-D07; `GET /health/streamlit` |

### 5.7 Modul S — Kesehatan Sistem

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-S01 | Health check DB/AI/Streamlit dengan status minimal publik | Must | Anonim, semua | UC-S01; `GET /health` |

### 5.8 Modul F — Audit, Pengguna & Fitur Lanjutan (sudah rilis)

| FR ID | Nama Fitur / Kebutuhan | MoSCoW | Aktor | Referensi |
|---|---|---|---|---|
| FR-F01 | Kelola pengguna (tambah/ubah/aktifkan/nonaktifkan/reset/hapus) | Must | Pemilik | UC-F01; `GET/POST/PUT /users`, `PATCH /users/:id/status`, `POST /users/:id/reset-password` |
| FR-F02 | Ganti kata sandi (self-service + paksa ganti saat login pertama) | Must | Pemilik, Kasir | UC-F02; `POST /auth/password` |
| FR-F03 | Retur penjualan parsial (stok kembali, histori utuh) | Should | Pemilik | UC-F03; `GET/POST /transactions/:id/returns` |
| FR-F04 | Catat pelunasan cicilan piutang | Must | Pemilik, Kasir | UC-F04; `GET/POST /transactions/:id/payments` |
| FR-F05 | Notifikasi stok menipis + CTA catat pembelian | Should | Pemilik | UC-F05; `GET /materials/alerts` |
| FR-F06 | **Audit trail aksi finansial/destruktif (P0 Go-Live)** | Must (P0) | Pemilik (baca), sistem (tulis) | UC-F06; `GET /audit-logs` |
| FR-F07 | Panduan Pengguna terstruktur (cari topik, accordion, arti badge, FAQ) | Should | Anonim, semua | UC-A05; `/guide` |

**Cakupan 48 UC:** A01–A05 (5), P01–P06 (6), E01–E08 (8), M01–M11 (11), H01–H04 (4), D01–D07 (7), S01 (1), F01–F06 (6). Tidak ada UC yang tidak terpetakan.

---

## 6. Kebutuhan UX, Interaksi & Standar Feedback

### 6.1 Prinsip UX Utama (ringkasan `docs/USE_CASE_FINAL.md` §7.6)

| # | Prinsip | Konsekuensi produk |
|---|---|---|
| UX-1 | **Pencegahan kesalahan** | Validasi inline saat `blur`, blokir qty > stok, konfirmasi harga < HPP, konfirmasi hapus |
| UX-2 | **Undo daripada ulang** | Hapus item keranjang dapat diurungkan (5 dtk); modal terisi meminta konfirmasi |
| UX-3 | **Tanpa dead-end** | Empty state punya CTA; error punya Coba Lagi; Batal/Kembali selalu ada |
| UX-4 | **Beban kognitif rendah** | Form HPP 3 accordion; daftar > 10 baris punya cari/filter; default pilihan terakhir |
| UX-5 | **Status selalu terlihat** | Label progres spesifik, progres verifikasi OCR x/y, timestamp sinkronisasi |
| UX-6 | **Konsistensi pola** | Posisi aksi CRUD seragam; konfirmasi seragam; filter selalu punya Reset |
| UX-7 | **Efisiensi pengguna berulang** | Default cerdas, Enter untuk cari/kirim, autofokus, target ≤ 5 dtk transaksi POS |
| UX-8 | **Aksesibilitas** | Focus trap modal, Esc, fokus kembali ke pemicu, `aria-live` toast, target ≥ 44px |
| UX-9 | **Unsaved-changes guard** | Konfirmasi saat tutup tab/pindah halaman dengan perubahan |
| UX-10 | **Label spesifik** | "Simpan Perubahan", "Unggah Nota", "Cetak Struk"; judul modal menyebut objek |

### 6.2 Standar 11 State Global

| State | Kapan | Wajib ada |
|---|---|---|
| Loading | Fetch/simpan | Skeleton/spinner + label proses; tombol nonaktif |
| Empty | Daftar/filter kosong | CTA positif (Tambah/Reset/Buat) |
| Error | 4xx/5xx/timeout | Kode + pesan ramah + Coba Lagi |
| 401 | Sesi habis | Redirect `/login` + banner sekali |
| 403 | Role/ownership | Notice + kembali ke halaman sah |
| 404 | Data hilang | Toast + refetch |
| 409 | Duplikat/dependensi | Penjelasan + aksi pelepasan |
| 500 | Tak terduga | Pesan aman + Coba Lagi |
| Offline | Backend tak terjangkau | Pesan koneksi + Coba Lagi |
| Double-Submit | Proses berjalan | Tombol terkunci hingga selesai (sukses/gagal) |
| Error Boundary | Crash render | Layar fallback + Muat Ulang |

**Peta error:** satu katalog kode mesin (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `CONFLICT`, `RATE_LIMITED`, `AI_TIMEOUT`, `AI_QUOTA_EXCEEDED`, `OCR_LOW_CONFIDENCE`, `STORAGE_ERROR`, `INTERNAL_ERROR`, dst.) dengan pesan persis: `docs/API_CONTRACT_CLEAN_CODE.md` §2.3 dan `docs/USE_CASE_FINAL.md` §7.5/§9.2.

### 6.3 User Journey Kunci (ringkas `docs/USE_CASE_FINAL.md` §5)

| Alur | Inti | Titik kritis |
|---|---|---|
| **F1 Auth & sesi** | Login → home peran; logout; sesi habis → login + banner | 401/403/429, CSRF, Caps Lock |
| **F2 POS checkout** | Pilih produk → keranjang → DP/status → simpan → struk | stok, below-HPP, DP, unsaved guard |
| **F3 OCR nota** | Foto → OCR/fallback → verifikasi x/y → simpan → WMA | confidence < 75%, draf tak hilang |
| **F4 Master data** | Tab bahan/produk/harga/kamus → CRUD + upload | 409 dependensi, EXIF/ukuran |
| **F5 HPP** | 3 bagian form → auto-recalc → simpan/ubah resep | NS ≤ NP, 1 produk 1 resep |
| **F6 Dashboard & AI** | KPI/filter → impor → forecast/advisor/chat → Streamlit | fallback AI, batas impor, cache |

---

## 7. Kebutuhan Non-Fungsional (NFR)

### 7.1 Keamanan & Privasi

1. **Sesi:** cookie `HttpOnly; Secure; SameSite=Strict`, JWT 12 jam, CSRF double-submit, `token_version` untuk revoke (logout/ganti sandi/nonaktif/role). Tidak ada token di `localStorage`.
2. **Otorisasi:** RBAC 2 peran + object-level ownership (kasir `created_by` ≤ 24 jam; selain itu Approve Pemilik); default deny; API tetap 403 meski UI menyembunyikan.
3. **AI:** FastAPI internal-only + `X-Internal-Token`; port 8000 tidak diekspos.
4. **Rate limit:** Redis, `fail-closed` untuk kontrol keamanan — login 10/akun & 30/IP per 15 mnt; OCR 10/mnt; AI 5/mnt; chat 20/mnt; impor 3/jam; upload 20/jam.
5. **Media:** thumbnail publik; **bukti nota privat** + presigned GET ≤ 5 menit; strip EXIF; magic bytes; nama UUID; 3 MB (gambar) / 5 MB (nota).
6. **Impor XLSX:** 1 sheet, ≤ 10.000 baris, ≤ 30 kolom, dekompresi ≤ 50 MB, parse ≤ 30 detik, chunk 500 baris; pelanggaran → 422.
7. **Audit:** `audit_logs` (actor, action, entity, before/after, IP, waktu) untuk aksi finansial/destruktif; retensi 1–2 tahun; hanya Pemilik membaca.
8. **Privasi:** Zero Sensitive Data (tanpa PII pelanggan), sanitasi kolom sensitif impor, provenance `ASLI`/`SINTETIS`.
9. **Env:** validasi fail-fast seluruh variabel wajib; kredensial hanya server-side; rotasi 90 hari (P1).

### 7.2 Performa & Keandalan

1. **Graceful degradation:** AI mati → draf OCR/fallback advisor; Redis mati → data dari DB (kontrol keamanan tetap menolak sementara); Streamlit mati → modal in-app; LLM timeout → fallback deterministik.
2. **Konsistensi transaksi:** `withTransaction` untuk POS, pengeluaran+WMA, hapus dengan restore stok; tidak ada partial write.
3. **Sinkronisasi UI:** event `azrya:data-updated` + `storage` + `visibilitychange`; debounce ±250 ms.
4. **Pagination:** default 50, maks 200 (`docs/API_CONTRACT_CLEAN_CODE.md` §2.5).
5. **Idempotensi:** `Idempotency-Key` untuk `POST /transactions` dan `POST /expenses`.
6. **Skala:** agregasi dashboard/advisor dipindah ke SQL (P1); batas memori impor/OCR dijaga agar PM2 single-process tidak crash.

### 7.3 Arsitektur, Kontrak API & Maintainability

1. **Stack:** React SPA (Vite, Tailwind), **Node.js Core Service (BFF, *single writer*, `/api/v1`)**, **FastAPI AI & Compute (*stateless*, `/internal/v1`)**, PostgreSQL 15+ (**18 tabel + 2 view**), Redis (cache & security terpisah), IDCloudHost Object Storage. Detail: `docs/ARCHITECTURE.md` §9.
2. **Kontrak:** OpenAPI dari Joi sebagai sumber kebenaran; tipe TS `snake_case`; envelope `{status, code, message, data, meta}`; error field-level; 15 kode error.
3. **Clean code:** arah dependensi route → controller → service → repository; repository tanpa aturan bisnis; controller tanpa SQL; folder `dto/`, `mappers/`, `errors/`, `constants/`.
4. **CI:** contract test snapshot, tipe FE generated, `npm test` backend + pytest AI + golden test HPP.
5. **AI provider:** klien tunggal kompatibel-OpenAI (`LLM_BASE_URL`/`LLM_MODEL`/`LLM_API_KEY`, default `deepseek-v4-flash-vision-exp`); setiap output JSON wajib lewat parser tahan `` `<think>` ``/fence + validator semantik anti-placeholder; kegagalan → 1× retry → fallback deterministik (tidak pernah disimpan sebagai hasil AI sukses).

### 7.4 Deployment & Operasional (IDCloudHost)

1. **VPS Ubuntu:** Nginx (TLS Certbot, `limit_req`, `client_max_body_size`), PM2 (backend 4000), FastAPI internal 8000; firewall hanya 80/443.
2. **Object Storage:** bucket katalog (thumbnail publik) + bucket privat bukti nota; kredensial terbatas satu bucket.
3. **Redis:** `bind 127.0.0.1` + password; instance/DB terpisah untuk kontrol keamanan (`noeviction`).
4. **Backup:** harian `pg_dump` via `.pgpass` + mirror bucket; uji restore; RPO/RTO `[TARGET — PERLU KONFIRMASI]`.
5. **Pola deploy:** PM2 + uvicorn (rekomendasi, port internal localhost) atau Docker Compose `[PERLU KONFIRMASI]`; bila Docker, service internal tidak boleh mem-publish port (M-09).

---

## 8. Ketergantungan, Risiko & Mitigasi

| # | Risiko | Dampak | Mitigasi |
|---|---|---|---|
| 1 | Kuota/latensi LLM provider berubah | OCR/advisor gagal atau lambat | Fallback 3 tingkat; rate limit AI; `AI_QUOTA_EXCEEDED` → ringkasan tanpa AI |
| 2 | Query tidak optimal pada volume tumbuh (tanpa cache/indeks) | Latensi dashboard & laporan naik | Single DB PostgreSQL; indeks sudah ada; cache Redis; `EXPLAIN` sebelum rilis |
| 3 | Kontrak FE-BE-AI drift | Bug payload & tipe | OpenAPI dari Joi; tipe generated; contract test |
| 4 | API/cache disalahgunakan | Biaya & data bocor | Rate limit Redis; cache key ber-scope; `no-store` API |
| 5 | Single-process PM2 | DoS via impor/OCR berat | Batas baris/ukuran; parse berbatas waktu; pertimbangkan worker (P1) |
| 6 | Temuan keamanan P1/P2 belum tertutup | Risiko residual | Roadmap §10 Tahap 2; audit ulang sebelum rilis penuh |
| 7 | Object storage belum terverifikasi (presigned/privat) | Bukti nota bocor / fitur gagal | Pertanyaan §9; uji pada akun IDCloudHost sebelum go-live |
| 8 | Data lama (foto `/uploads`) belum dimigrasi | Kehilangan gambar saat redeploy | Skrip migrasi idempoten; verifikasi HEAD lalu hapus lokal |
| 9 | Backup tidak teruji | Kehilangan data saat insiden | Uji restore berkala; enkripsi & off-site |
| 10 | Ketergantungan pada Streamlit opsional | Dashboard analitik kosong | Modal in-app + pesan status |
| 11 | Port internal terekspos (Docker/UFW) atau endpoint compute tanpa token | Bypass kontrol Node, kuota/biaya | Internal-only + `X-Internal-Token`; tanpa `ports:` Docker; verifikasi `ss -ltnp` (M-09) |

---

## 9. Keputusan Terbuka & Item Perlu Konfirmasi

| ID | Topik Keputusan | Opsi / Rekomendasi | Dampak | Sumber |
|---|---|---|---|---|
| **UX-R01** | Keranjang POS kosong vs auto-add produk pertama | **Rekomendasi:** kosong + empty state CTA (mencegah salah jual) | Satu klik tambahan untuk item pertama; risiko transaksi tak sengaja turun | `docs/USE_CASE_FINAL.md` §12 |
| **UX-R07** | Tombol simpan OCR terkunci sampai semua baris kuning dicentang | **Rekomendasi:** kunci + progres x/y; alternatif: simpan aktif dengan peringatan | Kualitas data vs kecepatan input nota panjang | `docs/USE_CASE_FINAL.md` §12 |
| **UX-R12** | Aset template impor `.xlsx` | **Rekomendasi:** sediakan `template-impor-transaksi.xlsx`; alternatif: panduan kolom saja | Mengurangi impor salah format | `docs/USE_CASE_FINAL.md` §12 |
| **SEC-Q1** | Dukungan presigned GET/PUT & bucket privat IDCloudHost | Konfirmasi ke support; jika tidak mendukung, pakai backend streaming | Menentukan desain bukti nota (H-04) | `docs/SECURITY_DESIGN_AUDIT.md` §9 |
| **SEC-Q2** | Arsitektur Redis: instance terpisah vs managed | **Rekomendasi:** pisahkan DB/instance untuk kontrol keamanan (`noeviction`) | Mencegah eviction menggusur rate limit (CACHE-02/03) | `docs/SECURITY_DESIGN_AUDIT.md` §9 |
| **SEC-Q3** | Hosting frontend: Vercel vs Nginx VPS | Menentukan CORS, cookie `SameSite`/domain, dan jalur deploy | Keamanan sesi & kesederhanaan operasi | `docs/SECURITY_DESIGN_AUDIT.md` §9 |
| **SEC-Q4** | Estimasi volume pengguna & transaksi harian | Perlu angka untuk menetapkan rate limit, pagination, dan kapasitas VPS | Kinerja & biaya | `docs/SECURITY_DESIGN_AUDIT.md` §9 |
| **SEC-Q5** | Verifikasi implementasi `.gitignore`, izin `.env`, PM2/Nginx | Audit implementasi terpisah (di luar audit desain) | Menutup risiko kebocoran kredensial | `docs/SECURITY_DESIGN_AUDIT.md` §9 |
| **AI-01** | 3 endpoint AI (`/chat`, `/forecasts`, `/insights`) masih bisa diakses kasir | **SELESAI (v1.4):** seluruh endpoint AI memakai `requireRole('owner')` | Konsistensi RBAC API vs UI | `docs/USE_CASE_FINAL.md` §2 catatan |
| **KPI-01** | Target adopsi (pengguna aktif, transaksi/hari) | Belum ditetapkan | Dasar evaluasi keberhasilan produk | `PRD.md` §2 |
| **KPI-02** | RPO/RTO backup | Belum ditetapkan | Kesiapan operasional insiden | `PRD.md` §7.4 |
| **KPI-03** | Target penurunan waktu pencatatan nota & akurasi stok | Belum ditetapkan | Dasar evaluasi manfaat bisnis | `PRD.md` §2 |
| **ARC-01** | Posisi kalkulasi HPP: Opsi A (FastAPI) vs Opsi B (Node) | **DISETUJUI Opsi B (12 Nov 2026)**: HPP di Node + golden test | Tidak ada perubahan kode; A tidak dipakai | `docs/ARCHITECTURE.md` §9.3 |
| **ARC-02** | Pola deploy: PM2 + uvicorn vs Docker Compose | **Rekomendasi PM2** (aman UFW, sederhana) | Docker berisiko bypass UFW (M-09) | `docs/ARCHITECTURE.md` §9.8 |
| **ARC-03** | Persetujuan restrukturisasi folder To-Be (`clients/`, `api/v1`, `engines/`) | Belum disetujui; eksekusi menunggu ACC | Menentukan kapan migrasi file dijalankan | `docs/ARCHITECTURE.md` §9.7 |

---

## 10. Roadmap Rilis & Kriteria Penerimaan

### 10.1 Tahapan Rilis

| Tahap | Fokus | Keluaran |
|---|---|---|
| **Tahap 1 — Penyelarasan Kontrak & P0 Go-Live** | Migrasi As-Is → To-Be (§10.2), tutup 9 temuan P0, siapkan env/storage/Redis, contract test; **pemisahan peran Core vs Compute tanpa memindah folder** | Build & test lulus; go-live terkontrol di IDCloudHost |
| **Tahap 2 — Hardening P1 & Stabilisasi** | Temuan Open P1 (M-01…M-08, CACHE-01/02/04/05, ENV-02/03/04, L-01…L-05); agregasi SQL; backup teruji; monitoring | Rilis produksi stabil; audit ulang |
| **Tahap 3 — Fitur Lanjutan & Pengerasan P2** | **UC-F01–F06 sudah rilis** (pengguna, ganti sandi, retur, cicilan, notifikasi stok, audit trail); sisa roadmap: MFA owner opsional | Rilis fitur lanjutan; hardening berkelanjutan |

### 10.2 Ringkasan Gap As-Is → To-Be (Tahap 1)

| # | As-Is (kondisi lama) | To-Be (spesifikasi PRD) |
|---|---|---|
| 1 | Token JWT di `localStorage`, logout hanya hapus lokal | Cookie `HttpOnly; Secure; SameSite=Strict` + CSRF + `token_version` (**sudah diterapkan**) |
| 2 | Tanpa ownership objek (kasir bebas edit) | Ownership `created_by` ≤ 24 jam + Approve Pemilik |
| 3 | Tanpa audit trail | `audit_logs` untuk aksi finansial/destruktif (UC-F06 P0) |
| 4 | AI service `:8000` tanpa autentikasi | Internal-only + `X-Internal-Token`; port tidak dibuka |
| 5 | Rate limit login in-memory | Rate limit per route berbasis Redis (`fail-closed`) |
| 6 | Foto di disk lokal `uploads/` | IDCloudHost Object Storage; thumbnail publik, bukti privat |
| 7 | Alias endpoint ganda | Endpoint kanonik `/api/v1`; alias deprecated + `Sunset` |
| 8 | Error validasi `string[]`, tanpa pagination | `errors[{field,message}]`, `page/limit` + `meta.pagination` |
| 9 | 13 tabel (tanpa audit) | **18 tabel + 2 view** (termasuk `audit_logs`, `idempotency_keys`, `sales_returns`, `sales_return_items`, `transaction_payments`) |
| 10 | Swagger manual sebagai kontrak | OpenAPI dari Joi + tipe FE generated + contract test |
| 11 | Satu backend + AI tanpa kontrak internal | 2 service: Node Core (BFF/single writer) + FastAPI Compute (internal `/internal/v1`, stateless) |

### 10.3 Kriteria Penerimaan & Go-Live

1. **AC-01–AC-09** (`docs/USE_CASE_FINAL.md` §11) lulus: login/redirect, sesi 401, checkout (stok/below-HPP/DP/double-submit), verifikasi & approve OCR, simpan resep, impor XLSX, hapus dengan dependensi, RBAC, serta foto/object storage.
2. **Definition of Done kontrak & clean code** (`docs/API_CONTRACT_CLEAN_CODE.md` §7.2): endpoint tercantum, envelope & kode error sesuai, pagination, ownership/rate limit di server, lapisan bersih, FE tanpa `axios` di komponen, CI lulus.
3. **Checklist Go-Live IDCloudHost** (`docs/USE_CASE_FINAL.md` §8.5): upload 1 MB sukses, 4 MB → 413, file palsu ditolak, storage mati → 503 tanpa kehilangan data produk, Redis mati → POS tetap jalan, env fail-fast, port internal tertutup, backup `pg_dump` via `.pgpass`.
4. **Tidak ada temuan Critical/High terbuka** (`docs/SECURITY_DESIGN_AUDIT.md` §1.3); 20 temuan Medium/Low memiliki tiket P1/P2.
5. **Zero Sensitive Data** terverifikasi: tidak ada PII pelanggan di skema, impor, maupun log.

---

## Penutup

PRD ini merangkum kebutuhan produk dari empat dokumen acuan tanpa menggandakan detail teknisnya. Setiap perubahan scope wajib memperbarui `docs/USE_CASE_FINAL.md`, `docs/ARCHITECTURE.md`, `docs/API_CONTRACT_CLEAN_CODE.md`, `docs/SECURITY_DESIGN_AUDIT.md`, dan PRD ini secara bersamaan agar tidak terjadi drift.

**Kepatuhan:** hanya `PRD.md` yang dibuat; source code dan keempat dokumen acuan tidak diubah. Tidak ada secret/kredensial yang ditulis.







