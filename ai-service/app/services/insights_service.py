"""Layanan AI Business Advisor mingguan dan Asisten Keuangan RAG + deteksi intent."""

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import get_settings
from app.schemas import WeeklyInsightRequest
from app.services.gemini_client import generate_content_rest, sanitize_ai_text

KB_PATH = Path(__file__).resolve().parent.parent / "data" / "rag_knowledge_base.json"

OUT_OF_CONTEXT_TERMS = {
    "resep masakan",
    "ayam goreng",
    "rendang",
    "cuaca",
    "politik",
    "presiden",
    "sepak bola",
    "skor bola",
    "artis",
    "film",
    "kripto",
    "bitcoin",
    "saham",
    "game",
    "chord gitar",
    "ramalan zodiak",
    "tempat wisata",
    "tiket pesawat",
    "resep kue",
    "klasemen liga",
    "lirik lagu",
}

INTENT_RULES: List[Tuple[str, List[str]]] = [
    ("tanya_hpp", ["hpp", "harga pokok", "susut", "celup", "nyanting", "lorod", "bop", "tkl", "yield", "penyusutan", "harga saran"]),
    ("tanya_margin", ["margin", "laba", "untung", "rugi", "b2g", "b2b", "b2c", "tender", "asn", "di bawah hpp", "wma", "katalog"]),
    ("laporan_keuangan", ["arus kas", "laporan", "omzet", "kas", "dp", "belum bayar", "lunas", "piutang", "transfer", "tunai", "pengeluaran", "pelunasan"]),
    ("stok_bahan", ["stok", "kain mori", "mori", "lilin", "malam", "pewarna", "safety stock", "order", "forecast", "prediksi", "menipis"]),
    ("panduan_aplikasi", ["ocr", "nota", "struk", "scan", "pindai", "verifikasi", "confidence", "privasi", "keamanan", "asli", "sintetis", "fallback", "gemini", "error", "unauthorized", "ai_timeout", "cara", "panduan", "upload", "csv", "excel", "pos", "kalkulator", "aplikasi"]),
]


def _load_kb() -> List[Dict[str, Any]]:
    with open(KB_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _format_rp(value: float) -> str:
    return f"Rp {value:,.0f}".replace(",", ".")


def _build_deterministic_weekly_insight(req: WeeklyInsightRequest) -> Dict[str, str]:
    stok_list = ", ".join(req.stok_menipis) if req.stok_menipis else "tidak ada bahan kritis"
    ringkasan = (
        f"Pada {req.periode}, omzet tercatat {_format_rp(req.omzet)} dari {req.jumlah_transaksi} transaksi "
        f"dengan total HPP {_format_rp(req.total_hpp)} dan laba bersih {_format_rp(req.laba_bersih)}."
    )
    sorotan = (
        f"Laba kotor mencapai {_format_rp(req.laba_kotor)} (margin {req.margin_persen:.1f}%), "
        f"didukung performa {req.produk_terlaris} serta kas masuk diterima {_format_rp(req.kas_masuk_diterima)}."
    )
    risiko = (
        f"Terdapat {req.transaksi_dp_belum_lunas} transaksi berstatus DP/Belum Bayar dengan piutang tertunda "
        f"{_format_rp(req.piutang_tertunda)} dan pantauan stok menipis: {stok_list}."
    )
    if req.stok_menipis:
        rekomendasi = (
            f"Prioritaskan pengadaan {stok_list} sebelum jadwal pembatikan pekan depan dan "
            "tagih pelunasan transaksi DP agar kas operasional tetap lancar."
        )
    else:
        rekomendasi = (
            "Pertahankan margin minimal 28% untuk penawaran B2G dan evaluasi ulang resep HPP setiap ada nota bahan baru."
        )
    return {
        "ringkasan": ringkasan,
        "sorotan": sorotan,
        "risiko": risiko,
        "rekomendasi": rekomendasi,
    }


def generate_weekly_insight(req: WeeklyInsightRequest) -> Dict[str, Any]:
    """Menghasilkan ringkasan mingguan via Gemini REST API dengan fallback deterministik aman."""
    settings = get_settings()
    prompt_version = "azrya-weekly-v2"

    if settings.gemini_api_key:
        prompt = (
            "Anda adalah penasihat keuangan UMKM batik tulis Azrya Batik (Probolinggo). "
            "Berdasarkan data finansial aktual di bawah, balas HANYA dalam JSON valid (tanpa markdown) "
            'dengan kunci "ringkasan", "sorotan", "risiko", "rekomendasi" dalam Bahasa Indonesia padat, '
            "sebutkan nominal Rupiah atau persentase nyata dari metrik, dan jangan gunakan tanda em dash.\n"
            f"Data aktual: {req.model_dump_json()}"
        )
        raw_text, err_code = generate_content_rest(
            parts=[{"text": prompt}],
            api_key=settings.gemini_api_key,
            primary_model=settings.gemini_model,
            response_mime_type="application/json",
            timeout_seconds=min(12.0, float(settings.ai_timeout_seconds)),
            temperature=0.2,
        )
        if raw_text:
            try:
                clean_json = re.sub(r"^```json\s*|\s*```$", "", raw_text.strip(), flags=re.IGNORECASE).strip()
                parsed = json.loads(clean_json)
                if all(k in parsed for k in ("ringkasan", "sorotan", "risiko", "rekomendasi")):
                    return {
                        "status": "success",
                        "code": "OK",
                        "message": "Ringkasan AI Business Advisor berhasil dibuat oleh Gemini AI.",
                        "judul": "Ringkasan AI Advisor Mingguan",
                        "periode": req.periode,
                        "prompt_version": prompt_version,
                        "is_fallback": False,
                        "insight_status": "success",
                        "isi_json": {
                            "ringkasan": sanitize_ai_text(str(parsed["ringkasan"])),
                            "sorotan": sanitize_ai_text(str(parsed["sorotan"])),
                            "risiko": sanitize_ai_text(str(parsed["risiko"])),
                            "rekomendasi": sanitize_ai_text(str(parsed["rekomendasi"])),
                        },
                    }
            except Exception:
                err_code = "AI_INVALID_JSON"

        fallback_content = _build_deterministic_weekly_insight(req)
        return {
            "status": "success",
            "code": err_code or "AI_TIMEOUT",
            "message": "Layanan Gemini sedang tidak tersedia, menampilkan ringkasan otomatis tanpa AI.",
            "judul": "Ringkasan otomatis tanpa AI",
            "periode": req.periode,
            "prompt_version": prompt_version,
            "is_fallback": True,
            "insight_status": "fallback",
            "isi_json": fallback_content,
        }

    fallback_content = _build_deterministic_weekly_insight(req)
    return {
        "status": "success",
        "code": "OK",
        "message": "Ringkasan otomatis tanpa AI berhasil disusun dari data aktual.",
        "judul": "Ringkasan otomatis tanpa AI",
        "periode": req.periode,
        "prompt_version": prompt_version,
        "is_fallback": True,
        "insight_status": "fallback",
        "isi_json": fallback_content,
    }


def _detect_intent(question: str) -> str:
    q = question.lower()
    if any(term in q for term in OUT_OF_CONTEXT_TERMS):
        return "luar_konteks"

    best_intent = "luar_konteks"
    best_hits = 0
    for intent_name, keywords in INTENT_RULES:
        hits = sum(1 for kw in keywords if kw in q)
        if hits > best_hits:
            best_hits = hits
            best_intent = intent_name

    # Pertanyaan umum seputar Azrya Batik tetap diterima menuju panduan aplikasi
    if best_hits == 0 and any(w in q for w in ("azrya", "batik", "harga", "jual", "produksi", "bahan", "biaya", "keuangan", "usaha")):
        return "panduan_aplikasi"

    return best_intent


def _format_context_snippet(context_metrics: Optional[Dict[str, Any]]) -> str:
    if not context_metrics:
        return ""
    parts: List[str] = []
    omzet = context_metrics.get("omzet")
    total_hpp = context_metrics.get("total_hpp")
    pengeluaran = context_metrics.get("total_pengeluaran")
    laba_bersih = context_metrics.get("laba_bersih")
    margin = context_metrics.get("margin_persen")
    kas_masuk = context_metrics.get("kas_masuk_diterima")
    piutang = context_metrics.get("piutang_tertunda")
    if omzet is not None and margin is not None:
        summary = f"Omzet {_format_rp(float(omzet))}, Margin Kotor {float(margin):.1f}%"
        if total_hpp is not None:
            summary += f", Total HPP {_format_rp(float(total_hpp))}"
        if pengeluaran is not None:
            summary += f", Pengeluaran {_format_rp(float(pengeluaran))}"
        if laba_bersih is not None:
            summary += f", Laba Bersih {_format_rp(float(laba_bersih))}"
        parts.append(summary + ".")
    if kas_masuk is not None and piutang is not None:
        parts.append(f"Kas masuk diterima {_format_rp(float(kas_masuk))} dan piutang tertunda {_format_rp(float(piutang))}.")
    stok_menipis = context_metrics.get("stok_menipis")
    if stok_menipis:
        parts.append(f"Stok menipis saat ini: {', '.join(stok_menipis)}.")
    stok_bahan = context_metrics.get("stok_bahan")
    if isinstance(stok_bahan, list) and stok_bahan:
        ringkas = ", ".join(
            f"{m.get('nama')} ({m.get('stok_saat_ini')} {m.get('satuan')})"
            for m in stok_bahan[:5]
        )
        parts.append(f"Stok bahan utama: {ringkas}.")
    return " ".join(parts)


def answer_financial_question(pertanyaan: str, context_metrics: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Menjawab pertanyaan operasional Azrya Batik dengan RAG + Gemini serta guardrail topik."""
    intent = _detect_intent(pertanyaan)
    if intent == "luar_konteks":
        return {
            "status": "success",
            "code": "OK",
            "pertanyaan": pertanyaan,
            "intent_terdeteksi": "luar_konteks",
            "jawaban": (
                "Maaf, pertanyaan tersebut berada di luar lingkup asisten keuangan Azrya Batik. "
                "Silakan tanyakan seputar perhitungan HPP batik tulis, margin segmen B2G/B2B/B2C, "
                "laporan keuangan/piutang, stok Kain Mori dan Lilin Malam, atau panduan aplikasi."
            ),
            "sumber_rag": "Kebijakan Guardrail Asisten Azrya Batik",
            "ditolak_luar_konteks": True,
        }

    kb = _load_kb()
    corpus = [f"{doc['sumber']} {' '.join(doc['kata_kunci'])} {doc['konten']}" for doc in kb]
    vectorizer = TfidfVectorizer()
    tfidf = vectorizer.fit_transform(corpus + [pertanyaan])
    sims = cosine_similarity(tfidf[-1], tfidf[:-1]).flatten()

    ranked_indices = np.argsort(-sims).tolist()
    best_idx = int(ranked_indices[0])
    if sims[best_idx] <= 0.01:
        for idx, doc in enumerate(kb):
            if doc["topik"] == intent:
                best_idx = idx
                break

    chosen = kb[best_idx]
    second_idx = int(ranked_indices[1]) if len(ranked_indices) > 1 else best_idx
    extra_doc_text = kb[second_idx]["konten"] if second_idx != best_idx and sims[second_idx] > 0.05 else ""

    live_snippet = _format_context_snippet(context_metrics)
    det_answer = f"{chosen['konten']} {live_snippet}".strip() if live_snippet else chosen["konten"]

    settings = get_settings()
    if settings.gemini_api_key:
        rag_prompt = (
            "Anda adalah Asisten Keuangan & Operasional UMKM Azrya Batik (Probolinggo). "
            "Jawab pertanyaan pengguna secara singkat, akurat, ramah, dalam Bahasa Indonesia (maksimal 4 kalimat), "
            "hanya berdasar referensi RAG dan metrik database berikut, tanpa tanda em dash:\n"
            f"Referensi 1 ({chosen['sumber']}): {chosen['konten']}\n"
            + (f"Referensi 2 ({kb[second_idx]['sumber']}): {extra_doc_text}\n" if extra_doc_text else "")
            + (f"Data Database Terkini: {live_snippet}\n" if live_snippet else "")
            + f"Pertanyaan Pengguna: {pertanyaan}"
        )
        ai_text, _ = generate_content_rest(
            parts=[{"text": rag_prompt}],
            api_key=settings.gemini_api_key,
            primary_model=settings.gemini_model,
            timeout_seconds=min(10.0, float(settings.ai_timeout_seconds)),
            temperature=0.2,
        )
        if ai_text:
            return {
                "status": "success",
                "code": "OK",
                "pertanyaan": pertanyaan,
                "intent_terdeteksi": intent,
                "jawaban": ai_text,
                "sumber_rag": f"{chosen['sumber']} (RAG + Gemini AI)",
                "ditolak_luar_konteks": False,
            }

    return {
        "status": "success",
        "code": "OK",
        "pertanyaan": pertanyaan,
        "intent_terdeteksi": intent,
        "jawaban": det_answer,
        "sumber_rag": chosen["sumber"],
        "ditolak_luar_konteks": False,
    }
