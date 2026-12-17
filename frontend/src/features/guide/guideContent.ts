import type { UserRole } from '../../types';

export interface GuideStep {
  /** Teks langkah; teks dalam **dua bintang** akan ditebalkan (nama menu/tombol). */
  text: string;
  /** Hasil yang diharapkan setelah langkah ini selesai. */
  result?: string;
}

export interface GuideSection {
  id: string;
  title: string;
  roles: readonly UserRole[];
  summary: string;
  steps: readonly GuideStep[];
  tips?: readonly string[];
  warning?: string;
  /** Istilah yang muncul di layar dan perlu penjelasan singkat. */
  glossary?: readonly { term: string; meaning: string }[];
}

export const ROLE_LABEL: Record<UserRole, string> = {
  owner: 'Pemilik',
  cashier: 'Kasir',
  guest: 'Belum masuk',
};

export const QUICK_START: readonly GuideStep[] = [
  {
    text: 'Masuk dengan **Alamat Email** dan **Kata Sandi** Anda, lalu klik **Masuk ke Workspace**.',
    result: 'Pemilik diarahkan ke menu **Laporan**, Kasir ke menu **Kasir**.',
  },
  {
    text: 'Catat penjualan di menu **Kasir**: pilih produk dari katalog, atur jumlah, lalu klik **Simpan Transaksi**.',
    result: 'Muncul kartu **Transaksi berhasil tercatat** dengan tombol **Cetak Struk**.',
  },
  {
    text: 'Simpan belanja bahan di menu **Nota Belanja**: **Ambil Foto** nota, periksa baris kuning, lalu klik **Simpan Nota**.',
    result: 'Harga bahan dan stok ikut diperbarui, pengeluaran tersimpan di riwayat.',
  },
  {
    text: 'Pemilik mengecek hasil usaha di menu **Laporan** dan menentukan harga jual di menu **Kalkulator HPP**.',
    result: 'HPP per lembar, margin, dan harga jual saran tampil di kartu **Ringkasan HPP**.',
  },
];

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  {
    id: 'masuk',
    title: 'Masuk ke aplikasi',
    roles: ['owner', 'cashier'],
    summary: 'Cara masuk, lupa sandi, dan masa berlaku sesi.',
    steps: [
      { text: 'Isi **Alamat Email** dengan email yang terdaftar oleh Pemilik.' },
      { text: 'Isi **Kata Sandi**, lalu klik **Masuk ke Workspace**.', result: 'Anda langsung masuk ke halaman sesuai peran.' },
      {
        text: 'Jika muncul peringatan **Caps Lock aktif**, matikan tombol Caps Lock lalu ketik ulang sandi.',
      },
      {
        text: 'Lupa sandi? Minta Pemilik membuka **Kelola Pengguna** lalu klik **Reset Sandi** pada akun Anda.',
        result: 'Setelah sandi direset, semua sesi lama keluar dan Anda masuk dengan sandi baru.',
      },
    ],
    tips: [
      'Akun dibuat oleh Pemilik, tidak ada pendaftaran sendiri dari halaman masuk.',
      'Sesi berakhir otomatis setelah 12 jam tanpa aktivitas; Anda cukup masuk kembali.',
    ],
  },
  {
    id: 'kasir',
    title: 'Mencatat transaksi penjualan',
    roles: ['owner', 'cashier'],
    summary: 'Dari memilih produk sampai struk tercetak.',
    steps: [
      { text: 'Buka menu **Kasir**.' },
      {
        text: 'Cari produk di kolom **Kode atau nama produk...**, atau saring dengan **Kategori**, lalu klik tombol **+** pada kartu produk.',
        result: 'Produk masuk ke keranjang di sebelah kanan.',
      },
      {
        text: 'Di keranjang, atur **Qty** dan **Harga satuan (Rp)** bila ada harga kesepakatan.',
        result: 'Subtotal baris dan **Total Penjualan** ikut berubah.',
      },
      {
        text: 'Pilih **Segmen pelanggan** (B2G, B2B, atau B2C), lalu isi **Nama pelanggan (anonim)**.',
        result: 'Nama boleh nama instansi atau sebutan; jangan menulis nomor HP, NIK, atau alamat.',
      },
      { text: 'Isi **Tanggal**, pilih **Metode bayar** (Transfer Bank, Tunai, QRIS), lalu pilih **Status bayar**.' },
      {
        text: 'Untuk **DP (Uang Muka)**, isi **Nominal DP (Rp)**. Untuk **DP** atau **Belum Bayar**, isi juga **Tanggal jatuh tempo**.',
        result: 'Nilai **Sisa tagihan** tampil otomatis.',
      },
      {
        text: 'Bila muncul peringatan **Di bawah HPP**, naikkan harga atau centang konfirmasi penjualan di bawah modal.',
      },
      {
        text: 'Klik **Simpan Transaksi**.',
        result: 'Kartu **Transaksi berhasil tercatat** menampilkan kode transaksi, tombol **Cetak Struk**, dan **Lihat Riwayat**.',
      },
    ],
    glossary: [
      { term: 'HPP', meaning: 'Harga Pokok Produksi: total modal membuat satu lembar kain.' },
      { term: 'B2G / B2B / B2C', meaning: 'Jenis pembeli: instansi pemerintah, sekolah atau perusahaan, dan kolektor atau galeri.' },
      { term: 'DP', meaning: 'Uang muka, yaitu pembayaran sebagian di awal.' },
    ],
    warning:
      'Keranjang akan hilang bila Anda pindah halaman sebelum menyimpan. Aplikasi akan menanyakan **Tinggalkan halaman?** terlebih dahulu.',
    tips: [
      'Stok produk berkurang otomatis setelah transaksi tersimpan; badge **Habis** berarti produk tidak bisa dijual.',
      'Total, HPP, dan laba dihitung oleh server, jadi angka di struk adalah angka resmi.',
    ],
  },
  {
    id: 'riwayat-transaksi',
    title: 'Mencari, mencetak ulang, dan memperbaiki transaksi',
    roles: ['owner', 'cashier'],
    summary: 'Riwayat Transaksi: cari data lama, catat pelunasan, ubah, atau hapus.',
    steps: [
      { text: 'Buka menu **Kasir**, lalu klik **Riwayat Transaksi** di kanan atas.' },
      {
        text: 'Gunakan **Cari transaksi**, **Status bayar**, dan **Urutkan** (Terbaru, Terlama, Total terbesar).',
        result: 'Daftar langsung menyesuaikan; **Reset Filter** mengembalikan tampilan awal.',
      },
      {
        text: 'Klik **Struk** pada baris transaksi untuk mencetak ulang bukti penjualan.',
        result: 'Muncul jendela struk berisi daftar barang, total, dibayar, dan sisa tagihan.',
      },
      {
        text: 'Pelanggan melunasi? Klik **Status** pada baris transaksi (atau **Detail** lalu **Tambah Pembayaran**), isi **Nominal bayar**, lalu klik **Simpan Pembayaran**.',
        result: 'Sisa tagihan berkurang dan status berubah otomatis bila sudah lunas.',
      },
      {
        text: 'Klik **Detail** untuk melihat rincian barang, riwayat pembayaran, dan riwayat retur.',
      },
      {
        text: 'Ada barang yang dikembalikan pelanggan? Pemilik membuka **Detail**, klik **Retur Parsial**, isi **Qty retur** dan **Alasan retur**, lalu klik **Simpan Retur**.',
        result: 'Stok kembali dan transaksi asli tetap utuh; muncul penanda **Ada Retur** pada transaksi.',
      },
      {
        text: 'Perlu membetulkan jumlah atau harga? Klik **Ubah**, sesuaikan baris, lalu klik **Simpan Perubahan**.',
      },
      {
        text: 'Transaksi batal? Klik **Hapus** dan konfirmasi.',
        result: 'Stok seluruh item dikembalikan ke katalog; transaksi tidak dapat dipulihkan.',
      },
    ],
    warning:
      'Kasir hanya dapat mengubah atau menghapus transaksi miliknya sendiri yang masih di bawah 24 jam. Selain itu muncul label **Perlu approve Pemilik** dan perubahan harus dilakukan oleh Pemilik.',
    tips: ['Hapus transaksi bersifat permanen. Untuk barang yang dikembalikan pelanggan, gunakan **Retur Parsial** agar riwayat penjualan tetap utuh.'],
  },
  {
    id: 'nota-belanja',
    title: 'Menyimpan nota belanja bahan',
    roles: ['owner', 'cashier'],
    summary: 'Foto nota, periksa hasil baca otomatis, lalu simpan agar harga bahan dan HPP ikut diperbarui.',
    steps: [
      { text: 'Buka menu **Nota Belanja**.' },
      {
        text: 'Di kartu **Foto nota**, klik **Ambil Foto** (kamera), **Unggah Berkas** (foto dari galeri), atau **Input Manual** bila nota sulit terbaca.',
        result: 'Aplikasi membaca nota dan mengisi draf pengeluaran secara otomatis.',
      },
      {
        text: 'Periksa **Nama Toko / Suplier**, **Tanggal Transaksi**, dan **Kategori Pengeluaran** (Bahan Baku, Alat Produksi, Operasional).',
      },
      {
        text: 'Pada **Rincian barang**, baris berlabel **Perlu dicek** berwarna kuning belum tentu benar. Betulkan angka, lalu centang **Sudah diperiksa**.',
        result: 'Label berubah menjadi **Sudah dicek** dan tombol simpan aktif.',
      },
      {
        text: 'Cocokkan tiap barang dengan bahan yang sudah terdaftar lewat pilihan **Bahan baru / bukan bahan HPP** atau nama bahan.',
        result: 'Bahan yang cocok akan memakai harga dan stok yang sama dengan master bahan.',
      },
      { text: 'Bila ada barang yang terlewat, klik **Tambah Baris** lalu isi barangnya.' },
      {
        text: 'Periksa **Total nota**, lalu klik **Simpan Nota**.',
        result: 'Muncul kode pengeluaran tersimpan; harga bahan dan HPP ikut diperbarui.',
      },
      {
        text: 'Kasir: pengeluaran tersimpan sebagai **Perlu Verifikasi**. Pemilik menekan **Tandai Terverifikasi** di riwayat atau detail.',
      },
    ],
    glossary: [
      { term: 'OCR', meaning: 'Pembacaan teks dari foto nota secara otomatis oleh AI.' },
      { term: 'WMA', meaning: 'Harga rata-rata tertimbang bahan dari semua pembelian, dipakai sebagai modal HPP.' },
    ],
    tips: [
      'Foto nota di permukaan datar dengan cahaya cukup agar hasil baca lebih akurat.',
      'Riwayat di bawah halaman bisa disaring dengan **Sumber** (Foto nota (OCR) atau Manual), **Status**, **Kategori**, dan rentang tanggal.',
    ],
  },
  {
    id: 'master-data',
    title: 'Mengelola bahan, produk, dan harga beli',
    roles: ['owner', 'cashier'],
    summary: 'Menu Master & Kamus Data: data induk yang dipakai Kasir, HPP, dan laporan.',
    steps: [
      { text: 'Buka menu **Master & Kamus Data**.' },
      {
        text: 'Tab **Bahan** untuk daftar bahan baku. Klik **Tambah Bahan** untuk menambah bahan baru.',
      },
      {
        text: 'Tab **Produk** untuk katalog jualan. Klik **Tambah Produk**, isi **Kode Produk**, **Nama Produk**, **Kategori**, **Satuan**, **Harga Katalog (Rp)**, **Stok Tersedia**, dan foto bila ada.',
        result: 'Produk baru langsung muncul di katalog menu **Kasir**.',
      },
      {
        text: 'Tab **Riwayat Harga** mencatat pembelian bahan. Pilih bahan, klik **Catat Harga**, isi **Tanggal Nota**, **Harga / Satuan (Rp)**, dan **Qty Beli**.',
        result: 'Stok bahan bertambah dan harga rata-rata (WMA) dihitung ulang.',
      },
      {
        text: 'Tab **Kamus Data** berisi daftar tabel data dan formula HPP untuk referensi.',
      },
    ],
    glossary: [
      { term: 'WMA', meaning: 'Harga rata-rata tertimbang: rata-rata harga beli bahan dari beberapa nota.' },
      { term: 'HPP estimasi', meaning: 'Modal masih perkiraan karena produk belum punya resep HPP.' },
    ],
    warning:
      'Kasir hanya dapat membaca menu ini (badge **Mode baca-saja**). Bahan yang sudah dipakai resep HPP tidak bisa dihapus (muncul pesan **Bahan Masih Dipakai Resep HPP**).',
    tips: ['Perbarui harga lewat **Riwayat Harga** setiap kali beli bahan, supaya HPP dan harga jual saran tetap akurat.'],
  },
  {
    id: 'kalkulator-hpp',
    title: 'Menghitung HPP dan harga jual',
    roles: ['owner'],
    summary: 'Kalkulator HPP: menghitung modal per lembar dan harga jual saran.',
    steps: [
      { text: 'Buka menu **Kalkulator HPP**, lalu pilih resep di **Resep produk** atau klik **Resep Baru**.' },
      {
        text: 'Bagian **Bahan & Produksi**: pilih **Produk tujuan**, isi **Nama Resep**, **Jumlah Hasil (lembar/batch)**, dan bahan yang dipakai beserta jumlahnya.',
      },
      {
        text: 'Bagian **Biaya Tenaga Kerja & Overhead**: isi **Panjang Canting (m)**, **Upah Canting / m**, **Upah Mewarnai**, **Upah Melorod**, **Gas & Energi**, dan **Box & Kemasan**.',
      },
      {
        text: 'Bagian **Alat & Margin**: isi **Nilai Perolehan Alat (NP)**, **Nilai Sisa Alat (NS)**, **Umur Pakai (Batch)**, **Alokasi Alat**, dan **Target Margin (%)**.',
        result: 'Kartu **Ringkasan HPP** menampilkan **HPP per lembar**, **Margin per lembar**, dan **Harga jual saran**.',
      },
      {
        text: 'Baca warna peringatan di ringkasan: **Bahaya: Harga di bawah HPP**, **Hati-hati: Margin di bawah target**, atau **Aman**.',
      },
      {
        text: 'Klik **Simpan Resep** (atau **Simpan Perubahan** bila mengedit resep lama).',
        result: 'Badge **Belum disimpan** hilang dan resep dipakai sebagai acuan HPP transaksi berikutnya.',
      },
      { text: 'Resep tidak dipakai lagi? Klik **Hapus Resep** dan konfirmasi **Ya, Hapus Resep**.' },
    ],
    glossary: [
      { term: 'HPP per lembar', meaning: 'Modal membuat satu lembar kain batik.' },
      { term: 'Harga jual saran', meaning: 'Harga minimum yang disarankan agar target margin tercapai.' },
      { term: 'Margin', meaning: 'Selisih harga jual dengan modal, biasanya dalam persen.' },
    ],
    warning: 'Perubahan resep yang belum disimpan akan hilang bila Anda meninggalkan halaman. Simpan dulu sebelum pindah menu.',
  },
  {
    id: 'laporan',
    title: 'Membaca laporan, prediksi, dan asisten AI',
    roles: ['owner'],
    summary: 'Menu Laporan: angka usaha per periode, saran beli stok, ringkasan AI, dan jejak perubahan data.',
    steps: [
      { text: 'Buka menu **Laporan**. Tab **Ringkasan & Grafik** menampilkan angka utama usaha.' },
      {
        text: 'Atur **Periode** (Preset Cepat atau Pilih Spesifik), **Kategori**, dan **Segmen**; klik **Reset Filter** untuk kembali ke semua data.',
        result: 'Kartu **Omzet penjualan**, **Total HPP**, **Laba kotor**, dan **Laba bersih** ikut berubah sesuai filter.',
      },
      {
        text: 'Baca **Produk terlaris** dan grafik tren untuk menentukan produk yang perlu distok lebih banyak.',
      },
      {
        text: 'Pindah ke tab **Prediksi & Asisten AI**. Di kartu **Rekomendasi beli stok**, klik **Jalankan Prediksi** atau **Hitung Ulang Prediksi**.',
        result: 'Tiap bahan menampilkan **Prediksi**, **Safety stock**, **Saran beli**, **Stok live**, plus **MAE** dan **RMSE** sebagai ukuran ketelitian prediksi.',
      },
      {
        text: 'Kartu **Notifikasi Stok Menipis** menandai bahan **Habis** atau **Stok Menipis**; klik **Catat Pembelian** untuk langsung membuka form pembelian di menu **Nota Belanja**.',
      },
      {
        text: 'Kartu **Ringkasan Minggu Ini** berisi **Ringkasan kinerja**, **Hal positif**, **Perlu perhatian**, dan **Saran tindakan**. Klik **Muat AI** untuk memuat ulang.',
        result: 'Badge **AI Live** berarti ringkasan dibuat AI; badge **Ringkasan otomatis** berarti memakai cadangan saat AI sedang tidak tersedia.',
      },
      {
        text: 'Gunakan **Asisten Azrya** untuk bertanya seputar HPP, margin, kas, stok, atau cara memakai aplikasi.',
        result: 'Jawaban muncul beserta sumber rujukannya; tombol **Riwayat AI** menyimpan ringkasan dan percakapan sebelumnya.',
      },
      {
        text: 'Tab **Audit Trail** (khusus Pemilik) mencatat siapa mengubah data apa. Saring dengan **Jenis entitas**, **Aksi**, dan **Pengguna**, lalu klik **Detail** untuk melihat nilai **Sebelum** dan **Sesudah**.',
      },
      {
        text: 'Butuh rekap untuk arsip? Klik **Unduh Rekap CSV**. Untuk memasukkan data lama sekaligus, klik **Impor Data**.',
        result: 'Berkas **Impor Data** memakai format .xlsx, .xls, atau .csv, maksimal 5 MB, dengan kolom wajib tanggal dan total; template tersedia di jendela impor.',
      },
    ],
    glossary: [
      { term: 'Safety stock', meaning: 'Stok cadangan minimal agar produksi tidak berhenti.' },
      { term: 'MAE / RMSE', meaning: 'Angka ketelitian prediksi: makin kecil, makin dekat dengan kenyataan.' },
      { term: 'Audit Trail', meaning: 'Catatan riwayat perubahan data beserta pelakunya.' },
    ],
    tips: ['**Analitik Lanjutan** membuka dashboard analitik tambahan bila Anda butuh grafik yang lebih rinci.'],
  },
  {
    id: 'kelola-pengguna',
    title: 'Mengatur akun pengguna',
    roles: ['owner'],
    summary: 'Menu Kelola Pengguna: menambah akun kasir, mengatur status, dan mereset sandi.',
    steps: [
      { text: 'Buka menu **Kelola Pengguna**.' },
      {
        text: 'Klik **Tambah Akun**, isi **Nama Lengkap**, **Email**, **Peran** (Pemilik atau Kasir), **Kata Sandi Awal**, dan **Konfirmasi Kata Sandi**.',
        result: 'Akun baru bisa langsung dipakai masuk dengan sandi awal tersebut.',
      },
      { text: 'Gunakan kolom **Cari akun** serta filter **Peran** dan **Status** untuk menemukan akun.' },
      {
        text: 'Sandi lupa? Klik **Reset Sandi**, isi **Kata Sandi Baru** dan **Konfirmasi Kata Sandi Baru**.',
        result: 'Sesi lama akun tersebut keluar dan hanya sandi baru yang berlaku.',
      },
      {
        text: 'Karyawan berhenti? Klik **Nonaktifkan** (atau **Aktifkan** untuk mengembalikan akses).',
        result: 'Akun nonaktif tidak bisa masuk, tetapi data transaksinya tetap tersimpan.',
      },
      {
        text: 'Klik **Hapus** hanya bila akun memang tidak diperlukan lagi, lalu ketik ulang email akun untuk konfirmasi.',
        result: 'Akun terhapus permanen; transaksi lama tetap ada di laporan.',
      },
    ],
    warning: 'Anda tidak dapat menonaktifkan atau menghapus akun Anda sendiri. Pastikan minimal satu akun Pemilik lain tetap aktif.',
  },
];
