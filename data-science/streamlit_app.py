"""Dashboard analitik lanjutan Streamlit untuk Azrya Batik (WastraTech Dynamics)."""

import os
from pathlib import Path
from typing import Tuple

import numpy as np
import pandas as pd
import streamlit as st
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error

from hpp_engine import RecipeMaterialLine, calculate_hpp
from wrangling import wrangle_transactions_df

st.set_page_config(
    page_title="Analitik Lanjutan Azrya Batik | WastraTech Dynamics",
    layout="wide",
)


def format_rp(val: float) -> str:
    return f"Rp {val:,.0f}".replace(",", ".")


@st.cache_data(ttl=120)
def load_transactions_source(origin: str) -> Tuple[pd.DataFrame, str]:
    db_client = os.getenv("DB_CLIENT", "csv").lower()
    if db_client == "mysql":
        try:
            import mysql.connector

            conn = mysql.connector.connect(
                host=os.getenv("MYSQL_HOST", "127.0.0.1"),
                port=int(os.getenv("MYSQL_PORT", "3306")),
                user=os.getenv("MYSQL_USER", "root"),
                password=os.getenv("MYSQL_PASSWORD", ""),
                database=os.getenv("MYSQL_DATABASE", "azrya_batik_db"),
            )
            query = (
                "SELECT kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim, "
                "total, total_hpp, laba_kotor, metode_bayar, status_bayar, data_origin "
                "FROM transactions WHERE data_origin = %s ORDER BY tanggal ASC"
            )
            df = pd.read_sql(query, conn, params=(origin,))
            conn.close()
            if not df.empty:
                return df, "MySQL (XAMPP Lokal)"
        except Exception:
            pass

    if db_client == "postgres" and os.getenv("DATABASE_URL"):
        try:
            import psycopg2

            conn = psycopg2.connect(os.getenv("DATABASE_URL"))
            query = (
                "SELECT kode_transaksi, tanggal, pelanggan_tipe, nama_pelanggan_anonim, "
                "total, total_hpp, laba_kotor, metode_bayar, status_bayar, data_origin "
                "FROM public.transactions WHERE data_origin = %s ORDER BY tanggal ASC"
            )
            df = pd.read_sql(query, conn, params=(origin,))
            conn.close()
            if not df.empty:
                return df, "Supabase (PostgreSQL)"
        except Exception:
            pass

    csv_path = Path(__file__).resolve().parent / "outputs" / "azrya_synthetic_500.csv"
    if csv_path.exists():
        df = pd.read_csv(csv_path)
        return df, "Dataset Sintetis Lokal (500 Baris)"

    return pd.DataFrame(), "Kosong"


st.title("Analitik Lanjutan Keuangan, HPP & Forecasting Stok Azrya Batik")
st.caption("Tim A26-CS087 (WastraTech Dynamics) | Capstone Asah 2026")

with st.sidebar:
    st.header("Filter Data")
    origin_choice = st.radio("Asal Data (Provenance)", ["SINTETIS", "ASLI"], index=0)
    st.info("Data SINTETIS dipakai untuk evaluasi model ML 500 baris. Data ASLI mencerminkan transaksi toko.")
    uploaded_file = st.file_uploader(
        "Unggah CSV / Excel Transaksi",
        type=["csv", "xlsx"],
        help="Kolom sensitif (NIK, rekening, PIN, no HP) disaring otomatis sesuai kebijakan Zero Sensitive Data.",
    )

if uploaded_file is not None:
    try:
        raw_df = (
            pd.read_csv(uploaded_file)
            if uploaded_file.name.lower().endswith(".csv")
            else pd.read_excel(uploaded_file)
        )
        df, wrangle_report = wrangle_transactions_df(raw_df, default_origin=origin_choice)
        source_label = f"Unggahan Pengguna ({uploaded_file.name})"
        blocked_cols = wrangle_report.get("dropped_sensitive_columns", [])
        if blocked_cols:
            st.sidebar.warning(f"Kolom sensitif disaring otomatis: {', '.join(blocked_cols)}")
    except Exception as exc:
        st.sidebar.error(f"Gagal memproses unggahan: {exc}")
        df, source_label = load_transactions_source(origin_choice)
else:
    df, source_label = load_transactions_source(origin_choice)
st.caption(f"Sumber Data Aktif: {source_label} ({len(df)} baris)")

if df.empty:
    st.warning("Belum ada data untuk filter ini. Jalankan generator 500 baris atau hubungkan database.")
    st.stop()

df["tanggal"] = pd.to_datetime(df["tanggal"])
df["bulan"] = df["tanggal"].dt.to_period("M").astype(str)

col1, col2, col3, col4 = st.columns(4)
total_omzet = float(df["total"].sum())
total_hpp = float(df["total_hpp"].sum())
total_laba = float(df["laba_kotor"].sum())
margin_pct = (total_laba / total_omzet * 100.0) if total_omzet > 0 else 0.0

col1.metric("Total Omzet", format_rp(total_omzet))
col2.metric("Total HPP", format_rp(total_hpp))
col3.metric("Total Laba Kotor", format_rp(total_laba))
col4.metric("Rata-rata Margin", f"{margin_pct:.1f}%")

tab_trend, tab_hpp, tab_forecast = st.tabs(
    ["Tren Keuangan & Segmen", "Simulasi Sensitivitas HPP", "Evaluasi Forecast Bahan Baku"]
)

with tab_trend:
    monthly = df.groupby("bulan", as_index=False)[["total", "total_hpp", "laba_kotor"]].sum()
    st.subheader("Tren Bulanan Omzet vs Total HPP")
    st.bar_chart(monthly.set_index("bulan")[["total", "total_hpp"]])

    seg_summary = df.groupby("pelanggan_tipe", as_index=False)[["total", "total_hpp", "laba_kotor"]].sum()
    seg_summary["margin_persen"] = (seg_summary["laba_kotor"] / seg_summary["total"] * 100.0).round(1)
    st.subheader("Kontribusi & Margin per Segmen Pelanggan")
    st.dataframe(seg_summary, use_container_width=True)

with tab_hpp:
    st.subheader("Simulasi Kenaikan Harga Kain Mori & Lilin Malam")
    c_a, c_b, c_c = st.columns(3)
    harga_mori = c_a.number_input("Harga Kain Mori (Rp/meter)", min_value=10000, value=42000, step=1000)
    harga_malam = c_b.number_input("Harga Lilin Malam (Rp/kg)", min_value=10000, value=65800, step=1000)
    target_margin = c_c.slider("Target Margin (%)", min_value=15, max_value=65, value=47) / 100.0

    sim = calculate_hpp(
        items=[
            RecipeMaterialLine("Kain Mori Primissima", 2.5, float(harga_mori), susut_persen=4.0, jumlah_celup=1),
            RecipeMaterialLine("Lilin Malam Klowong", 0.85, float(harga_malam), susut_persen=5.0, jumlah_celup=1),
            RecipeMaterialLine("Pewarna Indigosol", 0.12, 340000.0, susut_persen=3.0, jumlah_celup=3),
        ],
        m_canting=2.5,
        u_canting=150000.0,
        u_warna=110000.0,
        u_lorod=60000.0,
        biaya_energi=72000.0,
        biaya_kemasan=40000.0,
        nilai_perolehan=1500000.0,
        nilai_sisa=150000.0,
        umur_pakai=150.0,
        alokasi_alat=1.0,
        yield_qty=1.0,
        m_target=target_margin,
    )
    m1, m2, m3 = st.columns(3)
    m1.metric("HPP per Unit", format_rp(sim["hpp_unit"]))
    m2.metric("Harga Jual Disarankan", format_rp(sim["harga_saran"]))
    m3.metric("Estimasi Laba / Unit", format_rp(sim["laba_per_unit"]))

with tab_forecast:
    st.subheader("Perbandingan Ridge Regression vs Moving Average Baseline (Kebutuhan Kain Mori)")
    weekly = df.set_index("tanggal").resample("W")["total"].sum().reset_index()
    # Konversi omzet mingguan ke estimasi pemakaian kain mori (meter) untuk evaluasi deret waktu
    if "est_kain_mori_meter" in df.columns:
        weekly = df.set_index("tanggal").resample("W")["est_kain_mori_meter"].sum().reset_index()
        series = weekly["est_kain_mori_meter"].values
    else:
        series = (weekly["total"].values / 350000.0)

    if len(series) >= 8:
        X = np.column_stack(
            [
                np.arange(len(series)),
                np.sin(2 * np.pi * np.arange(len(series)) / 4.0),
                np.cos(2 * np.pi * np.arange(len(series)) / 4.0),
            ]
        )
        split = int(len(series) * 0.75)
        model = Ridge(alpha=1.0)
        model.fit(X[:split], series[:split])
        preds = np.maximum(0.0, model.predict(X[split:]))
        baseline = np.full_like(preds, np.mean(series[max(0, split - 4) : split]))

        mae_ml = mean_absolute_error(series[split:], preds)
        rmse_ml = float(np.sqrt(mean_squared_error(series[split:], preds)))
        mae_base = mean_absolute_error(series[split:], baseline)

        f1, f2, f3 = st.columns(3)
        f1.metric("MAE Model ML (meter)", f"{mae_ml:.2f} m")
        f2.metric("RMSE Model ML (meter)", f"{rmse_ml:.2f} m")
        f3.metric("MAE Baseline Rata-rata", f"{mae_base:.2f} m")

        eval_df = pd.DataFrame(
            {
                "Aktual (meter)": series[split:],
                "Prediksi ML": preds,
                "Baseline": baseline,
            }
        )
        st.line_chart(eval_df)
        st.caption(
            "Evaluasi memakai pembagian kronologis 75% latih dan 25% uji tanpa kebocoran data masa depan. "
            "Pada data sintetis 500 baris berpola musiman acak, nilai MAE dapat bervariasi antar jendela waktu dan "
            "disajikan sebagai demonstrasi metodologi, bukan prediksi permintaan riil sebelum data historis multi-tahun UMKM tersedia."
        )
    else:
        st.info("Minimal dibutuhkan 8 minggu data untuk evaluasi deret waktu.")
