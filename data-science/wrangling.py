"""Pipeline wrangling data transaksi dan pengeluaran Azrya Batik berbasis Pandas.

Catatan penempatan (T-F8A-03): runtime `/internal/v1/wrangle` memakai satu sumber
`ai-service/app/engines/wrangling.py` (tanpa pandas). File ini tetap di
`data-science/` sebagai alat analitik offline (M-10) dan tidak dipanggil runtime.
"""

import re
from pathlib import Path
from typing import Tuple

import pandas as pd

SENSITIVE_PATTERNS = ("nik", "no_hp", "telepon", "phone", "rekening", "pin", "password", "alamat")
ALLOWED_SEGMENTS = {"B2G", "B2B", "B2C"}
ALLOWED_METHODS = {"tunai", "transfer"}
ALLOWED_STATUS = {"lunas", "dp", "belum_bayar"}


def clean_currency_value(val: object) -> float:
    """Mengonversi string nominal Rupiah (misal 'Rp 1.850.000') menjadi angka float."""
    if pd.isna(val):
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    raw = str(val).strip()
    raw = re.sub(r"[Rp\s]", "", raw, flags=re.IGNORECASE)
    # Tangani format Indonesia 1.250.000,50 menjadi 1250000.50
    if "," in raw and "." in raw:
        raw = raw.replace(".", "").replace(",", ".")
    elif raw.count(".") > 1:
        raw = raw.replace(".", "")
    elif "," in raw:
        raw = raw.replace(",", ".")
    cleaned = re.sub(r"[^0-9.\-]", "", raw)
    return float(cleaned) if cleaned else 0.0


def anonymize_customer_name(raw_name: object, pelanggan_tipe: str, row_idx: int) -> str:
    """Menerapkan kebijakan Zero Sensitive Data untuk label pelanggan anonim."""
    if pd.isna(raw_name) or not str(raw_name).strip():
        return f"Pelanggan {pelanggan_tipe} #{row_idx + 1:03d}"
    text = str(raw_name).strip()
    # Hapus deretan angka panjang (NIK/rekening/telepon) jika tidak sengaja masuk
    text = re.sub(r"\b\d{7,}\b", "[DISENSOR]", text)
    return text[:100]


def load_tabular_file(file_path: str) -> pd.DataFrame:
    """Membaca berkas CSV atau Excel (.xlsx/.xls) dengan penanganan dependensi aman."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Berkas tidak ditemukan: {file_path}")

    suffix = path.suffix.lower()
    if suffix == ".csv":
        return pd.read_csv(path)
    if suffix in (".xlsx", ".xls"):
        try:
            return pd.read_excel(path)
        except ImportError as exc:
            raise ImportError(
                "Paket openpyxl diperlukan untuk membaca berkas Excel. "
                "Pasang dengan: pip install openpyxl"
            ) from exc
    raise ValueError(f"Format berkas tidak didukung: {suffix}. Gunakan .csv atau .xlsx.")


def wrangle_transactions_df(
    df: pd.DataFrame,
    default_origin: str = "ASLI",
) -> Tuple[pd.DataFrame, dict]:
    """Membersihkan, memvalidasi, dan menstandarkan DataFrame transaksi Azrya Batik."""
    if default_origin not in ("ASLI", "SINTETIS"):
        raise ValueError("default_origin harus 'ASLI' atau 'SINTETIS'.")

    work = df.copy()
    work.columns = [str(c).strip().lower() for c in work.columns]

    dropped_sensitive_cols = []
    for col in list(work.columns):
        if any(pattern in col for pattern in SENSITIVE_PATTERNS):
            dropped_sensitive_cols.append(col)
            work = work.drop(columns=[col])

    required_cols = {"tanggal", "total"}
    missing = required_cols - set(work.columns)
    if missing:
        raise ValueError(f"Kolom wajib tidak ditemukan: {', '.join(sorted(missing))}")

    work["tanggal"] = pd.to_datetime(work["tanggal"], errors="coerce")
    invalid_dates = int(work["tanggal"].isna().sum())
    work = work.dropna(subset=["tanggal"]).reset_index(drop=True)

    work["total"] = work["total"].apply(clean_currency_value)
    if "total_hpp" in work.columns:
        work["total_hpp"] = work["total_hpp"].apply(clean_currency_value)
    else:
        work["total_hpp"] = (work["total"] * 0.56).round(2)

    work["laba_kotor"] = (work["total"] - work["total_hpp"]).round(2)

    if "pelanggan_tipe" not in work.columns:
        work["pelanggan_tipe"] = "B2C"
    work["pelanggan_tipe"] = (
        work["pelanggan_tipe"]
        .astype(str)
        .str.upper()
        .str.strip()
        .where(lambda s: s.isin(ALLOWED_SEGMENTS), "B2C")
    )

    if "nama_pelanggan_anonim" not in work.columns:
        work["nama_pelanggan_anonim"] = ""
    work["nama_pelanggan_anonim"] = [
        anonymize_customer_name(val, seg, idx)
        for idx, (val, seg) in enumerate(zip(work["nama_pelanggan_anonim"], work["pelanggan_tipe"]))
    ]

    if "metode_bayar" not in work.columns:
        work["metode_bayar"] = "transfer"
    work["metode_bayar"] = (
        work["metode_bayar"]
        .astype(str)
        .str.lower()
        .str.strip()
        .where(lambda s: s.isin(ALLOWED_METHODS), "transfer")
    )

    if "status_bayar" not in work.columns:
        work["status_bayar"] = "lunas"
    work["status_bayar"] = (
        work["status_bayar"]
        .astype(str)
        .str.lower()
        .str.strip()
        .where(lambda s: s.isin(ALLOWED_STATUS), "lunas")
    )

    if "data_origin" not in work.columns:
        work["data_origin"] = default_origin
    work["data_origin"] = (
        work["data_origin"]
        .astype(str)
        .str.upper()
        .str.strip()
        .where(lambda s: s.isin({"ASLI", "SINTETIS"}), default_origin)
    )

    before_dedup = len(work)
    if "kode_transaksi" in work.columns:
        work = work.drop_duplicates(subset=["kode_transaksi"]).reset_index(drop=True)
    else:
        work["kode_transaksi"] = [f"IMP-{idx + 1:04d}" for idx in range(len(work))]

    report = {
        "rows_valid": int(len(work)),
        "rows_dropped_invalid_date": invalid_dates,
        "rows_deduplicated": int(before_dedup - len(work)),
        "dropped_sensitive_columns": dropped_sensitive_cols,
    }
    return work, report


if __name__ == "__main__":
    sample_csv = Path(__file__).resolve().parent / "outputs" / "azrya_synthetic_500.csv"
    if sample_csv.exists():
        raw_df = load_tabular_file(str(sample_csv))
        cleaned_df, summary = wrangle_transactions_df(raw_df, default_origin="SINTETIS")
        print("Ringkasan Wrangling:", summary)
        print(cleaned_df.head(3))
