"""Golden test cases untuk formula HPP dinamis, wrangling, dan data sintetis."""

from pathlib import Path

import pandas as pd
import pytest

from generate_synthetic_data import generate_synthetic_transactions
from hpp_engine import (
    PurchaseLot,
    RecipeMaterialLine,
    calculate_hpp,
    compute_material_cost,
    compute_tool_depreciation,
    compute_wma_price,
)
from wrangling import clean_currency_value, wrangle_transactions_df


def test_wma_multi_purchase_golden():
    # Pembelian 1: 20 kg @ Rp 64.500, Pembelian 2: 15 kg @ Rp 68.000 -> WMA = 66.000
    lots = [
        PurchaseLot(qty_beli=20.0, harga_per_satuan=64500.0),
        PurchaseLot(qty_beli=15.0, harga_per_satuan=68000.0),
    ]
    assert compute_wma_price(lots) == 66000.0


def test_material_cost_shrinkage_and_multi_dip():
    # 0.12 kg * (1 + 0.03) * 3 celup * Rp 340.000 = Rp 126.072
    cost = compute_material_cost(
        pemakaian_qty=0.12,
        harga_wma=340000.0,
        susut_persen=3.0,
        jumlah_celup=3,
    )
    assert cost == 126072.0


def test_tool_depreciation_golden():
    # (NP 450.000 - NS 50.000) / UP 200 * alokasi 1.0 = Rp 2.000
    dep = compute_tool_depreciation(
        nilai_perolehan=450000.0,
        nilai_sisa=50000.0,
        umur_pakai=200.0,
        alokasi_alat=1.0,
    )
    assert dep == 2000.0


def test_hpp_batik_tulis_sekar_jagad_golden():
    items = [
        RecipeMaterialLine("Kain Mori Primissima", pemakaian_qty=2.5, harga_wma=42000.0, susut_persen=4.0, jumlah_celup=1),
        RecipeMaterialLine("Lilin Malam Klowong", pemakaian_qty=0.85, harga_wma=65800.0, susut_persen=5.0, jumlah_celup=1),
        RecipeMaterialLine("Pewarna Indigosol", pemakaian_qty=0.12, harga_wma=340000.0, susut_persen=3.0, jumlah_celup=3),
    ]
    result = calculate_hpp(
        items=items,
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
        m_target=0.47,
    )
    # BB = 109200 + 58726.5 + 126072 = 293998.5
    # TKL = 375000 + 110000 + 60000 = 545000.0
    # BOP = 9000 + 72000 + 40000 = 121000.0
    # Total = 959998.5 -> Harga Saran = 959998.5 / 0.53 = 1811317.92
    assert result["bb"] == 293998.5
    assert result["tkl"] == 545000.0
    assert result["penyusutan_alat"] == 9000.0
    assert result["bop"] == 121000.0
    assert result["hpp_unit"] == 959998.5
    assert result["harga_saran"] == 1811317.92


def test_hpp_seragam_asn_batch_yield_golden():
    items = [
        RecipeMaterialLine("Kain Mori Primissima", pemakaian_qty=22.0, harga_wma=42000.0, susut_persen=2.0, jumlah_celup=1),
        RecipeMaterialLine("Lilin Malam Tembokan", pemakaian_qty=3.5, harga_wma=58000.0, susut_persen=4.0, jumlah_celup=1),
        RecipeMaterialLine("Pewarna Naptol", pemakaian_qty=0.8, harga_wma=320000.0, susut_persen=2.0, jumlah_celup=2),
    ]
    result = calculate_hpp(
        items=items,
        m_canting=22.0,
        u_canting=18000.0,
        u_warna=180000.0,
        u_lorod=120000.0,
        biaya_energi=140000.0,
        biaya_kemasan=100000.0,
        nilai_perolehan=2500000.0,
        nilai_sisa=250000.0,
        umur_pakai=150.0,
        alokasi_alat=2.0,
        yield_qty=10.0,
        m_target=0.35,
    )
    assert result["hpp_unit"] < result["harga_saran"]
    assert round(result["hpp_unit"] / 0.65, 2) == result["harga_saran"]


def test_hpp_validation_guards():
    items = [RecipeMaterialLine("Kain Mori", 2.0, 40000.0)]
    with pytest.raises(ValueError):
        calculate_hpp(items, 2.0, 100000.0, 50000.0, 30000.0, 20000.0, 10000.0, 500000.0, 50000.0, 100.0, 1.0, yield_qty=0.0, m_target=0.4)
    with pytest.raises(ValueError):
        calculate_hpp(items, 2.0, 100000.0, 50000.0, 30000.0, 20000.0, 10000.0, 500000.0, 50000.0, 100.0, 1.0, yield_qty=1.0, m_target=1.0)
    with pytest.raises(ValueError):
        compute_tool_depreciation(100000.0, 200000.0, 100.0, 1.0)


def test_wrangling_zero_sensitive_data_and_currency():
    assert clean_currency_value("Rp 1.850.000") == 1850000.0
    df = pd.DataFrame(
        [
            {
                "tanggal": "2026-11-15",
                "pelanggan_tipe": "B2G",
                "nama_pelanggan_anonim": "Dinas Hub 081234567890",
                "nik": "3574011234567890",
                "no_hp": "081234567890",
                "total": "Rp 6.500.000",
                "total_hpp": "Rp 4.300.000",
                "metode_bayar": "transfer",
                "status_bayar": "lunas",
            }
        ]
    )
    cleaned, report = wrangle_transactions_df(df, default_origin="ASLI")
    assert "nik" not in cleaned.columns
    assert "no_hp" not in cleaned.columns
    assert report["dropped_sensitive_columns"] == ["nik", "no_hp"]
    assert "[DISENSOR]" in cleaned.loc[0, "nama_pelanggan_anonim"]
    assert cleaned.loc[0, "laba_kotor"] == 2200000.0


def test_synthetic_500_rows_integrity():
    df = generate_synthetic_transactions(n_rows=500, seed=42)
    assert len(df) == 500
    assert (df["data_origin"] == "SINTETIS").all()
    assert (df["total"] > 0).all()
    assert (df["total_hpp"] > 0).all()
    assert set(df["pelanggan_tipe"].unique()) == {"B2G", "B2B", "B2C"}

    out_csv = Path(__file__).resolve().parent / "outputs" / "azrya_synthetic_500.csv"
    if out_csv.exists():
        disk_df = pd.read_csv(out_csv)
        assert len(disk_df) == 500


def test_hpp_selendang_batik_sutra_golden():
    items = [
        RecipeMaterialLine("Kain Sutra / Mori Halus", pemakaian_qty=1.8, harga_wma=52000.0, susut_persen=3.0, jumlah_celup=1),
        RecipeMaterialLine("Lilin Malam Klowong", pemakaian_qty=0.45, harga_wma=66000.0, susut_persen=4.0, jumlah_celup=1),
        RecipeMaterialLine("Pewarna Indigosol", pemakaian_qty=0.08, harga_wma=340000.0, susut_persen=2.0, jumlah_celup=2),
    ]
    result = calculate_hpp(
        items=items,
        m_canting=1.8,
        u_canting=85000.0,
        u_warna=70000.0,
        u_lorod=40000.0,
        biaya_energi=45000.0,
        biaya_kemasan=25000.0,
        nilai_perolehan=1200000.0,
        nilai_sisa=150000.0,
        umur_pakai=150.0,
        alokasi_alat=1.0,
        yield_qty=1.0,
        m_target=0.45,
    )
    assert result["bb"] == 182784.0
    assert result["tkl"] == 263000.0
    assert result["penyusutan_alat"] == 7000.0
    assert result["bop"] == 77000.0
    assert result["hpp_unit"] == 522784.0
    assert result["harga_saran"] == round(522784.0 / 0.55, 2)


def test_hpp_tas_etnik_batik_kulit_golden():
    items = [
        RecipeMaterialLine("Kain Batik Tulis Potongan", pemakaian_qty=3.2, harga_wma=42000.0, susut_persen=5.0, jumlah_celup=1),
        RecipeMaterialLine("Kulit & Furing Pelapis", pemakaian_qty=4.0, harga_wma=95000.0, susut_persen=2.0, jumlah_celup=1),
        RecipeMaterialLine("Pewarna Soga Alam", pemakaian_qty=0.2, harga_wma=280000.0, susut_persen=3.0, jumlah_celup=2),
    ]
    result = calculate_hpp(
        items=items,
        m_canting=3.2,
        u_canting=60000.0,
        u_warna=90000.0,
        u_lorod=50000.0,
        biaya_energi=60000.0,
        biaya_kemasan=80000.0,
        nilai_perolehan=2000000.0,
        nilai_sisa=200000.0,
        umur_pakai=180.0,
        alokasi_alat=2.0,
        yield_qty=4.0,
        m_target=0.40,
    )
    assert result["hpp_unit"] < result["harga_saran"]
    assert round(result["hpp_unit"] / 0.60, 2) == result["harga_saran"]


def test_hpp_below_cost_margin_alert_golden():
    result = calculate_hpp(
        items=[RecipeMaterialLine("Kain Mori", pemakaian_qty=2.0, harga_wma=42000.0)],
        m_canting=2.0,
        u_canting=100000.0,
        u_warna=60000.0,
        u_lorod=40000.0,
        biaya_energi=30000.0,
        biaya_kemasan=20000.0,
        nilai_perolehan=500000.0,
        nilai_sisa=50000.0,
        umur_pakai=150.0,
        alokasi_alat=1.0,
        yield_qty=1.0,
        m_target=0.30,
    )
    harga_tawar_kustom = 350000.0
    assert harga_tawar_kustom < float(result["hpp_unit"])

