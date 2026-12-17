# Modul Data Science Azrya Batik (`data-science/`)

Artefak analitik, formula HPP acuan (`DS 1`), pipeline data wrangling, kamus data 13 tabel, generator data sintetis (`DS 2`), dan dasbor Streamlit.

## Komponen Utama
- `hpp_engine.py`: Implementasi referensi formula HPP dinamis Azrya Batik (`HPP_unit = (BB + TKL + BOP) / Yield`, WMA dinamis, penyusutan alat `(NP - NS) / UP * a`, dan `Harga_saran = HPP_unit / (1 - m_target)`).
- `golden_test_hpp.py`: 11 kasus uji emas mencakup seluruh 4 kategori produk (`kain`, `seragam`, `selendang`, `tas`), WMA multi-pembelian, susut + celup ganda, guard error, sanitasi PII, dan dataset sintetis 500 baris.
- `wrangling.py`: Pembersihan nominal Rupiah & tanggal, deduplikasi kode transaksi, serta penyaringan otomatis kolom sensitif (**Zero Sensitive Data**: `nik`, `no_hp`, `rekening`, `pin`, `password`). Sementara itu, runtime `/internal/v1/wrangle` memakai satu sumber di `ai-service/app/engines/wrangling.py`; file ini tetap alat offline (M-10).
- `generate_synthetic_data.py` & `outputs/azrya_synthetic_500.csv`: 500 baris data sintetis berpola musiman batik (`seed=42`, label eksplisit `SINTETIS`).
- `data_dictionary.md`: Kamus data lengkap 13 tabel dengan 4 label provenance (`ASLI`, `SINTETIS`, `SIMULASI`, `PUBLIK`).
- `streamlit_app.py`: Dasbor analitik interaktif (termasuk `st.file_uploader` CSV/Excel + koneksi DB MySQL/PostgreSQL, tab tren segmen, simulasi sensitivitas HPP, dan evaluasi forecast).

## Pengujian & Menjalankan
```powershell
python data-science/generate_synthetic_data.py
ai-service\.venv\Scripts\pytest.exe data-science\golden_test_hpp.py -v
streamlit run data-science/streamlit_app.py --server.port 8501
```
