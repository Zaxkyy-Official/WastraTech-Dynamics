const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Azrya Batik ERP REST API',
    version: '1.0.0',
    description:
      'REST API /api/v1/ untuk Digitalisasi Manajemen Keuangan, Kalkulasi HPP Dinamis, OCR Nota, dan Rekomendasi Stok Azrya Batik (WastraTech Dynamics).',
  },
  servers: [{ url: '/api/v1', description: 'API v1 Base Path' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: { summary: 'Cek kesehatan backend dan driver DB aktif (MySQL XAMPP / PostgreSQL Supabase)' },
    },
    '/auth/login': {
      post: { summary: 'Masuk dengan email & kata sandi untuk memperoleh token JWT dan role RBAC' },
    },
    '/auth/me': {
      get: { summary: 'Mengambil profil sesi pengguna aktif' },
    },
    '/dashboard/summary': {
      get: { summary: 'Ringkasan KPI finansial, tren bulanan, segmen, dan insight bisnis' },
    },
    '/dashboard/upload-data': {
      post: { summary: 'Unggah CSV/Excel transaksi historis untuk wrangling & penyimpanan ke database' },
    },
    '/products': {
      get: { summary: 'Daftar katalog produk Azrya Batik beserta snapshot HPP resep' },
      post: { summary: 'Tambah produk baru ke katalog' },
    },
    '/products/{id}': {
      get: { summary: 'Detail lengkap satu produk katalog termasuk resep HPP dan riwayat keterkaitan transaksi' },
      put: { summary: 'Perbarui data produk katalog' },
      delete: { summary: 'Hapus produk dari katalog (dilindungi jika sudah dipakai pada transaksi POS)' },
    },
    '/materials': {
      get: { summary: 'Daftar bahan baku, stok minimum, status stok, dan harga WMA' },
      post: { summary: 'Tambah master bahan baku baru' },
    },
    '/materials/{id}': {
      get: { summary: 'Detail lengkap bahan baku termasuk resep HPP terkait dan riwayat harga terakhir' },
      put: { summary: 'Perbarui data stok dan informasi bahan baku' },
      delete: { summary: 'Hapus master bahan baku (dilindungi jika masih dipakai pada resep HPP)' },
    },
    '/materials/{id}/prices': {
      post: { summary: 'Catat riwayat harga beli baru dan hitung ulang harga rata-rata tertimbang (WMA)' },
    },
    '/materials/prices/{priceId}': {
      put: { summary: 'Perbarui entri riwayat harga bahan dan hitung ulang WMA otomatis' },
      delete: { summary: 'Hapus satu entri riwayat harga bahan dan hitung ulang WMA otomatis' },
    },
    '/material-prices/{id}': {
      get: { summary: 'Detail satu entri riwayat harga bahan' },
      put: { summary: 'Perbarui entri riwayat harga bahan dan hitung ulang WMA bahan terkait' },
      delete: { summary: 'Hapus satu entri riwayat harga bahan dan hitung ulang WMA otomatis' },
    },
    '/hpp/recipes': {
      get: { summary: 'Daftar resep HPP lengkap beserta rincian bahan baku' },
      post: { summary: 'Simpan resep HPP baru dan hitung snapshot HPP_unit serta Harga Saran' },
    },
    '/hpp/recipes/{id}': {
      get: { summary: 'Detail satu resep HPP lengkap beserta rincian bahan baku' },
      put: { summary: 'Perbarui resep HPP dan snapshot HPP_unit serta Harga Saran' },
      delete: { summary: 'Hapus resep HPP beserta item komposisinya (khusus Pemilik)' },
    },
    '/hpp/calculate': {
      post: { summary: 'Simulasi kalkulasi HPP dinamis tanpa menyimpan ke database' },
    },
    '/transactions': {
      get: { summary: 'Riwayat transaksi penjualan POS (ASLI / SINTETIS) beserta daftar segmen dan metode pembayaran tersimpan' },
      post: { summary: 'Simpan transaksi POS (mendukung segmen & metode kustom, DP, sisa tagihan, tanggal bayar/jatuh tempo, snapshot HPP, & proteksi harga di bawah HPP)' },
    },
    '/transactions/{id}': {
      get: { summary: 'Detail lengkap satu transaksi penjualan POS termasuk nominal DP, sisa tagihan, tanggal bayar, dan item produk' },
      put: { summary: 'Perbarui header maupun item transaksi penjualan POS beserta penyesuaian stok produk & pelunasan DP' },
      delete: { summary: 'Hapus transaksi penjualan POS dan kembalikan stok produk terkait (khusus Pemilik)' },
    },
    '/transactions/{id}/status': {
      put: { summary: 'Perbarui status pembayaran transaksi (Lunas, DP, Belum Bayar), nominal dibayar, dan tanggal pelunasan/DP' },
      patch: { summary: 'Perbarui status pembayaran transaksi (Lunas, DP, Belum Bayar), nominal dibayar, dan tanggal pelunasan/DP' },
    },
    '/expenses': {
      get: {
        summary:
          'Riwayat pengeluaran operasional dan bahan baku lengkap beserta filter query (q/search, sumber, status_verifikasi, kategori, start_date, end_date), ringkasan nominal, dan item nota',
      },
      post: { summary: 'Simpan pengeluaran manual atau hasil verifikasi OCR dan perbarui WMA bahan' },
    },
    '/expenses/{id}': {
      get: { summary: 'Detail lengkap satu pengeluaran beserta rincian item dan info OCR' },
      put: { summary: 'Perbarui header/item pengeluaran dan hitung ulang stok serta WMA bahan terkait' },
      delete: { summary: 'Hapus pengeluaran dan sesuaikan kembali stok serta WMA bahan terkait (khusus Pemilik)' },
    },
    '/expenses/scan-ocr': {
      post: { summary: 'Unggah foto nota belanja untuk pra-pemrosesan dan ekstraksi OCR' },
    },
    '/forecasts': {
      get: { summary: 'Ambil hasil forecast kebutuhan stok Kain Mori (m), Lilin Malam (kg), dan omzet' },
    },
    '/forecasts/run': {
      post: { summary: 'Jalankan ulang model forecast AI Service dan simpan ke tabel forecasts' },
    },
    '/ai/insights': {
      get: { summary: 'Daftar ringkasan AI Business Advisor mingguan' },
    },
    '/ai/insights/generate': {
      post: { summary: 'Hasilkan ringkasan mingguan Gemini AI (dengan fallback aman)' },
    },
    '/ai/chat': {
      post: { summary: 'Tanya jawab Asisten Keuangan RAG + deteksi intent' },
    },
    '/dictionary': {
      get: { summary: 'Kamus data 13 tabel dan jumlah baris aktual dari database aktif' },
    },
  },
};

module.exports = swaggerSpec;
