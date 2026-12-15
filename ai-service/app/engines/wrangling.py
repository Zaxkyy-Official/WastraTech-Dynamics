"""Normalisasi baris impor tabular murni in-memory (tanpa akses DB/Streamlit).

Adaptasi dari `data-science/wrangling.py` untuk runtime `/internal/v1/wrangle`.
Node tetap pemilik validasi Joi dan penulisan DB (ARCHITECTURE §9.5).
"""

import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

SENSITIVE_PATTERNS = (
    "nik",
    "no_hp",
    "telepon",
    "phone",
    "rekening",
    "pin",
    "password",
    "alamat",
    "email",
)
ALLOWED_SEGMENTS = {"B2G", "B2B", "B2C"}
ALLOWED_METHODS = {"tunai", "transfer", "qris"}
ALLOWED_STATUS = {"lunas", "dp", "belum_bayar"}
ALLOWED_ORIGINS = {"ASLI", "SINTETIS"}
MAX_ROWS = 10_000

CANONICAL_ALIASES: Dict[str, Tuple[str, ...]] = {
    "tanggal": ("tanggal", "date", "tgl", "transaction_date"),
    "total": ("total", "grand_total", "total_bayar", "nominal", "amount"),
    "total_hpp": ("total_hpp", "hpp", "harga_pokok"),
    "pelanggan_tipe": ("pelanggan_tipe", "segmen", "segment", "tipe_pelanggan"),
    "nama_pelanggan_anonim": (
        "nama_pelanggan_anonim",
        "nama_pelanggan",
        "customer_name",
        "nama",
    ),
    "metode_bayar": ("metode_bayar", "metode", "payment_method"),
    "status_bayar": ("status_bayar", "status", "payment_status"),
    "data_origin": ("data_origin", "origin", "provenance"),
    "kode_transaksi": ("kode_transaksi", "kode", "invoice", "no_nota"),
}
REQUIRED_FIELDS = ("tanggal", "total")


def _normalize_key(value: object) -> str:
    return re.sub(r"\s+", "_", str(value).strip().lower())


def _is_sensitive_column(name: str) -> bool:
    normalized = _normalize_key(name)
    return any(pattern in normalized for pattern in SENSITIVE_PATTERNS)


def _column_lookup(row: Dict[str, Any], mapping: Dict[str, str]) -> Dict[str, str]:
    """Peta canonical -> nama kolom asli. Mendukung mapping dua arah."""
    actual = {_normalize_key(key): key for key in row}
    lookup: Dict[str, str] = {}

    for canonical, source in (mapping or {}).items():
        c_key = _normalize_key(canonical)
        s_key = _normalize_key(source)
        if c_key in CANONICAL_ALIASES and s_key in actual:
            lookup[c_key] = actual[s_key]
        elif s_key in CANONICAL_ALIASES and c_key in actual:
            lookup[s_key] = actual[c_key]

    for canonical, aliases in CANONICAL_ALIASES.items():
        if canonical in lookup:
            continue
        for alias in aliases:
            if alias in actual:
                lookup[canonical] = actual[alias]
                break
    return lookup


def _read(row: Dict[str, Any], lookup: Dict[str, str], canonical: str) -> Any:
    key = lookup.get(canonical)
    return row.get(key) if key else None


def clean_currency_value(value: Any) -> Optional[float]:
    """Konversi nominal Rupiah ke float; None bila bukan angka valid."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if not text:
        return None
    negative = text.startswith("(") and text.endswith(")")
    raw = re.sub(r"[Rp\s]", "", text, flags=re.IGNORECASE)
    raw = raw.replace("(", "").replace(")", "")
    if "," in raw and "." in raw:
        raw = raw.replace(".", "").replace(",", ".")
    elif raw.count(".") > 1:
        raw = raw.replace(".", "")
    elif "," in raw:
        raw = raw.replace(",", ".")
    cleaned = re.sub(r"[^0-9.\-]", "", raw)
    if not cleaned or cleaned in {"-", ".", "-."}:
        return None
    try:
        number = float(cleaned)
    except ValueError:
        return None
    return -number if negative else number


def parse_tabular_date(value: Any) -> Optional[date]:
    """Normalisasi ISO/DD-MM-YYYY/DD/MM/YYYY dan serial Excel ke date."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        serial = float(value)
        if 20_000 <= serial <= 80_000:
            return (datetime(1899, 12, 30) + timedelta(days=serial)).date()
        return None
    text = str(value or "").strip()
    if not text:
        return None
    if "T" in text:
        text = text.split("T", 1)[0]
    elif " " in text and re.match(r"^\d{4}-\d{2}-\d{2}\s", text):
        text = text.split(" ", 1)[0]
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%m/%d/%Y"):
        try:
            return datetime.strptime(text[:10], fmt).date()
        except ValueError:
            continue
    return None


def anonymize_customer_name(raw_name: Any, pelanggan_tipe: str, row_index: int) -> str:
    """Zero Sensitive Data: hapus deretan angka panjang dan batasi panjang label."""
    if raw_name is None or not str(raw_name).strip():
        return f"Pelanggan {pelanggan_tipe} #{row_index + 1:03d}"
    text = re.sub(r"\b\d{7,}\b", "[DISENSOR]", str(raw_name).strip())
    return text[:100]


def _pick_allowed(value: Any, allowed: set, default: str) -> str:
    text = str(value if value is not None else "").strip()
    if not text:
        return default
    normalized = text.upper() if default in ALLOWED_SEGMENTS | ALLOWED_ORIGINS else text.lower()
    return normalized if normalized in allowed else default


def wrangle_rows(
    rows: List[Dict[str, Any]],
    mapping: Optional[Dict[str, str]] = None,
    default_origin: str = "ASLI",
) -> Dict[str, Any]:
    """Validasi + normalisasi baris impor; baris invalid masuk `skipped[]`."""
    origin_default = default_origin if default_origin in ALLOWED_ORIGINS else "ASLI"
    normalized_rows: List[Dict[str, Any]] = []
    skipped: List[Dict[str, Any]] = []
    dropped_sensitive: set = set()
    seen_codes: set = set()
    deduplicated = 0
    extra_rows_skipped = 0

    for index, raw_row in enumerate(rows or []):
        if index >= MAX_ROWS:
            extra_rows_skipped += 1
            skipped.append({"row_index": index, "reason": "melebihi_batas_baris"})
            continue
        if not isinstance(raw_row, dict) or not raw_row:
            skipped.append({"row_index": index, "reason": "baris_bukan_objek"})
            continue

        for column in raw_row:
            if _is_sensitive_column(str(column)):
                dropped_sensitive.add(str(column))

        lookup = _column_lookup(raw_row, mapping or {})
        missing = [field for field in REQUIRED_FIELDS if field not in lookup]
        if missing:
            skipped.append(
                {"row_index": index, "reason": f"kolom_wajib_hilang:{','.join(missing)}"}
            )
            continue

        parsed_date = parse_tabular_date(_read(raw_row, lookup, "tanggal"))
        if parsed_date is None:
            skipped.append({"row_index": index, "reason": "tanggal_tidak_valid"})
            continue

        total = clean_currency_value(_read(raw_row, lookup, "total"))
        if total is None or total <= 0:
            skipped.append({"row_index": index, "reason": "total_tidak_valid"})
            continue

        total_hpp = clean_currency_value(_read(raw_row, lookup, "total_hpp"))
        if total_hpp is None or total_hpp < 0:
            total_hpp = round(total * 0.56, 2)

        pelanggan_tipe = _pick_allowed(
            _read(raw_row, lookup, "pelanggan_tipe"), ALLOWED_SEGMENTS, "B2C"
        )
        metode_bayar = _pick_allowed(
            _read(raw_row, lookup, "metode_bayar"), ALLOWED_METHODS, "transfer"
        )
        status_bayar = _pick_allowed(
            _read(raw_row, lookup, "status_bayar"), ALLOWED_STATUS, "lunas"
        )
        data_origin = _pick_allowed(
            _read(raw_row, lookup, "data_origin"), ALLOWED_ORIGINS, origin_default
        )

        raw_code = str(_read(raw_row, lookup, "kode_transaksi") or "").strip()
        code = raw_code[:40] if raw_code else f"IMP-{len(normalized_rows) + 1:04d}"
        if code in seen_codes:
            deduplicated += 1
            skipped.append({"row_index": index, "reason": "duplikat:kode_transaksi"})
            continue
        seen_codes.add(code)

        normalized_rows.append(
            {
                "tanggal": parsed_date.isoformat(),
                "total": round(total, 2),
                "total_hpp": round(total_hpp, 2),
                "laba_kotor": round(total - total_hpp, 2),
                "pelanggan_tipe": pelanggan_tipe,
                "nama_pelanggan_anonim": anonymize_customer_name(
                    _read(raw_row, lookup, "nama_pelanggan_anonim"),
                    pelanggan_tipe,
                    len(normalized_rows),
                ),
                "metode_bayar": metode_bayar,
                "status_bayar": status_bayar,
                "data_origin": data_origin,
                "kode_transaksi": code,
            }
        )

    stats = {
        "rows_in": len(rows or []),
        "rows_valid": len(normalized_rows),
        "rows_skipped": len(skipped),
        "rows_deduplicated": deduplicated,
        "rows_truncated": extra_rows_skipped,
        "dropped_sensitive_columns": sorted(dropped_sensitive),
    }
    return {
        "normalized_rows": normalized_rows,
        "skipped": skipped,
        "stats": stats,
    }

