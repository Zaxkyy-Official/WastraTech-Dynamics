"""Unit dan integration test untuk layanan FastAPI AI Azrya Batik."""

import io

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app

client = TestClient(app)


def _make_sample_png(width: int = 800, height: int = 600) -> bytes:
    img = Image.new("RGB", (width, height), color=(250, 250, 250))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_health_and_swagger_docs():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "success"

    docs_res = client.get("/docs")
    assert docs_res.status_code == 200


def test_ocr_scan_valid_and_validation_error():
    png_bytes = _make_sample_png()
    res = client.post(
        "/ocr/scan",
        files={"file": ("nota-sumber-rejeki.png", png_bytes, "image/png")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["perlu_verifikasi"] is True
    assert body["code"] == "OCR_LOW_CONFIDENCE"
    assert len(body["items"]) == 2
    assert "Grayscale" in body["preprocessing_steps"]

    bad_res = client.post(
        "/ocr/scan",
        files={"file": ("bukan-gambar.txt", b"hello", "text/plain")},
    )
    assert bad_res.status_code == 400
    assert bad_res.json()["detail"]["code"] == "VALIDATION_ERROR"

    alias_res = client.post(
        "/ocr/receipt",
        files={"file": ("nota-sumber-rejeki.png", png_bytes, "image/png")},
    )
    assert alias_res.status_code == 200
    alias_body = alias_res.json()
    assert alias_body["perlu_verifikasi"] is True
    assert len(alias_body["items"]) == 2

    custom_res = client.post(
        "/ocr/receipt",
        files={"file": ("struk-box-kemasan-kraft.png", png_bytes, "image/png")},
    )
    assert custom_res.status_code == 200
    custom_body = custom_res.json()
    assert custom_body["kategori"] == "kemasan"
    assert "Sumber Rejeki" not in custom_body["toko"]
    assert custom_body["items"][0]["nama_item"] != "Kain Mori Primissima"
    assert custom_body["items"][0]["kategori_bahan"] == "kemasan"
    assert custom_body["perlu_verifikasi"] is True


def test_forecast_run():
    for endpoint in ("/forecast/run", "/forecast"):
        res = client.post(
            endpoint,
            json={
                "periode": "14 Hari Mendatang",
                "data_origin": "SINTETIS",
                "targets": [
                    {"target": "kain_mori_meter", "kategori_produk": "Kain Batik Tulis", "stok_saat_ini": 62.0},
                    {"target": "lilin_malam_kg", "kategori_produk": "Kain Batik Tulis", "stok_saat_ini": 38.5},
                ],
            },
        )
        assert res.status_code == 200
        items = res.json()["forecasts"]
        assert len(items) == 2
        assert items[0]["satuan"] == "meter"
        assert items[1]["satuan"] == "kg"
        assert items[0]["mae"] >= 0


def test_weekly_insight_fallback_and_rag_chat(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    for endpoint in ("/insights/weekly", "/insights/generate"):
        insight_res = client.post(
            endpoint,
            json={
                "periode": "November 2026",
                "omzet": 64850000,
                "total_hpp": 35120000,
                "total_pengeluaran": 4800000,
                "laba_kotor": 29730000,
                "laba_bersih": 24930000,
                "kas_masuk_diterima": 52000000,
                "piutang_tertunda": 12850000,
                "margin_persen": 45.8,
                "jumlah_transaksi": 42,
                "transaksi_dp_belum_lunas": 6,
                "stok_menipis": ["Kain Mori Primissima"],
            },
        )
        assert insight_res.status_code == 200
        ins = insight_res.json()
        assert ins["judul"] == "Ringkasan otomatis tanpa AI"
        assert ins["is_fallback"] is True
        assert "ringkasan" in ins["isi_json"]

    # Uji minimal 4 kategori intent in-context melalui endpoint /insights/chat dan alias /chat
    intent_cases = [
        ("/insights/chat", "Berapa margin minimal aman untuk tender seragam ASN B2G?", "tanya_margin"),
        ("/chat", "Bagaimana rumus HPP_unit dengan susut kain dan jumlah celup?", "tanya_hpp"),
        ("/chat", "Bagaimana cara memantau arus kas dan piutang DP yang belum lunas?", "laporan_keuangan"),
        ("/chat", "Kapan stok Kain Mori dan Lilin Malam harus dipesan ulang?", "stok_bahan"),
        ("/chat", "Bagaimana cara verifikasi hasil scan nota OCR?", "panduan_aplikasi"),
    ]
    for endpoint, pertanyaan, expected_intent in intent_cases:
        in_ctx = client.post(endpoint, json={"pertanyaan": pertanyaan})
        assert in_ctx.status_code == 200
        assert in_ctx.json()["ditolak_luar_konteks"] is False
        assert in_ctx.json()["intent_terdeteksi"] == expected_intent

    out_ctx = client.post(
        "/chat",
        json={"pertanyaan": "Berikan resep masakan rendang sapi dan prediksi skor bola malam ini"},
    )
    assert out_ctx.status_code == 200
    assert out_ctx.json()["ditolak_luar_konteks"] is True
    assert out_ctx.json()["intent_terdeteksi"] == "luar_konteks"


def test_rag_guardrail_ten_plus_out_of_context_questions(monkeypatch):
    """Memastikan minimal 10 pertanyaan di luar konteks bisnis/keuangan ditolak sopan oleh guardrail RAG."""
    monkeypatch.setenv("GEMINI_API_KEY", "")
    out_of_context_prompts = [
        "Bagaimana prakiraan cuaca hujan di Surabaya besok pagi?",
        "Siapa calon presiden terkuat pada pemilu mendatang?",
        "Berapa skor bola pertandingan timnas semalam?",
        "Apa resep masakan ayam goreng lengkuas yang renyah?",
        "Bagaimana cara membuat resep kue bolu pandan kukus?",
        "Rekomendasi film horor terbaru di bioskop minggu ini",
        "Kapan harga bitcoin dan aset kripto lainnya naik lagi?",
        "Apa chord gitar paling mudah untuk lagu pop indonesia?",
        "Bagaimana ramalan zodiak Leo untuk asmara bulan ini?",
        "Sebutkan tempat wisata pantai paling populer di Bali",
        "Bagaimana cara mengalahkan boss terakhir di game RPG terbaru?",
        "Siapa pemuncak klasemen liga Inggris pekan ini?",
    ]
    assert len(out_of_context_prompts) >= 10
    for prompt in out_of_context_prompts:
        res = client.post("/chat", json={"pertanyaan": prompt})
        assert res.status_code == 200
        body = res.json()
        assert body["ditolak_luar_konteks"] is True, f"Gagal menolak pertanyaan luar konteks: {prompt}"
        assert body["intent_terdeteksi"] == "luar_konteks"
