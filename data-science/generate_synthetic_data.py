# Author: Haidar Azhar Bihaque Amrulloh (DS952B6Y0699) - DS 2 Forecasting & ML
"""Generator 500 baris data transaksi sintetis Azrya Batik berlabel SINTETIS."""

from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd

PRODUCT_CATALOG: List[Dict[str, object]] = [
    {
        "kode_produk": "PRD-BTK-01",
        "nama": "Kain Batik Tulis Motif Kustom",
        "kategori": "Kain Batik Tulis",
        "harga_katalog": 1850000.0,
        "hpp_unit": 980000.0,
        "mori_meter": 2.5,
        "malam_kg": 0.85,
    },
    {
        "kode_produk": "PRD-BTK-02",
        "nama": "Kain Batik Tulis Parang Kusumo Klasik",
        "kategori": "Kain Batik Tulis",
        "harga_katalog": 2100000.0,
        "hpp_unit": 1050000.0,
        "mori_meter": 2.5,
        "malam_kg": 0.90,
    },
    {
        "kode_produk": "PRD-ASN-01",
        "nama": "Seragam Instansi / Batik ASN Motif Parang",
        "kategori": "Seragam Instansi / ASN",
        "harga_katalog": 325000.0,
        "hpp_unit": 215000.0,
        "mori_meter": 2.2,
        "malam_kg": 0.35,
    },
    {
        "kode_produk": "PRD-ASN-02",
        "nama": "Seragam Instansi / Batik ASN Motif Kawung Probolinggo",
        "kategori": "Seragam Instansi / ASN",
        "harga_katalog": 340000.0,
        "hpp_unit": 225000.0,
        "mori_meter": 2.2,
        "malam_kg": 0.38,
    },
    {
        "kode_produk": "PRD-SLD-01",
        "nama": "Selendang Batik Tulis Sutra Buketan",
        "kategori": "Selendang",
        "harga_katalog": 680000.0,
        "hpp_unit": 390000.0,
        "mori_meter": 1.8,
        "malam_kg": 0.45,
    },
    {
        "kode_produk": "PRD-TAS-01",
        "nama": "Tas Etnik Kulit & Batik Tulis",
        "kategori": "Tas Etnik",
        "harga_katalog": 750000.0,
        "hpp_unit": 420000.0,
        "mori_meter": 0.9,
        "malam_kg": 0.25,
    },
]

SEGMENT_LABELS = {
    "B2G": ["Dinas Daerah Probolinggo", "Kantor Kecamatan", "Sekretariat Pemkab", "OPD Pendidikan"],
    "B2B": ["Sekolah Swasta Mitra", "Hotel Bromo Heritage", "Koperasi Batik Jatim", "Bank Daerah Mitra"],
    "B2C": ["Kolektor Wastra", "Pelanggan Galeri", "Wisatawan Domestik", "Pembeli Kado Etnik"],
}


def generate_synthetic_transactions(n_rows: int = 500, seed: int = 42) -> pd.DataFrame:
    """Membangkitkan n_rows transaksi sintetis dengan pola musiman B2G/B2B/B2C."""
    rng = np.random.default_rng(seed)
    start_date = datetime(2025, 11, 1)
    end_date = datetime(2026, 11, 20)
    span_days = (end_date - start_date).days

    rows = []
    for idx in range(n_rows):
        day_offset = int(rng.integers(0, span_days + 1))
        trx_dt = start_date + timedelta(days=day_offset, hours=int(rng.integers(8, 18)))

        # Bobot musiman: Oktober (Hari Batik) & akhir tahun anggaran B2G lebih ramai
        segment = str(rng.choice(["B2G", "B2B", "B2C"], p=[0.28, 0.32, 0.40]))
        if segment == "B2G":
            product = PRODUCT_CATALOG[int(rng.choice([2, 3]))]
            qty = int(rng.integers(10, 45))
            status = str(rng.choice(["lunas", "dp", "belum_bayar"], p=[0.65, 0.25, 0.10]))
            metode = "transfer"
        elif segment == "B2B":
            product = PRODUCT_CATALOG[int(rng.choice([2, 3, 4, 5]))]
            qty = int(rng.integers(4, 18))
            status = str(rng.choice(["lunas", "dp", "belum_bayar"], p=[0.75, 0.20, 0.05]))
            metode = str(rng.choice(["transfer", "tunai"], p=[0.85, 0.15]))
        else:
            product = PRODUCT_CATALOG[int(rng.choice([0, 1, 4, 5]))]
            qty = int(rng.integers(1, 4))
            status = str(rng.choice(["lunas", "dp"], p=[0.90, 0.10]))
            metode = str(rng.choice(["transfer", "tunai"], p=[0.65, 0.35]))

        price_factor = float(rng.uniform(0.95, 1.06))
        harga_satuan = round(float(product["harga_katalog"]) * price_factor, -2)
        hpp_unit = float(product["hpp_unit"])
        total = round(qty * harga_satuan, 2)
        total_hpp = round(qty * hpp_unit, 2)
        laba_kotor = round(total - total_hpp, 2)

        label_prefix = str(rng.choice(SEGMENT_LABELS[segment]))
        rows.append(
            {
                "kode_transaksi": f"SYN-{trx_dt.strftime('%Y%m')}-{idx + 1:04d}",
                "tanggal": trx_dt.strftime("%Y-%m-%d %H:%M:%S"),
                "pelanggan_tipe": segment,
                "nama_pelanggan_anonim": f"{label_prefix} #{idx + 1:03d}",
                "kode_produk": product["kode_produk"],
                "nama_produk": product["nama"],
                "kategori_produk": product["kategori"],
                "qty": qty,
                "harga_satuan": harga_satuan,
                "hpp_snapshot": hpp_unit,
                "total": total,
                "total_hpp": total_hpp,
                "laba_kotor": laba_kotor,
                "metode_bayar": metode,
                "status_bayar": status,
                "est_kain_mori_meter": round(qty * float(product["mori_meter"]), 2),
                "est_lilin_malam_kg": round(qty * float(product["malam_kg"]), 2),
                "data_origin": "SINTETIS",
            }
        )

    df = pd.DataFrame(rows).sort_values("tanggal").reset_index(drop=True)
    return df


if __name__ == "__main__":
    out_dir = Path(__file__).resolve().parent / "outputs"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "azrya_synthetic_500.csv"
    df_syn = generate_synthetic_transactions(n_rows=500, seed=42)
    df_syn.to_csv(out_path, index=False)
    print(f"Berhasil membangkitkan {len(df_syn)} baris data sintetis di {out_path}")
