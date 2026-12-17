# DATABASE.md — Spesifikasi PostgreSQL Azrya Batik ERP

**Proyek:** Azrya Batik ERP — Tim A26-CS087 (WastraTech Dynamics)
**Versi:** 1.1 | **Tanggal:** 16 Desember 2026
**Database:** PostgreSQL 15+ (satu-satunya database operasional)
**Implementasi:** `backend/database/migrations/001..010` + `backend/database/seeds/seed.js`
**Skala data:** **18 tabel + 2 view** (15 tabel inti + `sales_returns`, `sales_return_items`, `transaction_payments`)
**Dokumen terkait:** `PRD.md` §7, `USE_CASE_FINAL.md` §1.2/§2.1, `API_CONTRACT_CLEAN_CODE.md` §3/§4, `SECURITY_DESIGN_AUDIT.md` §6.

---

## 1. Ringkasan & Keputusan Desain

| Keputusan | Alasan |
|---|---|
| **PostgreSQL-only** | Menghapus dual-DB (MySQL/XAMPP) dan penerjemah placeholder yang rapuh; satu dialek SQL, satu jalur migrasi, satu perilaku transaksi. |
| **Migration-first** | Skema dikelola `backend/database/migrations` (up/down, transaksional, advisory lock). Tidak ada perubahan skema manual di produksi. |
| **UUID v4 (`gen_random_uuid()`)** | ID tidak dapat diprediksi, aman untuk URL/API, konsisten dengan DTO. |
| **`NUMERIC(15,2)` uang, `NUMERIC(15,3)` kuantitas** | Menghindari galat floating point; pembulatan eksplisit di aplikasi. |
| **`TIMESTAMPTZ` + `Asia/Jakarta`** | Waktu disimpan UTC, ditampilkan WIB; view mengonversi ke WIB. |
| **`JSONB` untuk payload audit/AI** | `hasil_json`, `koreksi_pengguna`, `isi_json`, `before_json`, `after_json` adalah snapshot dokumen, bukan entitas relasional. |
| **Enum PostgreSQL** | `role`, `data_origin`, `status_bayar`, `sumber`, `status_verifikasi`, `target`, `model_config`, `status` insight memiliki domain nilai tertutup. |
| **Zero Sensitive Data** | Tidak ada NIK/telepon/rekening/PII pelanggan; nama pelanggan anonim; kolom sensitif impor dibuang sebelum insert. |
| **Tanpa RLS di VPS** | Akses hanya lewat Node (single writer). Bila memakai Supabase, RLS dapat diaktifkan pada migrasi terpisah; lihat `database/supabase/README_SUPABASE.md`. |
| **Idempotensi** | `idempotency_keys` menyimpan `Idempotency-Key` + hash request + respons, unik per user. |
| **Dokumen append-only untuk retur & cicilan** | Retur (`sales_returns`/`sales_return_items`) dan pembayaran (`transaction_payments`) tidak menimpa transaksi asli, sehingga histori pembukuan tetap utuh dan dapat diaudit (UC-F03/F04). |

**Konvensi penamaan:** `snake_case`; tabel plural; FK `<entitas>_id`; indeks `idx_<tabel>_<kolom>`; constraint `chk_|uq_|fk_`; view `v_`.

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o{ transactions : "created_by (SET NULL)"
    users ||--o{ expenses : "created_by (SET NULL)"
    users ||--o{ audit_logs : "actor_id (SET NULL)"
    users ||--o{ chat_logs : "user_id (SET NULL)"
    users ||--o{ idempotency_keys : "user_id (SET NULL)"

    products ||--o| hpp_recipes : "1 produk = 1 resep (CASCADE)"
    hpp_recipes ||--|{ hpp_recipe_items : "CASCADE"
    materials ||--o{ hpp_recipe_items : "RESTRICT"
    materials ||--o{ material_prices : "CASCADE"
    expenses ||--o{ material_prices : "SET NULL"
    expenses ||--o{ ocr_logs : "SET NULL"

    products ||--o{ transaction_items : "RESTRICT"
    transactions ||--|{ transaction_items : "CASCADE"
    transactions ||--o{ sales_returns : "RESTRICT (histori asli utuh)"
    sales_returns ||--|{ sales_return_items : "CASCADE"
    transaction_items ||--o{ sales_return_items : "RESTRICT"
    transactions ||--o{ transaction_payments : "CASCADE (cicilan piutang)"

    users {
      uuid id PK
      varchar email UK
      role_enum role
      boolean is_active
      int token_version
    }
    products {
      uuid id PK
      varchar kode_produk UK
      numeric harga_katalog
      numeric stok_tersedia
      varchar image_key
    }
    materials {
      uuid id PK
      varchar kode_bahan UK
      numeric stok_saat_ini
      numeric harga_rata_rata_tertimbang
    }
    transactions {
      uuid id PK
      varchar kode_transaksi UK
      payment_status_enum status_bayar
      uuid created_by FK
      timestamptz created_at
    }
```

Kardinalitas kunci: `users 1—N transactions/expenses/audit_logs/chat_logs/idempotency_keys`; `products 1—0..1 hpp_recipes`; `hpp_recipes 1—N hpp_recipe_items`; `materials 1—N hpp_recipe_items/material_prices`; `expenses 1—N material_prices/ocr_logs`; `transactions 1—N transaction_items/transaction_payments/sales_returns`; `sales_returns 1—N sales_return_items`; `products 1—N transaction_items/sales_return_items`.

**Retur & cicilan (UC-F03/F04):** `sales_returns`/`sales_return_items` adalah **dokumen append-only**; transaksi asli tidak diubah, tetapi `transaction_items.qty` menjadi batas atas retur. `transaction_payments` mencatat setiap cicilan; `transactions.nominal_dibayar`/`sisa_tagihan`/`status_bayar` diperbarui atomik dari Σ pembayaran (sisa 0 → `lunas`).

---

## 3. Analisis Normalisasi & Denormalisasi Terkendali

### 3.1 1NF — Nilai atomik, tanpa repeating group

| Kelompok | Bukti |
|---|---|
| Master (`users`, `products`, `materials`) | Semua kolom skalar; tidak ada kolom berisi daftar/array. |
| Transaksi (`transactions`, `transaction_items`) | Baris item dipisah ke `transaction_items` (bukan array di header). |
| Pengeluaran (`expenses`, `material_prices`, `ocr_logs`) | Rincian belanja dinormalisasi ke `material_prices` (per bahan) dan `ocr_logs` (payload nota). |
| Resep (`hpp_recipes`, `hpp_recipe_items`) | Komposisi bahan per baris di `hpp_recipe_items`. |
| AI (`ai_insights`, `forecasts`, `chat_logs`) | Satu baris = satu hasil; payload terstruktur di `JSONB` hanya untuk dokumen (bukan daftar entitas). |

`JSONB` (`hasil_json`, `koreksi_pengguna`, `isi_json`, `before_json`, `after_json`) adalah **dokumen audit/snapshot**, bukan repeating group relasional; isinya tidak di-join untuk operasi bisnis.

### 3.2 2NF — Tidak ada ketergantungan parsial

Semua tabel memakai **PK tunggal UUID**; tidak ada primary key komposit sehingga tidak mungkin ada atribut yang hanya bergantung pada sebagian PK. Satu-satunya unik komposit adalah `idempotency_keys (user_id, key)`; atribut `request_hash`/`response_json` bergantung pada **seluruh** pasangan tersebut.

### 3.3 3NF — Tidak ada ketergantungan transitif

| Tabel | Bukti |
|---|---|
| `transaction_items` | Menyimpan `product_id` + snapshot (`harga_satuan`, `hpp_snapshot`, `subtotal`); **tidak** menyimpan `nama`/`kategori` produk (dibaca via join saat perlu). |
| `hpp_recipe_items` | Hanya `recipe_id`, `material_id`, qty/susut/celup; nama bahan tidak diduplikasi. |
| `material_prices` | `material_id` + `expense_id` + nilai beli; nama toko hanya di `expenses`. |
| `expenses` | Tidak menyimpan nama bahan; relasi ke bahan melalui `material_prices`. |
| `ocr_logs` | `expense_id` + payload; tidak menyimpan status verifikasi expense (ada di `expenses`). |
| `products` | `kategori` adalah domain nilai (bukan tabel referensi terpisah) karena bersifat enum bisnis tetap; `image_key`/`image_url` bergantung penuh pada produk. |
| `materials` | `harga_rata_rata_tertimbang` adalah agregat turunan `material_prices`; lihat §3.4. |

**Catatan:** kategori produk memakai `CHECK` empat nilai (bukan tabel lookup) karena domain tertutup dan dipakai langsung di DTO/validasi Joi. Kategori bahan/pengeluaran sengaja fleksibel (string tervalidasi panjang) sesuai kebutuhan kustom UMKM.

### 3.4 Controlled Denormalization (sah & terdokumentasi)

| Kolom / agregat | Lokasi | Alasan akuntansi/performa | Aturan sinkronisasi |
|---|---|---|---|
| `hpp_unit_snapshot`, `harga_saran_snapshot` | `products`, `hpp_recipes` | Harga saran/HPP saat resep disimpan tidak boleh berubah ketika WMA berubah | Ditulis saat simpan/ubah resep; **tidak** dihitung ulang otomatis |
| `harga_satuan`, `hpp_snapshot`, `subtotal` | `transaction_items` | Nilai jual & HPP pada saat transaksi adalah bukti pembukuan | Snapshot permanen; edit transaksi membuat snapshot baru |
| `total`, `total_hpp`, `laba_kotor`, `nominal_dibayar`, `sisa_tagihan` | `transactions` | Header laporan/POS harus stabil dan cepat dibaca | Dihitung server saat create/update; tidak diedit langsung |
| `harga_rata_rata_tertimbang` | `materials` | WMA dipakai HPP dan POS; menghitung ulang setiap request mahal | Dihitung ulang dari seluruh `material_prices` pada setiap mutasi harga/pengeluaran |
| `stok_saat_ini` | `materials`, `stok_tersedia` di `products` | Stok adalah saldo berjalan, bukan turunan yang bisa direkonsiliasi tiap request | Diubah atomik bersama transaksi/pengeluaran; dikoreksi via edit/hapus |
| `confidence`, `perlu_verifikasi` | `ocr_logs` | Bukti hasil mesin saat pemindaian | Imutabel setelah log dibuat; koreksi pengguna disimpan di `koreksi_pengguna` |
| `isi_json`, `before_json`, `after_json` | `ai_insights`, `audit_logs` | Dokumen hasil/jejak tidak boleh berubah | Append-only; tidak di-update |
| `harga_satuan_snapshot`, `hpp_snapshot`, `subtotal_retur` | `sales_return_items` | Nilai retur harus memakai harga/HPP saat transaksi terjadi | Snapshot permanen saat retur dibuat |
| `total_retur`, `total_hpp_retur` | `sales_returns` | Agregat dokumen retur untuk laporan | Dihitung server (Σ baris retur); append-only |

**Prinsip:** snapshot hanya ditulis pada **event bisnis** (transaksi, simpan resep, OCR), tidak pernah dihitung ulang dari master. Agregat berjalan (WMA, stok) dihitung ulang secara terkontrol dan diuji.

---

## 4. Kamus Tabel & Kolom

**Konvensi umum:** semua PK `UUID DEFAULT gen_random_uuid()`; `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`; uang `NUMERIC(15,2)`; kuantitas `NUMERIC(15,3)`. FK memakai `ON UPDATE CASCADE`.

### 4.1 `users`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| nama | VARCHAR(120) | NOT NULL | — | — |
| email | VARCHAR(160) | NOT NULL | — | unik case-insensitive (`uq_users_email_lower`) |
| password_hash | VARCHAR(255) | NOT NULL | — | bcrypt cost 12 |
| role | role_enum | NOT NULL | `cashier` | `owner`/`cashier` |
| is_active | BOOLEAN | NOT NULL | TRUE | — |
| token_version | INTEGER | NOT NULL | 0 | `>= 0`; dinaikkan saat revoke |
| must_change_password | BOOLEAN | NOT NULL | FALSE | wajib ganti sandi login pertama |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL | NOW() | trigger `updated_at` |

### 4.2 `products`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| kode_produk | VARCHAR(40) | NOT NULL | — | UNIQUE |
| nama | VARCHAR(160) | NOT NULL | — | — |
| kategori | VARCHAR(60) | NOT NULL | — | CHECK 4 kategori |
| harga_katalog | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| satuan | VARCHAR(30) | NOT NULL | `pcs` | — |
| stok_tersedia | NUMERIC(15,3) | NOT NULL | 0 | `>= 0` |
| data_origin | data_origin_enum | NOT NULL | `ASLI` | — |
| image_key | VARCHAR(255) | NULL | — | key object storage |
| image_url | TEXT | NULL | — | URL/CDN siap pakai |
| hpp_unit_snapshot | NUMERIC(15,2) | NULL | — | `>= 0`; snapshot |
| harga_saran_snapshot | NUMERIC(15,2) | NULL | — | `>= 0`; snapshot |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL | NOW() | trigger |

### 4.3 `materials`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| kode_bahan | VARCHAR(40) | NOT NULL | — | UNIQUE |
| nama | VARCHAR(160) | NOT NULL | — | — |
| kategori_bahan | VARCHAR(60) | NOT NULL | `operasional` | CHECK panjang ≥ 2 |
| satuan | VARCHAR(30) | NOT NULL | — | — |
| stok_saat_ini | NUMERIC(15,3) | NOT NULL | 0 | `>= 0` |
| stok_minimum | NUMERIC(15,3) | NOT NULL | 0 | `>= 0` |
| harga_rata_rata_tertimbang | NUMERIC(15,2) | NOT NULL | 0 | `>= 0`; agregat WMA |
| data_origin | data_origin_enum | NOT NULL | `ASLI` | — |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL | NOW() | trigger |

### 4.4 `expenses`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| kode_pengeluaran | VARCHAR(40) | NOT NULL | — | UNIQUE |
| tanggal | TIMESTAMPTZ | NOT NULL | — | — |
| toko | VARCHAR(160) | NOT NULL | — | — |
| kategori | VARCHAR(60) | NOT NULL | `operasional` | CHECK panjang ≥ 2 |
| total | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| sumber | expense_source_enum | NOT NULL | `manual` | CHECK `manual`/`ocr` |
| status_verifikasi | verification_status_enum | NOT NULL | `terverifikasi` | — |
| bukti_key | VARCHAR(255) | NULL | — | privat |
| bukti_url | VARCHAR(255) | NULL | — | legacy/presigned |
| data_origin | data_origin_enum | NOT NULL | `ASLI` | — |
| created_by | UUID | NULL | — | FK users **ON DELETE SET NULL** |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.5 `material_prices`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| material_id | UUID | NOT NULL | — | FK materials **CASCADE** |
| expense_id | UUID | NULL | — | FK expenses **SET NULL** |
| tanggal | TIMESTAMPTZ | NOT NULL | — | — |
| harga_per_satuan | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| qty_beli | NUMERIC(15,3) | NOT NULL | — | `> 0` |
| sumber | expense_source_enum | NOT NULL | `manual` | `manual`/`ocr`/`seed` |
| data_origin | data_origin_enum | NOT NULL | `ASLI` | — |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.6 `hpp_recipes`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| product_id | UUID | NOT NULL | — | FK products **CASCADE**, UNIQUE (1 produk = 1 resep) |
| nama_resep | VARCHAR(160) | NOT NULL | — | — |
| yield_qty | NUMERIC(10,3) | NOT NULL | 1 | `> 0` |
| m_target | NUMERIC(5,4) | NOT NULL | 0.4 | `0..0.95` |
| m_canting | NUMERIC(10,3) | NOT NULL | 0 | `>= 0` |
| u_canting / u_warna / u_lorod | NUMERIC(15,2) | NOT NULL | 0 | `>= 0` |
| biaya_energi / biaya_kemasan | NUMERIC(15,2) | NOT NULL | 0 | `>= 0` |
| nilai_perolehan / nilai_sisa | NUMERIC(15,2) | NOT NULL | 0 | `>= 0`; CHECK `nilai_sisa <= nilai_perolehan` |
| umur_pakai | NUMERIC(10,2) | NOT NULL | 1 | `> 0` |
| alokasi_alat | NUMERIC(10,4) | NOT NULL | 0 | `>= 0` |
| hpp_unit_snapshot / harga_saran_snapshot | NUMERIC(15,2) | NOT NULL | 0 | `>= 0`; snapshot |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL | NOW() | trigger |

### 4.7 `hpp_recipe_items`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| recipe_id | UUID | NOT NULL | — | FK hpp_recipes **CASCADE** |
| material_id | UUID | NOT NULL | — | FK materials **RESTRICT** (409) |
| pemakaian_qty | NUMERIC(15,3) | NOT NULL | — | `>= 0` |
| susut_persen | NUMERIC(5,2) | NOT NULL | 0 | `0..99.99` |
| jumlah_celup | INTEGER | NOT NULL | 1 | `>= 1` |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

---

### 4.8 `transactions`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| kode_transaksi | VARCHAR(40) | NOT NULL | — | UNIQUE |
| tanggal | TIMESTAMPTZ | NOT NULL | — | — |
| pelanggan_tipe | VARCHAR(60) | NOT NULL | `B2C` | CHECK panjang ≥ 2 |
| nama_pelanggan_anonim | VARCHAR(120) | NOT NULL | — | tanpa PII |
| total | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| total_hpp | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| laba_kotor | NUMERIC(15,2) | NOT NULL | — | boleh negatif (below HPP) |
| metode_bayar | VARCHAR(60) | NOT NULL | `transfer` | CHECK panjang ≥ 2 |
| status_bayar | payment_status_enum | NOT NULL | `lunas` | `lunas`/`dp`/`belum_bayar` |
| nominal_dibayar | NUMERIC(15,2) | NOT NULL | 0 | `>= 0`, `<= total` |
| sisa_tagihan | NUMERIC(15,2) | NOT NULL | 0 | `>= 0`, `<= total` |
| tanggal_bayar | TIMESTAMPTZ | NULL | — | — |
| tanggal_jatuh_tempo | DATE | NULL | — | wajib untuk DP/belum (validasi app) |
| data_origin | data_origin_enum | NOT NULL | `ASLI` | — |
| created_by | UUID | NULL | — | FK users **SET NULL** |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | ownership 24 jam |

### 4.9 `transaction_items`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| transaction_id | UUID | NOT NULL | — | FK transactions **CASCADE** |
| product_id | UUID | NOT NULL | — | FK products **RESTRICT** (409) |
| qty | NUMERIC(15,3) | NOT NULL | — | `> 0` |
| harga_satuan | NUMERIC(15,2) | NOT NULL | — | `>= 0`; snapshot |
| hpp_snapshot | NUMERIC(15,2) | NOT NULL | — | `>= 0`; snapshot |
| subtotal | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.10 `ocr_logs`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| expense_id | UUID | NULL | — | FK expenses **SET NULL** |
| hasil_json | JSONB | NOT NULL | — | payload OCR |
| confidence | NUMERIC(5,2) | NOT NULL | 0 | `0..100` |
| perlu_verifikasi | BOOLEAN | NOT NULL | TRUE | — |
| model_config | ocr_model_config_enum | NOT NULL | `config_a_tesseract` | — |
| koreksi_pengguna | JSONB | NULL | — | snapshot koreksi |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.11 `ai_insights`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| periode | VARCHAR(40) | NOT NULL | — | — |
| prompt_version | VARCHAR(40) | NOT NULL | — | — |
| isi_json | JSONB | NOT NULL | — | ringkasan, sorotan, risiko, rekomendasi |
| is_fallback | BOOLEAN | NOT NULL | FALSE | — |
| status | insight_status_enum | NOT NULL | `success` | `success`/`fallback` |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.12 `forecasts`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| target | forecast_target_enum | NOT NULL | — | 3 target |
| kategori_produk | VARCHAR(80) | NOT NULL | — | — |
| periode | VARCHAR(40) | NOT NULL | — | — |
| nilai_prediksi | NUMERIC(15,2) | NOT NULL | — | — |
| stok_pengaman / rekomendasi_order | NUMERIC(15,2) | NOT NULL | 0 | `>= 0` |
| `mae` / `rmse` | NUMERIC(16,4) | NOT NULL | 0 | `>= 0`; diperlebar migrasi 009 (error target penjualan dalam Rupiah) |
| model_version | VARCHAR(60) | NOT NULL | — | — |
| data_origin | data_origin_enum | NOT NULL | `SINTETIS` | — |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.13 `chat_logs`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| user_id | UUID | NULL | — | FK users **SET NULL** |
| pertanyaan | TEXT | NOT NULL | — | CHECK panjang ≥ 2 |
| intent_terdeteksi | VARCHAR(80) | NOT NULL | — | — |
| jawaban | TEXT | NOT NULL | — | — |
| sumber_rag | VARCHAR(160) | NULL | — | — |
| ditolak_luar_konteks | BOOLEAN | NOT NULL | FALSE | — |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.14 `sales_returns` (UC-F03, migrasi 007)
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| kode_retur | VARCHAR(40) | NOT NULL | — | UNIQUE, format `RET-YYYY-xxxxxx` |
| transaction_id | UUID | NOT NULL | — | FK transactions **RESTRICT** (histori asli tidak boleh ikut terhapus) |
| tanggal | TIMESTAMPTZ | NOT NULL | — | tanggal dokumen retur (periode laporan) |
| alasan | VARCHAR(255) | NOT NULL | — | CHECK panjang trim ≥ 3 |
| total_retur | NUMERIC(15,2) | NOT NULL | — | `>= 0`; Σ subtotal_retur |
| total_hpp_retur | NUMERIC(15,2) | NOT NULL | — | `>= 0`; Σ (qty_retur × hpp_snapshot) |
| created_by | UUID | NULL | — | FK users **SET NULL** |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | append-only |

### 4.15 `sales_return_items` (UC-F03, migrasi 007)
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| return_id | UUID | NOT NULL | — | FK sales_returns **CASCADE** |
| transaction_item_id | UUID | NOT NULL | — | FK transaction_items **RESTRICT**; sisa qty dihitung dari Σ qty_retur per item |
| product_id | UUID | NOT NULL | — | FK products **RESTRICT** |
| qty_retur | NUMERIC(15,3) | NOT NULL | — | `> 0`; validasi aplikasi `qty_retur ≤ qty − Σ retur sebelumnya` |
| harga_satuan_snapshot | NUMERIC(15,2) | NOT NULL | — | `>= 0`; snapshot |
| hpp_snapshot | NUMERIC(15,2) | NOT NULL | — | `>= 0`; snapshot |
| subtotal_retur | NUMERIC(15,2) | NOT NULL | — | `>= 0` |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |

### 4.16 `transaction_payments` (UC-F04, migrasi 008)
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| transaction_id | UUID | NOT NULL | — | FK transactions **CASCADE** |
| tanggal_bayar | TIMESTAMPTZ | NOT NULL | — | tanggal cicilan; sinkron ke `transactions.tanggal_bayar` |
| nominal | NUMERIC(15,2) | NOT NULL | — | `> 0`; validasi aplikasi `≤ sisa_tagihan` |
| metode_bayar | VARCHAR(60) | NOT NULL | — | CHECK trim ≥ 2 |
| catatan | VARCHAR(255) | NULL | — | opsional |
| created_by | UUID | NULL | — | FK users **SET NULL** |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | append-only |

### 4.17 `audit_logs`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| actor_id | UUID | NULL | — | FK users **SET NULL** |
| action | VARCHAR(80) | NOT NULL | — | mis. `transaction.delete` |
| entity_type | VARCHAR(60) | NOT NULL | — | `transaction`, `expense`, `user`, … |
| entity_id | UUID | NULL | — | id entitas |
| before_json | JSONB | NULL | — | nilai sebelum |
| after_json | JSONB | NULL | — | nilai sesudah |
| ip | INET | NULL | — | alamat pemanggil |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | append-only |

### 4.18 `idempotency_keys`
| Kolom | Tipe | Null | Default | Constraint |
|---|---|---|---|---|
| id | UUID | NOT NULL | gen_random_uuid() | PK |
| user_id | UUID | NULL | — | FK users **SET NULL** |
| key | VARCHAR(120) | NOT NULL | — | UNIQUE bersama `user_id` |
| request_hash | VARCHAR(64) | NOT NULL | — | deteksi body berbeda |
| status | VARCHAR(20) | NOT NULL | `processing` | CHECK `processing`/`completed` |
| response_status | INTEGER | NULL | — | HTTP respons pertama |
| response_json | JSONB | NULL | — | body respons pertama |
| created_at | TIMESTAMPTZ | NOT NULL | NOW() | — |
| expires_at | TIMESTAMPTZ | NOT NULL | NOW() + 24 jam | pembersihan berkala |

---

## 5. Strategi Indexing, View & Optimasi Query

| Indeks | Alasan / query yang dipercepat |
|---|---|
| `uq_users_email_lower` | Login `LOWER(email)=LOWER($1)`, cegah duplikat kapitalisasi |
| `idx_transactions_tanggal` | Riwayat POS `ORDER BY tanggal DESC`, filter periode |
| `idx_transactions_status`, `idx_transactions_piutang` (partial) | Filter status, daftar DP/belum bayar, dashboard piutang |
| `idx_transactions_origin_tanggal` | Filter provenance + periode (dashboard) |
| `idx_transactions_created_by` | Ownership 24 jam & audit perubahan kasir |
| `idx_trx_items_trx`, `idx_trx_items_product` | Detail transaksi & rekap produk |
| `idx_expenses_created_at`, `idx_expenses_tanggal` | Riwayat pengeluaran (default `created_at DESC`), filter tanggal |
| `idx_expenses_status`, `idx_expenses_origin_tanggal` | Filter verifikasi & provenance |
| `idx_expenses_created_by` | Ownership edit pengeluaran |
| `idx_material_prices_material_tanggal` | Rekalkulasi WMA dari riwayat |
| `idx_materials_stok` | Alert stok (`stok <= minimum`) |
| `idx_products_stok`, `idx_products_kategori` | Katalog POS & stok rendah |
| `idx_hpp_items_recipe/material` | Resep & cek 409 pemakaian bahan |
| `idx_ocr_logs_expense` | Detail hasil OCR per pengeluaran |
| `idx_audit_entity`, `idx_audit_actor_created` | Penelusuran audit per entitas/pelaku |
| `idx_sales_returns_trx`, `idx_sales_returns_tanggal` | Riwayat retur per transaksi & agregasi dashboard per periode |
| `idx_sales_return_items_return`, `idx_sales_return_items_trx_item` | Detail retur & akumulasi qty retur per item |
| `idx_trx_payments_trx` (`transaction_id`, `tanggal_bayar DESC`) | Riwayat cicilan kronologis per transaksi |
| `idx_trx_payments_created_by` | Jejak pencatat pembayaran (audit H-02) |
| `idx_idempotency_expires` (partial) | Bersihkan key `processing` kedaluwarsa |
| `uq_forecasts_scope` (`target`, `periode`, `data_origin`) | Idempotensi UC-D03: UPSERT forecast mengganti baris scope sama, bukan menumpuk; dedup baca `DISTINCT ON (target)` |

**Views:** `v_financial_summary_monthly` (omzet/HPP/laba per bulan WIB + provenance) dan `v_material_stock_alerts` (status stok), keduanya `security_invoker = true`. View menjadi target migrasi agregasi dashboard dari Node ke SQL (P1).

**Daftar tabel yang dikembalikan `GET /dictionary` (18):** `users`, `products`, `materials`, `material_prices`, `expenses`, `hpp_recipes`, `hpp_recipe_items`, `transactions`, `transaction_items`, `ocr_logs`, `ai_insights`, `forecasts`, `chat_logs`, `sales_returns`, `sales_return_items`, `transaction_payments`, `audit_logs`, `idempotency_keys`.

**Pola query:** pagination `WHERE ... ORDER BY tanggal DESC LIMIT $1 OFFSET $2`; total dihitung terpisah; filter memakai indeks komposit; struk/laporan membaca snapshot tanpa join master.

---

## 6. Alur Migration, Seeding & Rollback

| Urutan | File | Isi |
|---|---|---|
| 001 | `001_extensions_and_types.sql` | fungsi `set_updated_at`, 8 enum |
| 002 | `002_core_tables.sql` | `users`, `products`, `materials`, `expenses`, `material_prices` |
| 003 | `003_operational_and_ai_tables.sql` | `hpp_recipes/items`, `transactions/items`, `ocr_logs`, `ai_insights`, `forecasts`, `chat_logs` |
| 004 | `004_audit_and_idempotency.sql` | `audit_logs`, `idempotency_keys` |
| 005 | `005_indexes_and_constraints.sql` | indeks, trigger `updated_at`, unique email |
| 006 | `006_views.sql` | 2 view `security_invoker` |
| 007 | `007_sales_returns.sql` | `sales_returns`, `sales_return_items` + indeks UC-F03 |
| 008 | `008_transaction_payments.sql` | `transaction_payments` + indeks cicilan UC-F04 |
| 009 | `009_forecast_metrics_precision.sql` | `forecasts.mae`/`rmse` → `NUMERIC(16,4)` (cegah overflow SQLSTATE 22003) |
| 010 | `010_forecast_unique_scope.sql` | Bersihkan baris ganda lalu unique index `uq_forecasts_scope (target, periode, data_origin)` untuk UPSERT idempoten UC-D03 |

**Perintah (dari `backend/`):**
```bash
npm run db:migrate          # up semua pending
npm run db:migrate:status   # applied/pending
npm run db:migrate:down     # rollback 1 migrasi
node database/migrate.js down --all   # rollback semua
npm run db:seed             # seed idempoten
npm run db:reset            # down all + seed (dev)
```

**Aturan tim:** migrasi hanya ditambah (append-only); jangan mengubah file yang sudah diterapkan. Setiap migrasi wajib punya bagian `Down` yang setara. Runner memakai transaksi per file dan advisory lock `azrya_batik_migrations`. `seed.js` memakai `ON CONFLICT DO NOTHING` dan upsert akun berdasarkan email.

**Catatan transisi (ditutup pada Revisi 2.5 / T-F8A-03):** seluruh repository backend memakai placeholder `$n`; penerjemah `?`→`$n` (`toPgPlaceholders`) telah dihapus dari `src/config/db.js` dan tidak ada lagi pemakaian. Migrasi/seed memakai `$n` langsung.

---

## 7. Keamanan Database & Backup (IDCloudHost VPS)

1. **Dua user PostgreSQL:** `azrya_migrator` (DDL, dipakai `db:migrate`) dan `azrya_app` (DML-only: SELECT/INSERT/UPDATE/DELETE, tanpa DDL). Runtime memakai `azrya_app`.
2. **Isolasi jaringan:** PostgreSQL `listen_addresses='localhost'`, port `5432` tidak dibuka UFW; akses hanya dari Node di VPS.
3. **TLS:** `PG_SSL=true` bila database di host terpisah; sertifikat diverifikasi bila memungkinkan.
4. **Tanpa secret di repo:** kredensial di `backend/.env` (chmod 600) atau secret manager; `.pgpass` untuk backup.
5. **Backup harian:**
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --file=/backup/azrya_$(date +%F).dump
   ```
   dijalankan via systemd timer dengan `PGPASSFILE=/root/.pgpass` (chmod 600), bukan argumen `-W`/password CLI. Simpan off-site (object storage) + enkripsi; retensi 7–30 hari.
6. **Uji restore** bulanan ke database sementara: `pg_restore --clean --if-exists -d $RESTORE_URL`. RPO/RTO mengikuti PRD §7.4 `[TARGET — PERLU KONFIRMASI]`.
7. **Least privilege tambahan:** revoke `CREATE` pada schema `public` untuk `azrya_app`; audit akses via `pg_stat_activity`/log koneksi.
8. **Privasi:** tidak ada PII pelanggan; `audit_logs.before_json/after_json` tidak boleh memuat password/hash/token; redaksi di application layer.

---

*Dokumen ini adalah single source of truth lapisan data. Perubahan skema wajib melalui migrasi baru + pembaruan dokumen ini dan `ARCHITECTURE.md` §6.*




