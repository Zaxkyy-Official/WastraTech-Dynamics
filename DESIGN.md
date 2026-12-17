# DESIGN.md — Design System Azrya Batik ERP

**Proyek:** Azrya Batik ERP — Tim A26-CS087 (WastraTech Dynamics)
**Versi:** 1.0 | **Tanggal:** 12 November 2026
**Sumber ekstraksi:** `frontend/tailwind.config.js`, `frontend/src/index.css`, `frontend/src/components/**`, `frontend/src/pages/**`, `frontend/src/routes/**` (read-only).
**Dokumen acuan:** `docs/PRD.md`, `docs/USE_CASE_FINAL.md`, `docs/ARCHITECTURE.md`, `docs/API_CONTRACT_CLEAN_CODE.md`, `docs/SECURITY_DESIGN_AUDIT.md`.
**Aturan:** **anti-redesign**. Seluruh token, warna, tipografi, radius, shadow, dan layout di bawah adalah kondisi eksisting yang wajib dipertahankan. Penambahan hanya untuk gap terhadap docs, memakai bahasa visual yang sama.

**Status label:** `[Eksisting — Pertahankan]` · `[Tambahan — Belum Ada di FE]` · `[Penyelarasan — Tidak Sesuai Docs]` · `[PERLU KONFIRMASI]`

---

## 1. Prinsip Desain

1. **Hangat & membumi:** palet soga (cokelat batik), sage, dan forest; latar krem `canvas-50`, bukan putih dingin.
2. **Kontras tegas untuk angka:** Rupiah, margin, dan kuantitas selalu `tabular-nums`, tebal, berwarna semantik (hijau untung, merah rugi, amber tipis).
3. **Satu bahasa komponen:** semua tombol memakai `Button`, kartu `Card`, input `Input`, modal `Modal`, badge `Badge`, notifikasi `Toast`.
4. **Aksesibel sejak awal:** target sentuh ≥ 44 px (`min-h-11`), `focus-visible:ring-2`, `aria-*`, `role="alert"`, `aria-live` pada toast.
5. **Mobile-first kasir:** sidebar desktop `lg`, bottom nav 4 item di ponsel, unggah nota lewat kamera.
6. **Tanpa dark mode saat ini:** tidak ada `dark:` class maupun ThemeContext; lihat §2.2 untuk status dan usulan penyelarasan.

---

## 2. Design Tokens (Ekstraksi Langsung)

### 2.1 Palet Light Mode `[Eksisting — Pertahankan]`

Sumber: `frontend/tailwind.config.js` (`theme.extend.colors`). Tidak ada CSS variable; warna dipakai sebagai class Tailwind.

| Token / Class | Hex | Fungsi pemakaian |
|---|---|---|
| `soga-900` | `#582F0E` | Tombol primer, ikon aktif, teks aksen kuat, sidebar item aktif |
| `soga-800` | `#7F4F24` | Hover primer, border kuat |
| `soga-700` | `#936639` | Ikon sekunder, focus ring (`ring-soga-700`) |
| `soga-600` | `#A68A64` | Border kartu (`border-soga-600/30`), placeholder (`placeholder:text-soga-400`) |
| `soga-400` | `#B6AD90` | Border input, teks muted di sidebar, scrollbar thumb |
| `sage-200` | `#C2C5AA` | Background chip/badge sukses, skeleton (`bg-sage-200/50`), teks sidebar |
| `sage-400` | `#A4AC86` | Border chip, aksen kecil |
| `sage-600` | `#656D4A` | Ikon sukses/check, teks sekunder kuat |
| `forest-900` | `#333D29` | Teks utama (`text-forest-900`), sidebar/footer, tombol secondary |
| `forest-800` | `#414833` | Teks muted (`text-forest-800/75`), hover secondary |
| `canvas-50` | `#FAF8F4` | Latar halaman (`bg-canvas-50`), teks di atas forest |
| `canvas-100` | `#F3EFE6` | Panel sekunder, hover, scrollbar track |
| `canvas-200` | `#E8E2D5` | Garis pemisah (`border-canvas-200`), border kartu |
| `white` | `#FFFFFF` | Permukaan kartu (`bg-white`) |

### 2.2 Dark Mode `[Penyelarasan — Tidak Sesuai Docs]`

Fakta: **tidak ada** `darkMode` di `tailwind.config.js`, **0** class `dark:` di `src/`, dan tidak ada `ThemeContext`/toggle tema. `docs/ARCHITECTURE.md` §2 masih menyebut “Light/Dark mode”. Usulan token gelap memakai palet yang sama (belum diimplementasikan, butuh keputusan):

| Peran | Light (eksisting) | Usulan Dark (proporsional) |
|---|---|---|
| Latar halaman | `canvas-50 #FAF8F4` | `forest-900 #333D29` |
| Permukaan kartu | `white #FFFFFF` | `forest-800 #414833` |
| Border | `soga-600/30` | `soga-400/40` |
| Teks utama | `forest-900 #333D29` | `canvas-50 #FAF8F4` |
| Teks muted | `forest-800/75` | `sage-200 #C2C5AA` |
| CTA primer | `soga-900` + teks `canvas-50` | `soga-400 #B6AD90` + teks `forest-900` |
| Sukses / Warning / Danger | `success-100/800`, `warning-100/900`, `danger-100/800` | `success-300/950`, `warning-300/950`, `danger-300/950` |

### 2.3 Warna Semantik `[Eksisting — Pertahankan]`

| Peran | Token | Hex inti | Contoh pemakaian |
|---|---|---|---|
| Sukses / Aman | `success-100` bg, `success-800` text, `success-300` border | `#D9F3E2` / `#144F31` / `#84D2A4` | Badge “Sehat”, harga untung, toast sukses (`border-success-600 bg-forest-900`) |
| Warning / Tipis | `warning-100` bg, `warning-900` text, `warning-400` border | `#FDF3C4` / `#593410` / `#E8B225` | Badge “Margin Tipis”, banner OCR fallback, toast warning |
| Danger / Rugi | `danger-100` bg, `danger-800` text, `danger-300` border | `#FDE2E1` / `#83211F` / `#F5A19E` | Badge “Rugi”, error input (`border-danger-600`), toast error |
| Netral / Soga | `soga-900/10` bg, `soga-900` text | `#582F0E` 10% | Badge kategori, chip aktif, ikon |
| Info | memakai `canvas-100` + `forest-800` | `#F3EFE6` / `#414833` | Kotak tips, banner netral (belum ada token info khusus) |

### 2.4 Tipografi `[Eksisting — Pertahankan]`

| Peran | Font | Class | Catatan |
|---|---|---|---|
| Display/judul | **Playfair Display** | `font-display`, `h1,h2,h3` | `text-2xl sm:text-3xl` PageHeader; `text-lg` CardHeader |
| Body/UI | **Plus Jakarta Sans** | default `html`, `font-sans` | `text-xs` (12) s.d. `text-base` (16) |
| Angka | Plus Jakarta Sans + `tabular-nums` | `font-sans font-bold tabular-nums` | Rupiah, margin, qty; input angka juga `tabular-nums` (`index.css`) |
| Ukuran | `text-[11px]` label kecil, `text-xs` 12, `text-sm` 14, `text-base` 16, `text-lg` 18, `text-xl` 20, `text-2xl` 24, `text-3xl` 30 | — | Tidak ada font mono; kode/endpoint memakai default sans |

### 2.5 Spacing, Radius, Shadow, Z-Index, Breakpoint `[Eksisting — Pertahankan]`

| Aspek | Nilai/Class | Bukti |
|---|---|---|
| Spacing | kelipatan 4 px Tailwind; `p-4`/`p-5 sm:p-6`, `gap-2..6`, section `py-8` | Card, PageHeader, AppShell |
| Radius | `rounded-lg` 8 px (tombol/input), `rounded-xl` 12 px (chip/panel), `rounded-2xl` 16 px (kartu/modal), `rounded-full` (badge/avatar) | `Button`, `Input`, `Card`, `Modal`, `Badge` |
| Shadow | `shadow-soft` (`0 4px 20px -2px rgba(51,61,41,.08)`), `shadow-card`, `shadow-elevated` (`0 18px 40px -10px rgba(51,61,41,.16)`) | `tailwind.config.js`; Card=`soft`, Modal/Toast=`elevated` |
| Z-index | nav `z-30`, dropdown `z-40`, modal/toast `z-50` | Navbar, Sidebar, Modal, Toast |
| Breakpoint | `sm 640`, `md 768`, `lg 1024`, `xl 1280` | Sidebar `lg:block`, grid `sm/lg/xl` |
| Container | `max-w-6xl` halaman, `max-w-7xl` navbar, `px-4 sm:px-6 lg:px-8` | Page/AppShell |
| Motion | `transition-colors duration-200`, `duration-300` untuk sidebar/bottom bar; `prefers-reduced-motion` mematikan smooth scroll | `index.css`, `AppShell` |

---

## 3. Arsitektur Layout, Navigasi & RBAC Visual

### 3.1 Struktur `AppShell` `[Eksisting — Pertahankan]`

- **Desktop (`lg+`):** Sidebar kiri `w-72` (collapsed `w-20`), `bg-forest-900 text-canvas-50`, logo `h-11 w-11`, item aktif `bg-forest-800 border-soga-600/50`, ikon aktif `bg-soga-900`; tombol collapse `h-10 w-10`; Panduan & Keluar di footer sidebar.
- **Navbar sticky:** `bg-canvas-50/95 backdrop-blur`, batik ribbon, judul halaman (`font-display text-lg`), mobile menu `h-11 w-11`, account menu `rounded-xl border-soga-600/30 bg-white`, dropdown `z-40`.
- **Mobile (`<lg`):** bottom nav 4 item (`Kasir`, `Nota`, `HPP`, `Laporan`) `fixed bottom-0 z-30 bg-canvas-50/95`, item aktif `bg-forest-900 text-canvas-50`, auto-hide saat scroll ke bawah.
- **Main:** `flex-1`, halaman `mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8`; Footer `bg-forest-900 text-canvas-50` dengan WhatsApp.

### 3.2 Peta Halaman Aktual vs Docs `[Penyelarasan — Tidak Sesuai Docs]`

| Route aktual | Halaman | Guard aktual | Docs (PRD/USE_CASE) |
|---|---|---|---|
| `/login` | `LoginPage` | publik | ✅ |
| `/pos` | `PosPage` | owner + cashier | ✅ |
| `/pos/history` | `PosHistoryPage` | owner + cashier | ✅ |
| `/expenses` | `ExpensesOcrPage` | owner + cashier | ✅ (docs `/expenses`) |
| `/hpp` | `HppCalculatorPage` | owner | ✅ (docs `/hpp`) |
| `/dashboard` | `DashboardAiPage` | owner | ✅ |
| `/inventory` | `InventoryPage` (tab Bahan/Produk/Riwayat Harga/Kamus Data) | owner + cashier (tulis owner) | ✅ |
| `/users` | `UsersPage` | owner | ✅ |
| `/guide` | `GuidePage` (daftar isi, pencarian, accordion) | publik | ✅ |

### 3.3 Visibilitas UI per Peran

| Elemen | Pemilik | Kasir | Anonim | Bukti |
|---|---|---|---|---|
| Sidebar Kasir & Nota | ✅ | ✅ | tautan Masuk | `NAV_ITEMS` + `ROUTE_ALLOWED_ROLES` |
| Sidebar HPP & Laporan | ✅ | 🔒 ikon Lock (klik → halaman 403) | — | `Sidebar.tsx` brs 184-231 |
| Bottom nav mobile | HPP/Laporan tampil | HPP/Laporan difilter | kosong | `AppShell.tsx` brs 81-83 |
| Tombol simpan/hapus | penuh | hanya sesuai route | — | `ProtectedRoute.tsx` (kartu “Khusus Pemilik”) |
| Role switcher demo | ✅ | ✅ | — | `Navbar.tsx` (`IS_DEMO_MODE`) |

**Catatan:** role switcher dan kredensial demo berasal dari `constants/index.ts` (`IS_DEMO_MODE`, `DEMO_PASSWORD`) dan **tidak boleh tampil di produksi**; ini temuan `[Penyelarasan — Tidak Sesuai Docs]` (docs memakai login nyata + cookie).

---

## 4. Pustaka Komponen & Pola Interaksi

### 4.1 Komponen Eksisting `[Eksisting — Pertahankan]`

| Komponen (file) | Tampilan & varian | Catatan implementasi |
|---|---|---|
| `Button` (`ui/Button.tsx`) | `primary` soga-900, `secondary` forest-900, `outline` canvas-50, `ghost`, `danger` danger-700; size `sm/md/lg`; `isLoading` spinner | `min-h-11`, `rounded-lg`, `focus-visible:ring-2`, disabled `opacity-60` |
| `Card`/`CardHeader` | `rounded-2xl border-soga-600/30 bg-white shadow-soft`, padding `sm/md`; header `font-display text-lg` + border `canvas-200` | Header mendukung ikon, deskripsi, aksi kanan |
| `Input`/`Select`/`NumberInput` | Label `text-sm font-medium`, field `min-h-11 rounded-lg border-soga-400/70`, error `border-danger-600 bg-danger-50/40` + `role="alert"` | `NumberInput` memformat ribuan + `tabular-nums`, kursor dipertahankan |
| `Modal` (`ui/Modal.tsx`) | Overlay `bg-forest-900/60 backdrop-blur-sm`, panel `rounded-2xl bg-canvas-50 shadow-elevated`, header sticky, close `h-11 w-11` | Esc & klik overlay menutup; **belum** focus trap/return focus |
| `Badge` (`ui/Badge.tsx`) | `sage`, `forest`, `soga`, `warning`, `danger`, `neutral`; `rounded-full px-2.5 text-xs font-semibold` | Dipakai status margin, kategori, verifikasi |
| `Toast` (`ui/Toast.tsx`) | `success` forest-900, `warning` warning-50, `error` danger-50; `aria-live="polite"`; `z-50 bottom-20 right-4` | Durasi default 4500 ms (`BUSINESS_CONSTANTS.DEFAULT_TOAST_DURATION_MS`) |
| `Skeleton` | `animate-pulse rounded-lg bg-sage-200/50`; `KpiSkeletonGrid`, `TableSkeleton` | Dipakai saat lazy-load halaman & daftar |
| `PageHeader` | Judul `font-display text-2xl sm:text-3xl font-bold text-forest-900`, deskripsi `text-sm sm:text-base text-forest-800/80`, aksi kanan | Dipakai 5 halaman |
| `ScrollspyBar` | Navigasi grup riwayat (status bayar/kategori) dengan progress | `useScrollspyGroups` (threshold 10, lock 700 ms) |
| `BatikOrnaments` | `BatikHeaderRibbon`, `BatikDarkBackdrop`, `BatikSideBorder`, `BatikFooterOrnament` | Citra corak dari `/assets/*.png`; `index.css` menyediakan strip |
| Layout (`AppShell`, `Sidebar`, `Navbar`, `Footer`) | Lihat §3 | Role switch demo + Lock icon untuk menu terlarang |
| Feature cards | `PosMarginPanel`, `PosTransactionHistory`, `OcrScannerCard`, `ExpenseHistorySection`, `HppSummaryCard`, `KpiCardsGrid`, `WeeklyInsightCard`, `RagAssistantCard` | Semua memakai `Card`/`Badge`/`Button` yang sama |

---

### 4.2 Spesifikasi Tambahan & Penyelarasan `[Tambahan — Sudah Ada di FE, v1.1]`

Semua spesifikasi di bawah memakai token dan komponen eksisting (tanpa mengganti palet/font).

**A. Modal Konfirmasi Destruktif.**
`Modal` `max-w-md`, judul menyebut objek (`Hapus transaksi TRX-…?`), isi ringkas konsekuensi (“stok dikembalikan”, “WMA dihitung ulang”), footer `flex justify-end gap-2`: `Button outline` **Batal** (autoFocus) + `Button danger` **Hapus** (kanan). Saat proses: tombol danger `isLoading`, Batal disabled.

**B. Inline Field Error + Autofokus.**
Gunakan `Input`/`Select` dengan prop `error` (sudah ada). Tambahan: setelah submit gagal, pindahkan fokus ke field pertama yang error (`ref.focus()`), tampilkan `role="alert"` tepat di bawah field; ringkasan error di atas form memakai `rounded-xl border-danger-300 bg-danger-50 p-3 text-sm text-danger-900`.

**C. Toast + Undo 5 detik.**
Varian `Toast` baru `action`: pesan `Item dihapus`, tautan **Urungkan** (`font-semibold underline`), hitung mundur 5 dtk, auto-dismiss 5000 ms. Posisi dan warna mengikuti toast eksisting (`rounded-xl border px-4 py-3 shadow-elevated`).

**D. Unsaved-Changes Modal.**
`Modal max-w-md` judul “Tinggalkan halaman?”, isi “Item di keranjang akan hilang.” / “Perubahan belum disimpan.”, footer `Button outline` **Tetap di Sini** (default) + `Button primary` **Tinggalkan**. Dipicu route change + `beforeunload`.

**E. Upload Media Produk & Bukti Nota.**
- **Produk:** area unggah `rounded-xl border-2 border-dashed border-soga-600/50 bg-canvas-50 px-4 py-8` (meniru `OcrScannerCard`), pratinjau `rounded-lg object-cover`, teks batas “JPG/PNG/WEBP maks 3 MB”, tombol `Ganti Foto`/`Hapus Foto` (`outline`/`danger`), fallback `img onError` ke `/products/sekar-jagad.svg`, kartu memakai `loading="lazy"` + `srcset` thumbnail.
- **Bukti nota (privat):** pratinjau `max-h-48 rounded-lg object-contain` + `Badge neutral` “Privat”, dibuka via presigned ≤ 5 menit; state `STORAGE_ERROR` memakai banner `warning` + `Button outline` **Coba Lagi** (produk tetap bisa disimpan tanpa foto baru).
- **Status unggah:** `SkeletonBox`/spinner di area pratinjau + teks “Mengunggah…”; tombol simpan disabled.

**F. Pagination & Chip Filter.**
- Kontrol bawah tabel: teks `Menampilkan 1–50 dari 320`, `Button outline size="sm"` **Sebelumnya**/**Berikutnya**, `Select` limit 50/100/200.
- Chip filter aktif: `inline-flex items-center gap-1 rounded-full border border-soga-600/40 bg-canvas-100 px-2.5 py-0.5 text-xs` + ikon `X` (target 24 px), `Button ghost size="sm"` **Reset Filter**.

**G. Panel Progres Verifikasi OCR.**
Di atas daftar item: `rounded-xl border border-warning-400/60 bg-warning-50 p-3 text-sm text-warning-950`, teks “3 dari 5 baris perlu diperiksa”, progress `h-1.5 rounded-full bg-warning-200` dengan isi `bg-warning-500`, checkbox per baris `h-5 w-5 rounded border-soga-400 text-soga-900`. Baris kuning: `bg-warning-50/60 border-l-4 border-warning-400`. Simpan disabled sampai lengkap (varian `[PERLU KONFIRMASI]` UX-R07).

**H. Form HPP Accordion + Sticky Summary.**
Tiga `Card` bernomor (`1. Bahan baku`, `2. Tenaga kerja`, `3. Overhead & margin`) dengan header `button` `flex w-full items-center justify-between py-2` + chevron; ringkasan kanan `lg:sticky lg:top-24` memakai `Card` yang sama, angka `text-xl font-bold tabular-nums`; peringatan WMA 0: `rounded-xl border-warning-400 bg-warning-50 p-3 text-xs text-warning-950`.

**I. Audit Trail (UC-F06, P0).**
Tab/panel di Dashboard khusus Pemilik: `Card` + `TableSkeleton` saat memuat; kolom `Waktu | Aktor | Aksi | Entitas | Ringkasan Perubahan`; before→after sebagai `code` `text-[11px] text-forest-800/75`; badge aksi: `danger` hapus, `warning` ubah status, `neutral` lainnya; empty state teks + CTA “Muat ulang”.

**J. Ownership & Approve (Kasir di luar 24 jam).**
Saat kasir mengedit data miliknya > 24 jam atau milik pihak lain: tampilkan `Card` 403 (pola `ProtectedRoute`) + `Badge warning` “Perlu Approve Pemilik”, penjelasan, `Button primary` **Minta Persetujuan** + `Button outline` **Kembali**. Pemilik melihat `Button primary` **Setujui Perubahan** pada modal detail (dicatat ke audit).

---

## 5. Sistem Badge, Status & Feedback Global

### 5.1 Matriks Badge Domain

| Domain | Nilai | Varian `Badge` | Status |
|---|---|---|---|
| Provenance | `ASLI` | `neutral` | `[Tambahan]` (belum ada badge provenance di FE) |
| Provenance | `SINTETIS` | `soga` | `[Tambahan]` |
| Status bayar | `lunas` | `sage` | `[Eksisting]` (`PAYMENT_STATUS_GROUPS`) |
| Status bayar | `dp` | `warning` | `[Eksisting]` |
| Status bayar | `belum_bayar` | `danger` | `[Eksisting]` |
| Status stok | `Aman` | `sage` | `[Eksisting]` (panel stok & kartu forecast bahan) |
| Status stok | `Stok Menipis` / `Perlu Restock` | `warning` | `[Eksisting]` (`saran beli > 0` atau stok ≤ safety stock) |
| Status stok | `Habis` | `danger` | `[Eksisting]` |
| Target omzet | `Estimasi Penjualan` | `info` | `[Eksisting]` (kartu **Rekomendasi beli stok**; tanpa status stok, nilai `formatRupiah`) |
| HPP | `HPP estimasi` | `warning` | `[Tambahan]` (produk tanpa resep) |
| OCR | `Perlu dicek` / `< 75%` | `warning` | `[Eksisting]` (`ExpensesOcrPage`) |
| OCR | `Terbaca jelas` | `sage` | `[Eksisting]` |
| AI | `Ringkasan otomatis tanpa AI` | `neutral` | `[Tambahan/Penyelarasan]` (fallback) |
| Margin POS | `Margin Sehat` | `sage` | `[Eksisting]` (`PosMarginPanel`) |
| Margin POS | `Margin Tipis` | `warning` | `[Eksisting]` |
| Margin POS | `Rugi` | `danger` | `[Eksisting]` |
| Layanan | DB/AI/Redis aktif | `sage` | `[Tambahan]` (indikator status `UC-S01`) |
| Layanan | nonaktif | `danger` | `[Tambahan]` |

### 5.2 11 Global UI States

| State | Tampilan (token eksisting) | Status |
|---|---|---|
| Loading | `SkeletonBox`/`KpiSkeletonGrid`/`TableSkeleton` + label proses; tombol `isLoading` | `[Eksisting]` |
| Empty | Kartu `rounded-2xl border-dashed border-soga-600/40 bg-white p-8 text-center` + CTA (mis. **Pilih dari katalog**, **Tambah Bahan**) | `[Eksisting]` |
| Error (GET) | `ErrorState` (`components/ui/ErrorState.tsx`): pesan + `Button outline` **Coba Lagi** | `[Eksisting]` |
| 401 | Redirect `/login` + banner sesi berakhir di halaman login | `[Eksisting]` |
| 403 | `Card` “Khusus Pemilik” + `Lock` + tombol Kembali | `[Eksisting]` |
| 404 | Toast + refetch daftar (`lib/errors.ts` `NOT_FOUND`) | `[Eksisting]` |
| 409 | `Modal` konfirmasi dependensi (mis. **Bahan Masih Dipakai Resep HPP**) | `[Eksisting]` |
| 500 | `ErrorState`/toast + **Coba Lagi** | `[Eksisting]` |
| Offline | Banner `warning` + **Coba Lagi** (pesan `NETWORK_OFFLINE`) | `[Eksisting]` |
| Double-Submit | `isSubmitting`/`isSaving`/`isAuthLoading` menonaktifkan tombol + label progres | `[Eksisting]` |
| Error Boundary (`UI_CRASH`) | `components/ErrorBoundary.tsx`: layar fallback `Card` + `Button primary` **Muat Ulang** | `[Eksisting]` |

### 5.3 Pemetaan Bentuk Feedback

| Kode (`API_CONTRACT_CLEAN_CODE.md` §2.3) | Bentuk UI | Token/komponen |
|---|---|---|
| `VALIDATION_ERROR` | Inline field + ringkasan form | `Input error`, `border-danger-600`, `role="alert"` |
| `UNAUTHORIZED` | Redirect + banner login | `bg-warning-50 border-warning-400` |
| `FORBIDDEN` | Halaman 403 | `Card` + `Button` (pola `ProtectedRoute`) |
| `NOT_FOUND` | Toast + refetch | `Toast error` |
| `CONFLICT` | Modal dependensi | `Modal` + `Button outline` |
| `FILE_TOO_LARGE`/`UNSUPPORTED_MEDIA_TYPE` | Inline area unggah | `text-danger-700` + border `danger` |
| `RATE_LIMITED` | Toast/banner + hitung mundur | `warning` |
| `AI_TIMEOUT`/`AI_QUOTA_EXCEEDED`/`AI_UNAVAILABLE` | Banner + badge fallback | `warning`/`neutral` |
| `OCR_LOW_CONFIDENCE` | Highlight baris + panel progres | `warning` |
| `STORAGE_ERROR` | Banner unggah + Coba Lagi | `warning` |
| `INTERNAL_ERROR`/`NETWORK_ERROR` | ErrorState/toast + Coba Lagi | `danger`/`warning` |
| `UI_CRASH` | Error Boundary | `Card` + `Button` |

---

## 6. Spesifikasi Desain per Halaman

### 6.1 Login `[Eksisting — Halaman Mandiri]`
Halaman publik `/login` dirender **di luar `AppShell`**: kanvas `min-h-screen flex flex-col bg-canvas-50` + strip motif batik 6px di tepi atas, kartu split-screen `max-w-4xl` di tengah (`flex-1 flex items-center justify-center`), footer mini `py-4` (© + Panduan Pengguna + WhatsApp). Panel kiri `bg-forest-900 text-canvas-50` (logo, judul Playfair, kotak **Hak akses**; di mobile diringkas 1 baris), panel kanan form `Input` email (autofokus) + password (toggle mata, petunjuk Caps Lock `text-[11px]`), `Button primary w-full`, banner 401/429, kotak “Lupa kata sandi?” + tautan **Panduan Pengguna**, dan kotak “Akun demo” `border-dashed` hanya saat `VITE_DEMO_MODE=true`. Komponen: `features/auth/{LoginBrandPanel,LoginFormCard,LoginFooter,BatikOrnamentStrip,useLoginForm}`.

### 6.2 POS Penjualan `[Eksisting — Pertahankan + Penyelarasan]`
`PageHeader` + satu `Card` `grid lg:grid-cols-12`: kiri (7) tipe pelanggan (3 tombol `rounded-xl border`), pilih produk `Select`, qty/harga `NumberInput`, item tambahan, catatan; kanan (5) `PosMarginPanel` `bg-canvas-100/70` dengan total, HPP, laba, badge margin. Riwayat di bawah dengan `ScrollspyBar` status bayar. **Penyelarasan:** daftar keranjang eksplisit, empty state + CTA, hapus per baris + Undo, blokir qty > stok, konfirmasi below-HPP, pagination, unsaved guard. `UX-R01` `[PERLU KONFIRMASI]`.

### 6.3 OCR Nota Belanja `[Eksisting — Pertahankan + Tambahan]`
Kiri (5) `OcrScannerCard`: area dashed + kamera + input file transparan (`accept="image/*"`), pratinjau `max-h-48`, tips, tautan “Isi manual”. Kanan (7) form draft: toko/tanggal/kategori, tabel item, badge status, total, `Button` simpan. Bawah: riwayat 8 + pratinjau bukti 4. **Tambahan:** `capture="environment"` + **Ambil Foto**; panel progres “x/y baris” + checkbox; simpan terkunci (`UX-R07` `[PERLU KONFIRMASI]`); bukti privat `Badge neutral`; banner `OCR_LOW_CONFIDENCE`/`STORAGE_ERROR`; approve Pemilik.

### 6.4 Kalkulator HPP `[Eksisting — Pertahankan + Penyelarasan]`
Kiri (7): `Card` pemilih resep (`Resep produk`) + `Button outline` **Hitung Ulang Manual**; accordion bernomor (**Bahan & Produksi**, **Biaya Tenaga Kerja & Overhead**, **Alat & Margin**); kanan (5) `HppSummaryCard` sticky dengan HPP/lembar, margin/lembar, harga jual saran, dan alert `danger` **Bahaya: Harga di bawah HPP** / `warning` **Hati-hati: Margin di bawah target** / `sage` **Aman**. Badge **Belum disimpan** tampil saat form kotor.

### 6.5 Dashboard & AI `[Eksisting — Pertahankan + Tambahan]`
`PageHeader` + 3 `Select` filter (periode/kategori/segmen), `KpiCardsGrid`, tren, `WeeklyInsightCard`, `RagAssistantCard`, ekspor/unggah CSV. **Tambahan:** chip filter aktif + Reset + persist; panel forecast stok (jika belum ada) dengan `Badge SINTETIS`; **tab Audit Trail (P0)** khusus Pemilik; status layanan minimal (DB/AI/Redis).

### 6.6 Panduan Pengguna `[Eksisting — Pertahankan]`
Halaman publik `/guide` (`GuidePage.tsx`) memakai `Card` + `PageHeader` yang sama: kotak pencarian topik, daftar isi chip, **Mulai cepat**, 8 topik fitur (accordion peran-aware), tabel **Arti label dan warna**, **Tips & peringatan penting**, dan **Kendala umum** (Masalah → Penyebab → Cara mengatasi). Konten terpisah di `features/guide/guideContent.ts` dan `guideReference.ts`. Tautan tersedia dari sidebar (**Halaman Panduan Lengkap**) dan halaman Login.

### 6.7 Master & Kamus Data `[Eksisting — Pertahankan]`
`/inventory` (`InventoryPage.tsx`) dengan `PageHeader` + tab segmented (`Bahan`, `Produk`, `Riwayat Harga`, `Kamus Data`), tabel `Card` + `TableSkeleton`, form `Input`/`Select`, dan aksi baris. Kasir baca-saja ditandai `Badge neutral` **Mode baca-saja**; Pemilik mendapat **Tambah Bahan**, **Tambah Produk**, **Catat Harga**, dan aksi Hapus dengan modal konfirmasi.

### 6.8 Modul F (`UC-F01`–`UC-F06`) — Sudah Rilis, Catatan Konsistensi
Halaman/section yang ada: **Kelola Pengguna** (`UsersPage`, tabel + `Modal` tambah/reset/hapus), dialog **Ganti Kata Sandi**, `PosDetailModal` dengan **Retur Parsial** & **Tambah Pembayaran**, panel **Notifikasi Stok Menipis** (CTA **Catat Pembelian**), dan tab **Audit Trail** (owner). Semua memakai pola badge, modal destruktif, dan toast yang sama seperti modul lain; tidak ada komponen baru di luar `components/ui/*`.
F01 tabel pengguna + `Modal` tambah/reset/hapus; F02 dialog ganti sandi + indikator kekuatan `h-1.5 rounded-full`; F03 `PosReturnModal` dengan qty retur; F04 `PosPaymentModal` (`NumberInput` + sisa tagihan); F05 panel notifikasi stok + CTA **Catat Pembelian**; F06 `AuditTrailPanel` + `AuditDetailModal`. Semua memakai badge status dan konfirmasi destruktif pola §4.2-A.

---

## 7. Standar Aksesibilitas (WCAG) & Microcopy

1. **Modal:** focus trap + `aria-modal` + `Esc` + kembalikan fokus ke pemicu setelah tutup.
2. **Target sentuh:** minimal `min-h-11`/44 px (tombol, nav, close modal) — sudah diterapkan; ikon dekoratif `aria-hidden`.
3. **Kontras:** verifikasi pasangan token sebelum rilis: `forest-900` di `canvas-50`, `canvas-50` di `forest-900`, `soga-900` di `canvas-50`, `danger-800` di `danger-50`, `warning-900` di `warning-50`. Jangan memakai `text-forest-800/60` untuk teks penting.
4. **Form:** setiap `Input` punya `label htmlFor`, `aria-describedby` untuk helper/error, `role="alert"` pada error; fokus otomatis ke field pertama yang salah.
5. **Toast:** `aria-live="polite"` (sudah); toast error kritis boleh `assertive`; tombol tutup `aria-label`.
6. **Bahasa tombol:** kata kerja spesifik (“Simpan Perubahan”, “Unggah Nota”, “Cetak Struk”, “Hapus Transaksi”), bukan “OK/Submit”.
7. **Pesan error:** awali apa yang salah, lanjutkan langkah pemulihan (contoh: “Stok tidak cukup: tersedia 3, diminta 10. Kurangi qty lalu simpan ulang.”).
8. **Status:** gunakan teks + warna (jangan warna saja); badge selalu berlabel.

---

## 8. Log Gap & Penyelarasan (Frontend Eksisting vs Docs)

| ID | Area / Halaman | Kondisi di Frontend Saat Ini | Kebutuhan di Docs | Status | Rujukan Docs |
|---|---|---|---|---|---|
| G-01 | Tema | Tanpa `dark:`/ThemeContext | Light/Dark mode | `[Penyelarasan]` | ARCH §2 |
| G-02 | Route | 9 route (Login, Kasir, Riwayat, Nota Belanja, HPP, Laporan, Master & Kamus, Kelola Pengguna, Panduan) | 9 halaman | `[Selesai]` | PRD §4; USE_CASE §8.1 |
| G-03 | Panduan | Halaman publik `/guide` (pencarian topik, accordion, tabel arti badge, FAQ) | Halaman publik `/guide` | `[Selesai]` | USE_CASE UC-A05 |
| G-04 | Master Data | `/inventory` dengan tab Bahan/Produk/Riwayat Harga/Kamus Data + upload foto | Modul M (bahan/produk/harga/kamus) | `[Selesai]` | USE_CASE §5; PRD §5 |
| G-05 | Error Boundary | `components/ErrorBoundary.tsx` | State `UI_CRASH` | `[Selesai]` | USE_CASE §7.1 |
| G-06 | Error GET | `components/ui/ErrorState.tsx` + Coba Lagi | ErrorState + Coba Lagi | `[Selesai]` | USE_CASE §7.1 |
| G-07 | 401 banner | Banner sesi berakhir di LoginPage | Banner sesi berakhir | `[Selesai]` | USE_CASE UC-A03 |
| G-08 | 409 | Modal dependensi (bahan/produk dipakai) | Modal 409 | `[Selesai]` | USE_CASE §9.2 |
| G-09 | Pagination | `PaginationBar` + `meta.pagination` pada daftar | `page/limit` 50–200 | `[Selesai]` | API §2.5; PRD §7.2 |
| G-10 | Undo hapus item | Toast **Urungkan** pada hapus item keranjang | Toast Undo 5 dtk | `[Selesai]` | USE_CASE §12 UX-R02 |
| G-11 | Unsaved guard | Modal **Tinggalkan halaman?** + guard HPP/nota | Modal + `beforeunload` | `[Selesai]` | UX-R04/UX-9 |
| G-12 | OCR kamera | `capture="environment"` pada input kamera; tombol **Ambil Foto** | Tombol Ambil Foto | `[Selesai]` | UX-R06 |
| G-13 | OCR progres | Progres verifikasi baris + gate sebelum simpan | Panel progres + gate | `[Selesai]` | UX-R07 |
| G-14 | OCR simpan | Tombol **Simpan Nota** terkunci sampai semua baris dicentang | Kunci sampai semua dicentang | `[Selesai]` | UX-R07 |
| G-15 | Bukti nota | `bukti_key` + presigned GET ≤ 5 mnt | Private bucket + presigned | `[Selesai]` | UC-E08; SEC H-04 |
| G-16 | Upload produk | Form + foto ≤3 MB, EXIF dihapus, thumbnail WEBP | ≤3 MB, EXIF, thumbnail | `[Selesai]` | UC-M11; SEC H-04 |
| G-17 | HPP form | Accordion 3 bagian + ringkasan sticky | Accordion + sticky | `[Selesai]` | UX-R09 |
| G-18 | HPP estimasi | `Badge warning` **HPP estimasi** di katalog & POS | Penanda HPP estimasi | `[Selesai]` | USE_CASE §12 |
| G-19 | Ownership/Approve | `middleware/ownership.js` + label **Perlu approve Pemilik** | 24 jam + Approve Pemilik | `[Selesai]` | USE_CASE §2.1; H-01 |
| G-20 | Audit trail | Tab **Audit Trail** (owner) dengan filter + detail before/after | Panel `audit_logs` | `[Selesai]` | UC-F06; PRD §4 |
| G-21 | Provenance/Stok | Pilihan ASLI/SINTETIS saat impor; badge status stok di panel & inventori | ASLI/SINTETIS + status stok | `[Selesai]` | USE_CASE §9.2 |
| G-22 | Filter dashboard | `PeriodFilterControl` + Kategori/Segmen + **Reset Filter** | Chip + Reset + persist | `[Selesai]` | UX-R11 |
| G-23 | Impor XLSX | Modal **Impor Data Transaksi** + **Unduh Template** + validasi baris | Pratinjau + template | `[Selesai]` | UX-R12 |
| G-24 | Demo login | Login nyata + cookie; tombol demo hanya bila `VITE_DEMO_MODE=true` | Login nyata + cookie | `[Selesai]` | UC-A01; SEC C-02 |
| G-25 | Error 404/500/offline | `ErrorState` + toast + **Coba Lagi** | State spesifik + retry | `[Selesai]` | USE_CASE §9.2 |
| G-26 | Status layanan | `/health/ai` + `/health/streamlit` (owner) | Indikator DB/AI/Redis | `[Sebagian]` — DB/Redis belum ditampilkan terpisah | UC-S01 |

---

*Dokumen ini mengekstrak kondisi eksisting tanpa mengubah UI. Perubahan visual harus melalui persetujuan dan tetap memakai token di §2. Tiga keputusan terbuka: UX-R01, UX-R07, UX-R12.*






