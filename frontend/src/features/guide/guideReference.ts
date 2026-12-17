import type { BadgeVariant } from '../../types';

export interface BadgeMeaning {
  label: string;
  variant: BadgeVariant;
  meaning: string;
  action: string;
}

/** Arti label/badge yang benar-benar tampil di layar. */
export const BADGE_MEANINGS: readonly BadgeMeaning[] = [
  { label: 'Lunas', variant: 'sage', meaning: 'Transaksi sudah dibayar penuh.', action: 'Tidak ada tindakan.' },
  { label: 'DP', variant: 'warning', meaning: 'Baru dibayar sebagian (uang muka).', action: 'Catat pelunasan lewat tombol **Status** di **Riwayat Transaksi**.' },
  { label: 'Belum Bayar', variant: 'danger', meaning: 'Belum ada pembayaran sama sekali.', action: 'Tagih sesuai **Tanggal jatuh tempo**, lalu catat lewat **Status**.' },
  { label: 'Perlu approve Pemilik', variant: 'warning', meaning: 'Transaksi bukan milik Kasir atau sudah lewat 24 jam.', action: 'Minta Pemilik mengubah dari **Riwayat Transaksi**.' },
  { label: 'Di bawah HPP', variant: 'danger', meaning: 'Harga jual lebih rendah dari modal.', action: 'Naikkan harga atau centang konfirmasi bila memang disengaja.' },
  { label: 'HPP estimasi', variant: 'warning', meaning: 'Produk belum punya resep HPP, modal masih perkiraan.', action: 'Buat resep di **Kalkulator HPP** agar modal akurat.' },
  { label: 'Perlu dicek', variant: 'warning', meaning: 'Hasil baca nota belum yakin benar.', action: 'Periksa angka pada baris kuning, lalu centang **Sudah diperiksa**.' },
  { label: 'Terbaca jelas', variant: 'sage', meaning: 'Hasil baca nota dianggap yakin.', action: 'Tetap cocokkan sebentar dengan nota asli.' },
  { label: 'Perlu Verifikasi', variant: 'warning', meaning: 'Pengeluaran dibuat Kasir dan belum diperiksa Pemilik.', action: 'Pemilik klik **Tandai Terverifikasi**.' },
  { label: 'Terverifikasi', variant: 'sage', meaning: 'Pengeluaran sudah disetujui Pemilik.', action: 'Tidak ada tindakan.' },
  { label: 'Habis', variant: 'danger', meaning: 'Stok barang nol, produk tidak bisa dijual.', action: 'Catat pembelian lewat **Catat Harga** atau **Nota Belanja**.' },
  { label: 'Stok Menipis', variant: 'warning', meaning: 'Stok di bawah batas aman (safety stock).', action: 'Segera beli bahan sebelum produksi berhenti.' },
  { label: 'Aman', variant: 'sage', meaning: 'Stok atau harga masih dalam batas wajar.', action: 'Tidak ada tindakan.' },
  { label: 'AI Live', variant: 'sage', meaning: 'Ringkasan mingguan dibuat oleh AI dari data terbaru.', action: 'Tidak ada tindakan.' },
  { label: 'Ringkasan otomatis', variant: 'warning', meaning: 'AI sedang tidak tersedia, ringkasan disusun dari angka aplikasi.', action: 'Coba **Muat AI** lagi nanti.' },
  { label: 'Estimasi', variant: 'neutral', meaning: 'Prediksi stok dihitung model, bukan angka pasti.', action: 'Gunakan sebagai saran, bukan patokan mutlak.' },
  { label: 'Mode baca-saja', variant: 'neutral', meaning: 'Kasir hanya bisa melihat data master.', action: 'Minta Pemilik bila perlu menambah atau mengubah data.' },
  { label: 'Belum disimpan', variant: 'warning', meaning: 'Ada perubahan resep HPP yang belum diklik simpan.', action: 'Klik **Simpan Resep** atau **Simpan Perubahan**.' },
];

export interface FaqItem {
  problem: string;
  cause: string;
  fix: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    problem: 'Muncul pesan "Tidak dapat terhubung ke server API. Menggunakan mode data lokal."',
    cause: 'Aplikasi tidak bisa menghubungi server, biasanya karena server sedang mati atau koneksi terputus.',
    fix: 'Muat ulang halaman setelah beberapa saat. Bila tetap muncul, hubungi Pemilik atau admin agar server dinyalakan kembali.',
  },
  {
    problem: 'Gagal masuk: "Email atau kata sandi tidak sesuai".',
    cause: 'Salah ketik email atau sandi, atau Caps Lock menyala.',
    fix: 'Periksa **Caps Lock aktif**, ketik ulang dengan teliti. Masih gagal? Minta Pemilik **Reset Sandi**.',
  },
  {
    problem: 'Gagal masuk: "Akun Anda sedang dinonaktifkan".',
    cause: 'Akun sudah dinonaktifkan oleh Pemilik.',
    fix: 'Hubungi Pemilik untuk menekan **Aktifkan** di menu **Kelola Pengguna**.',
  },
  {
    problem: 'Tombol **Simpan Nota** tidak bisa diklik.',
    cause: 'Masih ada baris berlabel **Perlu dicek** yang belum dicentang.',
    fix: 'Betulkan angka pada baris kuning lalu centang **Sudah diperiksa** di setiap baris.',
  },
  {
    problem: 'Hasil baca nota banyak yang salah.',
    cause: 'Foto buram, terlipat, atau kurang cahaya.',
    fix: 'Klik **Coba Lagi** dengan foto baru yang lebih terang, atau isi sendiri lewat **Input Manual**.',
  },
  {
    problem: 'Ringkasan Minggu Ini berlabel **Ringkasan otomatis**.',
    cause: 'Layanan AI sedang sibuk atau kuotanya habis.',
    fix: 'Angka tetap benar karena dihitung dari data aplikasi. Klik **Muat AI** lagi nanti.',
  },
  {
    problem: 'Tidak bisa mengubah atau menghapus transaksi di **Riwayat Transaksi**.',
    cause: 'Transaksi bukan milik akun Anda atau sudah lebih dari 24 jam.',
    fix: 'Minta Pemilik melakukan perubahan; label **Perlu approve Pemilik** menandai transaksi tersebut.',
  },
  {
    problem: 'Produk tidak bisa dijual di **Kasir**.',
    cause: 'Stok produk habis (badge **Habis**).',
    fix: 'Catat pembelian di **Riwayat Harga** atau **Nota Belanja**, lalu muat ulang katalog.',
  },
  {
    problem: 'Tidak menemukan tab **Audit Trail**.',
    cause: 'Tab ini hanya tersedia untuk akun Pemilik.',
    fix: 'Masuk dengan akun Pemilik bila memang perlu memeriksa riwayat perubahan data.',
  },
  {
    problem: 'Sesi tiba-tiba berakhir dan diminta masuk lagi.',
    cause: 'Sesi berlaku 12 jam atau Anda terlalu lama tidak beraktivitas.',
    fix: 'Masuk kembali dengan akun yang sama; pekerjaan yang belum disimpan perlu diulang.',
  },
];

export const SAFETY_TIPS: readonly string[] = [
  '**Hapus** transaksi atau pengeluaran tidak dapat dibatalkan. Periksa dua kali sebelum menekan tombol konfirmasi.',
  '**Reset Sandi** langsung memaksa semua sesi akun tersebut keluar. Lakukan saat karyawan benar-benar membutuhkan sandi baru.',
  '**Impor Data** menambah banyak transaksi sekaligus. Unduh **Unduh Template** dulu dan pastikan kolom tanggal serta total terisi.',
  'Jangan menulis nomor HP, NIK, alamat, atau data pembayaran pada **Nama pelanggan (anonim)**. Aplikasi memang tidak menyimpan data pribadi pelanggan.',
  'Simpan dulu pekerjaan yang sedang berjalan (keranjang Kasir, draf nota, resep HPP) sebelum berpindah menu.',
];
