# Skenario Alur Sistem & Matriks Pengujian — Penambahan Produk pada Katalog

- **Proyek:** Azrya Batik ERP
- **Cakupan Use Case:** `UC-M04` (Tambah Produk), `UC-M07` / `UC-M11` (Unggah & Kelola Foto Produk Object Storage), `AC-09`
- **Dokumen Acuan:** `docs/USE_CASE_FINAL.md`, `docs/API_CONTRACT_CLEAN_CODE.md`, `docs/PRD.md`
- **Kode Acuan:** `backend/src/routes/product.routes.js`, `backend/src/validators/product.validator.js`, `backend/src/services/product.service.js`, `backend/src/services/storage.js`, `frontend/src/features/inventory/ProductsTab.tsx`, `frontend/src/features/inventory/ProductFormDialog.tsx`, `frontend/src/features/inventory/ProductPhotoField.tsx`, `frontend/src/features/pos/PosProductCatalog.tsx`

---

## BAGIAN 1 — SKENARIO ALUR SISTEM (USE CASE SCENARIO)

### 1. Identitas Skenario
- **Kode & Nama Use Case:** `UC-M04` — Tambah Produk Katalog (terintegrasi dengan `UC-M07` / `UC-M11` Unggah Foto Produk ke Object Storage).
- **Halaman & Endpoint Terkait:**
  - UI Master Katalog: `/inventory` (tab **Produk**, kartu **Master Produk Katalog**) & sinkronisasi ke `/pos` (grid katalog Kasir).
  - API Unggah Foto: `POST /api/v1/products/upload-image` (`multipart/form-data`, field `image`).
  - API Simpan Produk: `POST /api/v1/products` (`application/json`).
- **Aktor Utama:** `Pemilik` (`role: "owner"`) — memiliki akses penuh membuat produk dan mengunggah foto.
- **Aktor yang Dibatasi:**
  - `Kasir` (`role: "cashier"`) — hanya memiliki akses baca (`GET /api/v1/products`); tombol **Tambah Produk** tidak dirender di UI dan pemanggilan langsung ke `POST /api/v1/products` atau `POST /api/v1/products/upload-image` ditolak `403 FORBIDDEN`.
  - `Anonim` (belum login / sesi kedaluwarsa) — ditolak `401 UNAUTHORIZED` dan diarahkan ke `/login`.
- **Tujuan Bisnis:** Mendaftarkan produk batik siap jual beserta kode SKU unik, kategori baku, harga katalog, satuan, stok awal, dan foto produk teroptimasi agar langsung dapat ditransaksikan di layar Kasir (POS) dengan perhitungan HPP/margin yang konsisten.

---

### 2. Prakondisi (*Preconditions*)
1. Pengguna telah login sebagai **Pemilik (`owner`)** dengan cookie sesi `HttpOnly` (`azrya_session`) aktif, `must_change_password = false`, dan token CSRF (`X-CSRF-Token`) valid.
2. Database PostgreSQL aktif dan tabel `products` tersedia.
3. Daftar **4 kategori produk tetap** tersedia di sistem:
   - `Kain Batik Tulis`
   - `Seragam Instansi / ASN`
   - `Selendang`
   - `Tas Etnik`
4. Layanan penyimpanan berkas (`STORAGE_DRIVER=s3` ke Object Storage S3-compatible atau `STORAGE_DRIVER=local`) siap menerima unggahan foto (opsional bila produk disimpan tanpa foto unggahan).

---

### 3. Alur Utama (*Happy Path* — Tambah Produk Lengkap dengan Foto)
1. **Membuka Katalog Master:** Pemilik membuka menu **Master & Kamus Data (`/inventory`)** dan berada pada tab **Produk**.
2. **Membuka Form Tambah:** Pemilik menekan tombol **`+ Tambah Produk`**. Sistem menampilkan modal **`Tambah Produk Katalog`** dengan fokus kursor otomatis pada field **Kode Produk** serta informasi batas foto (*"Format JPG, PNG, atau WEBP · maksimal 3 MB"*).
3. **Mengisi Field Produk:** Pemilik mengisi seluruh field pada form:
   - **Kode Produk (`kode_produk`):** `PRD-BTK-101` *(2–40 karakter, unik case-insensitive)*.
   - **Nama Produk (`nama`):** `Batik Tulis Mega Mendung Cirebon` *(2–160 karakter)*.
   - **Kategori (`kategori`):** memilih `Kain Batik Tulis`.
   - **Satuan (`satuan`):** `lembar` *(1–30 karakter, default `pcs`)*. *(Catatan skema aktual: sistem menggunakan atribut `satuan` & atribut katalog inti tanpa kolom `deskripsi` bebas agar tampilan kokpit POS tetap ringkas).*
   - **Harga Katalog (`harga_katalog`):** `1850000`.
   - **Stok Tersedia (`stok_tersedia`):** `12`.
4. **Mengunggah Foto Produk (`UC-M11`):**
   - Pemilik menekan **`Pilih Foto`** dan memilih berkas `mega-mendung.jpg` (1,2 MB, gambar JPEG asli).
   - Frontend memvalidasi ukuran awal (`≤ 3 MB`) lalu mengirim `POST /api/v1/products/upload-image` beserta header `X-CSRF-Token`.
   - Backend memverifikasi *magic bytes* asli (`FF D8 FF`), dimensi (`≤ 6000×6000 px`), menghapus metadata EXIF (GPS/perangkat), mengonversi gambar utama ke `products/<uuid>.webp` (quality 82) dan membuat thumbnail publik `400×400 px` di `products/thumb/<uuid>.webp` (quality 78).
   - Backend menyimpan cache metadata gambar `img:meta:products/<uuid>.webp` (TTL 24 jam) dan mengembalikan `201 Created` berisi `image_url` thumbnail.
   - Modal menampilkan pratinjau foto secara instan dan tombol berubah menjadi **`Ganti Foto`** serta **`Hapus Foto`**.
5. **Menyimpan Produk (`UC-M04`):**
   - Pemilik menekan tombol **`Simpan Produk`**.
   - Tombol langsung terkunci (`disabled` + indikator loading) selama request berlangsung.
   - Frontend mengirim `POST /api/v1/products` dengan payload `snake_case` (`kode_produk`, `nama`, `kategori`, `harga_katalog`, `satuan`, `stok_tersedia`, `image_url` — tanpa `image_key` dari klien).
   - Backend memvalidasi skema Joi, memastikan `kode_produk` belum terdaftar, memverifikasi keberadaan objek gambar via `HEAD` (`verifyObjectExists`) untuk menurunkan `image_key` secara aman di sisi server, menyimpan baris baru ke tabel `products`, dan meng-invalidasi cache `products:list:*`.
6. **Umpan Balik & Sinkronisasi Lintas Modul:**
   - Backend mengembalikan `201 Created` (`"Produk baru berhasil ditambahkan ke katalog."`).
   - Modal tertutup, muncul Toast sukses **`Produk "Batik Tulis Mega Mendung Cirebon" berhasil ditambahkan ke katalog.`**, tabel Master Produk dimuat ulang, dan event `emitDataSync(['products', 'inventory'])` dipancarkan.
   - Saat Pemilik atau Kasir membuka halaman **Kasir (`/pos`)**, produk baru langsung tampil di grid katalog **4 kolom × 2 baris** lengkap dengan foto thumbnail, kode, nama, harga `Rp1.850.000`, dan stok `12 lembar`.

---

### 4. Alur Alternatif (*Alternative Flows*)

#### A1 — Menambah Produk Tanpa Foto Unggahan
1. Pemilik mengisi seluruh field wajib produk tetapi **tidak mengunggah foto** (`image_url: null`), lalu menekan **`Simpan Produk`**.
2. Backend menyimpan produk dengan `image_key = null` (tanpa objek di storage).
3. Produk berhasil tersimpan (`201 Created`). Pada kartu katalog POS (`/pos`), apabila produk tidak memiliki foto yang dapat dimuat (`!image_url` atau gambar gagal dimuat), area rasio `4:3` menampilkan kotak netral bertuliskan **`Belum ada foto`** beserta ikon `ImageOff` (tanpa *broken image*).
   - *Catatan Temuan QA terhadap Implementasi Aktual:* Di `backend/src/services/product.service.js`, `resolveImageForSave(null)` saat ini mengisi fallback aset statis `'/products/sekar-jagad.svg'` sementara `PosProductCatalog.tsx` menampilkan placeholder **`"Belum ada foto"`** ketika `image_url` bernilai `null`/kosong atau aset gagal dimuat (`onError`). Jika bisnis menghendaki produk baru tanpa unggahan foto langsung menampilkan teks **`"Belum ada foto"`** (bukan SVG motif default), `DEFAULT_IMAGE_URL` sebaiknya diset `null`.

#### A2 — Menambah Produk Tanpa Resep HPP (`HPP estimasi`)
1. Produk baru dibuat melalui form Katalog (karena resep HPP baru dibuat terpisah di menu **Kalkulator HPP `/hpp`**).
2. Saat disimpan, kolom `hpp_unit_snapshot` dan `harga_saran_snapshot` pada hasil query produk bernilai `null`.
3. Di tabel **Master Produk Katalog (`/inventory`)** maupun kartu katalog **Kasir (`/pos`)**, produk otomatis menampilkan badge kuning **`HPP estimasi`**.
4. Jika produk tersebut langsung dijual di POS sebelum dibuatkan resep, sistem menggunakan estimasi HPP sementara (`56% × harga_katalog`) hingga Pemilik menyimpan resep HPP riil.

#### A3 — Membatalkan Pengisian Form Saat Field Sudah Diisi
1. Pemilik telah mengisi sebagian field (mis. Nama Produk dan Harga) lalu menekan tombol **`Batal`**, tombol `×`, atau tombol `Esc`.
2. Sistem membatalkan proses penambahan (dengan konfirmasi perubahan belum disimpan bila *dirty guard* diaktifkan), menutup modal, mengembalikan fokus ke tombol pemicu **`+ Tambah Produk`**, dan memastikan tidak ada request `POST /api/v1/products` yang dikirim. Saat modal dibuka kembali, seluruh field kembali ke keadaan kosong default.

---

### 5. Alur Pengecualian (*Exception Flows*)

| Kode | Kondisi Pemicu | Respons Sistem (UI & Backend) |
|---|---|---|
| **E1** | **Input tidak valid** (field wajib kosong, kode < 2 / > 40 karakter, kategori di luar 4 opsi, harga ≤ 0, stok negatif, atau format non-angka) | Validasi inline saat `blur` dan `submit` menahan pengiriman request, menampilkan pesan error spesifik di bawah field, dan memindahkan fokus ke field tidak valid pertama. Bila menembus API, backend menolak `400 VALIDATION_ERROR` beserta `errors: [{ field, message }]`. |
| **E2** | **Kode produk / SKU duplikat** (mis. `PRD-BTK-01` atau `prd-btk-01` sudah ada) | Backend menolak penyimpanan (`409 CONFLICT` pada constraint unik DB / `400 VALIDATION_ERROR` pada pre-check `LOWER(kode_produk)`). Modal tetap terbuka, seluruh isian lain termasuk foto yang sudah terunggah **tidak hilang**, pesan error tampil jelas agar Pemilik cukup mengganti kode produk. |
| **E3** | **Gagal unggah foto — Ukuran > 3 MB** | Ditolak segera di klien sebelum upload (atau oleh Multer/decoder di backend dengan `413 FILE_TOO_LARGE`: *"Ukuran berkas melebihi batas maksimal 3 MB."*). Pratinjau tidak diganti, form produk tetap utuh. |
| **E4** | **Gagal unggah foto — Format palsu / non-gambar** (mis. file teks/PDF/script diganti nama menjadi `motif.jpg`) | Backend memeriksa *magic bytes* buffer (`sniffImage`). Karena header bukan JPEG/PNG/WEBP asli, backend menolak `415 UNSUPPORTED_MEDIA_TYPE` (*"Format berkas tidak didukung atau bukan gambar JPG/PNG/WEBP asli."* / sesuai AC-09.3). File tidak disimpan ke storage. |
| **E5** | **Layanan Object Storage bermasalah (`down`)** | `POST /api/v1/products/upload-image` mengembalikan `503 STORAGE_ERROR` (*"Layanan penyimpanan berkas sedang tidak tersedia."*) tanpa membocorkan URL bucket/kredensial S3 di log maupun response. Pemilik dapat memilih unggah ulang (**Coba Lagi**) atau tetap menekan **`Simpan Produk`** untuk menyimpan produk tanpa foto baru (`resolveImageForSave` bersifat *fail-safe*). |
| **E6** | **Redis cache tidak aktif (`down`)** | Penyimpanan metadata gambar (`img:meta:*`) dan invalidasi cache (`products:list:*`) dijalankan secara *fail-open* (`.catch(() => ...)`). Produk tetap tersimpan di PostgreSQL (`201 Created`) dan tetap tampil di Katalog & POS langsung dari DB tanpa pesan error ke pengguna (`AC-09.5`). |
| **E7** | **Klik tombol Simpan 2× cepat (*Double Submit*)** | Saat klik pertama, state `isSubmitting = true` langsung menonaktifkan (`disabled`) tombol **`Simpan Produk`**, **`Batal`**, dan **`Pilih Foto`** hingga respons diterima. Jika dua request identik tetap masuk konkuren ke DB, constraint unik `kode_produk` (`23505`) menahan duplikasi dengan `409 CONFLICT` sehingga hanya **1 baris produk** yang tercipta. |
| **E8** | **Akses tidak berwenang (`401` / `403` / CSRF)** | - **Kasir (`cashier`):** mencoba `POST /api/v1/products` → ditolak `403 FORBIDDEN` tanpa perubahan DB.<br>- **Tanpa sesi / cookie kedaluwarsa:** ditolak `401 UNAUTHORIZED` dan UI mengarahkan pengguna ke `/login`.<br>- **Tanpa / salah `X-CSRF-Token`:** ditolak `403 FORBIDDEN` oleh middleware CSRF. |

---

### 6. Pascakondisi (*Postconditions*)
1. **Database PostgreSQL:** Bertambah 1 baris baru di tabel `products` dengan `id` UUID v4, `data_origin = 'ASLI'`, `stok_tersedia` sesuai input, serta `image_key = 'products/<uuid>.webp'` dan `image_url` menunjuk ke thumbnail WEBP (atau `image_key = null` jika tanpa foto unggahan). Belum ada baris di `hpp_recipes` sehingga `hpp_unit_snapshot` terhitung `null` (`HPP estimasi`).
2. **Object Storage:** Tersimpan sepasang file WEBP bebas EXIF (`products/<uuid>.webp` dan `products/thumb/<uuid>.webp` ukuran `400×400 px`) dengan nama berbasis UUID (nama file asli pengguna tidak pernah dipakai demi mencegah *path traversal* / kebocoran info).
3. **Redis Cache:** Metadata gambar tersimpan pada key `img:meta:products/<uuid>.webp` (TTL 24 jam) dan seluruh cache daftar produk `products:list:*` ter-invalidasi setelah DB commit.
4. **Sinkronisasi Katalog & POS:** Event `dataSync` memicu penyegaran data; produk baru langsung tersedia pada pencarian, filter kategori, dan grid katalog **4×2 (8 kartu/halaman)** di halaman Kasir (`/pos`), serta muncul pada dropdown **Produk Tujuan** di Kalkulator HPP (`/hpp`).
5. **Audit Trail (`audit_logs`):** Aktivitas penambahan produk tercatat dengan `action = 'product.create'`, `entity_type = 'product'`, `entity_id = <product.id>`, `actor_id = <owner.id>` (ditampilkan sebagai **Nama Pemilik + badge `Pemilik`**, bukan `"Sistem"`), `before_json = null`, dan `after_json` memuat snapshot produk baru.
   - *Catatan Temuan QA terhadap Implementasi Aktual:* UI `frontend/src/lib/auditFormatter.ts` sudah siap memformat `'product.create'` → badge hijau **`"Tambah Produk"`**, namun `backend/src/services/product.service.js` saat ini belum memanggil `writeAuditLog` saat `createProduct`. Skenario uji `TC-PRD-15` di bawah dirancang untuk menangkap dan memverifikasi keterlacakan ini.

---

## BAGIAN 2 — MATRIKS SKENARIO PENGUJIAN (BLACK-BOX TEST CASES)

| ID Skenario | Kategori | Nama Skenario | Data Uji Konkret | Langkah Pengujian | Hasil Diharapkan (UI & API) |
|---|---|---|---|---|---|
| **TC-PRD-01** | Positif | Tambah produk valid lengkap dengan foto JPG ≤ 3 MB | Login: `owner`<br>`kode_produk`: `"PRD-BTK-201"`<br>`nama`: `"Batik Tulis Mega Mendung Cirebon"`<br>`kategori`: `"Kain Batik Tulis"`<br>`satuan`: `"lembar"`<br>`harga_katalog`: `1850000`<br>`stok_tersedia`: `10`<br>Foto: `mega-mendung.jpg` (1,1 MB, JPEG valid) | 1. Buka `/inventory` tab **Produk**, klik **`+ Tambah Produk`**.<br>2. Isi seluruh field dengan data uji.<br>3. Klik **`Pilih Foto`**, pilih `mega-mendung.jpg`, tunggu pratinjau muncul.<br>4. Klik **`Simpan Produk`**.<br>5. Buka halaman **`/pos`** dan cari `"Mega Mendung"`. | - **API Upload:** `201 Created`, mengembalikan `image_key: "products/<uuid>.webp"` & `image_url: ".../products/thumb/<uuid>.webp"`, `mime_type: "image/webp"`.<br>- **API Create:** `201 Created` (`code: "OK"`), produk tersimpan di DB.<br>- **Storage:** Thumbnail `400×400` WEBP terbentuk & bebas EXIF.<br>- **UI:** Toast sukses tampil, modal tertutup, produk tampil di tabel Katalog & di grid 4×2 POS lengkap dengan foto. |
| **TC-PRD-02** | Positif | Tambah produk valid tanpa mengunggah foto | Login: `owner`<br>`kode_produk`: `"PRD-SLD-202"`<br>`nama`: `"Selendang Sutra Motif Buketan"`<br>`kategori`: `"Selendang"`<br>`satuan`: `"pcs"`<br>`harga_katalog`: `680000`<br>`stok_tersedia`: `15`<br>Foto: *(dikosongkan)* | 1. Buka modal **`Tambah Produk Katalog`**.<br>2. Isi semua field wajib tanpa memilih foto.<br>3. Klik **`Simpan Produk`**.<br>4. Periksa kartu produk di halaman **`/pos`**. | - **API Create:** `201 Created`, `data.product.image_key` bernilai `null`.<br>- **UI POS:** Kartu produk tampil rapi tanpa *broken image*; area gambar menampilkan placeholder **`"Belum ada foto"`** (atau fallback visual bersih sesuai konfigurasi `DEFAULT_IMAGE_URL`, lihat *Temuan QA* pada Alur A1). |
| **TC-PRD-03** | Integrasi | Tambah produk baru tanpa resep HPP menampilkan penanda `HPP estimasi` | Produk baru dari `TC-PRD-02` (`PRD-SLD-202`, belum memiliki resep di `/hpp`) | 1. Setelah produk `PRD-SLD-202` tersimpan, amati kolom **HPP** pada tabel `/inventory`.<br>2. Buka `/pos`, cari `PRD-SLD-202`, amati badge pada kartu produk.<br>3. Masukkan item ke keranjang POS. | - **API `GET /api/v1/products`:** `hpp_unit_snapshot: null`, `harga_saran_snapshot: null`.<br>- **UI Katalog & POS:** Tampil badge kuning **`HPP estimasi`** pada baris tabel katalog dan sudut kanan kartu katalog POS.<br>- **POS Checkout:** Item tetap dapat ditransaksikan menggunakan estimasi HPP (56% harga katalog) sampai resep HPP dibuat. |
| **TC-PRD-04** | Negatif | Validasi field wajib kosong (Kode, Nama, Kategori, Satuan, atau Harga kosong) | `kode_produk`: `""`<br>`nama`: `""`<br>`kategori`: `""` *(via API)*<br>`satuan`: `""`<br>`harga_katalog`: `""` | 1. Buka modal **`Tambah Produk Katalog`**.<br>2. Kosongkan `Kode Produk`, `Nama Produk`, `Satuan`, dan `Harga Katalog`.<br>3. Klik **`Simpan Produk`**.<br>4. Kirim juga payload kosong langsung ke `POST /api/v1/products`. | - **UI:** Request HTTP tidak dikirim; muncul pesan inline **`"Kolom ini wajib diisi."`** di bawah masing-masing field kosong; fokus kursor otomatis pindah ke `product-kode_produk`.<br>- **API:** Menolak dengan `400 VALIDATION_ERROR` dan array `errors[{ field, message }]`; tidak ada baris baru di DB. |
| **TC-PRD-05** | Boundary | Nilai batas Harga Katalog: `0` dan negatif (`-50000`) | Kasus A: `harga_katalog = -50000`<br>Kasus B: `harga_katalog = 0`<br>(Produk: `"Kain Batik Cap Parang"`, kode `"PRD-BTP-205"`) | 1. Isi form tambah produk dengan `harga_katalog = -50000`, lalu blur / klik **`Simpan Produk`**.<br>2. Ubah `harga_katalog = 0`, amati respons UI & API. | - **Kasus A (`-50000`):** Ditolak di UI (*"Nilai tidak boleh negatif."*) dan di API (`400 VALIDATION_ERROR`).<br>- **Kasus B (`0`):** Sesuai aturan bisnis katalog komersial diharapkan ditolak (`harga_katalog > 0`); *catatan QA: validator aktual saat ini masih memakai `min(0)`, sehingga perlu diperketat ke `> 0` bila produk gratis tidak diizinkan di katalog*. |
| **TC-PRD-06** | Boundary | Nilai batas Stok Awal: `0` (valid / stok habis) vs `-1` (ditolak) | Kasus A: `stok_tersedia = 0`, kode `"PRD-TAS-206"` (`"Tas Etnik Kulit Batik"`)<br>Kasus B: `stok_tersedia = -1` | 1. Simpan produk dengan `stok_tersedia = -1` → verifikasi penolakan.<br>2. Ubah `stok_tersedia = 0`, klik **`Simpan Produk`**.<br>3. Cek tampilan kartu `PRD-TAS-206` di `/pos`. | - **Kasus B (`-1`):** Ditolak inline (*"Nilai tidak boleh negatif."*) dan API `400 VALIDATION_ERROR`.<br>- **Kasus A (`0`):** Berhasil disimpan (`201 Created`). Di grid `/pos`, kartu produk tampil dengan badge merah **`Habis`** dan tombol tambah ke keranjang terkunci (`disabled`). |
| **TC-PRD-07** | Boundary | Nilai batas ukuran foto: tepat `3,0 MB` (valid) vs `3,1 MB` & `4,0 MB` (ditolak) | File A: `batik-3mb.jpg` (`3.145.728 bytes` = tepat 3 MB)<br>File B: `batik-3_1mb.jpg` (`3.250.585 bytes`)<br>File C: `batik-4mb.png` (`4.194.304 bytes`) | 1. Pada modal Tambah Produk, unggah File B (`3,1 MB`) dan File C (`4 MB`) via UI & via `POST /api/v1/products/upload-image`.<br>2. Unggah File A (tepat `3,0 MB`). | - **File B & C (> 3 MB):** Ditolak di UI dengan pesan batas 3 MB tanpa mengubah pratinjau; di API ditolak `413 FILE_TOO_LARGE` (`code: "FILE_TOO_LARGE"`, *"Ukuran berkas melebihi batas maksimal 3 MB."*).<br>- **File A (tepat 3 MB):** Berhasil diunggah (`201 Created`) dan pratinjau tampil normal. |
| **TC-PRD-08** | Negatif | Kode produk / SKU duplikat (termasuk beda huruf besar/kecil) | Kode eksisting di DB: `"PRD-BTK-01"`<br>Input uji: `"prd-btk-01"`<br>`nama`: `"Seragam Batik ASN Motif Kawung"` | 1. Buka modal **`Tambah Produk Katalog`**.<br>2. Isi seluruh field valid dan unggah foto valid, tetapi isi `Kode Produk` dengan `"prd-btk-01"`.<br>3. Klik **`Simpan Produk`**. | - **API:** Menolak penyimpanan karena kode sudah terdaftar (`409 CONFLICT` pada constraint DB / `400 VALIDATION_ERROR` pada pre-check service: *"Kode produk 'prd-btk-01' sudah terdaftar. Gunakan kode produk lain."*).<br>- **UI:** Pesan error tampil di modal; modal **tidak tertutup** dan isian nama, harga, stok, serta pratinjau foto **tetap utuh** (tidak ter-reset). |
| **TC-PRD-09** | Keamanan / Negatif | Unggah file teks/script palsu berekstensi `.jpg` (*Magic Bytes Spoofing*) | File `palsu.jpg` berisi teks `<?php echo 1; ?>` atau `"Halo ini file teks"` dengan `Content-Type: image/jpeg` | 1. Pilih file `palsu.jpg` pada field **Foto Produk** (atau kirim via `POST /api/v1/products/upload-image`).<br>2. Amati respons API & cek bucket/folder `uploads/products`. | - **API:** Ditolak `415 UNSUPPORTED_MEDIA_TYPE` (*"Format berkas tidak didukung atau bukan gambar JPG/PNG/WEBP asli."* / sesuai `AC-09.3` *"Berkas bukan gambar yang valid."*).<br>- **Storage & UI:** Tidak ada file yang ditulis ke storage; pratinjau tidak berubah; tampil alert error merah di bawah tombol foto. |
| **TC-PRD-10** | Integrasi / Resiliensi | Simulasi Object Storage `down` saat unggah foto & fallback simpan tanpa foto | `STORAGE_DRIVER=s3` dengan endpoint S3 tidak dapat dihubungi / kredensial bucket diputus<br>Produk: `"Kain Batik Tulis Lasem"`, kode `"PRD-BTK-210"` | 1. Buka modal Tambah Produk, isi data produk `PRD-BTK-210`.<br>2. Pilih foto `lasem.jpg` (800 KB).<br>3. Setelah muncul error unggah, langsung klik **`Simpan Produk`** tanpa foto. | - **Saat Unggah Foto:** API mengembalikan `503 STORAGE_ERROR` (*"Layanan penyimpanan berkas sedang tidak tersedia."*) tanpa membocorkan kredensial/endpoint S3.<br>- **Saat Simpan Tanpa Foto:** `POST /api/v1/products` tetap **berhasil `201 Created`** (`image_key: null`); produk tersimpan aman dan dapat dijual di POS. |
| **TC-PRD-11** | Integrasi / Resiliensi | Simulasi Redis `down` saat tambah produk dan buka katalog POS | Layanan Redis dimatikan (`ECONNREFUSED 127.0.0.1:6379`)<br>Produk: `"Selendang Batik Sogan"`, kode `"PRD-SLD-211"` | 1. Matikan service Redis.<br>2. Tambah produk `PRD-SLD-211` beserta foto valid dan klik **`Simpan Produk`**.<br>3. Buka halaman **`/pos`**. | - **API Create & Upload:** Tetap **`201 Created`** (operasi cache `img:meta:*` dan invalidasi `products:list:*` dilewati secara *fail-open*).<br>- **UI POS:** Daftar produk dimuat langsung dari PostgreSQL; produk `PRD-SLD-211` beserta fotonya tampil di grid 4×2 POS **tanpa banner/toast error** ke pengguna (`AC-09.5`). |
| **TC-PRD-12** | Boundary / Konkurensi | Klik tombol **`Simpan Produk`** berulang kali secara cepat (*Double Submit*) | `kode_produk`: `"PRD-ASN-212"`<br>`nama`: `"Seragam Batik Korpri / ASN"`<br>`kategori`: `"Seragam Instansi / ASN"`<br>`harga_katalog`: `415000`, `stok_tersedia`: `40` | 1. Isi seluruh form dengan data valid (gunakan *network throttling* `Slow 3G` di DevTools).<br>2. Klik tombol **`Simpan Produk`** 3–5 kali berturut-turut dengan cepat. | - **UI:** Sejak klik pertama, tombol **`Simpan Produk`** langsung `disabled` dan menampilkan spinner loading sehingga hanya 1 request yang dikirim dari browser.<br>- **Database:** Tepat **1 baris** produk dengan kode `PRD-ASN-212` yang tersimpan di tabel `products` (tidak ada duplikat). |
| **TC-PRD-13** | Keamanan | RBAC: Akun `Kasir` mencoba akses UI tambah produk & tembak langsung API `POST /products` | Login: `cashier` (`kasir@azryabatik.id`) + cookie sesi & `X-CSRF-Token` valid | 1. Login sebagai `Kasir`, periksa halaman `/inventory` (jika dapat diakses) untuk mencari tombol **`+ Tambah Produk`**.<br>2. Kirim request langsung `POST /api/v1/products` dan `POST /api/v1/products/upload-image` menggunakan cookie sesi `Kasir`. | - **UI:** Tombol **`+ Tambah Produk`**, **`Ubah`**, dan **`Hapus Produk`** tidak dirender (`canWrite = false`).<br>- **API:** Kedua endpoint menolak dengan **`403 FORBIDDEN`** (`code: "FORBIDDEN"`); tidak ada data produk atau file gambar yang tersimpan. |
| **TC-PRD-14** | Keamanan | Autentikasi & CSRF: Akses tanpa sesi (`Anonim`), tanpa CSRF, dan injeksi `image_key` | Kasus A: Tanpa cookie `azrya_session`<br>Kasus B: Cookie `owner` valid tetapi tanpa header `X-CSRF-Token`<br>Kasus C: Payload menyertakan `"image_key": "products/../../etc/passwd"` | 1. Buka `/inventory` tanpa login di tab *incognito*, dan panggil `POST /api/v1/products` tanpa cookie.<br>2. Panggil `POST /api/v1/products` dengan cookie `owner` tanpa `X-CSRF-Token`.<br>3. Panggil `POST /api/v1/products` lengkap dengan field terlarang `image_key`. | - **Kasus A:** Browser otomatis redirect ke `/login`; API mengembalikan **`401 UNAUTHORIZED`**.<br>- **Kasus B:** API menolak **`403 FORBIDDEN`** (proteksi CSRF).<br>- **Kasus C:** Validator Joi (`IMAGE_KEY_FORBIDDEN`) menolak dengan **`400 VALIDATION_ERROR`** (*"image_key hanya diisi sistem lewat endpoint unggah gambar, bukan dari payload klien."*). |
| **TC-PRD-15** | Integrasi / Audit | Keterlacakan Audit Trail setelah Pemilik menambahkan produk baru | Login: `owner` (`Nama: "Pemilik Azrya"`)<br>Produk baru: `"Batik Tulis Sido Mukti"`, kode `"PRD-BTK-215"` | 1. Login sebagai `Pemilik`, tambahkan produk `PRD-BTK-215` hingga sukses (`201`).<br>2. Buka menu **Laporan (`/dashboard`)** → klik tab **`Audit Trail`**.<br>3. Klik tombol **`Detail`** pada baris log paling atas. | - **API `GET /api/v1/audit-logs`:** Mengembalikan entri terbaru dengan `action: "product.create"`, `entity_type: "product"`, `actor_id: <owner.id>`, `actor_name: "Pemilik Azrya"`, `actor_role: "owner"`.<br>- **UI Audit Trail:** Kolom Pengguna menampilkan **Nama Pemilik + badge `Pemilik`** (bukan `"Sistem"`), Aksi berbadge hijau **`Tambah Produk`**, Entitas **`Produk` (`PRD-BTK-215`)**, dan rincian harga/stok terbaca rapi tanpa JSON mentah. *(Catatan QA: pastikan `writeAuditLog` telah dipasang pada `productService.createProduct` agar test case ini lulus).* |
