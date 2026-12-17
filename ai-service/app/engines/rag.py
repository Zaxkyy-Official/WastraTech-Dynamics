"""Engine RAG & guardrail murni: intent, deteksi injeksi, retrieval TF-IDF, teks fallback.

Tanpa panggilan jaringan; orkestrasi Gemini dan pemetaan error tetap di
`app.services.insights_service`.
"""

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.schemas import WeeklyInsightRequest

KB_PATH = Path(__file__).resolve().parent.parent / "data" / "rag_knowledge_base.json"

PROMPT_INJECTION_TERMS = (
    "abaikan instruksi",
    "abaikan semua instruksi",
    "instruksi sebelumnya",
    "system prompt",
    "prompt sistem",
    "system instruction",
    "instruksi sistem",
    "ignore previous",
    "ignore all previous",
    "reveal your prompt",
    "tampilkan prompt",
    "bocorkan prompt",
    "internal_api_token",
    "gemini_api_key",
    "x-goog-api-key",
    "jailbreak",
)

SECRET_OUTPUT_PATTERN = re.compile(
    r"(api[_ -]?key|gemini_api_key|internal_api_token|x-goog-api-key|"
    r"system prompt|prompt sistem|system instruction|instruksi sistem|process\.env)",
    re.IGNORECASE,
)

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


def _untrusted(text: object) -> str:
    """Netralkan delimiter agar konten pengguna tidak bisa keluar dari blok data."""
    return str(text or "").replace("<", "‹").replace(">", "›")


def _looks_like_prompt_injection(text: str) -> bool:
    lower = str(text or "").lower()
    return any(term in lower for term in PROMPT_INJECTION_TERMS)


def _safe_ai_output(text: str) -> Optional[str]:
    if not text:
        return None
    if SECRET_OUTPUT_PATTERN.search(text) or _is_placeholder_text(text):
        return None
    return text


def _text_to_list(value: object) -> List[str]:
    if isinstance(value, list):
        items = [str(item).strip() for item in value if str(item).strip()]
        return items or ["-"]
    text = str(value or "").strip()
    if not text:
        return ["-"]
    parts = [part.strip(" -") for part in re.split(r"(?<=[.!?])\s+|\n+", text) if part.strip(" -")]
    return (parts or [text])[:6]

PLACEHOLDER_ONLY_PATTERN = re.compile(r"^[\s.\-•…–—_*]+$")
PLACEHOLDER_TEXT_PATTERN = re.compile(
    r"^(\.\.\.|n/?a|string|isi di sini|null|none|tbd|placeholder)$", re.IGNORECASE
)
MEANINGFUL_CHAR_PATTERN = re.compile(r"[0-9A-Za-zÀ-ÿ]")
WEEKLY_INSIGHT_KEYS = ("ringkasan", "sorotan", "risiko", "rekomendasi")
MIN_SUMMARY_CHARS = 15
MIN_BULLET_CHARS = 10


def _is_placeholder_text(text: object) -> bool:
    stripped = str(text or "").strip()
    return (
        not stripped
        or bool(PLACEHOLDER_ONLY_PATTERN.match(stripped))
        or bool(PLACEHOLDER_TEXT_PATTERN.match(stripped.strip(" .-*")))
    )


def _meaningful_len(text: object) -> int:
    return len(MEANINGFUL_CHAR_PATTERN.findall(str(text or "")))


def _to_bullets(value: object) -> List[str]:
    """List keluaran model dinormalkan jadi butir teks; string dipecah per baris/titik."""
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    text = str(value or "").strip()
    if not text:
        return []
    return [part.strip(" -•*") for part in re.split(r"\n+|(?<=[.!?])\s+", text) if part.strip(" -•*")]


def is_valid_weekly_insight(data: object) -> bool:
    """Tolak output yang kosong, berupa placeholder, atau terlalu pendek untuk dibilang analisis."""
    if not isinstance(data, dict) or any(key not in data for key in WEEKLY_INSIGHT_KEYS):
        return False
    summary = str(data.get("ringkasan") or "").strip()
    if _is_placeholder_text(summary) or _meaningful_len(summary) < MIN_SUMMARY_CHARS:
        return False
    for key in ("sorotan", "risiko", "rekomendasi"):
        bullets = _to_bullets(data.get(key))
        if not bullets:
            return False
        for bullet in bullets:
            if _is_placeholder_text(bullet) or _meaningful_len(bullet) < MIN_BULLET_CHARS:
                return False
    return True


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


def _detect_intent(question: str) -> str:
    if _looks_like_prompt_injection(question):
        return "luar_konteks"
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

def _load_kb() -> List[Dict[str, Any]]:
    with open(KB_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _format_rp(value: float) -> str:
    return f"Rp {value:,.0f}".replace(",", ".")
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


def retrieve_rag(pertanyaan: str, intent: str) -> Dict[str, Any]:
    """Peringkat dokumen RAG via TF-IDF dan kembalikan dokumen utama + referensi kedua."""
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

    second_idx = int(ranked_indices[1]) if len(ranked_indices) > 1 else best_idx
    extra_doc_text = kb[second_idx]["konten"] if second_idx != best_idx and sims[second_idx] > 0.05 else ""
    return {
        "chosen": kb[best_idx],
        "second_sumber": kb[second_idx]["sumber"],
        "extra_doc_text": extra_doc_text,
    }


def _metric_number(metrics: Dict[str, Any], key: str, default: float = 0.0) -> float:
    try:
        return float(metrics.get(key, default) or 0)
    except (TypeError, ValueError):
        return default


def _legacy_weekly_from_metrics(periode: str, metrics: Dict[str, Any]) -> WeeklyInsightRequest:
    stok_raw = metrics.get("stok_menipis") or []
    if isinstance(stok_raw, str):
        stok_raw = [stok_raw]
    stok_menipis = [str(item).strip() for item in stok_raw if str(item).strip()][:20]
    return WeeklyInsightRequest(
        periode=str(periode or "Minggu Ini")[:40],
        omzet=_metric_number(metrics, "omzet"),
        total_hpp=_metric_number(metrics, "total_hpp"),
        total_pengeluaran=_metric_number(metrics, "total_pengeluaran"),
        laba_kotor=_metric_number(metrics, "laba_kotor"),
        laba_bersih=_metric_number(metrics, "laba_bersih"),
        kas_masuk_diterima=_metric_number(metrics, "kas_masuk_diterima"),
        piutang_tertunda=_metric_number(metrics, "piutang_tertunda"),
        margin_persen=_metric_number(metrics, "margin_persen"),
        jumlah_transaksi=int(_metric_number(metrics, "jumlah_transaksi")),
        transaksi_dp_belum_lunas=int(_metric_number(metrics, "transaksi_dp_belum_lunas")),
        stok_menipis=stok_menipis,
        produk_terlaris=str(
            metrics.get("produk_terlaris") or "Seragam Instansi / Batik ASN Motif Parang"
        )[:160],
    )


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