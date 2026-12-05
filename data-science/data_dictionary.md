# Kamus Data (Data Dictionary) Azrya Batik ERP

Dokumen ini mendefinisikan struktur 13 tabel relasional untuk **XAMPP (MySQL/MariaDB)** dan **Supabase (PostgreSQL)**, kebijakan privasi **Zero Sensitive Data**, label asal data (`ASLI`, `SINTETIS`, `SIMULASI`, `PUBLIK`), serta rumus baku HPP batik tulis.

## Kebijakan Data & Privasi
- **Zero Sensitive Data**: Sistem dilarang menyimpan PIN/kata sandi rekening bank, nomor rekening sensitif, NIK, atau kontak pribadi rahasia pelanggan/instansi.
- **Label Asal Data (`data_origin` / Provenance)**:
  - `ASLI`: Data operasional aktual galeri dan produksi Azrya Batik.
  - `SINTETIS`: Data simulasi 500 baris untuk pelatihan model *forecasting* dan pengujian skala tanpa memalsukan omzet nyata.
  - `SIMULASI`: Hasil simulasi kalkulator HPP, sensitivitas harga di Streamlit, atau skenario perencanaan sebelum disimpan permanen.
  - `PUBLIK`: Referensi publik/umum berbasis domain pengetahuan batik tulis dan standar akuntansi UMKM pada basis pengetahuan RAG.

## Formula Baku HPP Batik Tulis
1. **Rata-rata Bergerak Tertimbang (WMA)** per bahan:
   `WMA = SUM(qty_beli * harga_per_satuan) / SUM(qty_beli)`
2. **Biaya Bahan Baku (BB)** dengan susut dan pencelupan bertingkat:
   `BB_item = pemakaian_qty * (1 + susut_persen / 100) * jumlah_celup * WMA`
3. **Tenaga Kerja Langsung (TKL)**:
   `TKL = (m_canting * u_canting) + u_warna + u_lorod`
4. **Penyusutan Alat & Biaya Overhead Pabrik (BOP)**:
   `Penyusutan = ((NP - NS) / UP) * alokasi_alat`
   `BOP = Penyusutan + biaya_energi + biaya_kemasan`
5. **HPP per Unit & Harga Jual Disarankan**:
   `HPP_unit = (BB + TKL + BOP) / yield_qty`
   `Harga_Saran = HPP_unit / (1 - m_target)`

## Daftar 13 Tabel Aktif (100% Cakupan Skema)

| No | Tabel | Fungsi Utama | Kolom Kunci & Tipe (MySQL / PostgreSQL) |
|---|---|---|---|
| 1 | `users` | Akun Pemilik & Kasir (RBAC) | `id` (UUID), `nama`, `email` (UNIQUE), `password_hash`, `role` (`owner`\|`cashier`), `is_active` |
| 2 | `products` | Master katalog produk Azrya Batik | `id`, `kode_produk`, `nama`, `kategori`, `harga_katalog`, `satuan`, `stok_tersedia`, `data_origin`, `image_url` |
| 3 | `materials` | Master bahan baku & harga WMA aktif | `id`, `kode_bahan`, `nama`, `kategori_bahan` (fleksibel `VARCHAR(60)`), `satuan`, `stok_saat_ini`, `stok_minimum`, `harga_rata_rata_tertimbang`, `data_origin` |
| 4 | `material_prices` | Histori harga beli bahan untuk WMA | `id`, `material_id` (FK), `expense_id` (FK nullable), `tanggal`, `harga_per_satuan`, `qty_beli`, `sumber` (`manual`\|`ocr`\|`seed`), `data_origin` |
| 5 | `hpp_recipes` | Resep HPP per produk & parameter TKL/BOP | `id`, `product_id` (FK), `nama_resep`, `yield_qty`, `m_target`, `m_canting`, `u_canting`, `u_warna`, `u_lorod`, `biaya_energi`, `biaya_kemasan`, `nilai_perolehan`, `nilai_sisa`, `umur_pakai`, `alokasi_alat`, `hpp_unit_snapshot`, `harga_saran_snapshot` |
| 6 | `hpp_recipe_items` | Rincian bahan baku pada resep HPP | `id`, `recipe_id` (FK), `material_id` (FK), `pemakaian_qty`, `susut_persen`, `jumlah_celup` |
| 7 | `transactions` | Header transaksi penjualan POS & piutang DP | `id`, `kode_transaksi`, `tanggal`, `pelanggan_tipe` (bawaan `B2G`/`B2B`/`B2C` + kustom), `nama_pelanggan_anonim`, `total`, `total_hpp`, `laba_kotor`, `metode_bayar` (bawaan `tunai`/`transfer`/`qris` + kustom), `status_bayar` (`lunas`\|`dp`\|`belum_bayar`), `nominal_dibayar`, `sisa_tagihan`, `tanggal_bayar`, `tanggal_jatuh_tempo`, `data_origin`, `created_by` (FK) |
| 8 | `transaction_items` | Item terjual beserta snapshot HPP | `id`, `transaction_id` (FK), `product_id` (FK), `qty`, `harga_satuan`, `hpp_snapshot`, `subtotal` |
| 9 | `expenses` | Catatan pengeluaran toko & bahan | `id`, `kode_pengeluaran`, `tanggal`, `toko`, `kategori` (fleksibel `VARCHAR(60)`), `total`, `sumber` (`manual`\|`ocr`), `status_verifikasi` (`terverifikasi`\|`perlu_verifikasi`), `bukti_url`, `data_origin`, `created_by` (FK) |
| 10 | `ocr_logs` | Log ekstraksi OCR & koreksi pengguna | `id`, `expense_id` (FK nullable), `hasil_json` (JSON/JSONB), `confidence`, `perlu_verifikasi`, `model_config` (`config_a_tesseract`\|`config_b_gemini_vision`), `koreksi_pengguna` |
| 11 | `ai_insights` | Ringkasan advisor mingguan Gemini & fallback | `id`, `periode`, `prompt_version`, `isi_json` (`ringkasan`, `sorotan`, `risiko`, `rekomendasi`), `is_fallback`, `status` (`success`\|`fallback`) |
| 12 | `forecasts` | Prediksi stok Kain Mori (m), Lilin Malam (kg), & omzet | `id`, `target` (`kain_mori_meter`\|`lilin_malam_kg`\|`penjualan_mingguan`), `kategori_produk`, `periode`, `nilai_prediksi`, `stok_pengaman`, `rekomendasi_order`, `mae`, `rmse`, `model_version`, `data_origin` |
| 13 | `chat_logs` | Riwayat tanya jawab Asisten Keuangan RAG | `id`, `user_id` (FK nullable), `pertanyaan`, `intent_terdeteksi`, `jawaban`, `sumber_rag`, `ditolak_luar_konteks` |
