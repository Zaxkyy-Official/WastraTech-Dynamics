# API_CONTRACT_CLEAN_CODE.md — Kontrak Backend↔Frontend & Desain Clean Code

**Proyek:** Azrya Batik ERP — Tim A26-CS087 (WastraTech Dynamics)
**Versi Kontrak:** v1.6 (v1.5 + field aditif `target_type`/`unit`/`status` pada `/forecasts` dan dedup 1 kartu per target)
**Tanggal:** 16 Desember 2026
**Sifat:** Dokumen desain. Tidak mengubah source code. Menjadi acuan tunggal bentuk request/response dan konvensi kode.
**Changelog v1.6:** `§3.8` menambah field aditif forecast (`target_type`, `unit`, `status`) dan jaminan dedup `DISTINCT ON (target)` pada `GET /forecasts` + `POST /forecasts/run`; mencatat migrasi `010_forecast_unique_scope.sql` (unique index scope forecast).

---

## 0. Tujuan & Ruang Lingkup

1. **Satu kontrak** untuk semua endpoint `/api/v1` sehingga backend dan frontend tidak menebak bentuk data.
2. **Satu bahasa** untuk error, pagination, tanggal, uang, dan autentikasi.
3. **Desain clean code**: lapisan jelas, arah dependensi satu arah, penamaan konsisten, tanpa logika bisnis di controller/komponen.
4. Menggantikan kontrak tersebar (Swagger manual, Joi, Pydantic, Axios) dengan **OpenAPI sebagai sumber kebenaran**.

---

## 1. Prinsip Kontrak

| # | Prinsip | Aturan |
|---|---|---|
| K1 | **Versioning** | Semua endpoint di `/api/v1`. Perubahan aditif boleh; perubahan breaking wajib `/api/v2`. Alias lama diberi header `Deprecation: true` + `Sunset`. |
| K2 | **Envelope seragam** | Semua respons memakai envelope sukses/error di §2.1. Frontend hanya membaca `code` untuk logika, `message` untuk tampilan. |
| K3 | **Naming** | JSON memakai `snake_case` (sama dengan DB dan Joi). Frontend **tidak** melakukan transformasi nama; tipe TS mengikuti `snake_case` untuk mencegah bug mapping. |
| K4 | **ID** | UUID v4 string. Tidak ada ID numerik baru. |
| K5 | **Tanggal** | `datetime`: ISO 8601 dengan offset (`2026-11-12T14:30:00+07:00`); `date`: `YYYY-MM-DD`. Server menyimpan WIB; klien tidak mengirim zona liar. |
| K6 | **Uang & kuantitas** | Uang: number IDR 2 desimal. Kuantitas: number 3 desimal. Persentase: number 0–100. Tidak ada string berformat `Rp` di payload. |
| K7 | **Nullability** | Field nullable didokumentasikan eksplisit (`string \| null`). Field opsional boleh tidak dikirim saat update; `null` berarti mengosongkan. |
| K8 | **Pagination** | `?page=1&limit=50` (default 50, maks 200). Respons menyertakan `meta.pagination`. |
| K9 | **Sorting** | `?sort=-tanggal,total` (prefix `-` = desc). Whitelist field per endpoint. |
| K10 | **Filtering** | Parameter eksplisit per endpoint (bukan query bebas). Nilai tidak dikenal → 400. |
| K11 | **Idempotensi** | `POST /transactions` dan `POST /expenses` menerima header `Idempotency-Key` (UUID); pengulangan dengan key sama mengembalikan respons pertama. |
| K12 | **Upload** | `multipart/form-data`, field `file`/`image`; respons memuat metadata (§3.9). Batas: gambar produk 3 MB, nota/impor 5 MB. |
| K13 | **Auth** | Sesi = cookie `HttpOnly; Secure; SameSite=Strict`; mutasi wajib header `X-CSRF-Token`. Tidak ada token di `localStorage`. |
| K14 | **Keamanan respons** | Tidak ada stack trace, SQL, path server, atau nama tabel di `message`. Detail teknis hanya di log server dengan `request_id`. |

---

## 2. Kontrak Umum

### 2.1 Envelope Sukses & Error

```json
// Sukses
{ "status": "success", "code": "OK", "message": "Transaksi POS berhasil dicatat.",
  "data": { }, "meta": { "request_id": "9f1c…", "timestamp": "2026-11-12T14:30:00+07:00" } }

// Error
{ "status": "error", "code": "VALIDATION_ERROR", "message": "Data masukan tidak valid.",
  "errors": [ { "field": "toko", "message": "Nama toko wajib diisi." } ],
  "meta": { "request_id": "9f1c…", "timestamp": "2026-11-12T14:30:00+07:00" } }
```

**Aturan:** `status` hanya `"success"`/`"error"`; `code` adalah kode mesin; `errors` hanya pada error validasi/konflik; `data` boleh `null` untuk aksi tanpa payload.

### 2.2 Status HTTP

| HTTP | Dipakai untuk | Contoh kode |
|---|---|---|
| 200 | GET, PUT, PATCH, DELETE (dengan `data`) | `OK` |
| 201 | POST yang membuat entitas | `OK` |
| 400 | Validasi skema/aturan bisnis | `VALIDATION_ERROR` |
| 401 | Kredensial salah / sesi berakhir | `UNAUTHORIZED` |
| 403 | Role/ownership tidak berhak, akun nonaktif | `FORBIDDEN`, `ACCOUNT_INACTIVE` |
| 404 | Entitas/endpoint tidak ada | `NOT_FOUND` |
| 409 | Duplikat atau relasi masih dipakai | `CONFLICT` |
| 413 | Berkas melebihi batas | `FILE_TOO_LARGE` |
| 415 | Format berkas tidak didukung | `UNSUPPORTED_MEDIA_TYPE` |
| 422 | Pelanggaran batas resource (mis. baris impor) | `VALIDATION_ERROR` |
| 429 | Rate limit | `RATE_LIMITED` |
| 500 | Kesalahan tak terduga | `INTERNAL_ERROR` |
| 503 | Dependensi eksternal down | `STORAGE_ERROR`, `AI_UNAVAILABLE` |

### 2.3 Kode Error (satu daftar, dipakai FE & BE)

`VALIDATION_ERROR`, `UNAUTHORIZED`, `ACCOUNT_INACTIVE`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `FILE_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `AI_TIMEOUT`, `AI_QUOTA_EXCEEDED`, `AI_UNAVAILABLE`, `OCR_LOW_CONFIDENCE`, `STORAGE_ERROR`, `INTERNAL_ERROR`.

### 2.4 Autentikasi & Sesi

| Endpoint | Method | Request | Respons |
|---|---|---|---|
| `/auth/login` | POST | `{ email, password }` | `201` + `Set-Cookie: azrya_session=…; HttpOnly; Secure; SameSite=Strict` + `{ user, csrf_token }` |
| `/auth/me` | GET | — | `200 { user }` |
| `/auth/logout` | POST | header `X-CSRF-Token` | `200`, cookie dihapus, `token_version` naik |

Aturan: mutasi (`POST/PUT/PATCH/DELETE`) wajib `X-CSRF-Token`; kegagalan → `403 FORBIDDEN`. `401` selalu memicu pembersihan sesi di frontend.

### 2.5 Pagination, Sorting, Filtering

```json
"meta": { "pagination": { "page": 1, "limit": 50, "total": 320, "total_pages": 7 } }
```

Contoh: `GET /transactions?page=2&limit=50&sort=-tanggal&status_bayar=dp&start_date=2026-11-01&end_date=2026-11-30`.

---

## 3. Kontrak Endpoint

### 3.1 Daftar Endpoint Kanonik

| Domain | Endpoint kanonik | Akses | Catatan |
|---|---|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` | publik / sesi | cookie + CSRF |
| Auth (F02) | `POST /auth/password` | sesi sendiri | wajib sandi lama |
| Dashboard | `GET /dashboard/summary`, `POST /dashboard/upload-data` | owner | impor `.xlsx` |
| Produk | `GET/POST /products`, `GET/PUT/DELETE /products/:id`, `POST /products/upload-image` | baca semua; tulis owner | upload 3 MB |
| Bahan | `GET/POST /materials`, `GET/PUT/DELETE /materials/:id`, `GET /materials/alerts` | baca semua; tulis & alerts owner | `alerts` baca view `v_material_stock_alerts` (UC-F05) |
| Riwayat harga | `GET /materials/:id/prices`, `POST /materials/:id/prices`, `PUT/DELETE /prices/:id` | baca semua; tulis owner | ganti nama dari `/material-prices` |
| HPP | `POST /hpp/calculate`, `GET/POST /hpp/recipes`, `GET/PUT/DELETE /hpp/recipes/:id` | hitung/tulis owner; baca semua | — |
| Transaksi | `GET/POST /transactions`, `GET/PUT/DELETE /transactions/:id`, `PATCH/PUT /transactions/:id/status` | semua; delete owner; edit mengikuti ownership §2.1 USE_CASE | idempotency |
| Retur penjualan | `GET/POST /transactions/:id/returns` | create: owner; baca: semua login | snapshot harga/HPP; append-only |
| Cicilan piutang | `GET/POST /transactions/:id/payments` | create: owner & kasir | idempotency; nominal ≤ sisa |
| Pengguna | `GET/POST /users`, `PUT/DELETE /users/:id`, `PATCH /users/:id/status`, `POST /users/:id/reset-password` | owner | menaikkan `token_version` |
| Audit | `GET /audit-logs` | owner | filter entitas/aksi/pengguna |
| Pengeluaran | `GET/POST /expenses`, `GET/PUT/DELETE /expenses/:id`, `POST /expenses/scan` | semua; delete/approve owner | scan 5 MB |
| Bukti nota | `POST /expenses/:id/receipt`, `GET /expenses/:id/receipt` | pemilik bukti/owner | presigned ≤ 5 mnt |
| AI | `POST /ai/chat`, `GET /ai/chat/history`, `POST /ai/insights/generate`, `GET /ai/insights`, `POST /forecasts/run`, `GET /forecasts` | owner (seluruhnya) | internal-only ke FastAPI |
| Kamus | `GET /dictionary` | semua login | 18 tabel |
| Health | `GET /health` | publik | status minimal |

**Alias deprecated dihapus (T-F8A-03, ARC-03):** `/chat`, `/insights/weekly`, `/forecast/stock`, `/expenses/scan-ocr`, `/material-prices/:id`, dan `/materials/prices/*` **tidak lagi dilayani**. Semua klien hanya memakai endpoint kanonik §3.1; kode `NOT_FOUND` dikembalikan untuk path lama.

### 3.2 `POST /transactions` (UC-P01)

**Request:**
```json
{ "tanggal": "2026-11-12", "pelanggan_tipe": "B2G", "nama_pelanggan_anonim": "Dinas Daerah Probolinggo",
  "metode_bayar": "transfer", "status_bayar": "dp", "nominal_dibayar": 500000,
  "tanggal_bayar": "2026-11-12", "tanggal_jatuh_tempo": "2026-12-12",
  "data_origin": "ASLI", "confirm_below_hpp": false,
  "items": [ { "product_id": "uuid", "qty": 2, "harga_satuan": 350000 } ] }
```
**Respons 201:** `data.transaction` (DTO §4) + `data.warning` opsional `{ below_hpp: true, items: [...] }`.
**Error:** 400 `VALIDATION_ERROR` (field-level, termasuk DP), 404 produk, 409 kode duplikat (retry otomatis), 403, 500.

### 3.3 `POST /expenses/scan` (UC-E01)

Request: multipart `file` ≤ 5 MB (JPG/PNG/WEBP). Respons 200:
```json
{ "ocr_log_id": "uuid", "code": "OK", "confidence": 95.0, "perlu_verifikasi": false,
  "is_fallback": false, "toko": "…", "tanggal": "2026-11-12", "kategori": "bahan_baku",
  "total": 1500000, "items": [ { "nama_bahan": "…", "qty": 20, "satuan": "meter",
  "harga_satuan": 42000, "confidence": 96.0, "perlu_verifikasi": false } ] }
```
Error: 400 format/ukuran, 429, 503 `AI_UNAVAILABLE` (fallback draf tetap 200 dengan `is_fallback: true`).

### 3.4 `POST /expenses` (UC-E02/E03)

Field wajib: `toko`, `kategori`, `total`, `items[]` (`nama_bahan`/`nama_item`, `qty > 0`, `satuan`, `harga_satuan ≥ 0`); opsional `tanggal`, `sumber`, `status_verifikasi`, `bukti_url`, `ocr_log_id`, `koreksi_pengguna`. Respons 201: `{ expense, wma_updates[], created_materials[] }`.

### 3.5 `POST /products/upload-image` (UC-M07/M11)

Request multipart `image` ≤ 3 MB. Respons 201:
```json
{ "image_url": "https://…/products/thumb/uuid.webp", "image_key": "products/uuid.webp",
  "mime_type": "image/webp", "size_bytes": 28411 }
```
Error: 413, 415, 503 `STORAGE_ERROR`.

### 3.6 `POST /dashboard/upload-data` (UC-D02)

Multipart `file` + `data_origin`. Batas: 1 sheet, ≤10.000 baris, ≤30 kolom, dekompresi ≤50 MB. Respons 201:
```json
{ "inserted_rows": 120, "skipped_rows": 3, "dropped_sensitive_fields": 2 }
```
Error: 422 (batas baris/kolom), 415 (format), 400 (tidak ada baris valid).

### 3.7 `POST /hpp/calculate` & `POST /hpp/recipes` (UC-H01/H02)

Request kalkulasi: `yield_qty`, `m_target`, komponen biaya, `items[]` (`material_id` opsional saat preview). Respons: `{ hpp_unit, harga_saran, breakdown: { bb, tkl, bop } }`. Simpan resep → 201 `{ recipe, breakdown }`; 409 bila produk sudah punya resep.

### 3.8 AI (UC-D03–D05)

| Endpoint | Request | Respons |
|---|---|---|
| `POST /ai/chat` | `{ pertanyaan }` (2–1000 char) | `{ chat_log }` + `ditolak_luar_konteks` |
| `POST /ai/insights/generate` | `{ periode, data_origin }` | `{ insight: { isi_json, is_fallback, prompt_version } }` |
| `POST /forecasts/run` | `{ periode, data_origin, lead_time_hari }` | `{ forecasts[] }` |

Error: 429, 503 `AI_UNAVAILABLE`/`AI_TIMEOUT`, fallback deterministik tetap 200 dengan `is_fallback: true`.

**Field tambahan forecast (aditif, v1.6):** setiap item `GET /forecasts` dan `POST /forecasts/run` kini memuat `target_type` (`sales`|`material`), `unit` (`Rp` untuk omzet, `meter`/`kg` untuk bahan), dan `status` (`estimasi_penjualan` | `Habis` | `Perlu Restock` | `Aman`). Target omzet tidak pernah memakai status stok. Respons `POST /forecasts/run` dibaca ulang dari DB dengan dedup `DISTINCT ON (target)` sehingga 1 target = 1 kartu.

**Jaminan kualitas ringkasan mingguan (`azrya-weekly-v4`):** backend memanggil FastAPI `POST /internal/v1/insights`; di sana output LLM di-parse dengan `extract_json_object` (strip blok `thinking`, prioritaskan JSON valid terakhir) lalu divalidasi `is_valid_weekly_insight` (menolak field kosong/placeholder seperti `...`, `N/A`, atau teks < 15 karakter). Bila gagal → 1× retry prompt koreksi → bila tetap gagal dipakai fallback deterministik berbasis angka (`is_fallback: true`, `status: fallback`). Hasil yang gagal validasi **tidak pernah** disimpan ke `ai_insights`, dan backend memvalidasi ulang sebelum `saveAiInsight` (gerbang kedua).

### 3.9 Retur, cicilan, pengguna, audit (UC-F03/F04/F01/F06)

| Endpoint | Request | Respons | Catatan |
|---|---|---|---|
| `POST /transactions/:id/returns` | `{ tanggal, alasan, items:[{ transaction_item_id, qty_retur }] }` | `201 { return }` | owner-only; qty ≤ sisa; stok kembali; transaksi asli utuh |
| `POST /transactions/:id/payments` | `{ tanggal_bayar, nominal, metode_bayar, catatan? }` | `201 { payment, transaction }` | nominal ≤ sisa tagihan; sisa 0 → `lunas`; idempotent |
| `GET /transactions/:id/payments` | — | `200 { payments[] }` | riwayat cicilan kronologis |
| `POST /users` | `{ nama, email, role, password, confirm_password }` | `201 { user }` | owner; email unik; sandi ≥ 10 char |
| `PATCH /users/:id/status` | `{ is_active }` | `200 { user }` | menaikkan `token_version`; akun sendiri ditolak |
| `POST /users/:id/reset-password` | `{ password, confirm_password }` | `200 { user }` | memaksa relogin akun tersebut |
| `POST /auth/password` | `{ current_password, new_password, confirm_password }` | `200 { relogin_required: true }` | sandi lama salah → 401 `current_password_invalid` |
| `GET /audit-logs` | `?entity_type=&action=&actor_id=&page=&limit=` | `200 { logs[], meta.pagination }` | owner; before/after JSON, IP, waktu WIB |

### 3.10 DTO Transport (ringkas)

| DTO | Field kunci |
|---|---|
| `User` | `id, nama, email, role, is_active, must_change_password` |
| `Product` | `id, kode_produk, nama, kategori, harga_katalog, satuan, stok_tersedia, image_url, image_key, hpp_unit_snapshot, harga_saran_snapshot` |
| `Transaction` | `id, kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim, total, total_hpp, laba_kotor, margin_persen, metode_bayar, status_bayar, nominal_dibayar, sisa_tagihan, tanggal_jatuh_tempo, has_return, total_retur, items[]` |
| `TransactionPayment` | `id, tanggal_bayar, nominal, metode_bayar, catatan, created_by` |
| `SalesReturn` | `id, kode_retur, tanggal, alasan, total_retur, total_hpp_retur, items[{ transaction_item_id, qty_retur, subtotal_retur }]` |
| `Expense` | `id, kode_pengeluaran, tanggal, toko, kategori, total, sumber, status_verifikasi, bukti_key, items[]` |
| `Recipe` | `id, product_id, nama_resep, yield_qty, m_target, hpp_unit_snapshot, harga_saran_snapshot, items[]` |
| `Forecast` | `id, target, periode, nilai_prediksi, stok_pengaman, rekomendasi_order, mae, rmse, model_version` |
| `Insight` | `id, periode, prompt_version, isi_json: { ringkasan, sorotan[], risiko[], rekomendasi[] }, is_fallback, status` |
| `AuditLog` | `id, actor_id, actor_nama, action, entity_type, entity_id, before_json, after_json, ip, created_at` |

---

## 4. Tipe TypeScript Bersama (sisi frontend)

```ts
export type ApiCode =
  | 'OK' | 'VALIDATION_ERROR' | 'UNAUTHORIZED' | 'ACCOUNT_INACTIVE' | 'FORBIDDEN'
  | 'NOT_FOUND' | 'CONFLICT' | 'FILE_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED' | 'AI_TIMEOUT' | 'AI_QUOTA_EXCEEDED' | 'AI_UNAVAILABLE'
  | 'OCR_LOW_CONFIDENCE' | 'STORAGE_ERROR' | 'INTERNAL_ERROR';

export interface FieldError { field: string; message: string }
export interface Pagination { page: number; limit: number; total: number; total_pages: number }
export interface ApiMeta { request_id: string; timestamp: string; pagination?: Pagination }

export interface ApiSuccess<T> { status: 'success'; code: 'OK'; message: string; data: T; meta: ApiMeta }
export interface ApiError { status: 'error'; code: ApiCode; message: string; errors?: FieldError[]; meta: ApiMeta }

export type Role = 'owner' | 'cashier';
export type PaymentStatus = 'lunas' | 'dp' | 'belum_bayar';
export type StockStatus = 'Aman' | 'Stok Menipis' | 'Habis';

export interface User { id: string; nama: string; email: string; role: Role; is_active: boolean;
  must_change_password: boolean }
export interface Product { id: string; kode_produk: string; nama: string; kategori: string;
  harga_katalog: number; satuan: string; stok_tersedia: number; image_url: string | null;
  image_key: string | null; hpp_unit_snapshot: number | null; harga_saran_snapshot: number | null }
export interface TransactionItem { id: string; product_id: string; product_nama: string; qty: number;
  harga_satuan: number; hpp_snapshot: number; subtotal: number }
export interface TransactionPayment { id: string; tanggal_bayar: string; nominal: number;
  metode_bayar: string; catatan: string | null; created_by: string | null }
export interface SalesReturnItem { transaction_item_id: string; qty_retur: number; subtotal_retur: number }
export interface SalesReturn { id: string; kode_retur: string; tanggal: string; alasan: string;
  total_retur: number; total_hpp_retur: number; items: SalesReturnItem[] }
export interface Transaction { id: string; kode_transaksi: string; tanggal: string; pelanggan_tipe: string;
  nama_pelanggan_anonim: string; total: number; total_hpp: number; laba_kotor: number; margin_persen: number;
  metode_bayar: string; status_bayar: PaymentStatus; nominal_dibayar: number; sisa_tagihan: number;
  tanggal_bayar: string | null; tanggal_jatuh_tempo: string | null; has_return: boolean;
  total_retur: number; items: TransactionItem[] }
export interface AuditLog { id: string; actor_id: string | null; actor_nama: string | null; action: string;
  entity_type: string; entity_id: string | null; before_json: unknown | null; after_json: unknown | null;
  ip: string | null; created_at: string }
```

**Aturan tipe:** satu file `src/types/api.ts`; **tidak** ada `any` pada payload; `unknown` hanya di boundary lalu dipersempit. Tipe dihasilkan dari OpenAPI (§7), bukan ditulis manual dua kali.

---

## 5. Desain Clean Code — Backend

### 5.1 Arah Dependensi (satu arah, tanpa siklus)

```
route → middleware/validate → controller → service → repository → db
                                   ↘ utils (murni: hppCalculator, response)
```

| Lapisan | Boleh | Dilarang |
|---|---|---|
| `routes` | definisi path, pasang middleware | logika bisnis, SQL, akses `req.body` mentah |
| `controllers` | baca `req`, panggil service, kirim envelope | SQL, aturan bisnis, `if` domain rumit |
| `services` | aturan bisnis, transaksi, orkestrasi | `req`/`res`, SQL mentah, format HTTP |
| `repositories` | SQL parameterized, mapping row → DTO | aturan bisnis, `req`, `res`, throw HTTP |
| `validators` | skema Joi per domain | akses DB |
| `utils` | fungsi murni (HPP, format, envelope) | I/O, state global |

### 5.2 Struktur Folder Target

```
backend/src/
├── app.js                   # komposisi middleware + route
├── config/                  # env (Joi fail-fast), db, redis, swagger (generated)
├── clients/                 # computeClient (HTTP internal ke FastAPI)
├── routes/                  # 1 file per domain
├── controllers/             # thin HTTP adapter
├── services/                # business rules (+ audit, cache, storage)
├── repositories/            # SQL only
├── validators/              # Joi schema (sumber kontrak)
├── middleware/              # auth, csrf, ownership, idempotency, validate, rateLimit, errorHandler
└── utils/                   # response, hppCalculator, pagination, dateWib, number, actor
```

### 5.3 Aturan Penamaan & Gaya

| Item | Aturan | Contoh |
|---|---|---|
| File | `domain.layer.ts` | `transaction.service.ts` |
| Fungsi service | kata kerja domain | `createTransaction`, `listExpenses` |
| Repository | prefiks query | `findById`, `listByFilter`, `insertAtomic` |
| Konstanta | `SCREAMING_SNAKE` | `MAX_IMPORT_ROWS` |
| Error | kelas per kategori | `new AppError(code, status, message, details)` |
| Async | `async/await`, tanpa callback | — |
| Impor | path alias dari `src/` | `@/services/…` |

### 5.4 Kerangka Modul (contoh `transactions`)

```ts
// validator: satu sumber kontrak
export const createTransactionSchema = Joi.object({ /* … */ }).unknown(false);

// controller: tipis, tanpa SQL
export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await transactionService.create(req.body, req.user!.id);
    return sendSuccess(res, result, 'Transaksi POS berhasil dicatat.', 201);
  } catch (err) { return next(err); }
}

// service: aturan bisnis + transaksi DB
export async function create(payload: CreateTransactionInput, userId: string) {
  const validated = await buildValidatedItems(payload.items, payload.confirm_below_hpp);
  return transactionRepo.createAtomic(toTransactionRow(payload, validated, userId));
}

// repository: SQL saja, menerima tx
export async function createAtomic(row: TransactionRow, items: TransactionItemRow[], tx: Tx) { /* … */ }
```

### 5.5 Error & Logging

1. Semua error domain dilempar sebagai `AppError`; **tidak** ada `res.status()` di service.
2. `errorHandler` memetakan: `AppError` → envelope; unik → 409; FK → 409; multer → 413/415; lainnya → 500 + `request_id`.
3. Log JSON terstruktur `{ request_id, code, route, actor_id?, duration_ms }`; **redaksi** `authorization`, `cookie`, `password`, isi nota.
4. Tidak ada `catch` kosong; setiap `catch` meneruskan ke `next(err)` atau fallback terdokumentasi.

---

## 6. Desain Clean Code — Frontend

### 6.1 Struktur Target

```
frontend/src/
├── services/       # client (apiClient.ts) + 1 modul per domain (auth, products, transactions, …)
├── types/          # api.ts (generated dari OpenAPI) + index.ts
├── hooks/          # useAuth, useToast, useStockAlerts (server state)
├── pages/          # komposisi layar, tanpa fetch langsung (9 halaman)
├── features/       # per domain: pos/, expenses/, hpp/, inventory/, dashboard/, users/, guide/
├── components/     # presentational + modal; tanpa aturan bisnis
└── lib/            # errors.ts (peta kode → pesan)
```

### 6.2 Aturan

1. **Tidak ada `axios` di komponen**; semua lewat `services/<domain>Service.ts` bertipe `ApiSuccess<T>`/`ApiError`.
2. **Satu peta error**: `lib/errors.ts` menerjemahkan `ApiCode` → pesan + langkah pemulihan (mengacu USE_CASE §7.5/§9.2). Tidak ada pesan hardcoded di komponen.
3. **Session**: cookie HttpOnly; CSRF disimpan di memori (bukan `localStorage`); `401` → bersihkan state → `/login`; `403` → notice + kembali ke halaman sah.
4. **Form**: validasi klien mengikuti skema yang sama (field-level), fokus ke field pertama yang salah; tombol terkunci selama submit.
5. **State**: data server tidak disalin ke dua tempat; satu hook per domain, invalidasi lewat event `dataSync` atau refetch setelah mutasi.
6. **Komponen**: props bertipe DTO; tidak menghitung total/HPP sendiri (server source of truth).

---

## 7. Tata Kelola Kontrak & CI

| # | Aturan | Implementasi |
|---|---|---|
| G1 | **OpenAPI = sumber kebenaran** | Bangkitkan spec dari skema Joi (`joi-to-swagger`), serve di `/api/v1/docs`; hapus spec manual. Kontrak internal `/internal/v1` memakai Pydantic sebagai sumber. |
| G2 | **Tipe FE dari spec** | `openapi-typescript` → `frontend/src/types/api.ts`; CI gagal bila tipe tidak sinkron dengan OpenAPI. |
| G3 | **Contract test** | Snapshot envelope & kode error untuk 10 endpoint kunci; jalankan di CI bersama `npm test`. |
| G4 | **Breaking change** | Wajib `/api/v2`; alias lama diberi `Deprecation` + `Sunset` minimal 1 rilis. |
| G5 | **Lint boundary** | `eslint-plugin-boundaries` (opsional) memastikan controller tidak mengimpor repository langsung. |
| G6 | **Review checklist** | PR menyentuh kontrak wajib memperbarui §3 + tipe + test. |
| G7 | **Sinkronisasi 4 sisi** | CI membandingkan Joi ↔ OpenAPI ↔ Pydantic ↔ TypeScript: skema field, enum, dan kode error harus identik; selisih menggagalkan build. |

### 7.1 Inkonsistensi Kontrak Saat Ini (temuan dari ARCHITECTURE §6.2) & Keputusan

| # | Temuan | Keputusan kontrak |
|---|---|---|
| 1 | Alias ganda: `/chat`↔`/ai/chat`, `/insights/weekly`↔`/ai/insights`, `/forecast/stock`↔`/forecasts/run`, `/expenses/scan-ocr`↔`/expenses/scan`, `/material-prices`↔`/materials/prices` | Kanonik di §3.1; alias deprecated + header, dihapus setelah 1 rilis |
| 2 | Auth masih Bearer/`localStorage` di arsitektur lama | Target cookie + CSRF (§2.4); Bearer hanya masa transisi |
| 3 | Error validasi berupa `data.errors: string[]` | Target `errors: [{ field, message }]` (FE menyorot field) |
| 4 | Tidak ada pagination; limit hardcoded 60/200/500 | `page/limit` + `meta.pagination` |
| 5 | Dua sumber kontrak (Swagger manual, Joi) | OpenAPI dari Joi (G1) |
| 6 | `/health` menampilkan engine | Status minimal untuk publik; detail internal via monitoring |
| 7 | Upload produk vs nota beda bentuk respons | Metadata seragam (§3.5) + `image_key`/`bukti_key` |
| 8 | Status create 200/201 tidak konsisten | 201 untuk semua POST yang membuat entitas |

### 7.2 Checklist Definition of Done (kontrak & clean code)

- [ ] Endpoint baru tercantum di §3.1 dan punya skema Joi + tipe TS.
- [ ] Envelope & kode error sesuai §2; tidak ada pesan internal.
- [ ] Pagination/filter/sort diterapkan untuk daftar > 50 baris.
- [ ] Ownership & rate limit diperiksa di service/middleware, bukan di UI.
- [ ] Controller tanpa SQL; service tanpa `req/res`; repository tanpa aturan bisnis.
- [ ] FE memakai `services/<domain>Service.ts` + `lib/errors.ts`; tanpa `axios` di komponen.
- [ ] Contract test & lint/build lulus di CI.

---

## 8. Kontrak Internal Node.js ↔ FastAPI (`/internal/v1`)

> Kontrak ini **bukan** untuk frontend. Hanya Node.js Core yang boleh memanggil; FastAPI tidak diekspos ke internet dan tidak menulis DB.

### 8.1 Prinsip

1. **Autentikasi internal:** setiap request wajib header `X-Internal-Token` (nilai dari env, tidak pernah dikirim ke browser). Tanpa atau salah token → FastAPI membalas `401`, lalu Node memetakan ke `AI_UNAVAILABLE`.
2. **Tracing:** Node meneruskan `X-Request-ID` (UUID) yang sama dengan log publik; FastAPI mencatatnya di log JSON. Respons internal mengembalikan header yang sama.
3. **Tanpa identitas pengguna:** FastAPI tidak menerima `userId`/cookie; seluruh otorisasi & ownership sudah selesai di Node.
4. **Stateless:** tidak ada sesi, tidak ada cache lintas request di FastAPI.
5. **Ukuran payload:** body JSON ≤ 1 MB; multipart OCR ≤ 5 MB; Node sudah memvalidasi sebelum meneruskan.

### 8.2 Timeout, Retry, Fallback

| Operasi | Timeout Node→FastAPI | Timeout FastAPI→LLM | Retry | Fallback di Node |
|---|---|---|---|---|
| OCR `/internal/v1/ocr` | 15 dtk | 6 dtk | **Tidak** (non-idempoten terhadap kuota) | Draf lokal `is_fallback: true` |
| Forecast `/internal/v1/forecast` | 15 dtk | 6 dtk | 1× untuk 5xx/timeout | Baseline Moving Average |
| Insights `/internal/v1/insights` | 15 dtk | 7 dtk (retry koreksi bila perlu) | 1× + koreksi semantik internal | Ringkasan deterministik tanpa AI |
| Chat `/internal/v1/chat` | 10 dtk | 6 dtk | 1× | Jawaban guardrail/fallback |
| Wrangle `/internal/v1/wrangle` | 30 dtk | — | **Tidak** | Validasi Joi dasar di Node |

Retry hanya untuk operasi **idempoten** (analisis/prediksi), dengan backoff 250 ms; tidak pernah untuk mutasi.

### 8.3 Endpoint Internal

| Endpoint | Method | Request | Respons (ringkas) |
|---|---|---|---|
| `/internal/v1/ocr` | POST (multipart `file`) | JPG/PNG/WEBP ≤ 5 MB | `{ toko, tanggal, kategori, total, items[], confidence, perlu_verifikasi, model_config_used, is_fallback }` |
| `/internal/v1/forecast` | POST | `{ periode, data_origin, lead_time_hari, history[] }` | `{ forecasts: [{ target, nilai_prediksi, stok_pengaman, rekomendasi_order, mae, rmse, model_version }] }` |
| `/internal/v1/insights` | POST | `{ periode, metrics{} }` | `{ isi_json, is_fallback, status }` |
| `/internal/v1/chat` | POST | `{ pertanyaan, konteks{} }` | `{ jawaban, intent, sumber_rag, ditolak_luar_konteks }` |
| `/internal/v1/wrangle` | POST | `{ rows[], mapping{} }` | `{ normalized_rows[], skipped[], stats{} }` |
| `/internal/v1/health` | GET | — | `{ status, gemini_configured, version }` |

**Catatan kepemilikan logika:** normalisasi kategori bahan (`inferMaterialCategory`) dan keputusan fallback OCR berada di Node; FastAPI hanya mengembalikan data mentah terstruktur + `confidence`/`engine`. Ini menutup duplikasi di ARCHITECTURE §9.4. **HPP tidak termasuk kontrak internal** — dihitung di Node (`hppCalculator.js`, Opsi B final), sehingga `/internal/v1` tidak memiliki endpoint kalkulasi HPP.

**Klien LLM (v1.5):** satu klien `app/services/gemini_client.py` untuk semua modul (OCR, ringkasan, chat) dengan protokol **chat completions kompatibel OpenAI**: `POST {LLM_BASE_URL}/chat/completions`, header `Authorization: Bearer <LLM_API_KEY>`, `temperature` per modul, `max_tokens` opsional, `response_format: json_object` (fallback tanpa itu bila provider menolak 400). Nama env `GEMINI_*` hanya kompatibilitas mundur; model default `deepseek-v4-flash-vision-exp`.

### 8.4 Skema Pydantic (kontrak internal)

| Skema | Field wajib | Catatan |
|---|---|---|
| `OcrResponse` | `toko, tanggal, kategori, total, items[], confidence, perlu_verifikasi, model_config_used, is_fallback` | `items[]`: `nama_bahan, qty, satuan, harga_satuan, confidence, perlu_verifikasi` |
| `ForecastRequest` | `periode, data_origin, history[]` | `history[]` sudah diagregasi Node (bukan dump DB) |
| `ForecastResponse` | `forecasts[]` | `target, nilai_prediksi, stok_pengaman, rekomendasi_order, mae, rmse, model_version` |
| `InsightRequest` | `periode, metrics{}` | metrik live dari Node |
| `InsightResponse` | `isi_json, is_fallback, status` | `isi_json`: `ringkasan, sorotan[], risiko[], rekomendasi[]` |
| `ChatRequest` | `pertanyaan, konteks{}` | 2–1000 char |
| `ChatResponse` | `jawaban, intent, sumber_rag, ditolak_luar_konteks` | guardrail luar konteks |
| `WrangleRequest` / `WrangleResponse` | `rows[], mapping{}` / `normalized_rows[], skipped[], stats{}` | impor besar |
| `HealthResponse` | `status, gemini_configured, version` | internal-only |

### 8.5 Pemetaan Error FastAPI → `ApiCode`

| Kondisi FastAPI | HTTP internal | `ApiCode` publik |
|---|---|---|
| Validasi Pydantic gagal | 422 | `VALIDATION_ERROR` |
| Token internal salah/hilang | 401 | `AI_UNAVAILABLE` |
| Timeout LLM / AbortError | 504 | `AI_TIMEOUT` |
| Kuota LLM habis | 429 | `AI_QUOTA_EXCEEDED` |
| Layanan mati / koneksi gagal | 502/503 | `AI_UNAVAILABLE` |
| OCR confidence rendah | 200 + `perlu_verifikasi` | `OCR_LOW_CONFIDENCE` (warning) |
| Exception tak terduga | 500 | `INTERNAL_ERROR` |

Semua kode di kolom kanan adalah bagian dari 15 `ApiCode` di §2.3; tidak ada kode baru yang dibuat.

### 8.6 Sinkronisasi CI Empat Sisi

1. **Joi → OpenAPI publik:** `joi-to-swagger`; snapshot spec diuji.
2. **Pydantic → OpenAPI internal:** FastAPI menghasilkan skema `/internal/openapi.json`; snapshot diuji.
3. **OpenAPI publik → TypeScript:** `openapi-typescript` → `frontend/src/types/api.ts`; CI gagal bila beda.
4. **Kesetaraan enum/error:** daftar `ApiCode` dan enum domain (status bayar, kategori, target forecast) dibandingkan di keempat sisi.
5. **Contract test:** 10 endpoint publik + 5 endpoint internal; assert envelope, kode error, dan field wajib.

---

*Dokumen ini melengkapi `ARCHITECTURE.md` §6.2/§9 dan `USE_CASE_FINAL.md` §7.5/§9.2. Perubahan kontrak wajib memperbarui keempat dokumen terkait secara bersamaan.*

