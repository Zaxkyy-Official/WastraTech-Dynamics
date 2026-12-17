# USE_CASE_FINAL.md — Rancangan Use Case & User Flow Final Azrya Batik ERP

**Proyek:** Azrya Batik ERP — Tim A26-CS087 (WastraTech Dynamics)
**Versi Dokumen:** 3.0 (v2.9 + sinkronisasi implementasi: Modul F F01–F06 selesai, halaman Panduan & Riwayat Transaksi, AI provider kompatibel-OpenAI, 18 tabel) | **Tanggal:** 16 Desember 2026 | **Changelog:** §3
**Dasar Penyusunan:** `README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md` (v1.1), `DESIGN.md`, routing `frontend/src/routes/*`, endpoint `backend/src/routes/*`, `backend/src/app.js`, dan migrasi `backend/database/migrations/001..009`.
**Sifat Dokumen:** Spesifikasi rancangan (single source of truth) untuk developer & reviewer. Bukan file kode; tidak ada source code aplikasi yang diubah.

---

## Daftar Isi

1. Ringkasan Sistem & Daftar Aktor
2. Matriks Hak Akses (RBAC Matrix)
3. Ringkasan Perbaikan (Changelog dari Versi Lama)
4. Diagram Use Case (Mermaid)
5. User Flow Utama (Mermaid Flowchart)
6. Spesifikasi Detail Use Case (Modul A, P, E, M, H, D, S, F)
7. Checklist Edge Case & UX States Global
8. Peta Navigasi & Traceability Implementasi *(v2.1)*
9. Kamus Istilah & Katalog Error Global *(v2.2)*
10. Aturan Validasi Field per Form *(v2.1)*
11. Acceptance Criteria (Given/When/Then) *(v2.1)*
12. Log Revisi UX & Alasannya *(v2.3)*
13. Penutup


---

## 1. Ringkasan Sistem & Daftar Aktor

**Azrya Batik ERP** adalah aplikasi web internal UMKM batik tulis (Azrya Batik, Probolinggo) untuk: pencatatan penjualan POS (termasuk DP/piutang), pengeluaran cerdas berbasis OCR nota dengan pembaruan stok & harga rata-rata tertimbang (WMA), kalkulator HPP dinamis, dashboard finansial, forecasting stok (Ridge regression), dan asisten keuangan RAG. Arsitektur: SPA React → REST `/api/v1` (Express) → PostgreSQL 15+; AI via FastAPI diakses **hanya lewat backend**.

### 1.1 Tabel Aktor

| Aktor | Identitas Teknis | Deskripsi & Tanggung Jawab | Cakupan Akses |
|---|---|---|---|
| **Pemilik** | `users.role = 'owner'` | Anik Suprapti. Pemilik usaha; pemegang keputusan bisnis & verifikasi data. Bertanggung jawab atas master data, HPP, laporan, AI, pengguna, dan seluruh aksi destruktif. | Semua modul: Laporan (Dashboard & AI), Kasir, Riwayat Transaksi, Nota Belanja, Kalkulator HPP, Master & Kamus Data, Kelola Pengguna, Panduan. CRUD penuh + Approve + Audit Trail. |
| **Kasir** | `users.role = 'cashier'` | Admin/Kasir Galeri. Menjalankan operasi harian: transaksi POS, pemindaian nota, koreksi data operasional, catat pelunasan piutang. Tidak boleh mengubah master, HPP, pengguna, atau menghapus data. | Kasir, Riwayat Transaksi, Nota Belanja, Master & Kamus Data (**baca saja**), Panduan. Create/Update terbatas (ownership 24 jam, approve untuk pengeluaran); tidak ada Delete/Approve/Retur. |
| **Anonim** | Tanpa sesi (`/login`) | Pengguna belum masuk (calon pengguna, PIC saat demo). | Halaman Login, Panduan Pengguna, status kesehatan sistem (health). Tidak ada akses data. |
| **Layanan AI & Compute (FastAPI)** | FastAPI `:8000` (internal) | Sistem pendukung **stateless**: OCR, forecast Ridge, RAG/insights, wrangling. Hanya dipanggil Node via `/internal/v1/*` dengan `X-Internal-Token`; tidak menulis DB dan tidak mengetahui identitas pengguna. | Tidak ada interaksi langsung pengguna; kegagalan ditangani fallback di Node (lihat §1.2 butir 13). |

### 1.2 Aturan Bisnis Global (berlaku di seluruh use case)

1. **Autentikasi wajib** untuk seluruh UC bisnis; hanya UC-A01, UC-A05, dan UC-S01 yang publik.
2. **Sesi:** cookie `HttpOnly; Secure; SameSite=Strict` berisi JWT HS256 (12 jam) + token CSRF double-submit; `users.token_version` dinaikkan saat logout, ganti sandi, nonaktif akun, atau ubah role sehingga semua token lama ditolak 401. Akun harus `is_active = 1`.
3. **Hak akses ditegakkan dua lapis:** route guard frontend (`ProtectedRoute` + gating tombol `isOwner`) **dan** backend (`authenticate` + `requireRole('owner')` + object-level policy, lihat §2.1). UI menyembunyikan aksi terlarang; API tetap menolak 403.
4. **Data uang** memakai Rupiah, pembulatan 2 desimal; tanggal bisnis memakai zona WIB (UTC+7) dan disimpan sebagai `DATETIME`.
5. **Zero Sensitive Data:** tidak ada PII pelanggan (nama anonim), tidak ada PIN/rekening; kolom sensitif pada impor XLSX dibuang otomatis.
6. **Provenance data:** setiap catatan operasional diberi label `data_origin` (`ASLI` / `SINTETIS`); default transaksi & pengeluaran = `ASLI`.
7. **Aksi destruktif** (hapus transaksi, pengeluaran, produk, bahan, resep, riwayat harga) wajib melalui modal konfirmasi dan hanya untuk Pemilik.
8. **Anti double-submit:** tombol submit nonaktif selama proses berjalan; form menampilkan label progres (mis. "Menyimpan & Hitung WMA...").
9. **AI internal-only:** FastAPI tidak diekspos publik; backend memanggil dengan header `X-Internal-Token`; kegagalan AI jatuh ke fallback, bukan menampilkan detail internal.
10. **Media:** thumbnail katalog boleh publik; **bukti nota privat** dengan presigned GET ≤ 5 menit; EXIF dihapus sebelum simpan; nama file UUID.
11. **Rate limit per route:** login, OCR, AI generate, chat, impor, dan upload dibatasi (Redis, `fail-closed` untuk kontrol keamanan); pelanggaran → 429.
12. **Audit & kepemilikan:** aksi finansial/destruktif (hapus, ubah status bayar, approve, impor) dicatat di `audit_logs`; kasir hanya boleh mengubah data miliknya dalam 24 jam (lihat §2.1).
13. **Graceful degradation (arsitektur 2 service):** FastAPI mati/tidak terjangkau → POS, input manual pengeluaran, dan kalkulasi HPP **tetap 100% berjalan**; OCR memakai draf fallback; forecast/advisor/chat mengembalikan `AI_UNAVAILABLE` + Coba Lagi; impor memakai validasi dasar Node. Redis mati → cache dilewati; kontrol keamanan (rate limit/denylist) tetap `fail-closed`.

---

## 2. Matriks Hak Akses (RBAC Matrix)

Kolom: **C** = Create, **R** = Read, **U** = Update, **D** = Delete, **A** = Approve/Verifikasi. `—` = tidak diizinkan (UI tersembunyi + API 403).

| Modul / Fitur | Pemilik C | R | U | D | A | Kasir C | R | U | D | A |
|---|---|---|---|---|---|---|---|---|---|---|
| Autentikasi (login/logout/sesi) | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — | — |
| Panduan Pengguna (publik) | — | ✅ | — | — | — | — | ✅ | — | — | — |
| Dashboard finansial & KPI | — | ✅ | — | — | — | — | — | — | — | — |
| Impor data XLSX/CSV | ✅ | ✅ | — | — | — | — | — | — | — | — |
| Forecast stok (jalankan/lihat) | ✅ | ✅ | — | — | — | — | — | — | — | — |
| AI Advisor mingguan (generate/lihat) | ✅ | ✅ | — | — | — | — | — | — | — | — |
| Asisten RAG (chat & riwayat) | ✅ | ✅ | — | — | — | — | — | — | — | — |
| Analitik Streamlit (buka modal) | — | ✅ | — | — | — | — | — | — | — | — |
| POS — checkout penjualan | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — | — |
| POS — cari/filter & detail riwayat | — | ✅ | — | — | — | — | ✅ | — | — | — |
| POS — edit transaksi (item, segmen, metode) | — | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — |
| POS — ubah status bayar (lunas/DP/belum) | — | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — |
| POS — hapus transaksi & restore stok | — | ✅ | — | ✅ | — | — | ✅ | — | — | — |
| POS — cetak struk | — | ✅ | — | — | — | — | ✅ | — | — | — |
| Pengeluaran — scan OCR nota | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — | — |
| Pengeluaran — simpan hasil OCR terverifikasi | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — | — |
| Pengeluaran — input manual | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — | — |
| Pengeluaran — edit/koreksi | — | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — |
| Pengeluaran — verifikasi (Approve) status | — | ✅ | — | — | ✅ | — | ✅ | — | — | — |
| Pengeluaran — hapus & sesuaikan WMA/stok | — | ✅ | — | ✅ | — | — | ✅ | — | — | — |
| Pengeluaran — cari/filter riwayat | — | ✅ | — | — | — | — | ✅ | — | — | — |
| Master Bahan — tambah/ubah/hapus | ✅ | ✅ | ✅ | ✅ | — | — | ✅ | — | — | — |
| Master Produk — tambah/ubah/hapus | ✅ | ✅ | ✅ | ✅ | — | — | ✅ | — | — | — |
| Master Produk — unggah/ganti/hapus foto (object storage) | ✅ | ✅ | — | — | — | — | ✅ | — | — | — |
| Riwayat Harga — catat harga beli (WMA) | ✅ | ✅ | — | — | — | — | ✅ | — | — | — |
| Riwayat Harga — ubah/hapus entri | — | ✅ | ✅ | ✅ | — | — | ✅ | — | — | — |
| HPP — hitung (preview) | ✅ | ✅ | — | — | — | — | — | — | — | — |
| HPP — simpan/ubah/hapus resep | ✅ | ✅ | ✅ | ✅ | — | — | — | — | — | — |
| Kamus Data (18 tabel) | — | ✅ | — | — | — | — | ✅ | — | — | — |
| Health check sistem | — | ✅ | — | — | — | — | ✅ | — | — | — |
| Kelola pengguna (tambah/ubah/aktifkan/nonaktifkan/reset sandi/hapus) | ✅ | ✅ | ✅ | ✅ | — | — | — | — | — | — |
| Ganti kata sandi sendiri (self-service) | — | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — |
| Retur penjualan parsial | ✅ | ✅ | — | — | ✅ | — | ✅ | — | — | — |
| Cicilan piutang (tambah pembayaran) | — | ✅ | ✅ | — | — | — | ✅ | ✅ | — | — |
| Notifikasi stok menipis (baca + catat pembelian) | — | ✅ | — | — | — | — | — | — | — | — |
| Audit Trail (baca) | — | ✅ | — | — | — | — | — | — | — | — |

**Catatan penyelarasan (v3.0):** seluruh fitur AI (`POST /ai/chat`, `GET /ai/chat/history`, `GET/POST /ai/insights(/generate)`, `GET/POST /forecasts(/run)`) kini **owner-only** di backend (`requireRole('owner')`), sehingga matriks di atas sesuai implementasi tanpa *known gap*.

### 2.1 Aturan Kepemilikan Data (Object-Level Policy)

Matriks §2 mengatur **peran**; aturan berikut mengatur **objek** (mencegah IDOR/BOLA).

| Objek | Kasir | Pemilik | Penegakan |
|---|---|---|---|
| Transaksi (UC-P03/P04) | Hanya transaksi `created_by = dirinya` dan umur ≤ 24 jam; di luar itu **wajib Approve Pemilik** | Semua | Backend memeriksa `created_by` + `created_at` (`middleware/ownership.js`); pelanggaran → 403 `FORBIDDEN` |
| Retur penjualan (UC-F03) | Tidak boleh membuat retur (owner-only); boleh melihat riwayat retur | Semua | `requireRole('owner')` pada `POST /transactions/:id/returns` + audit |
| Cicilan piutang (UC-F04) | Boleh mencatat pembayaran pada transaksi mana pun (matriks §2) | Semua | Validasi nominal ≤ sisa tagihan + audit + idempotensi |
| Pengeluaran (UC-E04) | Hanya pengeluaran `created_by = dirinya` dan umur ≤ 24 jam | Semua | Idem |
| Hapus transaksi/pengeluaran (P05/E06) | Tidak boleh | Semua | `requireRole('owner')` |
| Approve pengeluaran (E05) | Tidak boleh | Semua | `requireRole('owner')` + audit |
| Master, HPP, impor, AI | Baca (master) / tidak boleh tulis | Semua | `requireRole('owner')` untuk mutasi |
| Bukti nota (E08) | Hanya bukti miliknya | Semua | Presigned URL diterbitkan setelah cek kepemilikan |

**Aksi sensitif (ubah status bayar, approve, hapus, impor) wajib menulis `audit_logs`** (actor, before/after, IP, waktu). Perubahan di luar batas 24 jam tidak ditolak mentah-mentah, tetapi diarahkan ke alur Approve Pemilik agar operasional tidak macet.

---

## 3. Ringkasan Perbaikan (Changelog dari Versi Lama)

| # | Area | Kondisi Versi Lama (Audit v1) | Perbaikan di Versi Final 2.0 |
|---|---|---|---|
| 1 | Granularitas POS | Satu UC besar "POS Penjualan" | Dipecah menjadi 6 UC: Checkout (UC-P01), Riwayat/Detail/Cari (P02), Edit (P03), Ubah Status Bayar (P04), Hapus (P05), Cetak Struk (P06) |
| 2 | Granularitas Master Data | "CRUD /materials", "CRUD /products" | Dipecah per aksi: Tambah (M01/M04), Ubah (M02/M05), Hapus (M03/M06), Unggah Gambar (M07), Catat Harga WMA (M08), Ubah/Hapus Harga (M09), Kamus (M10) |
| 3 | Granularitas HPP | "Kalkulator HPP + simpan resep" | Dipecah: Hitung/Preview (H01), Simpan Resep (H02), Ubah Resep (H03), Hapus Resep (H04) |
| 4 | Alur autentikasi | Hanya "Login" | Ditambah UC eksplisit: Logout (A02), Sesi Kedaluwarsa/401 (A03), Akses Ditolak/403 (A04) beserta perilaku UI-nya |
| 5 | RBAC tumpang tindih | Chat/forecast/insight dapat dipanggil kasir via API meski UI owner-only | Target final: seluruh fitur AI = **owner-only**; matriks §2 menegaskan dan mencatat *known gap* untuk penyelarasan backend |
| 6 | Alur stok POS | Penjualan melebihi stok diterima; stok di-clamp diam-diam ke 0 | Aturan final: checkout **diblokir** + pesan kekurangan stok per item; kasir mengoreksi qty sebelum simpan (UC-P01 A2) |
| 7 | HPP estimasi | `0.56 × harga_katalog` dipakai tanpa penanda | Produk tanpa resep ditandai "HPP estimasi" di POS & dashboard; Pemilik didorong menyimpan resep (UC-H02) |
| 8 | Verifikasi OCR | Flag "Perlu Verifikasi" hilang setelah simpan | Dua langkah eksplisit: Simpan sebagai `perlu_verifikasi` bila ada baris low-confidence (UC-E02), lalu **Approve** oleh Pemilik (UC-E05) |
| 9 | Error impor XLSX | File non-tabular → 500 generik | Didefinisikan 400 `VALIDATION_ERROR` dengan pesan actionable + panduan format kolom (UC-D02) |
| 10 | Bukti nota | Foto nota tidak tersimpan (blob dibuang) | Ditambah UC-E07 "Unggah Bukti Nota" (extend dari simpan pengeluaran) — Fase 1 wajib sebelum go-live audit trail |
| 11 | Dead-end UI | Beberapa state (fallback OCR timeout, list kosong) tanpa aksi lanjut | Semua state punya aksi: Ulangi, Ganti ke Input Manual, Reset Filter, Muat Ulang, atau Kembali ke halaman aman (§7) |
| 12 | Media upload | Label batas ukuran tidak konsisten | Standar tunggal: gambar produk ≤ 3 MB (JPG/PNG/WEBP), nota & XLSX ≤ 5 MB; pesan error menyebut batas eksak |
| 13 | Aksi destruktif | Konfirmasi hapus tidak seragam | Semua hapus memakai modal konfirmasi bernama objek + konsekuensi (stok/WMA dikembalikan), tombol destruktif di kanan & fokus default aman |
| 14 | Missing flows | Tidak ada kelola pengguna, ganti password, retur, cicilan piutang | Ditambahkan sebagai UC F01–F06; **seluruhnya sudah diimplementasikan (v3.0)** dengan endpoint, UI, dan test |
| 15 | Relasi UC | Tidak dinyatakan | Ditambahkan `<<include>>` (Login, Validasi, Konfirmasi) dan `<<extend>>` (Cetak Struk, Unggah Bukti, Konfirmasi HPP, Konfirmasi Hapus) yang eksplisit (§4) |
| 16 | Istilah | Campuran "admin/kasir", "pemilik/owner" | Seragam: **Pemilik (owner)** dan **Kasir (cashier)**; nama menu persis seperti `Sidebar.tsx` (`NAV_ITEMS`) |
| 17 | Error handling | Alternative flow ringkas; beberapa modul hanya menyebut "pesan standar" | Setiap modul kini memiliki blok **Error Lintas UC** (pemicu, respons, contoh pesan persis, recovery); template pesan standar §7.5; Katalog Error Global §9.2 dengan 19 kode |
| 18 | Konsistensi UI | Pesan error bervariasi antar halaman; belum ada state crash komponen | Template pesan seragam + state **Error Boundary** pada §7.1 (layar fallback + tombol Muat Ulang) |
| 19 | Media produk | Foto katalog tersimpan di disk lokal backend (hilang saat redeploy); belum ada cache | **UC-M11**: unggah/ganti/hapus foto ke object storage (S3/R2/MinIO) + cache Redis + varian thumbnail; catatan arsitektur §8.4; error `STORAGE_ERROR` (§9.2) |
| 20 | Deployment | Target deploy belum ditetapkan | Ditentukan: **iDCloudhost** (Cloud VPS + Object Storage S3-compatible); checklist deploy, env, dan firewall di §8.5 |
| 21 | Keamanan (v2.6) | Temuan P0 security review masih terbuka | Diterapkan: sesi cookie+CSRF+revocation (§1.2), ownership §2.1, audit log, rate limit per route, storage privat+EXIF, batas impor XLSX, fail-closed Redis, env fail-fast (§8.4–8.5) |
| 22 | Arsitektur 2 service (v2.7) | Aktor AI tunggal & degradasi tidak eksplisit | Aktor **Layanan AI & Compute** + aturan degradasi (§1.2 butir 13), traceability `computeClient` (§8.2), chaos test deploy (§8.5) |
| 23 | Keputusan HPP (v2.8) | Opsi A vs B masih terbuka | **Opsi B final**: HPP dihitung Node (`hppCalculator.js`); FastAPI tidak menangani HPP; `hpp_engine.py` referensi + golden test |
| 24 | Redaksi database (v2.9) | Masih menyebut MySQL/XAMPP, port 3306, 14 tabel | Selaras dengan acuan final: **PostgreSQL 15+** (port 5432, `DATABASE_URL`), **18 tabel + 2 view**, `pg_dump` + `.pgpass`, label UI "PostgreSQL \| Tersinkron"; single DB (tanpa dual-DB) |
| 25 | Modul F (v3.0) | F01–F06 dianggap Fase 2 / belum ada | **F01 kelola pengguna**, **F02 ganti sandi**, **F03 retur parsial**, **F04 cicilan piutang**, **F05 notifikasi stok**, **F06 audit trail** sudah diimplementasikan (endpoint + UI + test). Matriks §2 dan traceability §8.2 diperbarui |
| 26 | Provider AI (v3.0) | Dokumen menyebut "Gemini Vision" sebagai satu-satunya model | Klien LLM tunggal kompatibel-OpenAI (`LLM_API_KEY`/`LLM_BASE_URL`/`LLM_MODEL`, default `deepseek-v4-flash-vision-exp` di `https://api.dattioai.com/v1`); nama `GEMINI_*` hanya kompatibilitas mundur. Ringkasan mingguan memakai validator semantik + 1× retry + fallback deterministik |
| 27 | Halaman & navigasi (v3.0) | 7 halaman; Panduan berupa modal | **9 halaman**: Login, Laporan (Dashboard & AI), Kasir, Riwayat Transaksi, Nota Belanja, Kalkulator HPP, Master & Kamus Data, Kelola Pengguna, Panduan (`/guide` dengan daftar isi, pencarian, accordion) |

---

## 4. Diagram Use Case (Mermaid)

```mermaid
flowchart LR
    O["Pemilik (owner)"]
    C["Kasir (cashier)"]
    G["Anonim"]

    subgraph AUTH["Autentikasi & Sesi"]
        A01["UC-A01 Login"]
        A02["UC-A02 Logout"]
        A03["UC-A03 Sesi Kedaluwarsa"]
        A04["UC-A04 Akses Ditolak 403"]
        A05["UC-A05 Panduan Pengguna"]
    end

    subgraph POS["POS Penjualan"]
        P01["UC-P01 Checkout"]
        P02["UC-P02 Riwayat, Cari & Detail"]
        P03["UC-P03 Edit Transaksi"]
        P04["UC-P04 Ubah Status Bayar"]
        P05["UC-P05 Hapus Transaksi"]
        P06["UC-P06 Cetak Struk"]
    end

    subgraph EXP["Pengeluaran & OCR"]
        E01["UC-E01 Scan Nota OCR"]
        E02["UC-E02 Verifikasi & Simpan OCR"]
        E03["UC-E03 Input Manual"]
        E04["UC-E04 Edit Pengeluaran"]
        E05["UC-E05 Approve Pengeluaran"]
        E06["UC-E06 Hapus Pengeluaran"]
        E07["UC-E07 Cari/Filter Riwayat"]
        E08["UC-E08 Unggah Bukti Nota"]
    end

    subgraph MASTER["Master & Kamus Data"]
        M01["UC-M01..M03 Bahan"]
        M04["UC-M04..M06 Produk"]
        M07["UC-M07 Unggah Gambar Produk"]
        M08["UC-M08 Catat Harga WMA"]
        M09["UC-M09 Ubah/Hapus Harga"]
        M10["UC-M10 Kamus Data"]
    end

    subgraph HPP["Kalkulator HPP"]
        H01["UC-H01 Hitung HPP"]
        H02["UC-H02 Simpan Resep"]
        H03["UC-H03 Ubah Resep"]
        H04["UC-H04 Hapus Resep"]
    end

    subgraph DASH["Dashboard & AI"]
        D01["UC-D01 Dashboard Finansial"]
        D02["UC-D02 Impor XLSX/CSV"]
        D03["UC-D03 Forecast Stok"]
        D04["UC-D04 AI Advisor"]
        D05["UC-D05 Asisten RAG"]
        D06["UC-D06 Riwayat AI"]
        D07["UC-D07 Analitik Streamlit"]
    end

    G --> A01
    G --> A05
    O --> A01
    O --> A02
    C --> A01
    C --> A02
    O --> A03
    O --> A04

    O --> P01
    O --> P02
    O --> P03
    O --> P04
    O --> P05
    O --> P06
    C --> P01
    C --> P02
    C --> P03
    C --> P04
    C --> P06

    O --> E01
    O --> E02
    O --> E03
    O --> E04
    O --> E05
    O --> E06
    O --> E07
    O --> E08
    C --> E01
    C --> E02
    C --> E03
    C --> E04
    C --> E07

    O --> M01
    O --> M04
    O --> M07
    O --> M08
    O --> M09
    C --> M10
    O --> M10
    O --> H01
    O --> H02
    O --> H03
    O --> H04

    O --> D01
    O --> D02
    O --> D03
    O --> D04
    O --> D05
    O --> D06
    O --> D07

    P01 -.->|"<<include>>"| A01
    P05 -.->|"<<extend>> Konfirmasi Hapus"| P05
    P01 -.->|"<<extend>> Konfirmasi HPP"| P01
    P01 -.->|"<<extend>>"| P06
    E02 -.->|"<<extend>>"| E08
    E01 -.->|"<<extend>> Input Manual"| E03
```

> Relasi inti: **semua UC terlindungi `<<include>>` Login/Sesi** (A01/A03). `Cetak Struk (P06)` dan `Unggah Bukti (E08)` adalah *extend* opsional dari induknya. `Konfirmasi Hapus` dan `Konfirmasi di Bawah HPP` adalah *extend* bertanda keputusan pengguna.

---

## 5. User Flow Utama (Mermaid Flowchart)

### 5.1 F1 — Autentikasi & Sesi (Login → Workspace; Logout; Sesi Kedaluwarsa)

```mermaid
flowchart TD
    S([Buka aplikasi]) --> L{Sudah punya sesi valid?}
    L -- tidak --> Login[/Halaman Login/]
    L -- ya, owner --> DASH[Dashboard & AI]
    L -- ya, kasir --> POS[POS Penjualan]
    Login --> Form[Isi email + kata sandi]
    Form --> Submit[Tekan Masuk ke Workspace]
    Submit --> Load["Loading: tombol nonaktif"]
    Load --> Cek{Respons server?}
    Cek -- 200 --> Role{role?}
    Role -- owner --> DASH
    Role -- kasir --> POS
    Cek -- 401/429/validasi --> Err["Pesan error + langkah pemulihan"]
    Err --> Form
    Cek -- server mati --> Net["Pesan: backend tidak terjangkau + tombol Coba Lagi"]
    Net --> Form
    DASH & POS --> out[Tekan Keluar Sesi]
    out --> Conf{Konfirmasi keluar?}
    Conf -- ya --> Clear["Hapus token & profil lokal"]
    Clear --> Login
    Conf -- batal --> DASH
    DASH & POS --> Exp["401 dari API: sesi kedaluwarsa"]
    Exp --> Clear2["Hapus sesi + tandai expired"]
    Clear2 --> LoginNotice[Login + banner Sesi Berakhir]
    LoginNotice --> Form
```

### 5.2 F2 — POS: Checkout Penjualan (dengan pagar stok & HPP)

```mermaid
flowchart TD
    A([Masuk POS Penjualan]) --> B["Muat katalog + riwayat 60 transaksi"]
    B -- gagal --> Berr[ErrorState + Coba Lagi] --> B
    B -- sukses --> C{Keranjang kosong?}
    C -- ya --> C0["Empty state + CTA Pilih dari katalog"] --> C1[Pilih produk: tambah ke keranjang]
    C -- tidak --> C1
    C --> D{Qty > stok tersedia?}
    D -- ya --> D1["Blok: pesan kekurangan stok per item"] --> E[Koreksi qty]
    D -- tidak --> F[Isi segmen, nama anonim, metode, status bayar]
    E --> F
    F --> G{Status bayar?}
    G -- lunas --> H1["Nominal = total; sisa = 0"]
    G -- dp --> H2{0 < DP < total?}
    H2 -- tidak --> H2e["Pesan: DP harus di antara 0 dan total"] --> H2
    H2 -- ya --> H3["Sisa tagihan = total - DP; jatuh tempo wajib"]
    G -- belum_bayar --> H4["Sisa = total; jatuh tempo wajib"]
    H1 & H3 & H4 --> I{Ada harga jual < HPP?}
    I -- ya --> I1{Centang konfirmasi below-HPP?}
    I1 -- tidak --> I1e[Pesan konfirmasi wajib] --> I1
    I1 -- ya --> J
    I -- tidak --> J[Tekan Simpan Transaksi]
    J --> K["Loading: tombol nonaktif"]
    K --> L{Respons?}
    L -- 201 --> M["Banner sukses + kode TRX; stok berkurang atomik"]
    M --> N{Cetak struk?}
    N -- ya --> O[Modal Struk --> Cetak/Unduh]
    N -- tidak --> P[Keranjang kosong; fokus kembali ke pencarian]
    O --> P
    P --> U{Keluar/pindah halaman dengan item?}
    U -- ya --> U1[Konfirmasi: Tinggalkan / Tetap di Sini]
    U -- tidak --> U2([Selesai])
    U1 --> U2
    L -- 400/409/500 --> Q[Pesan error + saran perbaikan] --> F
    L -- 401 --> Sesi[Kembali ke Login]
```

### 5.3 F3 — OCR Nota: Scan → Verifikasi → Simpan → WMA

```mermaid
flowchart TD
    A([Masuk OCR Nota Belanja]) --> B["Muat bahan + riwayat; cek status layanan AI"]
    B --> C{Sumber input?}
    C -- unggah foto --> D["Unggah JPG/PNG/WEBP ≤ 5 MB"]
    C -- nota contoh --> D2[Gunakan nota-contoh.png]
    C -- manual --> M1[Lompat ke Input Pengeluaran Manual]
    D & D2 --> E{Ukuran & format valid?}
    E -- tidak --> E1["Pesan: format/ukuran (≤ 5 MB)"] --> D
    E -- ya --> F["Loading: Memproses OCR..."]
    F --> G{Layanan AI merespons ≤ 20 detik?}
    G -- ya --> H["Isi form + tandai baris confidence < 75%"]
    G -- timeout/nonaktif --> I["Draf fallback terstruktur + alasan"]
    I --> I1["Pesan kuning: periksa seluruh angka / pakai manual"]
    I1 --> H
    H --> H0["Panel verifikasi: x/y baris diperiksa"] --> J{Ada baris perlu verifikasi?}
    J -- ya --> K["User koreksi tiap baris kuning"]
    J -- tidak --> L
    K --> L{Toko, item & qty valid? Total > 0?}
    L -- tidak --> L1["Validasi inline + pesan"] --> H
    L -- ya --> L3{Semua baris wajib diperiksa?}
    L3 -- tidak --> L3e[Simpan nonaktif + tooltip "Selesaikan verifikasi"] --> K
    L3 -- ya --> N{Tekan Simpan}
    N --> O["Loading: Menyimpan & Hitung WMA..."]
    O --> P{Respons?}
    P -- 201 --> Q["Sukses: pengeluaran + WMA + stok bahan diperbarui; muncul teratas di riwayat"]
    P --> Q1{Kini tersimpan sebagai perlu_verifikasi?}
    Q1 -- ya --> R["Badge kuning: menunggu Approve Pemilik"]
    Q1 -- tidak --> R2[Selesai]
    R & R2 --> S{Input nota lain?}
    S -- ya --> B
    S -- tidak --> T[Riwayat terbaru tampil]
    P -- 400/409/500 --> U["Error + langkah perbaikan; data form dipertahankan"] --> N
    P -- 401 --> V[Kembali ke Login]
```

### 5.4 F4 — Master Data: Kelola Bahan, Produk, & Riwayat Harga (Pemilik)

```mermaid
flowchart TD
    A([Masuk Master & Kamus Data]) --> B["Muat bahan, produk, riwayat harga, kamus"]
    B --> C{Pilih tab?}
    C -- Bahan --> D1["Tambah/Ubah bahan (form inline)"]
    D1 --> D2{Kode unik & field valid?}
    D2 -- tidak --> D3["Validasi inline (duplikat/kosong)"] --> D1
    D2 -- ya --> D4["Simpan --> daftar ter-refresh"]
    D4 --> D5{Tekan Hapus bahan?}
    D5 -- ya --> D6["Konfirmasi: bahan dipakai resep HPP?"]
    D6 -- dipakai --> D7["409: lepas dari resep dulu"] --> D1
    D6 -- aman --> D8["Hapus --> daftar ter-refresh"]
    D5 -- tidak --> C
    C -- Produk --> P1["Tambah/Ubah produk + unggah gambar"]
    P1 --> P2{Gambar ≤ 3 MB & JPG/PNG/WEBP?}
    P2 -- tidak --> P3["Pesan format/ukuran"] --> P1
    P2 -- ya --> P4["Pratinjau gambar --> Simpan"]
    P4 --> P5{Tekan Hapus produk?}
    P5 -- ya --> P6["Konfirmasi: masih ada transaksi?"]
    P6 -- ada --> P7["409: produk tidak dapat dihapus"] --> P1
    P6 -- aman --> P8["Hapus --> daftar ter-refresh"]
    P5 -- tidak --> C
    C -- Harga --> H1["Form catat harga beli (bahan, qty, harga)"]
    H1 --> H2{Valid?}
    H2 -- tidak --> H3["Validasi inline"] --> H1
    H2 -- ya --> H4["Simpan --> WMA & stok bahan dihitung ulang"]
    H4 --> C
    C -- Kamus --> K1["18 tabel + jumlah baris"]
    K1 --> C
    C -- Selesai --> Z([Kembali ke halaman peran])
```

### 5.5 F5 — Kalkulator HPP: Hitung → Simpan Resep → Snapshot Produk

```mermaid
flowchart TD
    A([Masuk Kalkulator HPP]) --> B["Muat master bahan + daftar resep"]
    B --> C{Resep baru atau edit?}
    C -- baru --> D[Form kosong: pilih produk + nama resep]
    C -- edit --> D2["Muat resep terpilih ke form"]
    D & D2 --> E["Isi yield, margin target, biaya alat, komposisi bahan"]
    E --> F{Semua bahan terhubung master?}
    F -- tidak --> F1["Validasi: pilih bahan terdaftar"] --> E
    F -- ya --> G{Nilai sisa ≤ nilai perolehan?}
    G -- tidak --> G1["Validasi: NS tidak boleh > NP"] --> E
    G -- ya --> H[Tekan Hitung HPP]
    H --> I["Tampilkan HPP unit, harga saran, rincian BB/TKL/BOP"]
    I --> J{Simpan resep?}
    J -- tidak --> K[Batal --> form tetap]
    J -- ya --> L{Produk sudah punya resep lain?}
    L -- ya --> L1["409: pilih produk lain atau ubah resep existing"] --> D
    L -- tidak --> M[Simpan]
    M --> N["Loading: tombol nonaktif"]
    N --> O{Respons?}
    O -- 201/200 --> P["Sukses: resep tersimpan; produk diperbarui hpp_unit_snapshot + harga saran"]
    P --> Q["Broadcast sinkron ke POS & Master (antar-tab)"]
    O -- 400/409/500 --> R["Error + saran; form dipertahankan"] --> M
    O -- 401 --> S[Kembali ke Login]
    Q --> T{Hapus resep?}
    T -- ya --> U["Konfirmasi: hapus resep? snapshot produk tetap terakhir"]
    U -- ya --> V["Hapus --> daftar resep ter-refresh"]
    T -- tidak --> W([Selesai])
    V --> W
    K --> W
```

### 5.6 F6 — Dashboard & AI: KPI → Impor → Forecast → Advisor → RAG

```mermaid
flowchart TD
    A([Masuk Dashboard & AI]) --> B["Muat KPI, forecast, insight, riwayat chat"]
    B -- gagal --> Berr[ErrorState + Coba Lagi] --> B
    B --> C{Aksi?}
    C -- filter --> C1["Ubah asal data/periode/kategori/segmen"]
    C1 --> B
    C -- impor --> D["Modal unggah XLSX/CSV ≤ 5 MB"]
    D --> D1{File & kolom valid?}
    D1 -- tidak --> D2["400 + panduan kolom tanggal/total"] --> D
    D1 -- ya --> D3["201: N baris diimpor; KPI ter-refresh"]
    C -- forecast --> E[Tekan Jalankan Forecast]
    E --> E1["Loading: menghitung model Ridge"]
    E1 --> E2{Respons?}
    E2 -- sukses --> E3["Tampilkan prediksi Kain Mori/Malam + MAE/RMSE + rekomendasi order"]
    E2 -- gagal/timeout --> E4["Pesan AI_TIMEOUT + tombol Coba Lagi"] --> E
    C -- advisor --> F[Tekan Buat Ringkasan]
    F --> F1{Kuota layanan AI tersedia?}
    F1 -- ya --> F2["Insight AI tersimpan & tampil"]
    F1 -- tidak/timeout --> F3["Fallback: Ringkasan otomatis tanpa AI + badge"]
    F2 & F3 --> B
    C -- chat --> G["Ketik pertanyaan (≤ 1000 char)"]
    G --> G1{Luar konteks?}
    G1 -- ya --> G2["Jawaban sopan: di luar cakupan + tawaran topik"]
    G1 -- tidak --> G3["Jawaban RAG + sumber"]
    G2 & G3 --> G4["Masuk riwayat chat; input dikosongkan"]
    G4 --> B
    C -- streamlit --> H[Tekan Buka Analitik]
    H --> I{Streamlit aktif?}
    I -- ya --> J["Buka tab baru"]
    I -- tidak --> K["Modal analitik in-app + pesan status"]
    J & K --> B
```

## 6. Spesifikasi Detail Use Case

> Setiap use case memuat **Alternative/Error Flow** spesifik. Skenario lintas-modul (401 sesi, 403 RBAC, 404 data hilang, 409 konflik, 413/415 upload, 429 rate limit, 500, offline, timeout) diatur seragam pada blok **Error Lintas UC** di akhir setiap modul, dengan teks pesan persis mengikuti template §7.5 dan katalog §9.2. Keduanya berlaku bersamaan: alur spesifik untuk aturan bisnis, blok modul untuk kegagalan sistemik.

### Modul A — Autentikasi & Sesi

#### UC-A01 — Login ke Workspace
- **Aktor:** Pemilik, Kasir; Anonim (sebagai pemrakarsa).
- **Goal:** Memperoleh sesi terautentikasi dan diarahkan ke halaman awal sesuai peran.
- **Precondition:** Halaman `/login` terbuka; akun terdaftar (`users`) dengan `is_active = 1`.
- **Main Flow:**
  1. Anonim membuka aplikasi → bila belum ada sesi valid, diarahkan ke `/login`.
  2. Sistem menampilkan form Email Terdaftar + Kata Sandi (toggle lihat sandi), **autofokus ke kolom email**; di bawah form tersedia tautan "Lupa kata sandi? Hubungi Pemilik" (bukan tautan mati).
  3. Pengguna mengisi kredensial; validasi inline berjalan saat `blur` (format email, panjang sandi); bila Caps Lock aktif, sistem menampilkan petunjuk kecil "Caps Lock aktif" (UX-1, UX-7).
  4. Sistem menampilkan loading ("Memverifikasi Sesi...") dan menonaktifkan tombol.
  5. Sistem memvalidasi schema, memverifikasi bcrypt, menerbitkan JWT 12 jam di cookie `HttpOnly; Secure; SameSite=Strict` + token CSRF double-submit, lalu menaikkan `token_version` hanya jika ini sesi pertama perangkat baru (opsional: invalidasi sesi lama).
  6. Sistem mengarahkan: `owner` → `/dashboard`, `cashier` → `/pos`; profil ringkas dikirim dalam respons (tanpa token di `localStorage`).
- **Alternative/Error Flow:**
  - **A1 — Field kosong:** validasi inline "Email dan kata sandi wajib diisi"; fokus ke field pertama.
  - **A2 — Format email salah / sandi < 6 karakter:** 400 `VALIDATION_ERROR` + pesan spesifik.
  - **A3 — Kredensial salah (401):** pesan "Email atau kata sandi tidak sesuai" (tanpa membocorkan mana yang salah); input dipertahankan.
  - **A4 — Akun nonaktif (403 `ACCOUNT_INACTIVE`):** arahkan hubungi Pemilik.
  - **A5 — Rate limit (429 `RATE_LIMITED`):** tampilkan sisa waktu tunggu dari `Retry-After`; tombol aktif kembali setelahnya.
  - **A6 — Backend mati/timeout:** pesan `NETWORK_ERROR` + tombol **Coba Lagi**; tidak ada redirect.
- **Postcondition:** Sesi aktif; `azrya_token` & `azrya_user` tersimpan; halaman awal peran tampil; event sinkronisasi lintas-tab berjalan.
- **UX Notes:** autofokus & Caps Lock hint mengurangi kesalahan ketik (UX-1); jalur "Hubungi Pemilik" mencegah dead-end saat sandi lupa (UX-3); label tombol spesifik "Masuk ke Workspace" (UX-10).

#### UC-A02 — Logout
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mengakhiri sesi secara aman dan kembali ke Login.
- **Precondition:** Sesi aktif di halaman mana pun.
- **Main Flow:**
  1. Pengguna menekan **Keluar Sesi** (sidebar/bottom nav).
  2. Sistem menampilkan konfirmasi singkat.
  3. Pengguna mengonfirmasi → sistem memanggil endpoint revoke (menaikkan `token_version`/denylist `jti`), menghapus cookie sesi, mereset state auth, dan membersihkan cache di memori.
  4. Sistem mengarahkan ke `/login` dengan form kosong.
- **Alternative/Error Flow:**
  - **A1 — Batal konfirmasi:** tetap di halaman, state tidak berubah.
  - **A2 — Tab lain masih terbuka:** tab tersebut kehilangan sesi pada request berikutnya (401) dan ikut diarahkan ke Login.
- **Postcondition:** Tidak ada kredensial tersimpan di browser; seluruh route terlindungi menolak akses.

#### UC-A03 — Sesi Kedaluwarsa (401)
- **Aktor:** Pemilik, Kasir (otomatis).
- **Goal:** Menangani token kedaluwarsa tanpa data hilang dan memberi jalan masuk kembali.
- **Precondition:** Sesi pernah aktif; token melewati 12 jam atau akun dinonaktifkan.
- **Main Flow:**
  1. Pengguna memicu request apa pun → API membalas 401 `UNAUTHORIZED`.
  2. Interceptor menghapus token/profil, menandai sesi kedaluwarsa, dan memancarkan event `unauthorized`.
  3. AuthContext mereset state → route guard mengarahkan ke `/login`.
  4. Login menampilkan banner "Sesi login Anda telah kedaluwarsa. Silakan masuk kembali untuk melanjutkan."
- **Alternative/Error Flow:**
  - **A1 — 401 dari endpoint login:** tidak memicu logout (mencegah loop); ditampilkan sebagai error login biasa.
  - **A2 — Pengguna menutup banner:** banner hilang sekali pakai (flag `session_expired` dibersihkan).
- **Postcondition:** Sesi bersih; pengguna dapat login ulang lalu kembali ke alur semula.

#### UC-A04 — Akses Ditolak (403)
- **Aktor:** Kasir (terutama); Pemilik sebagai penguji.
- **Goal:** Memberi umpan balik jelas ketika role tidak berhak, tanpa mengekspos data.
- **Precondition:** Sesi aktif dengan role yang tidak diizinkan (mis. kasir memanggil endpoint owner-only).
- **Main Flow:**
  1. Kasir mencoba membuka route owner (via URL langsung) atau memicu aksi terlarang.
  2. Route guard mengarahkan ke `/pos` (atau halaman aman peran) **atau** API membalas 403 `FORBIDDEN`.
  3. Sistem menampilkan toast "Aksi ini khusus Pemilik (Anik Suprapti)" + langkah pemulihan.
- **Alternative/Error Flow:**
  - **A1 — Route UI tersembunyi:** menu tidak dirender untuk kasir; akses URL langsung tetap diblokir guard.
  - **A2 — Aksi API langsung:** 403 tanpa efek samping data.
- **Postcondition:** Tidak ada perubahan data; pengguna tetap di halaman yang sah.

#### UC-A05 — Lihat Panduan Pengguna (Publik)
- **Aktor:** Anonim, Kasir, Pemilik.
- **Goal:** Memahami alur aplikasi, arti kode error, dan kebijakan privasi sebelum/selama bekerja.
- **Precondition:** Tidak ada (tanpa login).
- **Main Flow:**
  1. Pengguna membuka `/guide` (dari Login atau menu Panduan Pengguna).
  2. Sistem menampilkan panduan 4 alur, tabel kode error, dan catatan Zero Sensitive Data.
  3. Pengguna memilih tautan lanjutan: **Masuk** (bila anonim) atau halaman sesuai peran (bila login).
- **Alternative/Error Flow:**
  - **A1 — Sesi tidak valid saat klik tautan internal:** diarahkan ke Login, bukan error.
- **Postcondition:** Tidak ada perubahan data; pengguna kembali dengan navigasi yang jelas ke halaman berikutnya.

**Error Lintas UC Modul A** (berlaku untuk UC-A01–A05; teks pesan memakai template §7.5):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| 10× gagal login/akun, 30× per IP dalam 15 menit | 429 `RATE_LIMITED` + header `Retry-After` | "Terlalu banyak percobaan. Coba lagi dalam 300 detik." | Tombol "Masuk" nonaktif dengan hitung mundur; email/sandi dipertahankan |
| Backend mati / jaringan putus saat login | Tidak ada respons (offline) | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | Tombol **Coba Lagi** di form login |
| Respons melewati 20 detik | Timeout Axios (`ECONNABORTED`) | "Permintaan melebihi batas waktu. Silakan coba lagi." | Tombol **Coba Lagi**; form dipertahankan |
| Token kedaluwarsa saat memakai aplikasi | 401 `UNAUTHORIZED` → interceptor bersihkan sesi | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect otomatis `/login` + banner sekali tampil |
| Kasir membuka route/aksi owner-only | 403 `FORBIDDEN` | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Notice + tombol "Kembali ke POS"; menu terlarang tidak dirender |
| Akun dinonaktifkan saat sesi aktif | 401 dengan kode `ACCOUNT_INACTIVE` | "Akun Anda sedang dinonaktifkan. Hubungi Pemilik Azrya Batik untuk pengaktifan kembali." | Redirect `/login`; tidak ada retry otomatis |

---



---

### Modul P — POS Penjualan

#### UC-P01 — Checkout Penjualan
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mencatat penjualan (lunas/DP/belum bayar), memotong stok produk, dan mencetak struk opsional.
- **Precondition:** Login; minimal 1 produk berstok; produk punya `harga_katalog` (HPP snapshot opsional dan ditandai bila estimasi).
- **Main Flow:**
  1. Pengguna membuka **Kasir**; sistem memuat katalog + 60 transaksi terbaru.
  2. Keranjang dimulai **kosong** dengan empty state "Keranjang masih kosong" + CTA **Pilih produk dari katalog** *(label `[PERLU KONFIRMASI]`: saat ini keranjang terisi otomatis produk pertama)*.
  3. Pengguna mencari/memfilter kategori; kartu produk menampilkan stok & harga; menekan kartu → item masuk dengan qty 1 dan badge qty tampil di kartu.
  4. Qty diubah lewat stepper +/− (input manual divalidasi saat `blur`); tombol hapus per baris menampilkan toast "Item dihapus" + **Urungkan** selama 5 detik.
  5. Sistem menghitung total, HPP, dan margin secara live; baris dengan harga < HPP diberi badge merah dan wajib centang konfirmasi sebelum simpan.
  6. Form pelanggan: segmen default = pilihan terakhir (fallback B2G); nama anonim terisi otomatis sesuai segmen dan dapat diganti satu klik; metode default = pilihan terakhir; tanggal default hari ini.
  7. Status bayar default = status terakhir (fallback DP); nominal DP 50% terisi otomatis; jatuh tempo wajib untuk DP/belum bayar.
  8. Pengguna menekan **Simpan Transaksi** → tombol nonaktif berlabel "Menyimpan..."; menekan Enter di kolom cari tidak men-submit form.
  9. Sistem memvalidasi, menyimpan `transactions` + `transaction_items` + mengurangi stok dalam satu transaksi DB atomik, lalu mengembalikan kode `TRX-YYYY-xxxxxx`.
  10. Sistem menampilkan banner sukses + aksi **Cetak Struk** / **Lihat Detail**, mengosongkan keranjang, memindahkan fokus kembali ke kolom cari, dan menyinkronkan halaman lain. Target alur transaksi berulang ≤ 5 detik (UX-7).
- **Alternative/Error Flow:**
  - **A1 — Keranjang kosong:** tombol Simpan nonaktif; empty state menampilkan CTA **"Pilih dari katalog"** (bukan hanya toast).
  - **A2 — Qty > stok tersedia:** blokir dengan pesan kekurangan per item (mis. "Kain X: tersedia 3, diminta 10"); pengguna menyesuaikan qty.
  - **A3 — Segmen/metode < 2 karakter:** validasi inline.
  - **A4 — DP ≤ 0 atau ≥ total:** pesan "DP harus lebih besar dari Rp 0 dan lebih kecil dari total penjualan".
  - **A5 — Harga jual < HPP:** wajib centang konfirmasi; tanpa centang → pesan error; dengan centang → tersimpan + `below_hpp_warning` dicatat.
  - **A6 — Produk tidak ditemukan (404):** pesan "Produk telah berubah; muat ulang katalog".
  - **A7 — Server error (500):** toast + data form/keranjang dipertahankan, pengguna dapat mencoba lagi.
  - **A8 — 401:** sesi berakhir → login (UC-A03).
  - **A9 — Meninggalkan halaman saat keranjang berisi:** modal "Tinggalkan halaman? Item di keranjang akan hilang." [Tetap di Sini / Tinggalkan] (beforeunload + route guard, UX-9).
- **Postcondition:** Transaksi & item tersimpan dengan snapshot HPP; stok berkurang; banner sukses dan struk tersedia; daftar riwayat ter-refresh; keranjang kosong dan fokus kembali ke pencarian produk.
- **UX Notes:** empty state keranjang dengan CTA; stepper qty; undo hapus item; default cerdas per pengguna; live total; unsaved-changes guard; fokus kembali ke cari setelah simpan (UX-1, UX-2, UX-3, UX-4, UX-7, UX-9).

#### UC-P02 — Riwayat, Cari & Detail Transaksi
- **Aktor:** Pemilik, Kasir.
- **Goal:** Menemukan transaksi dan memeriksa rincian item/pembayaran.
- **Precondition:** Login; halaman POS terbuka.
- **Main Flow:**
  1. Sistem menampilkan riwayat 60 transaksi terbaru dengan filter status, kolom cari, dan dropdown **Urutkan** (Terbaru / Terlama / Total terbesar).
  2. Pengguna mengetik kode/nama/segmen atau memilih status → daftar terfilter seketika; jumlah hasil ditampilkan ("12 transaksi cocok").
  3. Bila daftar mencapai batas tampilan, tombol **Muat 30 Lagi** memperluas daftar tanpa reload.
  4. Pengguna menekan **Detail** → modal menampilkan item, snapshot HPP, pembayaran, sisa tagihan, dan status.
  5. Dari modal, pengguna dapat lanjut ke **Cetak Struk**, **Edit**, atau **Hapus** (khusus Pemilik).
- **Alternative/Error Flow:**
  - **A1 — Tidak ada hasil:** EmptyState "Tidak ada transaksi yang cocok" + tombol **Reset Filter** dan **Buat Transaksi** (mengarah ke keranjang).
  - **A2 — Transaksi sudah dihapus pengguna lain (404):** toast + refresh daftar.
- **Postcondition:** Tidak ada perubahan data; pengguna kembali ke daftar dengan filter & urutan tetap.
- **UX Notes:** pencarian + filter + urutkan + muat bertahap (UX-4, UX-6); empty state punya dua CTA (reset / buat transaksi) (UX-3); hasil hitungan ditampilkan agar pengguna tahu cakupan pencarian (UX-5).

#### UC-P03 — Edit Transaksi
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mengoreksi item, segmen, metode, tanggal, atau pembayaran transaksi yang sudah tercatat.
- **Precondition:** Transaksi ada; login.
- **Main Flow:**
  1. Pengguna membuka Detail → **Edit**.
  2. Sistem memuat form berisi data transaksi saat ini.
  3. Pengguna mengubah item/qty/harga/segmen/metode/tanggal → sistem menghitung ulang total, HPP, laba, dan sisa tagihan.
  4. Pengguna menekan **Simpan Perubahan** → tombol nonaktif.
  5. Sistem mengembalikan stok item lama, memotong stok item baru, dan memperbarui header dalam satu transaksi atomik.
  6. Sistem menampilkan toast sukses, menutup modal, dan menyinkronkan daftar + halaman master.
- **Alternative/Error Flow:**
  - **A1 — Qty baru > stok setelah pengembalian:** blokir dengan pesan kekurangan.
  - **A2 — Harga < HPP tanpa konfirmasi:** tolak dan arahkan centang konfirmasi.
  - **A3 — DP tidak valid:** pesan validasi (sama seperti UC-P01 A4).
  - **A4 — Tidak ada perubahan:** tombol simpan nonaktif/peringatan "Tidak ada perubahan".
  - **A5 — 404/409/500:** pesan sesuai kode; form tetap terbuka agar data tidak hilang.
- **Postcondition:** Transaksi, item, stok, dan total konsisten; riwayat menampilkan data terbaru tanpa reload manual.

#### UC-P04 — Ubah Status Bayar (DP/Pelunasan)
- **Aktor:** Pemilik, Kasir.
- **Goal:** Memperbarui status pembayaran dan nominal tanpa mengubah item.
- **Precondition:** Transaksi ada.
- **Main Flow:**
  1. Pengguna membuka aksi cepat **Ubah Status** dari daftar/detail.
  2. Sistem menampilkan pilihan Lunas / DP / Belum Bayar + field nominal/tanggal (prefill sesuai status sekarang).
  3. Pengguna memilih status dan mengisi nominal → sistem menampilkan sisa tagihan yang akan tersimpan.
  4. Pengguna menyimpan → sistem memvalidasi lalu memperbarui `status_bayar`, `nominal_dibayar`, `sisa_tagihan`, `tanggal_bayar`.
  5. Sistem menampilkan toast dan menyegarkan daftar.
- **Alternative/Error Flow:**
  - **A1 — Lunas:** nominal dipaksa = total, sisa = 0.
  - **A2 — DP ≥ total atau ≤ 0:** tolak dengan pesan; sarankan Lunas/Belum Bayar.
  - **A3 — Transaksi total Rp 0 dengan DP:** tolak.
  - **A4 — 404/500:** pesan + modal tetap terbuka.
- **Postcondition:** Status pembayaran dan piutang di dashboard ikut berubah pada refresh/sinkron berikutnya.

#### UC-P05 — Hapus Transaksi (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Membatalkan transaksi yang salah input dan mengembalikan stok.
- **Precondition:** Login owner; transaksi ada.
- **Main Flow:**
  1. Pemilik menekan **Hapus** pada detail/daftar → modal konfirmasi menyebut kode transaksi, total, dan konsekuensi "stok dikembalikan".
  2. Fokus default pada **Batal** (aksi aman).
  3. Pemilik mengonfirmasi → tombol nonaktif & berlabel "Menghapus...".
  4. Sistem mengembalikan stok tiap item lalu menghapus transaksi + item secara atomik.
  5. Sistem menampilkan toast sukses, menutup modal, dan menyinkronkan POS, produk, dan inventory.
- **Alternative/Error Flow:**
  - **A1 — Batal/Escape:** modal tertutup tanpa perubahan.
  - **A2 — 403 (bukan owner):** aksi tidak tampil di UI; API menolak.
  - **A3 — 404:** "Transaksi sudah tidak ada"; daftar di-refresh.
  - **A4 — 500:** pesan + tombol coba lagi; modal tetap terbuka.
- **Postcondition:** Transaksi hilang dari seluruh daftar; stok produk kembali; laporan dashboard menyesuaikan.

#### UC-P06 — Cetak Struk
- **Aktor:** Pemilik, Kasir.
- **Goal:** Memberikan bukti transaksi kepada pelanggan.
- **Precondition:** Transaksi tersimpan (baru atau dari riwayat).
- **Main Flow:**
  1. Pengguna menekan **Cetak Struk** (banner sukses atau modal detail).
  2. Sistem menampilkan pratinjau struk: identitas toko, kode, tanggal, item, total, dibayar, sisa.
  3. Pengguna menekan **Cetak** → browser print dialog; atau **Tutup** untuk kembali.
- **Alternative/Error Flow:**
  - **A1 — Popup/print diblokir browser:** petunjuk mengizinkan popup/print; alternatif **Unduh** bila tersedia.
- **Postcondition:** Struk tercetak/terunduh; data tidak berubah; pengguna kembali ke daftar/detail.

**Error Lintas UC Modul P** (berlaku untuk UC-P01–P06; teks pesan memakai template §7.5):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| Sesi berakhir saat checkout | 401 `UNAUTHORIZED` | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect `/login`; keranjang dipertahankan di memori sesi |
| Kasir mencoba hapus transaksi | 403 `FORBIDDEN` | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Notice + tombol "Kembali ke POS"; tombol Hapus tidak dirender |
| Transaksi sudah dihapus pengguna lain | 404 `NOT_FOUND` | "Data yang Anda buka sudah tidak tersedia (mungkin telah dihapus). Daftar akan dimuat ulang." | Toast + refresh daftar otomatis |
| Gangguan server saat simpan/ubah/hapus | 500 `INTERNAL_ERROR` | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | Toast error + tombol aktif kembali; form/keranjang dipertahankan |
| Backend mati / offline | Tidak ada respons | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | ErrorState + **Coba Lagi**; katalog dimuat ulang otomatis saat pulih |
| Simpan melewati 20 detik | Timeout Axios | "Permintaan melebihi batas waktu. Silakan coba lagi." | Toast + tombol aktif kembali; cek dulu apakah transaksi sudah tersimpan sebelum mencoba ulang |
| Duplikasi kode transaksi (kolisi) | 409 `CONFLICT` | "Kode transaksi sudah terdaftar. Coba simpan kembali (kode baru dibuat otomatis)." | Sistem membuat kode baru; pengguna cukup menekan Simpan sekali lagi |

---



---

### Modul E — Pengeluaran & OCR Nota

#### UC-E01 — Scan Nota OCR
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mengekstrak toko, tanggal, item, qty, dan harga dari foto nota belanja.
- **Precondition:** Login; foto nota (JPG/PNG/WEBP ≤ 5 MB); layanan AI diakses backend.
- **Main Flow:**
  1. Pengguna membuka **OCR Nota Belanja**; sistem menampilkan status layanan AI.
  2. Pengguna memilih sumber: **Ambil Foto** (kamera belakang di ponsel), **Unggah Berkas**, atau **Nota Contoh**; area unggah mencantumkan format (JPG/PNG/WEBP) dan batas 5 MB sebelum berkas dipilih.
  3. Sistem menampilkan loading ("Memproses OCR...") dan status pra-pemrosesan.
  4. Backend meneruskan gambar ke FastAPI (LLM vision → Tesseract → draf lokal).
  5. Sistem mengisi form: toko, tanggal, kategori, daftar item, total; baris dengan confidence < 75% ditandai kuning "Perlu Verifikasi".
  6. Sistem menampilkan toast sesuai hasil (keyakinan tinggi / perlu verifikasi / draf fallback).
- **Alternative/Error Flow:**
  - **A1 — Format/ukuran tidak valid (400):** pesan "Gunakan JPG, PNG, atau WEBP maksimal 5 MB"; unggah ulang.
  - **A2 — AI timeout/nonaktif:** draf fallback terstruktur + alasan + saran "lengkapi angka atau pakai Input Manual"; pengguna tetap dapat melanjutkan.
  - **A3 — Tidak ada file dipilih:** pesan "Pilih foto nota terlebih dahulu".
  - **A4 — Gagal memuat nota contoh:** toast "Gagal memuat gambar contoh"; sarankan unggah manual.
- **Postcondition:** Form terisi draf (belum tersimpan); `ocr_log_id` siap dikaitkan saat penyimpanan.

#### UC-E02 — Verifikasi & Simpan Pengeluaran dari OCR
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mengoreksi hasil OCR lalu menyimpan pengeluaran, memperbarui stok bahan, dan menghitung WMA.
- **Precondition:** UC-E01 selesai (form terisi); atau langsung input manual (UC-E03).
- **Main Flow:**
  1. Sistem menampilkan panel verifikasi dengan progres "**3 dari 5 baris perlu diperiksa**"; setiap baris kuning memiliki checkbox **Sudah diperiksa** yang aktif setelah nilai baris diubah/dikonfirmasi *(label `[PERLU KONFIRMASI]`: progres ini menjadi syarat aktifnya tombol Simpan)*.
  2. Pengguna mengoreksi baris bertanda "Perlu Verifikasi" (nama, qty, satuan, harga) hingga semua checkbox tercentang; validasi berjalan saat `blur` per field.
  3. Pengguna memilih kategori pengeluaran (baku/kustom) dan mengisi nama toko (autofokus ke kolom toko bila masih kosong).
  4. Pengguna menekan **Simpan** (nonaktif bila masih ada baris belum diperiksa, dengan tooltip "Selesaikan verifikasi 2 baris lagi") → tombol berubah "Menyimpan & Hitung WMA...".
  4. Sistem memvalidasi toko/item/qty/total; jika ada baris low-confidence, status awal = `perlu_verifikasi` (menunggu Approve Pemilik); jika seluruh baris terkonfirmasi = `terverifikasi`.
  5. Sistem menyimpan expense, mengaitkan `ocr_log_id` + koreksi, mencocokkan/mendaftarkan bahan, memperbarui stok + WMA, dan menyinkronkan snapshot resep.
  6. Sistem menampilkan ringkasan sukses (bahan baru/WMA baru) dan memunculkan entri di atas riwayat.
- **Alternative/Error Flow:**
  - **A1 — Toko kosong < 2 karakter:** validasi inline "Lengkapi Nama Toko/Pemasok".
  - **A2 — Item tanpa nama/qty ≤ 0:** validasi inline per baris.
  - **A3 — Total Rp 0:** wajib centang izin simpan Rp 0; tanpa itu diblokir.
  - **A4 — Kategori kustom < 2 karakter:** tolak dengan pesan.
  - **A5 — Batal pengisian:** tombol **Batal** mengosongkan form; draf tidak tersimpan.
  - **A6 — 409/500:** pesan; **draf OCR + seluruh koreksi tetap terisi** (tidak di-reset), tombol kembali aktif; bila halaman tertutup tak sengaja, muncul konfirmasi unsaved-changes (UX-9).
- **Postcondition:** Pengeluaran tersimpan (status sesuai verifikasi), stok & WMA bahan mutakhir, entri tampil di riwayat, badge "Perlu Verifikasi" bila perlu Approve.
- **UX Notes:** progres verifikasi "x/y baris" + checkbox per baris (UX-1, UX-5); simpul simpan terkunci sampai verifikasi selesai agar tidak ada penyimpanan setengah diperiksa; draf tidak hilang saat error (UX-2/UX-9); autofokus ke kolom wajib berikutnya.

#### UC-E03 — Input Pengeluaran Manual
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mencatat belanja tanpa OCR (AI offline atau nota tidak terbaca).
- **Precondition:** Login; master bahan tersedia (opsional untuk pencocokan).
- **Main Flow:**
  1. Pengguna menekan **Input Pengeluaran Manual**.
  2. Sistem menampilkan form kosong (toko, tanggal, kategori, daftar item).
  3. Pengguna menambah item (nama, qty, satuan, harga) → total terhitung otomatis.
  4. Pengguna menyimpan → alur lanjut sama dengan UC-E02 langkah 4–6.
- **Alternative/Error Flow:** identik dengan UC-E02 A1–A6; ditambah **A0 — berpindah mode saat form terisi:** konfirmasi "Buang draf OCR saat ini?" (ya → kosongkan; tidak → tetap).
- **Postcondition:** Pengeluaran tersimpan dengan `sumber = manual`; stok & WMA diperbarui.

#### UC-E04 — Edit/Koreksi Pengeluaran
- **Aktor:** Pemilik, Kasir.
- **Goal:** Mengoreksi data pengeluaran tersimpan dan menyesuaikan ulang stok/WMA.
- **Precondition:** Pengeluaran ada; login.
- **Main Flow:**
  1. Pengguna membuka Detail pengeluaran → **Edit**.
  2. Sistem memuat form (toko, tanggal, kategori, item).
  3. Pengguna mengubah data → total dihitung ulang dari item.
  4. Pengguna menyimpan → sistem mengembalikan qty lama, menghapus harga lama, menerapkan item baru, dan menghitung ulang WMA bahan terdampak dalam satu transaksi atomik.
  5. Sistem menampilkan toast + daftar bahan/WMA yang berubah.
- **Alternative/Error Flow:**
  - **A1 — Validasi item tidak lengkap:** inline error.
  - **A2 — 404:** "Pengeluaran telah berubah"; refresh riwayat.
  - **A3 — 500:** form dipertahankan; coba lagi.
- **Postcondition:** Pengeluaran, harga bahan, stok, WMA, dan snapshot resep konsisten.

#### UC-E05 — Approve Verifikasi Pengeluaran (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Menandai pengeluaran `perlu_verifikasi` sebagai `terverifikasi` setelah memeriksa bukti/angka.
- **Precondition:** Ada pengeluaran berstatus `perlu_verifikasi`.
- **Main Flow:**
  1. Pemilik membuka riwayat (filter **Perlu Verifikasi**) atau detail pengeluaran.
  2. Pemilik meninjau item, total, dan bukti (UC-E08 bila tersedia).
  3. Pemilik menekan **Tandai Terverifikasi** → konfirmasi singkat.
  4. Sistem memperbarui `status_verifikasi` + flag di `ocr_logs`, lalu toast sukses.
- **Alternative/Error Flow:**
  - **A1 — Pemilik menemukan kesalahan:** pilih **Edit** (UC-E04) terlebih dahulu; Approve dibatalkan.
  - **A2 — 403 (kasir):** tombol tidak tampil; API menolak.
  - **A3 — 404/500:** pesan; status tidak berubah.
- **Postcondition:** Pengeluaran `terverifikasi`; filter "Perlu Verifikasi" tidak lagi menampilkannya; angka pengeluaran dashboard final.

#### UC-E06 — Hapus Pengeluaran (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Menghapus pengeluaran salah dan mengembalikan stok/WMA bahan.
- **Precondition:** Login owner; pengeluaran ada.
- **Main Flow:**
  1. Pemilik menekan **Hapus** → modal konfirmasi menyebut kode pengeluaran, toko, dan konsekuensi "stok & WMA disesuaikan".
  2. Konfirmasi → tombol nonaktif.
  3. Sistem menghapus entri harga terkait, mengembalikan stok, menghitung ulang WMA, lalu menghapus expense + log terkait secara atomik.
  4. Toast sukses + sinkron ke Master/Kamus/Dashboard.
- **Alternative/Error Flow:**
  - **A1 — Batal:** tanpa perubahan.
  - **A2 — 403:** API menolak (kasir).
  - **A3 — 404/500:** pesan; daftar di-refresh bila 404.
- **Postcondition:** Pengeluaran hilang; stok bahan dikembalikan; WMA final sesuai riwayat sisa; dashboard menyesuaikan.

#### UC-E07 — Cari/Filter Riwayat Pengeluaran
- **Aktor:** Pemilik, Kasir.
- **Goal:** Menemukan pengeluaran berdasarkan teks, sumber, status, kategori, dan rentang tanggal.
- **Precondition:** Login; halaman OCR terbuka.
- **Main Flow:**
  1. Pengguna mengisi kata kunci dan/atau memilih filter sumber/status/kategori/tanggal.
  2. Sistem memfilter daftar + ringkasan (jumlah, nominal, perlu verifikasi) seketika.
  3. Pengguna menekan **Reset Filter** untuk kembali ke daftar terbaru.
- **Alternative/Error Flow:**
  - **A1 — Tanggal mulai > akhir:** sistem menukar otomatis.
  - **A2 — Tidak ada hasil:** EmptyState + **Reset Filter**.
  - **A3 — Data melebihi jendela yang dimuat:** keterangan "menampilkan N terbaru" + saran mempersempit rentang tanggal.
- **Postcondition:** Tidak ada perubahan data; pengguna dapat membuka Detail dari hasil.

#### UC-E08 — Unggah Bukti Nota (Extend)
- **Aktor:** Pemilik, Kasir.
- **Goal:** Menyimpan foto nota asli sebagai bukti audit pengeluaran.
- **Precondition:** Form pengeluaran (E02/E03) terisi atau pengeluaran sudah tersimpan.
- **Main Flow:**
  1. Pengguna menempelkan/mengunggah foto pada form atau detail.
  2. Sistem memvalidasi (magic bytes, JPG/PNG/WEBP ≤ 5 MB), men-strip EXIF, mengunggah ke **bucket privat** bukti nota, dan menampilkan pratinjau; akses gambar memakai presigned URL ≤ 5 menit setelah cek kepemilikan.
  3. Saat pengeluaran disimpan, `bukti_url` terisi dan dapat dibuka dari Detail.
- **Alternative/Error Flow:**
  - **A1 — Format/ukuran tidak valid:** pesan eksplisit; unggah ulang.
  - **A2 — Gagal unggah (server):** toast error + tombol Coba Lagi; form utama tidak hilang.
  - **A3 — Batal:** hapus pratinjau; `bukti_url` kosong.
- **Postcondition:** Bukti tersimpan dan tertaut; dapat ditinjau kapan pun dari Detail.

**Error Lintas UC Modul E** (berlaku untuk UC-E01–E08; teks pesan memakai template §7.5):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| Foto nota > 5 MB | 413 `FILE_TOO_LARGE` | "Ukuran berkas melebihi batas. Maksimal 5 MB untuk nota. Kompres lalu unggah ulang." | Inline di area unggah; pilih berkas lain |
| Foto bukan JPG/PNG/WEBP | 415 `UNSUPPORTED_MEDIA_TYPE` | "Format berkas tidak didukung. Gunakan JPG, PNG, atau WEBP." | Inline; unggah ulang |
| AI service mati / tidak merespons | Fallback draf lokal `OCR_LOW_CONFIDENCE` | "Layanan AI sedang tidak tersedia. Anda tetap dapat mengisi data secara manual atau memakai draf yang disiapkan." | Banner warning + tombol "Input Manual"; baris ditandai kuning |
| OCR melewati batas waktu total | Timeout → fallback draf | "Permintaan melebihi batas waktu. Draf manual disiapkan agar Anda bisa melanjutkan." | Lanjut verifikasi manual; tidak ada kegagalan diam |
| Sesi berakhir saat simpan | 401 `UNAUTHORIZED` | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect `/login`; data form dipertahankan |
| Kasir mencoba hapus/approve | 403 `FORBIDDEN` | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Notice + tetap di halaman; tombol tidak dirender |
| Pengeluaran sudah dihapus pengguna lain | 404 `NOT_FOUND` | "Data yang Anda buka sudah tidak tersedia (mungkin telah dihapus). Daftar akan dimuat ulang." | Toast + refresh riwayat |
| Gangguan server saat simpan/ubah/hapus | 500 `INTERNAL_ERROR` | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | Toast + tombol aktif; form dan item tetap terisi |
| Backend mati / offline | Tidak ada respons | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | ErrorState + **Coba Lagi** |
| Unggah bukti gagal di server | 500/timeout | "Berkas gagal diunggah. Periksa koneksi Anda lalu coba lagi." | Inline + **Coba Lagi**; form utama tidak hilang |

---



---

### Modul M — Master & Kamus Data

#### UC-M01 — Tambah Bahan Baku (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Mendaftarkan bahan baru dengan satuan, stok minimum, dan WMA awal.
- **Precondition:** Login owner; halaman **Master & Kamus Data** tab Bahan.
- **Main Flow:**
  1. Pemilik mengisi form inline: kode bahan, nama, kategori bahan, satuan, stok saat ini, stok minimum, WMA awal.
  2. Sistem memvalidasi field wajib & angka ≥ 0.
  3. Pemilik menyimpan → sistem memastikan kode unik lalu menyimpan.
  4. Daftar ter-refresh dengan baris baru di posisi semestinya.
- **Alternative/Error Flow:**
  - **A1 — Kode duplikat:** pesan "Kode bahan sudah terdaftar"; form dipertahankan.
  - **A2 — Field kosong/angka negatif:** validasi inline.
  - **A3 — 500:** pesan; data form dipertahankan.
- **Postcondition:** Bahan tersedia untuk resep HPP, OCR matching, dan pencatatan harga.

#### UC-M02 — Ubah Bahan Baku (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Memperbarui identitas, kategori, satuan, stok, atau batas minimum bahan.
- **Precondition:** Bahan ada; login owner.
- **Main Flow:**
  1. Pemilik membuka Edit dari baris/detail bahan → form terisi.
  2. Pemilik mengubah field → simpan.
  3. Sistem memvalidasi (termasuk keunikan kode bila diubah) lalu memperbarui.
  4. Toast sukses + daftar & tampilan terkait ikut sinkron.
- **Alternative/Error Flow:**
  - **A1 — Kode duplikat:** tolak dengan pesan.
  - **A2 — 404:** data sudah berubah; daftar di-refresh.
  - **A3 — 403/500:** pesan standar.
- **Postcondition:** Perubahan berlaku di seluruh modul (HPP, OCR, riwayat harga).

#### UC-M03 — Hapus Bahan Baku (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Menghapus bahan yang tidak dipakai tanpa merusak integritas resep/riwayat.
- **Precondition:** Login owner; bahan ada.
- **Main Flow:**
  1. Pemilik menekan **Hapus** → modal konfirmasi menyebut nama bahan + peringatan bila dipakai resep.
  2. Konfirmasi → sistem memeriksa keterkaitan FK.
  3. Bila aman: hapus beserta riwayat harga terkait (CASCADE); bila dipakai resep: tolak.
  4. Toast sesuai hasil + daftar ter-refresh.
- **Alternative/Error Flow:**
  - **A1 — Dipakai resep HPP (409 `CONFLICT`):** "Lepaskan dari resep terlebih dahulu".
  - **A2 — 404:** sudah tidak ada.
  - **A3 — Batal:** tanpa perubahan.
- **Postcondition:** Bahan hilang dari master & OCR matching; resep tidak pernah menunjuk bahan yang tak ada.

#### UC-M04 — Tambah Produk (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Mendaftarkan produk katalog dengan harga dan stok awal.
- **Precondition:** Login owner; tab Produk.
- **Main Flow:**
  1. Pemilik mengisi form: kode produk, nama, kategori (Kain Batik Tulis / Seragam Instansi-ASN / Selendang / Tas Etnik), harga katalog, satuan, stok, gambar (opsional).
  2. Sistem memvalidasi field wajib & keunikan kode.
  3. Simpan → produk tampil di katalog POS.
- **Alternative/Error Flow:**
  - **A1 — Kode duplikat:** pesan jelas; simpan diblokir.
  - **A2 — Kategori di luar daftar:** dropdown membatasi; API menolak nilai lain.
  - **A3 — Angka negatif:** validasi inline.
- **Postcondition:** Produk dapat dijual di POS; status "HPP estimasi" aktif sampai resep dibuat.

#### UC-M05 — Ubah Produk (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Memperbarui harga katalog, kategori, stok, atau gambar produk.
- **Precondition:** Produk ada; login owner.
- **Main Flow:**
  1. Pemilik membuka Edit dari baris/detail → form terisi.
  2. Mengubah data → simpan → validasi (kode unik bila diubah).
  3. Toast sukses; katalog POS & dashboard ter-refresh.
- **Alternative/Error Flow:** sama dengan UC-M02 A1–A3.
- **Postcondition:** Produk terupdate; transaksi lama tetap memakai snapshot HPP historis (tidak berubah).

#### UC-M06 — Hapus Produk (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Menghapus produk yang belum pernah dijual.
- **Precondition:** Login owner; produk ada.
- **Main Flow:**
  1. Pemilik menekan **Hapus** → konfirmasi menyebut nama & konsekuensi.
  2. Sistem memeriksa jumlah transaksi terkait.
  3. Bila 0: hapus produk (+ resep terkait); bila > 0: tolak.
  4. Toast + daftar ter-refresh; gambar unggahan dihapus dari disk bila ada.
- **Alternative/Error Flow:**
  - **A1 — Sudah dipakai transaksi (409):** "Tidak dapat dihapus karena tercatat pada N item transaksi".
  - **A2 — 404/500:** pesan standar.
- **Postcondition:** Produk hilang dari katalog tanpa merusak histori penjualan.

#### UC-M07 — Unggah Gambar Produk (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Memberi identitas visual katalog di POS.
- **Precondition:** Form produk tambah/ubah terbuka.
- **Main Flow:**
  1. Pemilik memilih berkas gambar → sistem memvalidasi mime & ukuran.
  2. Sistem mengunggah, mengembalikan URL, dan menampilkan pratinjau.
  3. URL tersimpan saat produk disimpan.
- **Alternative/Error Flow:**
  - **A1 — Format salah:** pesan "Gunakan JPG, PNG, atau WEBP".
  - **A2 — > 3 MB:** pesan "Maksimal 3 MB"; kompres lalu ulangi.
  - **A3 — Gagal unggah:** pratinjau dibatalkan, gunakan prasetel motif alternatif.
- **Postcondition:** `image_url` produk valid; kartu katalog menampilkan gambar baru.

#### UC-M08 — Catat Harga Beli & Hitung WMA (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Mencatat harga beli aktual sehingga WMA bahan mutakhir.
- **Precondition:** Bahan ada; tab Harga aktif.
- **Main Flow:**
  1. Pemilik memilih bahan, mengisi tanggal, qty beli, harga per satuan.
  2. Simpan → sistem menambah riwayat, menambah stok, dan menghitung ulang WMA dari seluruh riwayat.
  3. Toast menampilkan WMA lama → baru; bahan & HPP tersinkron.
- **Alternative/Error Flow:**
  - **A1 — Qty ≤ 0 / harga negatif:** validasi inline.
  - **A2 — Bahan belum dipilih:** validasi.
  - **A3 — 404/500:** pesan; form dipertahankan.
- **Postcondition:** `material_prices` bertambah; `materials.harga_rata_rata_tertimbang` & stok terupdate; snapshot resep terkait disegarkan.

#### UC-M09 — Ubah/Hapus Riwayat Harga (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Mengoreksi entri harga yang salah dan menghitung ulang WMA.
- **Precondition:** Entri riwayat harga ada; login owner.
- **Main Flow:**
  1. Pemilik membuka Edit/Hapus pada baris riwayat harga.
  2. Untuk ubah: sesuaikan bahan/tanggal/harga/qty → simpan.
  3. Untuk hapus: konfirmasi → entri dihapus.
  4. Sistem menghitung ulang WMA bahan terkait dan menyegarkan snapshot resep.
- **Alternative/Error Flow:**
  - **A1 — Data tidak valid:** inline error.
  - **A2 — 404:** entri sudah berubah; daftar di-refresh.
  - **A3 — Riwayat terakhir dihapus:** WMA tetap nilai terakhir yang sah (tidak di-reset ke 0).
- **Postcondition:** Riwayat & WMA konsisten; HPP memakai WMA terbaru.

#### UC-M10 — Lihat Kamus Data
- **Aktor:** Pemilik, Kasir.
- **Goal:** Memahami struktur 18 tabel beserta jumlah baris aktual.
- **Precondition:** Login; tab Kamus Data.
- **Main Flow:**
  1. Pengguna membuka tab Kamus Data.
  2. Sistem menampilkan daftar tabel, deskripsi, provenance, dan jumlah baris.
- **Alternative/Error Flow:**
  - **A1 — Gagal memuat:** ErrorState + **Coba Lagi**.
- **Postcondition:** Tidak ada perubahan data (baca saja).

#### UC-M11 — Kelola Foto Produk (Object Storage) *(v2.4)*
- **Aktor:** Pemilik.
- **Goal:** Mengunggah/mengganti/menghapus foto produk yang tampil di katalog POS, tersimpan di object storage (S3/R2/MinIO) dengan cache Redis.
- **Precondition:** Login owner; form produk tambah/ubah terbuka; berkas JPG/PNG/WEBP ≤ 3 MB.
- **Main Flow:**
  1. Pemilik memilih **Ambil Foto / Unggah Berkas** di form produk; sistem menampilkan batas 3 MB dan format yang diterima sebelum berkas dipilih (UX-1).
  2. Sistem memvalidasi mime + magic bytes + ukuran + dimensi; berkas tidak valid ditolak sebelum diunggah ke storage.
  3. Sistem men-strip EXIF, mengunggah ke object storage dengan key `products/<uuid>.<ext>`, membuat varian thumbnail 400×400 WEBP (hanya thumbnail ini yang publik), lalu menyimpan `image_key` dan `image_url` (CDN) pada produk.
  4. Sistem menyimpan metadata object di Redis (`img:meta:<key>`, TTL 24 jam) dan meng-invalidasi cache daftar produk (`products:list:*`).
  5. Pratinjau foto tampil di form; setelah produk disimpan, kartu katalog POS menampilkan foto (thumbnail via `srcset`, `loading="lazy"`, fallback SVG bila gagal dimuat).
- **Alternative/Error Flow:**
  - **A1 — Format/ukuran tidak valid:** 415/413; pesan "Format berkas tidak didukung. Gunakan JPG, PNG, atau WEBP." / "Ukuran melebihi 3 MB. Kompres lalu unggah ulang."; pratinjau tidak dibuat.
  - **A2 — Object storage tidak tersedia:** 503 `STORAGE_ERROR`; pesan "Penyimpanan foto sedang tidak tersedia. Foto lama tetap dipakai. Silakan coba lagi."; produk tetap bisa disimpan tanpa foto baru; bila `STORAGE_DRIVER=local`, fallback ke disk lokal.
  - **A3 — Ganti foto:** foto baru diunggah dan diverifikasi (HEAD sukses) **sebelum** object lama dihapus, agar tidak ada kondisi tanpa gambar.
  - **A4 — Hapus foto:** konfirmasi "Hapus foto produk? Katalog akan memakai gambar bawaan."; object dihapus setelah sukses; fallback SVG ditampilkan.
  - **A5 — Redis mati:** aplikasi tetap berjalan tanpa cache (cache dilewati); tidak ada pesan error ke pengguna.
  - **A6 — 401/403/404/500:** mengikuti template §7.5 (sesi berakhir, akses ditolak, produk tidak ditemukan, gangguan server).
- **Postcondition:** `image_key` & `image_url` produk tersimpan; katalog POS menampilkan foto terbaru; object lama terhapus; cache daftar produk diperbarui.
- **UX Notes:** validasi sebelum upload (UX-1); pratinjau instan; fallback SVG mencegah gambar rusak; `lazy`/`srcset` menjaga performa POS mobile (UX-5); label tombol "Ganti Foto"/"Hapus Foto" (UX-10).
- **Catatan implementasi:** butuh `backend/src/services/storage.js` (driver `local|s3`), env `S3_*`/`REDIS_URL`, `ioredis` opsional, `sharp` untuk thumbnail. Pilihan penyedia (AWS S3 / Cloudflare R2 / MinIO lokal) → `[PERLU KONFIRMASI]`.

**Error Lintas UC Modul M** (berlaku untuk UC-M01–M10; teks pesan memakai template §7.5):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| Kode produk/bahan duplikat | 400/409 `CONFLICT` | "Kode ini sudah digunakan. Gunakan kode lain." | Inline di field kode + fokus; form dipertahankan |
| Produk masih dipakai transaksi | 409 `CONFLICT` | "Produk tidak dapat dihapus karena masih digunakan pada 7 item transaksi. Lepaskan keterkaitannya terlebih dahulu." | Modal error + tombol Tutup |
| Bahan masih dipakai resep HPP | 409 `CONFLICT` | "Bahan tidak dapat dihapus karena masih dipakai pada resep HPP. Lepaskan dari resep terlebih dahulu." | Modal error + tombol Tutup |
| Gambar produk > 3 MB | 413 `FILE_TOO_LARGE` | "Ukuran berkas melebihi batas. Maksimal 3 MB untuk gambar produk. Kompres lalu unggah ulang." | Inline di area unggah |
| Gambar bukan JPG/PNG/WEBP | 415 `UNSUPPORTED_MEDIA_TYPE` | "Format berkas tidak didukung. Gunakan JPG, PNG, atau WEBP." | Inline; unggah ulang |
| Field wajib kosong / angka negatif | 400 `VALIDATION_ERROR` | "Kolom ini wajib diisi." / "Nilai tidak boleh negatif." | Inline + fokus ke field pertama |
| Sesi berakhir saat simpan | 401 `UNAUTHORIZED` | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect `/login`; form dipertahankan |
| Kasir mencoba tulis/hapus master | 403 `FORBIDDEN` | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Notice; tombol tulis tidak dirender untuk kasir |
| Data sudah diubah/dihapus pengguna lain | 404 `NOT_FOUND` | "Data yang Anda buka sudah tidak tersedia (mungkin telah dihapus). Daftar akan dimuat ulang." | Toast + refresh daftar |
| Gangguan server saat simpan/hapus | 500 `INTERNAL_ERROR` | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | Toast + tombol aktif; form dipertahankan |
| Backend mati / offline | Tidak ada respons | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | ErrorState + **Coba Lagi** |

---



---

### Modul H — Kalkulator HPP

#### UC-H01 — Hitung HPP (Preview)
- **Aktor:** Pemilik.
- **Goal:** Menghitung HPP unit, harga saran, dan rincian biaya tanpa menyimpan.
- **Precondition:** Login owner; master bahan & WMA tersedia.
- **Main Flow:**
  1. Form dikelompokkan dalam 3 bagian yang dapat dilipat: **① Bahan & Produksi** (produk, nama resep, yield, komposisi bahan), **② Biaya Tenaga Kerja & Overhead** (energi, kemasan, biaya lain), **③ Alat & Margin** (nilai perolehan/sisa, umur pakai, alokasi alat, m_target). Bagian yang belum lengkap ditandai titik status (belum/terisi).
  2. Pemilik mengisi parameter; setiap perubahan pada bagian yang lengkap **menghitung ulang otomatis** (tanpa tombol) dan ringkasan HPP/harga saran menempel (*sticky*) di sisi layar agar selalu terlihat.
  3. Sistem menampilkan HPP unit = (BB + TKL + BOP) / yield, harga saran = HPP / (1 − margin), dan rincian tiap komponen; baris bahan yang harganya 0 (WMA kosong) diberi peringatan.
  4. Pemilik dapat membuka/menutup bagian mana pun; fokus tetap pada bagian aktif; tombol **Hitung Ulang Manual** tetap tersedia sebagai cadangan (UX-4, UX-5, UX-7).
- **Alternative/Error Flow:**
  - **A1 — Bahan tidak terhubung master:** validasi "pilih bahan terdaftar" (untuk preview, item manual diizinkan dengan nama bebas).
  - **A2 — Yield ≤ 0 / margin di luar 0–0.95:** validasi inline.
  - **A3 — Nilai sisa > nilai perolehan:** tolak dengan pesan.
  - **A4 — 500:** pesan; form dipertahankan.
- **Postcondition:** Tidak ada perubahan data; hasil preview siap disimpan sebagai resep.

#### UC-H02 — Simpan Resep HPP (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Menyimpan resep HPP dan memutakhirkan snapshot produk.
- **Precondition:** UC-H01 diisi lengkap; produk tujuan ada.
- **Main Flow:**
  1. Pemilik menekan **Simpan Resep**.
  2. Sistem memvalidasi seluruh item terhubung master bahan, lalu menghitung final.
  3. Sistem menyimpan `hpp_recipes` + `hpp_recipe_items` dan memperbarui `hpp_unit_snapshot` + `harga_saran_snapshot` produk.
  4. Toast sukses + broadcast sinkron ke POS & Master; resep tampil di daftar.
- **Alternative/Error Flow:**
  - **A1 — Produk sudah punya resep (409 `CONFLICT`):** "Pilih produk lain atau perbarui resep existing" (arahkan UC-H03).
  - **A2 — Ada item tanpa master bahan (400):** validasi.
  - **A3 — Validasi alat gagal (NS > NP):** pesan spesifik.
  - **A4 — 500:** pesan; form dipertahankan.
- **Postcondition:** Resep tersimpan; harga saran produk di POS/dashboard memakai HPP riil (badge estimasi hilang).

#### UC-H03 — Ubah Resep HPP (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Memperbarui resep saat harga bahan/proses berubah.
- **Precondition:** Resep ada; login owner.
- **Main Flow:**
  1. Pemilik memilih resep dari daftar → form terisi.
  2. Mengubah parameter/komposisi → **Hitung** → **Simpan Perubahan**; bila pengguna memilih resep lain atau menutup halaman saat ada perubahan belum disimpan, muncul konfirmasi "Ada perubahan yang belum disimpan. Tinggalkan?" (UX-9).
  3. Sistem mengganti item resep & menghitung ulang snapshot produk.
  4. Toast + sinkron ke seluruh modul.
- **Alternative/Error Flow:**
  - **A1 — Validasi sama dengan UC-H02.**
  - **A2 — 404:** resep sudah dihapus; daftar di-refresh.
  - **A3 — 409:** produk tujuan sudah diambil resep lain.
- **Postcondition:** Resep & snapshot terbaru; transaksi berikutnya memakai HPP baru.

#### UC-H04 — Hapus Resep HPP (Pemilik)
- **Aktor:** Pemilik.
- **Goal:** Menghapus resep yang salah/tidak dipakai.
- **Precondition:** Resep ada; login owner.
- **Main Flow:**
  1. Pemilik menekan **Hapus** → konfirmasi menyebut nama resep & produk.
  2. Konfirmasi → sistem menghapus resep + item (snapshot produk terakhir tetap sebagai nilai historis).
  3. Toast + daftar resep ter-refresh.
- **Alternative/Error Flow:**
  - **A1 — Batal:** tanpa perubahan.
  - **A2 — 404/500:** pesan; daftar refresh bila 404.
- **Postcondition:** Resep hilang; produk tanpa resep kembali berstatus "HPP estimasi" pada penjualan berikutnya.

**Error Lintas UC Modul H** (berlaku untuk UC-H01–H04; teks pesan memakai template §7.5):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| Bahan resep tidak terhubung master | 400 `VALIDATION_ERROR` | "Setiap bahan pada resep harus memilih bahan baku terdaftar." | Inline pada baris bahan terkait |
| Yield ≤ 0 / margin di luar 0–0,95 | 400 `VALIDATION_ERROR` | "Yield harus lebih besar dari 0." / "Margin target harus di antara 0 dan 0,95." | Inline di field terkait |
| Nilai sisa > nilai perolehan | 400 `VALIDATION_ERROR` | "Nilai sisa tidak boleh melebihi nilai perolehan alat." | Inline |
| Produk sudah punya resep lain | 409 `CONFLICT` | "Produk ini sudah terhubung ke resep lain. Pilih produk lain atau perbarui resep yang ada." | Inline + arahkan ke daftar resep |
| Sesi berakhir saat simpan | 401 `UNAUTHORIZED` | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect `/login`; form dipertahankan |
| Kasir mencoba akses HPP | 403 `FORBIDDEN` | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Notice + tombol kembali ke POS |
| Resep sudah dihapus pengguna lain | 404 `NOT_FOUND` | "Resep yang Anda buka sudah tidak tersedia. Daftar akan dimuat ulang." | Toast + refresh daftar |
| Gangguan server saat hitung/simpan | 500 `INTERNAL_ERROR` | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | Toast + tombol aktif; form dipertahankan |
| Backend mati / offline | Tidak ada respons | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | ErrorState + **Coba Lagi** |

---



---

### Modul D — Dashboard & AI

#### UC-D01 — Dashboard Finansial & KPI
- **Aktor:** Pemilik.
- **Goal:** Melihat laba/rugi, kas, piutang, stok, dan rekomendasi dengan filter.
- **Precondition:** Login owner; ada data transaksi/pengeluaran.
- **Main Flow:**
  1. Sistem memuat KPI (omzet, HPP, laba kotor/bersih, kas masuk, piutang), tren, segmen, stok, dan rekomendasi; timestamp "terakhir disinkronkan" ditampilkan.
  2. Pemilik mengubah filter (asal data, periode/kalender, kategori, segmen); filter aktif tampil sebagai **chip** yang bisa dihapus satu per satu.
  3. Tombol **Reset Filter** mengembalikan tampilan ke default (ASLI + semua periode).
  4. Pilihan filter terakhir diingat untuk kunjungan berikutnya (UX-4, UX-6).
  5. Sistem memuat ulang ringkasan sesuai filter dengan indikator sinkron (skeleton hanya pada area yang berubah).
- **Alternative/Error Flow:**
  - **A1 — Data kosong:** EmptyState per panel + arahan "unggah data (D02) atau catat transaksi (P01)".
  - **A2 — Rentang tanggal tidak valid:** dikoreksi otomatis (start ≤ end).
  - **A3 — 500/timeout:** ErrorState + **Coba Lagi**; panel tetap menampilkan data terakhir bila ada.
- **Postcondition:** Tidak ada perubahan data; tampilan sesuai filter aktif.

#### UC-D02 — Impor Data XLSX/CSV
- **Aktor:** Pemilik.
- **Goal:** Mengimpor histori transaksi massal dengan label provenance.
- **Precondition:** Login owner; file ≤ 5 MB, hanya **1 sheet**, ≤ **10.000 baris**, ≤ **30 kolom**, ukuran dekompresi ≤ **50 MB**, kolom minimal `tanggal`, `total`; parsing berbatas 30 detik/memori.
- **Main Flow:**
  1. Pemilik menekan **Unggah Data** → modal menampilkan tautan **Unduh Template** *(label `[PERLU KONFIRMASI]`: perlu aset template resmi)*, area unggah (≤ 5 MB, .xlsx/.xls/.csv), dan pilihan asal data (ASLI/SINTETIS).
  2. Setelah berkas dipilih, sistem menampilkan **pratinjau** 3 baris pertama + jumlah baris terbaca + peringatan kolom wajib (`tanggal`, `total`) sebelum pengguna menekan **Impor** (UX-1).
  3. Sistem memvalidasi file, membersihkan kolom sensitif (NIK/no HP/rekening), dan menormalisasi angka & tanggal.
  4. Sistem menyimpan baris valid dalam satu transaksi dan menampilkan ringkasan hasil (berhasil / dilewati beserta alasannya).
  5. Toast "Berhasil mengimpor N baris" + jumlah kolom sensitif yang dibuang; KPI ter-refresh; modal menutup otomatis setelah sukses.
- **Alternative/Error Flow:**
  - **A1 — File bukan XLSX/CSV (400 `VALIDATION_ERROR`):** pesan jelas + panduan format; tanpa 500.
  - **A2 — File/sheet kosong (400):** "Tambahkan minimal 1 baris data transaksi".
  - **A3 — Tidak ada baris valid (400):** panduan kolom tanggal & total > 0.
  - **A4 — Sebagian baris tak valid:** baris valid diimpor; jumlah baris dibuang dilaporkan.
  - **A5 — 500:** pesan; modal tetap terbuka untuk coba lagi.
- **Postcondition:** Transaksi terimpor tersimpan (kode `IMP-...`), KPI & tren memasukkannya.

#### UC-D03 — Jalankan Forecast Stok
- **Aktor:** Pemilik.
- **Goal:** Mendapat prediksi kebutuhan Kain Mori/Malam + safety stock & rekomendasi order.
- **Precondition:** Login owner; data historis memadai.
- **Main Flow:**
  1. Pemilik menekan **Jalankan Forecast** → loading ("menghitung model...").
  2. Sistem memanggil model Ridge (kronologis 75/25) vs baseline MA.
  3. Sistem menampilkan prediksi per target, MAE/RMSE, safety stock, rekomendasi order, dan stok live.
  4. Hasil tersimpan dan tampil di daftar forecast.
- **Alternative/Error Flow:**
  - **A1 — Timeout AI (AI_TIMEOUT):** pesan + **Coba Lagi**; data lama tetap tampil.
  - **A2 — Kuota/layanan nonaktif:** fallback baseline; badge "non-AI".
  - **A3 — Data terlalu sedikit:** pesan "data historis belum memadai" + saran impor.
- **Postcondition:** `forecasts` terisi; panel rekomendasi stok memakai hasil terbaru.

#### UC-D04 — AI Business Advisor Mingguan
- **Aktor:** Pemilik.
- **Goal:** Mendapat ringkasan bisnis mingguan (AI atau fallback deterministik).
- **Precondition:** Login owner.
- **Main Flow:**
  1. Pemilik menekan **Buat Ringkasan** → loading.
  2. Backend mengagregasi metrik live → FastAPI → LLM (bila kuota ada).
  3. Insight tersimpan (`ai_insights`) dan tampil di panel + riwayat.
  4. Bila fallback: badge "Ringkasan otomatis tanpa AI" + alasan.
- **Alternative/Error Flow:**
  - **A1 — Kuota habis/timeout:** fallback otomatis; tidak ada error mengganggu.
  - **A2 — Data periode kosong:** insight menyatakan "belum ada data pada periode ini" + saran filter/impor.
  - **A3 — 500:** toast + tombol coba lagi.
- **Postcondition:** Insight tersimpan dan dapat dibuka kembali dari riwayat AI.

#### UC-D05 — Asisten Keuangan RAG (Chat)
- **Aktor:** Pemilik.
- **Goal:** Menjawab pertanyaan bisnis berbasis basis pengetahuan + metrik live.
- **Precondition:** Login owner.
- **Main Flow:**
  1. Pemilik mengetik pertanyaan (≤ 1000 karakter) atau memilih prompt cepat.
  2. Sistem menampilkan loading lalu jawaban + sumber RAG + intent.
  3. Percakapan tersimpan (`chat_logs`) dan masuk riwayat.
- **Alternative/Error Flow:**
  - **A1 — Pertanyaan luar konteks:** jawaban sopan "di luar cakupan" + tawaran topik (ditandai `ditolak_luar_konteks`).
  - **A2 — Pertanyaan kosong/terlalu pendek:** validasi inline.
  - **A3 — 500/timeout:** toast + input dipertahankan untuk dikirim ulang.
- **Postcondition:** Riwayat chat bertambah; tidak ada perubahan data bisnis.

#### UC-D06 — Riwayat AI (Insight/Chat/OCR)
- **Aktor:** Pemilik.
- **Goal:** Meninjau ulang hasil AI sebelumnya.
- **Precondition:** Login owner; ada riwayat.
- **Main Flow:**
  1. Pemilik membuka modal Riwayat AI.
  2. Sistem menampilkan daftar insight/chat terbaru dengan status (AI/fallback).
  3. Pemilik dapat memuat ulang atau menutup.
- **Alternative/Error Flow:**
  - **A1 — Riwayat kosong:** EmptyState + tombol **Buat Ringkasan** (ke D04).
- **Postcondition:** Tidak ada perubahan data.

#### UC-D07 — Analitik Streamlit
- **Aktor:** Pemilik.
- **Goal:** Analitik lanjutan (opsional) tanpa mengalami error koneksi.
- **Precondition:** Login owner.
- **Main Flow:**
  1. Pemilik menekan **Buka Analitik Lanjutan**.
  2. Sistem mengecek kesehatan Streamlit (≤ 1,5 detik).
  3. Bila aktif: buka tab baru. Bila tidak: modal **Analitik In-App** + pesan status.
- **Alternative/Error Flow:**
  - **A1 — Streamlit mati:** modal in-app; tidak ada `ERR_CONNECTION_REFUSED`.
  - **A2 — Popup diblokir:** toast petunjuk mengizinkan popup.
- **Postcondition:** Tidak ada perubahan data; pengguna kembali ke dashboard.

**Error Lintas UC Modul D** (berlaku untuk UC-D01–D07; teks pesan memakai template §7.5):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| Sesi berakhir saat memakai dashboard | 401 `UNAUTHORIZED` | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect `/login` + banner |
| Kasir membuka Dashboard via URL | 403 / route guard | "Akun Anda tidak memiliki izin untuk mengakses halaman ini." | Redirect ke `/pos` otomatis |
| Impor file > 5 MB | 413 `FILE_TOO_LARGE` | "Ukuran berkas melebihi batas. Maksimal 5 MB untuk impor. Kompres lalu unggah ulang." | Inline di modal unggah |
| Impor file bukan XLSX/CSV | 415/400 `VALIDATION_ERROR` | "Format berkas tidak didukung. Gunakan .xlsx, .xls, atau .csv." | Inline + panduan kolom |
| File kosong / tidak ada baris valid | 400 `VALIDATION_ERROR` | "Tidak ada baris valid. Pastikan kolom tanggal dan total (> 0) terisi." | Inline + panduan |
| Forecast/Advisor melewati batas waktu | Timeout `AI_TIMEOUT` | "Permintaan melebihi batas waktu. Silakan coba lagi." | Tombol **Coba Lagi**; data lama tetap tampil |
| Kuota layanan AI habis | `AI_QUOTA_EXCEEDED` → fallback | "Kuota layanan AI habis. Sistem menampilkan ringkasan otomatis tanpa AI." | Banner info + badge "Tanpa AI"; tidak ada error mengganggu |
| Pertanyaan chat di luar konteks | 201 `ditolak_luar_konteks` | "Maaf, pertanyaan ini di luar cakupan saya. Coba tanya seputar HPP, margin, laporan keuangan, stok, atau panduan aplikasi." | Bubble jawaban + chip topik cepat |
| Gangguan server saat memuat/menyimpan | 500 `INTERNAL_ERROR` | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | ErrorState + **Coba Lagi** (GET) / toast (aksi) |
| Backend mati / offline | Tidak ada respons | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | ErrorState + **Coba Lagi** |
| Riwayat AI kosong | 200 tanpa data | — | EmptyState + tombol "Buat Ringkasan" |

---



---

### Modul S — Sistem

#### UC-S01 — Health Check Layanan
- **Aktor:** Anonim, Pemilik, Kasir (indikator pasif di UI).
- **Goal:** Memastikan backend, database, layanan AI, dan Streamlit dapat dijangkau.
- **Precondition:** Tidak ada.
- **Main Flow:**
  1. Frontend memanggil status DB (sidebar) dan status AI/Streamlit pada halaman terkait.
  2. Sistem menampilkan label: "PostgreSQL | Tersinkron", status AI (aktif/nonaktif), status Streamlit.
  3. Bila layanan mati, UI menampilkan pesan degradasi + alternatif (Input Manual, Analitik In-App).
- **Alternative/Error Flow:**
  - **A1 — Backend mati:** label "Koneksi DB terputus"; halaman data menampilkan ErrorState + Coba Lagi.
  - **A2 — AI mati:** fitur OCR beralih ke draf fallback + saran manual.
- **Postcondition:** Tidak ada perubahan data; pengguna mengetahui status layanan.

---

### Modul F — Fitur Lanjutan (F01–F06, sudah diimplementasikan v3.0)

> Seluruh UC berikut **sudah ada di codebase** (endpoint, service/repository, UI, dan test). Detail kontrak: `API_CONTRACT_CLEAN_CODE.md` §3; skema tabel: `DATABASE.md` §4.14–4.16.

#### UC-F01 — Kelola Pengguna (Pemilik)
- **Aktor:** Pemilik. **Goal:** Menambah, mengubah, mengaktifkan/menonaktifkan, mereset sandi, dan menghapus akun.
- **Precondition:** Login owner.
- **Main Flow:** `GET /users` (cari + filter peran/status) → `POST /users` (nama, email, peran, sandi awal ≥ 10 karakter) → `PATCH /users/:id/status` untuk aktif/nonaktif → `POST /users/:id/reset-password` → `DELETE /users/:id` dengan konfirmasi ketik ulang email.
- **Alternative/Error Flow:** Email duplikat (400/409); menonaktifkan atau menghapus akun sendiri (400 `VALIDATION_ERROR`); 403 untuk kasir; sandi lemah (400 field-level).
- **Postcondition:** `token_version` naik pada reset/nonaktif sehingga sesi lama ditolak 401; audit `user.create/update/status/reset_password/delete` tercatat.

#### UC-F02 — Ganti Kata Sandi
- **Aktor:** Pemilik, Kasir. **Goal:** Mengganti sandi sendiri (dan reset oleh Pemilik untuk kasir).
- **Main Flow:** `POST /auth/password` dengan sandi lama + sandi baru (min 10 karakter, indikator kekuatan) → verifikasi bcrypt lama → simpan hash baru + `token_version` naik → semua sesi lama keluar (relogin).
- **Alternative/Error Flow:** Sandi lama salah (401 `UNAUTHORIZED`, `current_password_invalid`); sandi baru lemah/konfirmasi tidak cocok (400 inline); lebih dari 5 percobaan per 15 menit (429).
- **Postcondition:** Sandi baru aktif; sesi lama tidak valid; `must_change_password` menjadi `false`.

#### UC-F03 — Retur Penjualan Parsial (Pemilik)
- **Aktor:** Pemilik. **Goal:** Mengembalikan sebagian item dengan jejak audit tanpa menghapus transaksi asli.
- **Main Flow:** Detail transaksi → **Retur Parsial** → isi **Qty retur** (≤ qty terjual − retur sebelumnya) + **Alasan retur** → `POST /transactions/:id/returns` → stok kembali, dokumen `sales_returns`/`sales_return_items` (snapshot harga & HPP) dibuat, transaksi ditandai **Ada Retur**.
- **Alternative/Error Flow:** Qty melebihi sisa (400 `VALIDATION_ERROR`); semua item sudah diretur (409 `CONFLICT`); 403 untuk kasir; transaksi dengan retur tidak bisa dihapus (409).
- **Postcondition:** Stok kembali; omzet/laba laporan dikurangi nilai retur; histori penjualan tetap utuh; audit `transaction.return` tercatat.

#### UC-F04 — Catat Pelunasan Cicilan Piutang
- **Aktor:** Pemilik, Kasir. **Goal:** Mencatat pembayaran bertahap atas transaksi DP/belum bayar.
- **Main Flow:** Riwayat Transaksi → **Status** (atau Detail → **Tambah Pembayaran**) → isi **Nominal bayar** (≤ sisa tagihan), **Metode bayar**, **Tanggal bayar**, catatan opsional → `POST /transactions/:id/payments` (idempoten) → `nominal_dibayar` bertambah, `sisa_tagihan` berkurang, riwayat pembayaran tampil di detail.
- **Alternative/Error Flow:** Nominal > sisa atau ≤ 0 (400); transaksi sudah lunas (409 `CONFLICT`); request ganda dengan `Idempotency-Key` sama mengembalikan respons pertama.
- **Postcondition:** Status otomatis `lunas` saat sisa 0; piutang dashboard akurat; setiap pembayaran diaudit (`transaction.payment`).

#### UC-F05 — Notifikasi Stok Menipis
- **Aktor:** Pemilik. **Goal:** Mendapat pengingat otomatis saat stok ≤ minimum.
- **Main Flow:** `GET /materials/alerts` (view `v_material_stock_alerts`) → kartu **Notifikasi Stok Menipis** menampilkan badge **Habis**/**Stok Menipis**/**Aman** + tombol **Catat Pembelian** yang membuka form manual **Nota Belanja** dengan bahan terpilih (`?mode=manual&material_id=...`).
- **Alternative/Error Flow:** Tidak ada bahan menipis → panel "Semua stok aman"; layanan gagal → tombol **Muat Ulang**.
- **Postcondition:** Tidak ada perubahan data otomatis; pengguna mendapat jalan langsung ke pencatatan pembelian (WMA + stok diperbarui saat nota disimpan).

#### UC-F06 — Audit Trail Data Operasional
- **Aktor:** Pemilik. **Goal:** Mengetahui siapa membuat/mengubah/menghapus data.
- **Main Flow:** Tab **Audit Trail** di menu **Laporan** → `GET /audit-logs` dengan filter **Jenis entitas**, **Aksi**, **Pengguna**, rentang waktu, pagination → **Detail** menampilkan nilai **Sebelum**/**Sesudah**, pengguna, waktu WIB, dan IP.
- **Alternative/Error Flow:** Entri lama tanpa snapshot ditandai "tidak tersedia"; tab tidak dirender untuk kasir dan API menolak 403.
- **Postcondition:** Jejak audit append-only untuk aksi finansial/destruktif (transaksi, pengeluaran, impor, retur, pembayaran, pengguna); retensi 1–2 tahun.

**Error Lintas UC Modul F** (berlaku untuk UC-F01–F06):

| Pemicu | Respons Sistem | Contoh Pesan ke Pengguna | Recovery |
|---|---|---|---|
| Email akun baru duplikat | 409 `CONFLICT` | "Email ini sudah terdaftar. Gunakan email lain." | Inline di field email |
| Owner mencoba menonaktifkan akunnya sendiri | 400 `VALIDATION_ERROR` | "Anda tidak dapat menonaktifkan akun Anda sendiri." | Toast + status tetap |
| Sandi lama salah saat ganti sandi | 401 `UNAUTHORIZED` | "Kata sandi lama tidak sesuai." | Inline + fokus ke field sandi lama |
| Sandi baru terlalu lemah / konfirmasi tidak cocok | 400 / inline | "Kata sandi minimal 10 karakter." / "Konfirmasi kata sandi tidak cocok." | Inline |
| Retur qty melebihi qty terjual | 400 `VALIDATION_ERROR` | "Jumlah retur tidak boleh melebihi jumlah yang dibeli." | Inline per item |
| Transaksi sudah lunas saat tambah cicilan | 409 `CONFLICT` | "Transaksi ini sudah lunas. Tidak perlu pembayaran tambahan." | Toast + tutup form |
| Data target sudah dihapus | 404 `NOT_FOUND` | "Data yang Anda buka sudah tidak tersedia. Daftar akan dimuat ulang." | Toast + refresh |
| Sesi berakhir | 401 `UNAUTHORIZED` | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Redirect `/login` |
| Kasir mengakses fitur owner-only | 403 `FORBIDDEN` | "Akun Anda tidak memiliki izin untuk aksi ini." | Notice + kembali ke halaman kasir |
| Gangguan server / offline / timeout | 500 / offline / timeout | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | Toast/ErrorState + **Coba Lagi** |

---



---

## 7. Checklist Edge Case & UX States Global

### 7.1 Standar State Global (wajib di semua halaman)

| State | Kapan Muncul | Tampilan | Aksi Lanjutan (No Dead-End) |
|---|---|---|---|
| **Loading** | Fetch awal/aksi simpan | Skeleton/spinner + label proses (mis. "Memuat katalog ...", "Menyimpan & Hitung WMA ...") | Tombol aksi nonaktif; navigasi tetap tersedia |
| **Empty State** | Daftar/filter tanpa hasil | Ikon + kalimat netral + penyebab | **Reset Filter**, **Tambah Data**, atau ajakan aksi yang relevan |
| **Error State** | 4xx/5xx/timeout | Kode mesin + pesan manusiawi + langkah pemulihan | **Coba Lagi** (refetch), kembali ke halaman aman, atau pakai alternatif (manual mode) |
| **Session Expired (401)** | Token kedaluwarsa/dinonaktifkan | Redirect ke `/login` + banner "Sesi Berakhir" | Login ulang lalu lanjutkan pekerjaan |
| **Unauthorized (403)** | Role tidak berhak | Toast/Notice "Khusus Pemilik" | Tetap di halaman sah; menu terlarang tidak dirender |
| **Not Found (404)** | Entitas sudah dihapus/berubah | Pesan "Data telah berubah" | Refresh daftar otomatis |
| **Conflict (409)** | Relasi masih dipakai (produk/transaksi, resep, bahan) | Pesan sebab + jumlah keterkaitan | Lepaskan keterkaitan / pilih entitas lain |
| **Server Error (500)** | Kesalahan tak terduga | Pesan generik + kode | Coba lagi; data form dipertahankan |
| **Network Offline** | Backend tidak terjangkau | "Tidak dapat terhubung ke API backend" | Coba Lagi saat koneksi pulih |
| **Double Submit** | Form sedang memproses | Tombol submit `disabled` + label progres | Tidak ada duplikasi; aksi lain dinonaktifkan selama proses |
| **Unexpected UI Crash** | Komponen melempar exception saat render (data tak terduga, bug UI) | Error Boundary menampilkan layar fallback ramah: "Terjadi kesalahan tak terduga pada tampilan. Muat ulang halaman untuk melanjutkan." + kode referensi singkat | Tombol **Muat Ulang**; data server tidak terpengaruh |

### 7.2 Matriks Validasi & Konfirmasi per Aksi Kritikal

| Aksi | Validasi Wajib | Konfirmasi | Pesan Sukses | Pesan Gagal |
|---|---|---|---|---|
| Login | Email format + sandi 6–128 char | — | "Selamat datang kembali, {nama}" | 401/429 dengan langkah pemulihan |
| Checkout POS | Keranjang ≥ 1; stok cukup; segmen & metode ≥ 2 char; DP 0<x<total; centang below-HPP | Modal/checkbox konfirmasi HPP | Banner kode TRX + total | 400/409/500 per kode |
| Edit transaksi | Stok cukup setelah pengembalian; DP valid | — (simpan langsung) | Toast "berhasil diperbarui" | Validasi inline |
| Hapus transaksi | Owner | Modal konfirmasi (fokus default Batal) | Toast + stok dikembalikan | 403/404/500 |
| Simpan pengeluaran | Toko ≥ 2; item nama + qty > 0; total > 0 atau izin Rp 0 | — | Ringkasan WMA/bahan baru | Validasi inline + 409/500 |
| Hapus pengeluaran | Owner | Modal konfirmasi | Toast + stok/WMA disesuaikan | 403/404/500 |
| Approve pengeluaran | Owner; status = perlu_verifikasi | Konfirmasi singkat | Toast terverifikasi | 403/404 |
| Tambah/ubah master | Field wajib; kode unik; angka ≥ 0 | — | Toast + daftar refresh | Duplikat 400 |
| Hapus produk/bahan | Owner; tanpa dependensi | Modal konfirmasi | Toast | 409 CONFLICT |
| Unggah gambar | JPG/PNG/WEBP ≤ 3 MB | — | Pratinjau + toast | Format/ukuran |
| Simpan/ubah resep HPP | Item terhubung master; NS ≤ NP; margin 0–0.95 | — | Toast + snapshot produk | 400/409 |
| Impor XLSX | Ekstensi .xlsx/.xls/.csv; ada baris valid | — | "Berhasil mengimpor N baris" | 400 dengan panduan |
| Logout | — | Konfirmasi singkat | Redirect Login | — |

### 7.3 Aturan Sinkronisasi & Konsistensi Data

1. **Immediate feedback:** perubahan lokal langsung mencerminkan di halaman aktif (optimistic → refetch silent).
2. **Cross-page/cross-tab sync:** setiap mutasi memancarkan event domain (`transactions`, `products`, `expenses`, `materials`, `inventory`, `hpp`, `forecasts`); halaman terkait me-refresh otomatis (debounce ±250 ms) tanpa reload penuh.
3. **Refocus refresh:** saat tab kembali terlihat/aktif, data di-refresh diam-diam agar tidak ada tampilan basi.
4. **Single source of truth angka:** total/HPP/laba dihitung server; frontend hanya menampilkan hasil server setelah simpan.
5. **Idempotensi aksi:** tombol destruktif dikunci selama proses; aksi ganda tidak pernah menghasilkan dua entitas.

### 7.4 Definisi "Selesai" (Definition of Done) per Use Case

- Alur utama & minimal 1 alternative flow diuji manual.
- Semua state (loading/empty/error) tampil sesuai §7.1.
- RBAC diuji dua lapis (UI + API 403).
- Validasi input tercakup (wajib, format, duplikat, batas).
- Sinkronisasi antar-halaman terverifikasi tanpa reload.
- Istilah UI konsisten dengan §1 dan matriks §2.

---

### 7.5 Template Pesan Error Standar (teks persis)

Semua pesan di bawah adalah teks final yang tampil ke pengguna (Bahasa Indonesia, tanpa jargon teknis). Pesan spesifik per use case boleh lebih rinci, tetapi tidak boleh bertentangan.

| ID | Konteks | Teks Persis ke Pengguna | Feedback UI |
|---|---|---|---|
| `E-VALID` | Field wajib kosong | "Kolom ini wajib diisi." | Inline di bawah field + fokus otomatis ke field pertama yang salah |
| `E-VALID-FMT` | Format/panjang salah | "Format tidak sesuai. {aturan, mis. 2–160 karakter}." | Inline |
| `E-VALID-DUP` | Kode/email duplikat | "Kode ini sudah digunakan. Gunakan kode lain." / "Email ini sudah terdaftar." | Inline + toast |
| `E-CRED` | Kredensial login salah | "Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda." | Alert di form login, input dipertahankan |
| `E-SESSION` | Token habis / 401 | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Banner di Login setelah redirect otomatis |
| `E-FORBIDDEN` | Role tidak berhak / 403 | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Modal/notice + tombol "Kembali ke halaman saya" |
| `E-NOTFOUND` | Data sudah tidak ada / 404 | "Data yang Anda buka sudah tidak tersedia (mungkin telah dihapus). Daftar akan dimuat ulang." | Toast + refetch daftar |
| `E-CONFLICT-DUP` | Konflik duplikat / 409 | "{Entitas} dengan kode/nama ini sudah terdaftar. Gunakan nilai lain." | Inline + toast |
| `E-CONFLICT-DEP` | Gagal hapus karena dipakai / 409 | "{Entitas} tidak dapat dihapus karena masih digunakan pada {N} {relasi}. Lepaskan keterkaitannya terlebih dahulu." | Modal error dengan tombol Tutup |
| `E-UPLOAD-SIZE` | Berkas terlalu besar / 413 | "Ukuran berkas melebihi batas. Maksimal {3 MB gambar produk / 5 MB nota atau impor}. Kompres lalu unggah ulang." | Inline di area unggah |
| `E-UPLOAD-TYPE` | Format berkas tidak didukung / 415 | "Format berkas tidak didukung. Gunakan {JPG, PNG, atau WEBP / .xlsx, .xls, atau .csv}." | Inline di area unggah |
| `E-LIMIT` | Terlalu banyak percobaan / 429 | "Terlalu banyak percobaan. Coba lagi dalam {N} detik." | Alert + tombol nonaktif dengan hitung mundur |
| `E-SERVER` | Gangguan server / 500 | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | ErrorState (GET) atau toast (aksi) + **Coba Lagi** |
| `E-OFFLINE` | Backend tidak terjangkau | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | ErrorState / toast + **Coba Lagi** |
| `E-TIMEOUT` | Permintaan melewati batas waktu | "Permintaan melebihi batas waktu. Server mungkin sedang sibuk. Silakan coba lagi." | ErrorState / toast + **Coba Lagi** |
| `E-AI-DOWN` | AI service nonaktif | "Layanan AI sedang tidak tersedia. Anda tetap dapat mengisi data secara manual atau memakai draf yang disiapkan." | Banner warning + tombol "Input Manual" |
| `E-AI-QUOTA` | Kuota AI habis | "Kuota layanan AI habis. Sistem menampilkan ringkasan otomatis tanpa AI." | Banner info + badge "Tanpa AI" |
| `E-OCR-LOW` | OCR confidence rendah | "Beberapa baris perlu diperiksa. Angka bertanda kuning belum tentu benar." | Highlight baris kuning + wajib verifikasi sebelum simpan |
| `E-UPLOAD-FAIL` | Unggah berkas gagal di server | "Berkas gagal diunggah. Periksa koneksi Anda lalu coba lagi." | Inline + **Coba Lagi** (form utama tidak hilang) |
| `E-STORAGE` | Object storage (S3/R2/MinIO) tidak tersedia saat unggah/ganti foto | "Penyimpanan foto sedang tidak tersedia. Foto lama tetap dipakai. Silakan coba lagi." | Inline + **Coba Lagi**; produk tetap dapat disimpan tanpa foto baru |
| `E-CRASH` | Crash komponen UI | "Terjadi kesalahan tak terduga pada tampilan. Muat ulang halaman untuk melanjutkan." | Error Boundary + **Muat Ulang** |

**Aturan teknis pesan:** kode mesin (`VALIDATION_ERROR`, `FORBIDDEN`, dsb.) hanya boleh tampil sebagai label kecil pendamping; pesan utama selalu salah satu template di atas atau versi spesifik entitas. Detail teknis (stack trace, query SQL, nama tabel internal) hanya ditulis ke log server dan tidak pernah dikirim ke klien.

---



### 7.6 Prinsip Interaksi & UX Global (v2.3)

Berlaku untuk semua use case; revisi per use case di §12 merujuk ke nomor prinsip ini.

| # | Prinsip | Aturan Implementasi Wajib |
|---|---|---|
| UX-1 | **Anti salah (error prevention)** | Aksi berisiko (hapus, keluar form dengan perubahan, ganti status final) wajib konfirmasi; input angka memakai stepper/rentang yang tidak memungkinkan nilai tidak valid; validasi *inline* berjalan saat `blur`, bukan hanya saat submit |
| UX-2 | **Undo daripada ulang** | Tindakan yang menghapus konten milik pengguna sendiri (hapus item keranjang, bersihkan filter, tutup modal yang terisi) menyediakan **Urungkan/Batal** minimal 5 detik; penghapusan permanen di server tetap memakai modal konfirmasi |
| UX-3 | **Tanpa dead-end** | Setiap empty state punya CTA positif ("Tambah produk pertama", "Pilih dari katalog", "Buat ringkasan"); setiap error punya **Coba Lagi**; tombol Kembali/Batal selalu tersedia dan perilakunya dijelaskan |
| UX-4 | **Beban kognitif rendah** | Form panjang dikelompokkan per bagian (accordion/stepper) dengan ringkasan yang tetap terlihat; daftar > 10 baris wajib punya pencarian dan/atau filter; nilai default memakai pilihan terakhir pengguna (bukan nilai statis) |
| UX-5 | **Status selalu terlihat** | Proses simpan/unggah menampilkan label progres spesifik ("Menyimpan & Hitung WMA..."), indikator berapa banyak langkah verifikasi yang selesai (mis. "3/5 baris diperiksa"), dan timestamp data terakhir |
| UX-6 | **Konsistensi pola** | Posisi aksi CRUD seragam (Edit/Hapus di kanan baris), format konfirmasi seragam (judul objek + konsekuensi + tombol aman default), toast sukses/gagal seragam, filter selalu punya tombol **Reset** |
| UX-7 | **Efisiensi pengguna berulang** | Default cerdas (status bayar terakhir, metode terakhir), keyboard-friendly (Enter untuk cari/kirim), **autofokus** ke field pertama, dan alur ≤ 5 detik untuk transaksi berulang |
| UX-8 | **Aksesibilitas** | Semua modal: *focus trap*, tutup dengan `Esc`, fokus kembali ke pemicu; toast memakai `aria-live`; kontras dan ukuran target sentuh ≥ 44px; label form terikat `for/id` |
| UX-9 | **Unsaved changes guard** | Form/keranjang yang berisi perubahan belum disimpan memunculkan konfirmasi saat pengguna mencoba menutup tab (`beforeunload`) atau berpindah route; pilihan: "Tetap di sini" / "Tinggalkan" |
| UX-10 | **Label spesifik** | Tombol memakai kata kerja aksi ("Simpan Perubahan", "Unggah Nota", "Cetak Struk"), bukan "OK"/"Submit"; judul modal menyebut nama objek |

---



## 8. Peta Navigasi & Traceability Implementasi

### 8.1 Peta Route (Sitemap) & Guard

| Route | Halaman | Guard | Menu Nav | Akses |
|---|---|---|---|---|
| `/login` | `LoginPage.tsx` | Publik (redirect ke home peran bila sudah login) | — | Anonim, semua |
| `/dashboard` | `DashboardAiPage.tsx` | `ProtectedRoute allowedRoles={['owner']}` | **Laporan** | Pemilik |
| `/pos` | `PosPage.tsx` | `allowedRoles={['owner','cashier']}` | **Kasir** | Pemilik, Kasir |
| `/pos/history` | `PosHistoryPage.tsx` | `allowedRoles={['owner','cashier']}` | via tombol **Riwayat Transaksi** di Kasir | Pemilik, Kasir |
| `/expenses` | `ExpensesOcrPage.tsx` | `allowedRoles={['owner','cashier']}` | **Nota Belanja** | Pemilik, Kasir |
| `/hpp` | `HppCalculatorPage.tsx` | `allowedRoles={['owner']}` | **Kalkulator HPP** | Pemilik |
| `/inventory` | `InventoryPage.tsx` | `allowedRoles={['owner','cashier']}` | **Master & Kamus Data** | Pemilik, Kasir (tulis hanya Pemilik) |
| `/users` | `UsersPage.tsx` | `allowedRoles={['owner']}` | **Kelola Pengguna** | Pemilik |
| `/guide` | `GuidePage.tsx` | Publik | **Halaman Panduan Lengkap** | Anonim, Pemilik, Kasir |
| `*` (tidak dikenal) | `DefaultRedirect` | — | — | Anonim → `/login`; owner → `/dashboard`; cashier → `/pos` |

**Perilaku navigasi:** (a) route terlarang tidak error, melainkan diarahkan ke halaman aman peran; (b) menu pada `AppShell` difilter per role sehingga item terlarang tidak dirender; (c) deep link ke route owner oleh kasir tetap ditolak guard (bukan hanya disembunyikan).

### 8.2 Traceability UC → Endpoint → Tabel → Bukti Kode

| UC | Endpoint Utama | Tabel Terdampak | File Implementasi Kunci |
|---|---|---|---|
| UC-A01 Login | `POST /auth/login` | `users` | `LoginPage.tsx`, `hooks/useAuth.tsx`, `services/auth.service.js`, `middleware/rateLimit.js` |
| UC-A02 Logout | `POST /auth/logout` (revoke `token_version`) | `users` | `hooks/useAuth.tsx` (`logout`), `Sidebar.tsx`, `auth.controller.js` |
| UC-A03 Sesi 401 | `GET /auth/me` + interceptor | `users` | `services/apiClient.ts` (interceptor 401), `useAuth.tsx` |
| UC-A04 403 | Semua endpoint owner-only | — | `middleware/auth.js` (`requireRole`), `lib/errors.ts` |
| UC-A05 Panduan | — (statis) | — | `GuidePage.tsx`, `features/guide/*` |
| UC-P01 Checkout | `POST /transactions` | `transactions`, `transaction_items`, `products`, `audit_logs` | `PosPage.tsx`, `services/transaction.service.js`, `repositories/transaction.repo.js` |
| UC-P02 Riwayat/Detail | `GET /transactions`, `GET /transactions/:id` | `transactions`, `transaction_items` | `PosPage.tsx`, `PosHistoryPage.tsx`, `features/pos/modals/PosDetailModal.tsx` |
| UC-P03 Edit | `PUT /transactions/:id` | `transactions`, `transaction_items`, `products` | `PosEditModal.tsx`, `transaction.repo.js` (`updateTransactionAtomic`) |
| UC-P04 Status bayar | `PATCH /transactions/:id/status`, `PUT /transactions/:id/status` | `transactions`, `audit_logs` | `PosStatusModal.tsx`, `transaction.service.js` (`updateStatus`) |
| UC-P05 Hapus | `DELETE /transactions/:id` | `transactions` (CASCADE), `products` | `PosDeleteModal.tsx`, `transaction.repo.js` (`deleteTransactionAtomic`) |
| UC-P06 Cetak struk | — (client-side) | — | `PosReceiptModal.tsx` |
| UC-E01 Scan OCR | `POST /expenses/scan` | `ocr_logs` | `ExpensesOcrPage.tsx`, `expense.service.js` (`scanReceiptWithOcr`), `expense.repo.js` (`insertOcrLog`) |
| UC-E02 Simpan OCR | `POST /expenses` | `expenses`, `material_prices`, `materials`, `ocr_logs`, resep (snapshot) | `ExpenseDraftFormCard.tsx`, `expense.repo.js` (`createExpenseWithMaterialUpdates`) |
| UC-E03 Input manual | `POST /expenses` | sama dengan E02 | `ExpensesOcrPage.tsx` (mode manual) |
| UC-E04 Edit pengeluaran | `PUT /expenses/:id` | `expenses`, `material_prices`, `materials`, `ocr_logs` | `ExpenseDetailModal.tsx`, `expense.repo.js` (`updateExpenseAtomic`) |
| UC-E05 Approve | `PUT /expenses/:id` (`status_verifikasi`) | `expenses`, `ocr_logs`, `audit_logs` | `ExpenseConfirmModals.tsx`, `expense.service.js` |
| UC-E06 Hapus pengeluaran | `DELETE /expenses/:id` | `expenses`, `material_prices`, `materials`, `ocr_logs` | `ExpensesOcrPage.tsx`, `expense.repo.js` (`deleteExpenseAtomic`) |
| UC-E07 Cari/Filter | `GET /expenses` | `expenses`, `material_prices`, `ocr_logs` | `ExpenseHistorySection.tsx`, `expense.validator.js` |
| UC-E08 Bukti nota | `POST/GET /expenses/:id/receipt` | `expenses.bukti_key` | `expense.controller.js`, `storage.js` (presigned) |
| UC-M01..M03 Bahan | `POST /materials`, `PUT /materials/:id`, `DELETE /materials/:id` | `materials` | `InventoryPage.tsx`, `features/inventory/MaterialsTab.tsx`, `material.service.js` |
| UC-M04..M06 Produk | `POST /products`, `PUT /products/:id`, `DELETE /products/:id` | `products` | `InventoryPage.tsx`, `features/inventory/ProductsTab.tsx`, `product.service.js` |
| UC-M07 Gambar produk | `POST /products/upload-image` | `products.image_key`, `products.image_url` | `ProductPhotoField.tsx`, `product.controller.js` |
| UC-M08 Harga/WMA | `POST /materials/:id/prices` | `material_prices`, `materials` | `PricesTab.tsx`, `material.service.js` |
| UC-M09 Ubah/hapus harga | `PUT /prices/:id`, `DELETE /prices/:id` | `material_prices`, `materials` | `PricesTab.tsx`, `material.service.js` |
| UC-M10 Kamus | `GET /dictionary` | information_schema (18 tabel) | `InventoryPage.tsx`, `dictionary.controller.js` |
| UC-M11 Foto produk (object storage) | `POST /products/upload-image` (driver S3) | `products.image_key`, `products.image_url` | `ProductPhotoField.tsx`, `product.controller.js`, `services/storage.js` |
| UC-H01 Hitung | `POST /hpp/calculate` | `materials` (baca WMA) | `HppCalculatorPage.tsx`, `hpp.service.js`, `utils/hppCalculator.js` |
| UC-H02 Simpan resep | `POST /hpp/recipes` | `hpp_recipes`, `hpp_recipe_items`, `products` (snapshot) | `HppRecipeFormSections.tsx`, `hpp.service.js`, `hpp.repo.js` |
| UC-H03 Ubah resep | `PUT /hpp/recipes/:id` | idem H02 | idem H02 |
| UC-H04 Hapus resep | `DELETE /hpp/recipes/:id` | `hpp_recipes` (CASCADE items) | idem H02 |
| UC-D01 Dashboard | `GET /dashboard/summary` | agregasi `transactions`, `expenses`, `materials`, `products`, `forecasts`, `ai_insights` | `DashboardAiPage.tsx`, `dashboard.service.js` |
| UC-D02 Impor | `POST /dashboard/upload-data` | `transactions`, `audit_logs` | `components/UploadDataModal.tsx`, `dashboardImport.service.js` |
| UC-D03 Forecast | `POST /forecasts/run`; `GET /forecasts` | `forecasts` | `DashboardAiPage.tsx`, `ai.service.js`, `ai.repo.js` |
| UC-D04 Advisor | `POST /ai/insights/generate`; `GET /ai/insights` | `ai_insights` | `DashboardAiPage.tsx`, `WeeklyInsightCard.tsx`, `ai.service.js` |
| UC-D05 RAG Chat | `POST /ai/chat`; `GET /ai/chat/history` | `chat_logs` | `DashboardAiPage.tsx`, `RagAssistantCard.tsx`, `ai.service.js` |
| UC-D06 Riwayat AI | `GET /ai/insights`, `GET /ai/chat/history` | `ai_insights`, `chat_logs` | `components/AiHistoryModal.tsx` |
| UC-D07 Streamlit | `GET /health/streamlit` | — | `DashboardAiPage.tsx`, `StreamlitAnalyticsModal.tsx` |
| UC-S01 Health | `GET /health`, `GET /health/ai` | — | `Sidebar.tsx`, `ExpensesOcrPage.tsx`, `app.js` |
| UC-F01..F06 Fitur lanjutan | `GET/POST/PUT/PATCH/DELETE /users`, `POST /users/:id/reset-password`, `POST /auth/password`, `GET/POST /transactions/:id/returns`, `GET/POST /transactions/:id/payments`, `GET /materials/alerts`, `GET /audit-logs` | `users`, `sales_returns`, `sales_return_items`, `transaction_payments`, `audit_logs` | `UsersPage.tsx`, `features/users/*`, `ChangePasswordDialog.tsx`, `PosReturnModal.tsx`, `features/pos/modals/PosPaymentModal.tsx`, `StockAlertsPanel.tsx`, `AuditTrailPanel.tsx`, `user.service.js`, `salesReturn.repo.js`, `transactionPayment.repo.js` |
| Panduan Pengguna | — (halaman statis) | — | `GuidePage.tsx`, `features/guide/guideContent.ts`, `features/guide/guideReference.ts` |

> Catatan v3.0: seluruh panggilan AI pada UC-D03/D04/D05 dan UC-E01 melewati Node `clients/computeClient` ke `/internal/v1/*` dengan `X-Internal-Token` + `X-Request-ID`; FastAPI tidak menulis DB. Kontrak internal: `API_CONTRACT_CLEAN_CODE.md` §8.

### 8.3 Pemetaan Komponen UI Pendukung

| Komponen/Utilitas | Fungsi | Dipakai Oleh |
|---|---|---|
| `Sidebar.tsx` | Sidebar/mobile nav, status layanan, gating menu per role | Semua halaman internal |
| `components/ui/ErrorState.tsx`, `Skeleton.tsx` | `ErrorState` (coba lagi), skeleton grid/tabel | Pos, Laporan, Nota Belanja, Master Data, HPP |
| `hooks/useToast.tsx` | Notifikasi sukses/gagal/warning | Semua halaman |
| `features/inventory/dataSync.ts` | `emitDataUpdated` + listener (refresh antar-tab & visibility) | POS, Nota Belanja, Master Data, Laporan |
| `components/ui/Badge.tsx` | Badge status bayar, status stok, status verifikasi, HPP estimasi | POS, Laporan, Nota Belanja, Master Data |
| `features/*/modals/*`, `ExpenseConfirmModals.tsx`, `components/Modal` | Modal detail/edit/hapus/konfirmasi | Halaman terkait |
| `services/apiClient.ts` | Axios instance (cookie + CSRF), interceptor 401/403, peta error | Seluruh aplikasi |
| `utils/formatters.ts` | Format Rupiah/angka/tanggal WIB | Seluruh aplikasi |




### 8.4 Catatan Arsitektur Media: Object Storage + Redis *(v2.4)*

| Aspek | Ketetapan |
|---|---|
| Penyimpanan berkas | **iDCloudhost Object Storage (S3-compatible)** — dipilih (v2.5); endpoint/region/bucket/API keys dari panel iDCloudhost `[PERLU KONFIRMASI]` nilai aktual |
| Target deploy | Cloud VPS iDCloudhost (Ubuntu): Nginx + PM2 + PostgreSQL 15+ + Redis; frontend Vercel atau statis di Nginx yang sama |
| Peran Redis | **Cache saja**: metadata gambar, hasil list produk, presigned URL, rate limit login. **Bukan** penyimpanan berkas |
| Kunci object | `products/<uuid>.<ext>`; varian thumbnail `products/thumb/<uuid>.webp`; nama selalu UUID (tanpa nama asli) |
| Kolom DB | `image_key` baru (VARCHAR 255, diisi sistem) + `image_url` (URL publik/CDN siap pakai frontend) |
| Mode upload | **Server-proxy** (default, kontrak `POST /products/upload-image` tetap) → presigned PUT bila volume besar |
| Cache & TTL | `products:list:<hash>` 60 dtk; `img:meta:<key>` 24 jam; presigned URL TTL−10 mnt; login rate limit 15 mnt |
| Fallback | `STORAGE_DRIVER=local` untuk dev tanpa S3; Redis opsional — aplikasi tetap berjalan tanpa cache (timeout 200ms + graceful skip) |
| Migrasi | Skrip idempoten `migrate-uploads-to-s3.js`: unggah berkas `/uploads/products/*` → HEAD verifikasi → update DB → hapus file lokal |
| Keamanan | Validasi magic bytes + mime + ukuran ≤ 3 MB; kredensial hanya di backend; bucket privat + presigned hanya untuk bukti nota (UC-E08) |

**Kebijakan cache (hasil review keamanan v2.6):** key data privat wajib memuat `userId`/role; Auth+RBAC dievaluasi **sebelum** membaca cache; data cache boleh `fail-open` ke DB, sedangkan kontrol keamanan (rate limit, denylist token) memakai instance/DB terpisah dengan `noeviction` dan **fail-closed**; invalidasi dijalankan setelah commit pada setiap mutasi domain terkait (produk, resep, impor, pengeluaran, sesi).

---



### 8.5 Checklist Deploy: iDCloudhost *(v2.5)*

| Butir | Ketetapan / Nilai |
|---|---|
| Layanan | Cloud VPS iDCloudhost (Ubuntu LTS) untuk backend + AI service; frontend Vercel (atau statis di Nginx yang sama) |
| Object storage | Buat bucket `azrya-products` di Object Storage iDCloudhost; buat API keys; catat **Endpoint, Region, Access Key, Secret Key** dari panel |
| Envs backend | `STORAGE_DRIVER=s3`; `S3_ENDPOINT=https://<endpoint-panel>`; `S3_REGION=<region>`; `S3_BUCKET=azrya-products`; `S3_ACCESS_KEY_ID=<key>`; `S3_SECRET_ACCESS_KEY=<secret>`; `S3_FORCE_PATH_STYLE=true`; `S3_PUBLIC_BASE_URL=<url-bucket/CDN>`; `REDIS_URL=redis://:<pass>@127.0.0.1:6379`; `JWT_SECRET` ≥ 32 char; `NODE_ENV=production`; `CORS_ORIGIN=<domain-frontend>` |
| Proses | Backend `pm2 start src/server.js` (port 4000); FastAPI `uvicorn app.main:app --port 8000` **internal saja**; Nginx reverse proxy `/api` → 4000, `/media` → object storage/bucket; TLS via Certbot |
| Firewall | Buka 80/443 saja; PostgreSQL (5432), Redis (6379), FastAPI (8000) tidak diekspos publik |
| Redis | Terpasang di VPS: `bind 127.0.0.1` + `requirepass` kuat + `allkeys-lru`; opsional managed Redis |
| Backup | `pg_dump` harian (kredensial via `.pgpass`); `mc mirror` bucket ke disk lain/provider lain; simpan `JWT_SECRET` & kredensial di secret manager |
| Verifikasi go-live | Upload 1 MB sukses; 4 MB → 413; file palsu `.jpg` → ditolak; object storage dimatikan → 503 + produk tetap tersimpan; Redis dimatikan → POS tetap tampil tanpa error |
| Validasi env | Startup **fail-fast**: seluruh env wajib (`JWT_SECRET`, `CORS_ORIGIN`, `DATABASE_URL`, `PG_SSL`, `PG_POOL_MAX`, `S3_*`, `REDIS_URL`, `COMPUTE_SERVICE_URL`) divalidasi skema; proses gagal start bila hilang/tidak valid |
| Isolasi internal | FastAPI hanya di `127.0.0.1:8000` + `X-Internal-Token`; PostgreSQL/Redis tidak diekspos; backup memakai `.pgpass` (tanpa sandi di CLI) |
| Chaos 2 service | FastAPI dimatikan → POS, input manual, dan HPP tetap jalan; OCR memakai draf fallback; forecast/chat menampilkan `AI_UNAVAILABLE` + Coba Lagi. Redis dimatikan → data cache dari DB; rate limit/denylist tetap menolak sementara |
| Kontrak internal | `/internal/v1/*` hanya menerima `X-Internal-Token` + `X-Request-ID`; body JSON ≤ 1 MB; multipart OCR ≤ 5 MB; error dipetakan ke 15 `ApiCode` (`API_CONTRACT_CLEAN_CODE.md` §8) |

---



## 9. Kamus Istilah & Katalog Error Global

### 9.1 Kamus Istilah

| Istilah | Definisi Operasional (dipakai konsisten di UI & dokumen) |
|---|---|
| **HPP** | Harga Pokok Produksi per unit; dasar penentuan margin dan peringatan harga jual. |
| **HPP estimasi** | Nilai sementara saat produk belum punya resep (≈ 56% harga katalog); selalu ditandai di UI. |
| **WMA** | Harga rata-rata tertimbang bahan dari seluruh riwayat pembelian; dipakai sebagai harga bahan di HPP. |
| **BB / TKL / BOP** | Biaya Bahan, Tenaga Kerja Langsung, Biaya Overhead Pabrik (energi, kemasan, penyusutan alat). |
| **Yield** | Jumlah unit layak jual yang dihasilkan satu siklus produksi; pembagi total biaya. |
| **Susut** | Persentase bahan yang hilang/rusak dalam proses (0–99,99%). |
| **Celup** | Jumlah pencelupan warna yang mengalikan pemakaian bahan pewarna. |
| **m_target** | Target margin yang diinginkan (0–0,95); dasar harga saran. |
| **Harga saran** | `HPP unit / (1 − m_target)`; rekomendasi harga jual. |
| **Snapshot** | Nilai HPP yang dibekukan pada transaksi/resep agar histori tidak berubah saat harga berubah. |
| **DP** | Uang muka; sebagian pembayaran dengan sisa menjadi piutang. |
| **Piutang** | Sisa tagihan pelanggan (status DP atau belum bayar). |
| **Provenance** | Label asal data: `ASLI` (operasional nyata) atau `SINTETIS` (uji/demo). |
| **Pelanggan anonim** | Nama pengganti tanpa PII (mis. "Dinas Daerah Probolinggo"); tidak ada data pribadi. |
| **OCR** | Pembacaan teks dari foto nota (LLM vision kompatibel-OpenAI → Tesseract → draf fallback). |
| **Perlu Verifikasi** | Status baris/entri hasil OCR dengan keyakinan < 75% yang wajib diperiksa manusia. |
| **RAG** | Retrieval-Augmented Generation: jawaban asisten berbasis basis pengetahuan + metrik live. |
| **MAE / RMSE** | Metrik kesalahan forecast; makin kecil makin baik. |
| **Safety stock** | Stok pengaman minimum yang direkomendasikan model. |
| **Rekomendasi order** | `prediksi + safety stock − stok saat ini` (minimal 0). |
| **Object key** *(v2.4)* | Identitas berkas di object storage (mis. `products/<uuid>.webp`); disimpan di DB, bukan URL presigned yang bisa kedaluwarsa. |
| **Presigned URL** *(v2.4)* | URL bertanda tangan berumur pendek untuk mengakses object privat; di-cache di Redis dengan TTL lebih pendek dari masa berlakunya. |

### 9.2 Katalog Error Global & Standar Feedback

Kontrak tunggal Backend ↔ Frontend. Setiap error wajib: (a) kode mesin yang stabil, (b) pesan ramah pengguna, (c) bentuk feedback UI yang sesuai konteks, (d) jalan pemulihan tanpa dead-end. Detail teknis (stack trace, SQL, path server) hanya ke log server.

> Catatan kontrak upload: standar final memakai **413** (ukuran) dan **415** (format). Sebagian handler saat ini masih memetakan keduanya ke `400 VALIDATION_ERROR`; UI wajib menampilkan pesan yang sama untuk kedua bentuk agar transisi tidak terasa.

| Kode Error | HTTP | Pemicu / Skenario | Jenis Feedback UI | Contoh Pesan ke Pengguna | Aksi Pemulihan |
|---|---|---|---|---|---|
| `VALIDATION_ERROR` | 400/422 | Field wajib kosong, format/panjang salah | Inline per field + fokus otomatis | "Kolom ini wajib diisi." / "Format tidak sesuai. 2–160 karakter." | Tetap di form; perbaiki field yang disorot |
| `VALIDATION_ERROR` (bisnis) | 400 | DP ≤ 0 atau ≥ total; stok tidak cukup; NS > NP; total Rp 0 tanpa izin | Inline + toast | "DP harus lebih besar dari Rp 0 dan lebih kecil dari total penjualan." / "Stok tidak cukup: tersedia 3, diminta 10." | Perbaiki nilai; simpan ulang |
| `UNAUTHORIZED` | 401 | Email/sandi salah saat login | Alert di form login | "Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda." | Input dipertahankan; coba lagi |
| `UNAUTHORIZED` | 401 | Token habis / akun dinonaktifkan saat memakai aplikasi | Redirect + banner | "Sesi login Anda telah berakhir. Silakan masuk kembali untuk melanjutkan." | Login ulang; pekerjaan sebelumnya diulang dari halaman awal |
| `ACCOUNT_INACTIVE` | 403 | Akun dinonaktifkan | Alert di form login | "Akun Anda sedang dinonaktifkan. Hubungi Pemilik Azrya Batik." | Hubungi Pemilik; tidak ada retry otomatis |
| `FORBIDDEN` | 403 | Role tidak berhak (kasir → fitur owner) | Notice/Modal + tombol kembali | "Akun Anda tidak memiliki izin untuk aksi ini. Fitur ini hanya tersedia untuk Pemilik." | Kembali ke halaman sesuai role (POS) |
| `NOT_FOUND` | 404 | Data/endpoint tidak ada; ID tidak valid; sudah dihapus | Toast + refetch | "Data yang Anda buka sudah tidak tersedia (mungkin telah dihapus). Daftar akan dimuat ulang." | Daftar di-refresh otomatis |
| `CONFLICT` (duplikat) | 409 | Kode produk/bahan/email sudah terdaftar | Inline + toast | "Kode ini sudah digunakan. Gunakan kode lain." / "Email ini sudah terdaftar." | Ganti nilai; simpan ulang |
| `CONFLICT` (relasi) | 409 | Hapus gagal: produk dipakai transaksi; bahan dipakai resep | Modal error | "Produk tidak dapat dihapus karena masih digunakan pada 7 item transaksi. Lepaskan keterkaitannya terlebih dahulu." | Tutup modal; lepaskan relasi lalu ulangi |
| `FILE_TOO_LARGE` | 413 *(saat ini 400)* | Berkas > 3 MB (gambar) / 5 MB (nota, impor) | Inline di area unggah | "Ukuran berkas melebihi batas. Maksimal 3 MB untuk gambar produk. Kompres lalu unggah ulang." | Kompres/pilih berkas lain |
| `UNSUPPORTED_MEDIA_TYPE` | 415 *(saat ini 400)* | Format berkas tidak didukung | Inline di area unggah | "Format berkas tidak didukung. Gunakan JPG, PNG, atau WEBP." / "Gunakan .xlsx, .xls, atau .csv." | Pilih berkas dengan format benar |
| `RATE_LIMITED` | 429 | >10 percobaan/akun atau >30/IP per 15 menit | Alert + tombol hitung mundur | "Terlalu banyak percobaan. Coba lagi dalam 300 detik." | Tunggu; tombol aktif otomatis |
| `INTERNAL_ERROR` | 500 | Server/DB down, exception tak terduga | ErrorState (GET) / toast (aksi) | "Terjadi kendala teknis di server. Data Anda aman. Silakan coba lagi beberapa saat lagi." | **Coba Lagi**; form dipertahankan |
| `STORAGE_ERROR` | 503 | Object storage down saat unggah/ganti/hapus foto | Inline + toast | "Penyimpanan foto sedang tidak tersedia. Foto lama tetap dipakai. Silakan coba lagi." | **Coba Lagi**; produk tetap tersimpan tanpa foto baru |
| `AI_TIMEOUT` | 5xx/timeout | Layanan AI lambat/tidak merespons | Banner + toast | "Permintaan melebihi batas waktu. Silakan coba lagi." | **Coba Lagi** / Input Manual; data lama tetap tampil |
| `AI_QUOTA_EXCEEDED` | 5xx | Kuota layanan AI habis | Banner info + badge | "Kuota layanan AI habis. Sistem menampilkan ringkasan otomatis tanpa AI." | Pakai fallback; coba lagi nanti |
| `OCR_LOW_CONFIDENCE` | 200/4xx | Confidence OCR < 75% | Highlight baris + wajib verifikasi | "Beberapa baris perlu diperiksa. Angka bertanda kuning belum tentu benar." | Koreksi baris; simpan → berstatus `perlu_verifikasi` |
| `NETWORK_ERROR` | — | Backend tidak terjangkau/offline | ErrorState (GET) / toast (aksi) | "Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi." | **Coba Lagi** saat koneksi pulih |
| `TIMEOUT_ERROR` | — | Request > 20 detik | ErrorState / toast | "Permintaan melebihi batas waktu. Server mungkin sedang sibuk. Silakan coba lagi." | **Coba Lagi**; cek status data sebelum ulang |
| `UI_CRASH` | — | Komponen melempar exception saat render | Error Boundary (halaman fallback) | "Terjadi kesalahan tak terduga pada tampilan. Muat ulang halaman untuk melanjutkan." | **Muat Ulang**; data server tidak terpengaruh |

**Aturan konsistensi:** (1) kode di tabel ini adalah satu-satunya nilai yang boleh dipakai detail UC; (2) pesan utama mengikuti template §7.5; (3) setiap kode wajib punya jalur pemulihan eksplisit; (4) kode yang tidak dikenal dipetakan ke `INTERNAL_ERROR` dengan pesan `E-SERVER`.

---

## 10. Aturan Validasi Field per Form

### 10.1 Autentikasi (`POST /auth/login`)

| Field | Aturan | Pesan |
|---|---|---|
| email | Format email valid, maks 160 char, di-trim + lowercase | "Format email tidak valid." / "Email wajib diisi." |
| password | 6–128 karakter | "Kata sandi minimal 6 karakter." dst. |

### 10.2 Produk (`POST/PUT /products`)

| Field | Aturan | Pesan |
|---|---|---|
| kode_produk | 2–40 char, unik (case-insensitive) | "Kode produk sudah digunakan produk lain." |
| nama | 2–160 char | Validasi inline |
| kategori | Salah satu: Kain Batik Tulis, Seragam Instansi / ASN, Selendang, Tas Etnik | Dropdown membatasi |
| harga_katalog | ≥ 0 | "Harga tidak boleh negatif" |
| satuan | 1–30 char, default `pcs` | — |
| stok_tersedia | ≥ 0 | — |
| image_url | ≤ 2000 char; berkas ≤ 3 MB (JPG/PNG/WEBP) | "Gunakan JPG, PNG, atau WEBP. Maksimal 3 MB." |
| image_key *(v2.4)* | VARCHAR 255; hanya diisi sistem (`products/<uuid>.<ext>`); klien tidak boleh mengirim nilai ini | — |
| Validasi berkas *(v2.4)* | Magic bytes harus cocok dengan mime; dimensi maksimal 6000×6000 px; nama file UUID | "Berkas bukan gambar yang valid." |

### 10.3 Bahan (`POST/PUT /materials`)

| Field | Aturan |
|---|---|
| kode_bahan | 2–40 char, unik |
| nama | 2–160 char |
| kategori_bahan | 2–60 char |
| satuan | 1–30 char |
| stok_saat_ini, stok_minimum, harga_rata_rata_tertimbang | ≥ 0 |

### 10.4 Riwayat Harga (`POST /materials/:id/prices`)

| Field | Aturan |
|---|---|
| harga_per_satuan | ≥ 0, wajib |
| qty_beli | > 0, wajib |
| tanggal | ISO date opsional (default hari ini WIB) |
| sumber | `manual` \| `ocr` \| `seed` |
| data_origin | `ASLI` \| `SINTETIS` |

### 10.5 Transaksi (`POST/PUT /transactions`)

| Field | Aturan |
|---|---|
| pelanggan_tipe, metode_bayar | 2–60 char, wajib (opsi kustom diizinkan) |
| nama_pelanggan_anonim | 2–120 char, wajib |
| status_bayar | `lunas` \| `dp` \| `belum_bayar` |
| nominal_dibayar | ≥ 0; DP wajib 0 < x < total |
| tanggal_bayar | ISO datetime (opsional; default hari ini bila lunas/DP) |
| tanggal_jatuh_tempo | `YYYY-MM-DD` (wajib untuk DP/belum bayar — target final) |
| items | Array ≥ 1; tiap item: `product_id` UUID, `qty` > 0, `harga_satuan` ≥ 0 |
| confirm_below_hpp | Boolean; wajib `true` bila ada harga < HPP |
| data_origin | `ASLI` (default) \| `SINTETIS` |

### 10.6 Pengeluaran (`POST/PUT /expenses`)

| Field | Aturan |
|---|---|
| toko | 2–160 char, wajib |
| kategori | 2–60 char, wajib (slug normalize; kustom diizinkan) |
| total | ≥ 0; bila 0 wajib centang izin |
| sumber | `manual` \| `ocr` |
| status_verifikasi | `terverifikasi` \| `perlu_verifikasi` |
| bukti_url | ≤ 255 char (blob dibuang); target final: berkas ≤ 5 MB |
| items | Tiap item: nama ≤ 160 char, `qty` > 0, satuan ≤ 30 char, harga ≥ 0 |
| ocr_log_id | UUID opsional (kaitan hasil scan) |

### 10.7 HPP (`POST /hpp/calculate`, `POST/PUT /hpp/recipes`)

| Field | Aturan |
|---|---|
| yield_qty | > 0 |
| m_target | 0–0,95 |
| susut_persen | 0–99,99 |
| jumlah_celup | Bilangan bulat ≥ 1 |
| umur_pakai | > 0 |
| nilai_sisa | ≤ nilai_perolehan |
| items | Array ≥ 1; resep tersimpan wajib tiap item punya `material_id` UUID |
| product_id, nama_resep | Wajib untuk resep tersimpan (2–160 char) |

### 10.8 AI & Dashboard

| Field | Aturan |
|---|---|
| pertanyaan (chat) | 2–1000 char |
| periode (forecast/insight) | 2–40 char |
| lead_time_hari | 1–30 (integer) |
| File impor | ≤ 5 MB; ekstensi `.xlsx`/`.xls`/`.csv`; minimal kolom `tanggal` & `total` > 0 |
| Filter riwayat pengeluaran | `q` ≤ 120 char; tanggal `YYYY-MM-DD` valid kalender; `limit` 1–500 |

---

## 11. Acceptance Criteria (Given/When/Then)

Kriteria penerimaan untuk use case kritikal. Format: **Given** (kondisi awal) / **When** (aksi) / **Then** (hasil teramati).

### AC-01 — Login (UC-A01)
- **AC-01.1** Given akun owner valid; When login dengan kredensial benar; Then diarahkan ke `/dashboard`, toast sambutan, token tersimpan.
- **AC-01.2** Given akun kasir valid; When login; Then diarahkan ke `/pos`.
- **AC-01.3** Given kredensial salah; When login; Then 401, pesan generik "Email atau kata sandi tidak sesuai", input dipertahankan.
- **AC-01.4** Given 10 percobaan gagal dalam 15 menit; When login lagi; Then 429 `RATE_LIMITED` dengan waktu tunggu.

### AC-02 — Sesi Kedaluwarsa (UC-A03)
- **AC-02.1** Given sesi aktif; When token kedaluwarsa dan request apa pun dipicu; Then sesi dibersihkan, redirect `/login`, banner "Sesi Berakhir" tampil sekali.
- **AC-02.2** Given request login gagal 401; When respons diterima; Then TIDAK memicu logout global (tidak ada redirect loop).

### AC-03 — Checkout POS (UC-P01)
- **AC-03.1** Given keranjang 2 item dan semua field valid; When simpan lunas; Then 201, kode `TRX-YYYY-xxxxxx`, stok berkurang sesuai qty, banner sukses + tombol Cetak Struk.
- **AC-03.2** Given qty item melebihi stok; When simpan; Then diblokir dengan pesan kekurangan per item; tidak ada data tersimpan.
- **AC-03.3** Given harga jual < HPP tanpa konfirmasi; When simpan; Then diblokir; setelah centang konfirmasi, tersimpan dengan flag warning.
- **AC-03.4** Given status DP dengan nominal ≥ total; When simpan; Then diblokir "DP harus lebih besar dari Rp 0 dan lebih kecil dari total penjualan".
- **AC-03.5** Given tombol Simpan diklik dua kali cepat; When proses berjalan; Then hanya satu transaksi terbentuk (tombol nonaktif).

### AC-04 — Verifikasi & Simpan OCR (UC-E02, UC-E05)
- **AC-04.1** Given hasil OCR confidence < 75%; When disimpan tanpa koreksi; Then status `perlu_verifikasi`, badge kuning tampil di riwayat, WMA/stok tetap diperbarui.
- **AC-04.2** Given seluruh baris dikonfirmasi; When disimpan; Then status `terverifikasi`.
- **AC-04.3** Given pengeluaran `perlu_verifikasi`; When Pemilik menekan Tandai Terverifikasi; Then status berubah `terverifikasi`; filter "Perlu Verifikasi" tidak lagi menampilkannya.
- **AC-04.4** Given kasir mencoba Approve; When dipanggil; Then 403 `FORBIDDEN`.
- **AC-04.5** Given AI service mati; When scan nota; Then draf fallback tampil dengan alasan + saran manual; simpan tetap berfungsi.

### AC-05 — Simpan Resep HPP (UC-H02)
- **AC-05.1** Given resep valid untuk produk tanpa resep; When simpan; Then resep tersimpan dan produk memperbarui `hpp_unit_snapshot` + `harga_saran_snapshot`; badge estimasi hilang.
- **AC-05.2** Given produk sudah punya resep lain; When simpan resep baru; Then 409 `CONFLICT` dan pesan mengarahkan ubah resep existing.
- **AC-05.3** Given nilai sisa > nilai perolehan; When hitung/simpan; Then diblokir dengan pesan spesifik.

### AC-06 — Impor XLSX/CSV (UC-D02)
- **AC-06.1** Given file valid dengan N baris; When unggah; Then 201 "Berhasil mengimpor N baris"; KPI mencakup data baru.
- **AC-06.2** Given file `.png` diunggah; When diproses; Then 400 `VALIDATION_ERROR` dengan panduan format (bukan 500).
- **AC-06.3** Given kolom NIK/no HP pada file; When diimpor; Then kolom dibuang dan jumlahnya dilaporkan.

### AC-07 — Hapus dengan Dependensi (UC-M03/M06/P05)
- **AC-07.1** Given produk dipakai transaksi; When hapus; Then 409 `CONFLICT` dengan jumlah transaksi; produk tetap ada.
- **AC-07.2** Given bahan dipakai resep; When hapus; Then 409 "Lepaskan dari resep terlebih dahulu".
- **AC-07.3** Given transaksi dihapus owner; When konfirmasi; Then stok item dikembalikan; transaksi hilang dari daftar.

### AC-08 — RBAC Lintas Modul
- **AC-08.1** Given kasir; When mengakses `/dashboard` via URL; Then diarahkan ke `/pos` tanpa data owner tampil.
- **AC-08.2** Given kasir; When memanggil API owner-only (mis. `DELETE /expenses/:id`); Then 403 `FORBIDDEN` tanpa efek data.
- **AC-08.3** Given anonim; When membuka route terlindungi; Then redirect `/login`.

### AC-09 — Foto Produk & Object Storage (UC-M11, v2.4)
- **AC-09.1** Given Pemilik mengunggah JPG 1 MB valid; When simpan; Then object tersimpan dengan key `products/<uuid>.jpg`, thumbnail 400×400 dibuat, `image_url` tampil di katalog POS, dan cache list produk diperbarui.
- **AC-09.2** Given berkas 4 MB; When unggah; Then 413 `FILE_TOO_LARGE` dengan pesan batas 3 MB; pratinjau tidak dibuat; gambar lama tetap.
- **AC-09.3** Given berkas teks berekstensi `.jpg`; When unggah; Then ditolak (magic bytes tidak cocok) dengan pesan "Berkas bukan gambar yang valid."
- **AC-09.4** Given object storage down; When unggah; Then 503 `STORAGE_ERROR` + tombol Coba Lagi; produk tetap dapat disimpan tanpa foto baru.
- **AC-09.5** Given Redis down; When membuka POS; Then produk & foto tetap tampil (cache dilewati) tanpa pesan error ke pengguna.
- **AC-09.6** Given Pemilik menghapus foto; When konfirmasi; Then object dihapus, katalog memakai fallback SVG, `image_key` kosong.

---

## 12. Log Revisi UX & Alasannya

Semua revisi mengacu pada 10 prinsip interaksi di §7.6. Status: **Dokumen** = spesifikasi final (siap dijadikan acuan implementasi); item `[PERLU KONFIRMASI]` menunggu keputusan sebelum dikodekan.

| ID Revisi | Use Case | Revisi (Sebelum → Sesudah) | Alasan (Prinsip UX) | Prioritas | Status |
|---|---|---|---|---|---|
| UX-R01 | UC-P01 Checkout | Keranjang terisi otomatis produk pertama → **keranjang mulai kosong** dengan empty state + CTA "Pilih dari katalog" | Mencegah penjualan tak disengaja; produk yang tidak diinginkan masuk transaksi hanya karena halaman dibuka (error prevention, visibility). Mengubah perilaku default → butuh konfirmasi | High | `[PERLU KONFIRMASI]` |
| UX-R02 | UC-P01 Checkout | Tidak ada cara eksplisit menghapus item (qty 0) → tombol hapus per baris + toast **"Item dihapus" + Urungkan** (5 detik) | Kesalahan umum dikoreksi satu klik, tanpa mengetik ulang (recovery, error prevention) | High | Dokumen |
| UX-R03 | UC-P01 Checkout | Segmen/nama/metode/status selalu default statis → mengingat **pilihan terakhir** pengguna (fallback B2G/DP/transfer), nama anonim menyesuaikan segmen | Mengurangi input berulang; default statis sering tidak cocok dengan konteks berikutnya (efficiency, cognitive load) | Medium | Dokumen |
| UX-R04 | UC-P01 Checkout | Tidak ada proteksi saat meninggalkan halaman → **unsaved-changes modal** (Tetap di Sini / Tinggalkan) + `beforeunload` | Mencegah hilangnya keranjang yang sudah diisi dengan saksama (error prevention) | High | Dokumen |
| UX-R05 | UC-P02 Riwayat POS | Hanya filter status + cari → tambah **Urutkan**, **Muat 30 Lagi**, hitungan hasil, empty state dengan 2 CTA (Reset / Buat Transaksi) | Daftar panjang butuh scanability; empty state tanpa CTA adalah dead-end (cognitive load, no dead-end) | Medium | Dokumen |
| UX-R06 | UC-E01 Scan OCR | Hanya unggah berkas / nota contoh → tambah **Ambil Foto** (kamera ponsel) + batas format/ukuran tampil sebelum memilih | Kasir memakai ponsel; kamera menghemat langkah transfer berkas; batas diketahui sebelum upload (efficiency, error prevention) | Medium | Dokumen |
| UX-R07 | UC-E02 Simpan OCR | Verifikasi hanya penanda kuning tanpa penanda selesai → panel progres **"x/y baris diperiksa"** + checkbox per baris; Simpan terkunci sampai lengkap | Mencegah penyimpanan data setengah diperiksa; progres terlihat jelas (error prevention, visibility). Menjadi syarat simpan → butuh konfirmasi | High | `[PERLU KONFIRMASI]` |
| UX-R08 | UC-E02 Simpan OCR | Error saat simpan mereset sebagian form → **draf + koreksi tetap terisi** saat 409/500; unsaved guard saat menutup | Pengguna tidak mengulang koreksi 5–10 baris karena error teknis (recovery) | Medium | Dokumen |
| UX-R09 | UC-H01 Hitung HPP | Satu form panjang + tombol hitung → **3 bagian accordion** + hitung ulang otomatis + ringkasan *sticky* + peringatan WMA 0 | Mengurangi beban kognitif; hasil selalu terlihat tanpa scroll; perubahan langsung terasa (cognitive load, visibility) | High | Dokumen |
| UX-R10 | UC-H03 Ubah Resep | Pindah resep/menutup halaman tanpa peringatan → konfirmasi "Ada perubahan yang belum disimpan. Tinggalkan?" | Mencegah kehilangan penyesuaian parameter yang sudah dihitung (error prevention) | Medium | Dokumen |
| UX-R11 | UC-D01 Dashboard | Filter tanpa reset/persistensi → **chip filter aktif**, tombol **Reset Filter**, pilihan diingat | Pengguna berulang tidak mengatur ulang; status filter selalu terlihat (efficiency, visibility, consistency) | Medium | Dokumen |
| UX-R12 | UC-D02 Impor XLSX | Langsung impor tanpa template/pratinjau → **Unduh Template** + **pratinjau 3 baris & jumlah baris** sebelum Impor | Kesalahan format kolom terdeteksi sebelum data masuk; mengurangi impor salah massal (error prevention). Butuh aset template → butuh konfirmasi | High | `[PERLU KONFIRMASI]` |
| UX-R13 | UC-A01 Login | Form tanpa fokus/penunjuk → **autofokus email**, petunjuk **Caps Lock**, validasi saat blur, tautan "Lupa kata sandi? Hubungi Pemilik" | Mengurangi salah ketik; mencegah dead-end saat sandi lupa (error prevention, no dead-end) | Medium | Dokumen |
| UX-R14 | Global | Tidak ada aturan interaksi seragam → §7.6 (10 prinsip: focus trap, Esc, label spesifik, skeleton, konsistensi posisi CRUD) + state **Error Boundary** di §7.1 | Konsistensi pola antar modul menurunkan beban belajar; aksesibilitas & label spesifik meningkatkan kejelasan (consistency, accessibility) | High | Dokumen |

### Catatan Pengambilan Keputusan (untuk item `[PERLU KONFIRMASI]`)

| Item | Pilihan A (Disarankan) | Pilihan B | Dampak bila B |
|---|---|---|---|
| **UX-R01** keranjang kosong | Hilangkan auto-add; empty state + CTA. Pro: mencegah salah jual, alur sesuai mental model kasir. Kontra: satu klik tambahan untuk item pertama. | Biarkan auto-add produk pertama. Pro: nol klik untuk kasir yang selalu jual produk pertama. Kontra: risiko transaksi tak sengaja + harus hapus manual. | Bila B: hapus UX-R01 dari revisi; alur lain tetap berlaku. |
| **UX-R07** verifikasi wajib | Simpan terkunci sampai semua baris kuning dicentang. Kontra: bisa terasa memaksa bila nota panjang. | Simpan tetap aktif + peringatan konfirmasi "Ada N baris belum diperiksa". Pro: lebih fleksibel. Kontra: data setengah diperiksa tetap bisa masuk. | Bila B: status `perlu_verifikasi` tetap tersimpan (aturan bisnis tidak berubah), hanya hambatan UI dilepas. |
| **UX-R12** template impor | Sediakan `template-impor-transaksi.xlsx` di `frontend/public/`. Kontra: perlu aset + perawatan. | Tanpa template; hanya panduan kolom di modal. Pro: tanpa aset baru. Kontra: tingkat salah format tetap tinggi. | Bila B: hapus tautan Unduh Template; pratinjau tetap. |

---

## 13. Penutup

Dokumen ini adalah acuan final untuk implementasi dan review. Setiap perubahan scope berikutnya wajib memperbarui tabel RBAC §2, diagram §4, flow §5, dan traceability §8 secara bersamaan agar tidak terjadi drift antara rancangan dan kode.

**Kepatuhan aturan (v3.0):** dokumen ini diselaraskan dengan implementasi per 16 Desember 2026 (Modul F F01–F06 rilis, 18 tabel + 2 view, 9 halaman, AI owner-only, provider LLM kompatibel-OpenAI). Tidak ada file kode aplikasi yang diubah pada pembaruan dokumen ini.


















