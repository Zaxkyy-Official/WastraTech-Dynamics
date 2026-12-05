# Frontend Azrya Batik ERP (`frontend/`)

Antarmuka *Single Page Application* (SPA) responsif ponsel-pertama untuk proyek Capstone Asah 2026 **A26-CS087 (WastraTech Dynamics)**.

## Teknologi & Pustaka
- React `^18.3.1` + React Router `^6.28.0`
- Vite `^5.4.11` + Tailwind CSS `^3.4.16`
- Axios `^1.7.9` (interceptor token JWT & penanganan kode error baku)

## Halaman & Peran Akses
- `/login`: Autentikasi email & kata sandi (tanpa shortcut login cepat atau prefill).
- `/dashboard` (`owner`): Filter asal data (`ASLI`/`SINTETIS`), filter kalender real-time, KPI laba rugi (OPEX terpisah), arus kas & piutang DP, Forecast & Rekomendasi Stok, AI Business Advisor Mingguan, Asisten Keuangan RAG, unggah CSV/Excel, dan tautan Analitik Streamlit.
- `/pos` (`owner`, `cashier`): Katalog bergambar, segmen & metode bayar kustom, status Lunas/DP/Belum Bayar, edit item transaksi, dan cetak struk berlogo Azrya Batik (Thermal 80mm/A4/Bluetooth).
- `/expenses/scan` (`owner`, `cashier`): Unggah/uji nota OCR, koreksi item berkeyakinan rendah (`Perlu Verifikasi`), filter riwayat multi-kriteria, dan input manual.
- `/hpp-calculator` (`owner`): Kalkulator BB (WMA aktif, susut, celup), TKL, BOP penyusutan alat, Yield, dan penyimpanan resep ke `hpp_recipes`.
- `/inventory` (`owner` tulis, `cashier` baca): Master Bahan Baku, Produk Katalog bergambar, Riwayat Harga WMA, dan Kamus Data 13 Tabel.
- `/guide` (`owner`, `cashier`): Panduan operasional dan daftar kode error standar.

## Menjalankan & Build
```powershell
cd frontend
npm install
npm run dev
npm run build
```

Variabel lingkungan (`frontend/.env.example`): `VITE_API_BASE_URL`, `VITE_STREAMLIT_URL`. Sudah dilengkapi `vercel.json` untuk deploy SPA ke Vercel.
