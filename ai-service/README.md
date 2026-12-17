# AI Service Azrya Batik (`ai-service/`)

Layanan mikro Python + FastAPI untuk OCR Nota Belanja (`AE 1`), AI Business Advisor & Asisten Keuangan RAG (`AE 2`), dan Stock Forecasting (`DS 2`).

## Masalah & Arsitektur
- **Masalah OCR Nota**: Nota belanja bahan baku batik berbentuk foto mentah rentan miring, buram, dan belum terstruktur sehingga perlu pra-pemrosesan gambar sebelum ekstraksi ke master `expenses` & `materials`.
- **Masalah Insight & Tanya-Jawab**: Pemilik UMKM membutuhkan ringkasan keuangan mingguan Bahasa Indonesia tanpa risiko angka melenceng atau halusinasi topik di luar bisnis batik.
- **Serving API (`http://127.0.0.1:8000`)**: Diakses **hanya melalui backend Express** di `/internal/v1/{ocr,forecast,insights,chat,wrangle,health}` dengan header `X-Internal-Token`; rute lama (`/ocr/*`, `/forecast/*`, `/insights/*`, `/chat`) sudah dihapus pada T-F8A-03. Dokumentasi interaktif tersedia di `/docs`.

## Perbandingan Konfigurasi & Evaluasi
- **OCR (`app/services/ocr_service.py`)**: Pra-pemrosesan Pillow (`Auto-orient -> Grayscale -> MedianFilter Denoise -> Autocontrast -> Resize <= 1600px`), lalu memilih `config_b_gemini_vision` (ekstraksi JSON terstruktur) vs `config_a_tesseract` (`pytesseract` `ind+eng` + regex parser), dengan batas keyakinan `OCR_LOW_CONFIDENCE` (`< 75%`) serta draf offline saat layanan tidak tersedia.
- **RAG, Intent & Guardrail (`app/services/insights_service.py`)**: TF-IDF + cosine similarity atas `app/data/rag_knowledge_base.json`, klasifikasi 5 intent in-context (`tanya_hpp`, `tanya_margin`, `laporan_keuangan`, `stok_bahan`, `panduan_aplikasi`) plus `luar_konteks`, dan fallback `"Ringkasan otomatis tanpa AI"` saat `AI_TIMEOUT`/`AI_QUOTA_EXCEEDED`.

## Keterbatasan Terbuka
- Evaluasi kuantitatif F1-score/CER pada >= 50 nota uji hold-out dan penanganan *class imbalance* (`C12..C14`) belum dijalankan pada repositori ini.
- Vector database eksternal (ChromaDB/FAISS) dan kanal bot Telegram/WhatsApp (`C18`, `C26`) belum diimplementasikan.

## Pengujian (`pytest`)
```powershell
Push-Location ai-service
.\.venv\Scripts\pytest.exe tests\test_ai_service.py -v
Pop-Location
```
Mencakup 5 kelompok uji termasuk validasi 12 pertanyaan di luar konteks yang ditolak sopan.
