"""Engine peramalan murni (Ridge vs Moving Average) tanpa orkestrasi I/O."""

from typing import Dict, List, Optional

import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error

DEFAULT_HISTORIES: Dict[str, List[float]] = {
    # Pemakaian Kain Mori (meter) per 2 minggu
    "kain_mori_meter": [108.0, 115.0, 122.0, 118.0, 126.0, 134.0, 129.0, 138.0, 142.0, 136.0, 140.0, 145.0],
    # Pemakaian Lilin Malam (kg) per 2 minggu
    "lilin_malam_kg": [18.5, 20.0, 21.0, 19.5, 22.0, 23.0, 21.5, 22.5, 24.0, 22.0, 23.5, 24.0],
    # Penjualan mingguan (Rupiah)
    "penjualan_mingguan": [
        11800000.0,
        12500000.0,
        13400000.0,
        12900000.0,
        14200000.0,
        15100000.0,
        14600000.0,
        15800000.0,
        16200000.0,
        15400000.0,
        16000000.0,
        16800000.0,
    ],
}

TARGET_META: Dict[str, Dict[str, object]] = {
    "kain_mori_meter": {"satuan": "meter", "safety_default": 40.0, "stok_default": 62.0},
    "lilin_malam_kg": {"satuan": "kg", "safety_default": 10.0, "stok_default": 38.5},
    "penjualan_mingguan": {"satuan": "Rp", "safety_default": 0.0, "stok_default": 0.0},
}


def _build_features(indices: np.ndarray) -> np.ndarray:
    return np.column_stack(
        [
            indices,
            np.sin(2.0 * np.pi * indices / 4.0),
            np.cos(2.0 * np.pi * indices / 4.0),
        ]
    )


def forecast_series(
    target: str,
    kategori_produk: str,
    periode: str,
    stok_saat_ini: Optional[float],
    lead_time_hari: int,
    history: Optional[List[float]],
    data_origin: str = "SINTETIS",
) -> Dict[str, object]:
    """Menjalankan model Ridge Regression dibanding Moving Average Baseline."""
    meta = TARGET_META[target]
    raw_series = history if history and len(history) >= 6 else DEFAULT_HISTORIES[target]
    series = np.array([max(0.0, float(v)) for v in raw_series], dtype=float)

    n = len(series)
    idx = np.arange(n, dtype=float)
    X = _build_features(idx)

    split = max(4, int(n * 0.75))
    model = Ridge(alpha=1.0)
    model.fit(X[:split], series[:split])

    val_preds = np.maximum(0.0, model.predict(X[split:]))
    val_actual = series[split:]
    baseline_val = np.full_like(val_actual, np.mean(series[max(0, split - 4) : split]))

    mae = round(float(mean_absolute_error(val_actual, val_preds)), 2)
    rmse = round(float(np.sqrt(mean_squared_error(val_actual, val_preds))), 2)
    baseline_mae = round(float(mean_absolute_error(val_actual, baseline_val)), 2)

    # Latih ulang pada seluruh histori untuk meramalkan periode berikutnya
    full_model = Ridge(alpha=1.0)
    full_model.fit(X, series)
    next_feat = _build_features(np.array([float(n)]))
    nilai_prediksi = round(max(0.0, float(full_model.predict(next_feat)[0])), 2)

    current_stock = float(stok_saat_ini) if stok_saat_ini is not None else float(meta["stok_default"])
    if target == "penjualan_mingguan":
        stok_pengaman = 0.0
        rekomendasi_order = 0.0
        status_stok = "PROYEKSI"
    else:
        lead_factor = max(1.0, float(lead_time_hari) / 3.0)
        stok_pengaman = round(max(float(meta["safety_default"]), nilai_prediksi * 0.25 * lead_factor), 2)
        rekomendasi_order = round(max(0.0, nilai_prediksi + stok_pengaman - current_stock), 2)
        status_stok = "Pesan Segera" if rekomendasi_order > 0 else "Stok Aman"

    return {
        "target": target,
        "kategori_produk": kategori_produk,
        "periode": periode,
        "satuan": str(meta["satuan"]),
        "stok_saat_ini": round(current_stock, 2),
        "nilai_prediksi": nilai_prediksi,
        "stok_pengaman": stok_pengaman,
        "rekomendasi_order": rekomendasi_order,
        "mae": mae,
        "rmse": rmse,
        "baseline_mae": baseline_mae,
        "model_version": "ridge-seasonal-v1",
        "data_origin": data_origin,
        "status_stok": status_stok,
    }


INTERNAL_FORECAST_KEYS = (
    "target",
    "nilai_prediksi",
    "stok_pengaman",
    "rekomendasi_order",
    "mae",
    "rmse",
    "model_version",
)