"""Golden test cases untuk formula HPP dinamis, wrangling, dan data sintetis.

Matriks `GOLDEN_CASES` adalah **sumber tunggal** untuk:
- pytest (kasus emas Python), dan
- `backend/tests/hpp-parity.test.js` (paritas Node `hppCalculator.js` <-> `hpp_engine.py`).

Jalankan `python data-science/golden_test_hpp.py --dump-json` untuk mengekspor
matriks + hasil kalkulasi mesin Python sebagai JSON yang dibaca tes Node.
"""

import json
import sys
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


def _line(item):
    return RecipeMaterialLine(
        nama=item.get("nama", "Bahan"),
        pemakaian_qty=item["pemakaian_qty"],
        harga_wma=item["harga_wma"],
        susut_persen=item.get("susut_persen", 0.0),
        jumlah_celup=item.get("jumlah_celup", 1),
    )


def _lines(items):
    return [_line(item) for item in items]


GOLDEN_CASES = [
    {
        "id": "wma_multi_purchase",
        "pytest_name": "test_wma_multi_purchase_golden",
        "kind": "wma",
        "lots": [
            {"qty_beli": 20.0, "harga_per_satuan": 64500.0},
            {"qty_beli": 15.0, "harga_per_satuan": 68000.0},
        ],
        "expected_golden": {"wma": 66000.0},
    },
    {
        "id": "material_cost_shrinkage_multi_dip",
        "pytest_name": "test_material_cost_shrinkage_and_multi_dip",
        "kind": "material_cost",
        "input": {"pemakaian_qty": 0.12, "harga_wma": 340000.0, "susut_persen": 3.0, "jumlah_celup": 3},
        "expected_golden": {"cost": 126072.0},
    },
    {
        "id": "tool_depreciation",
        "pytest_name": "test_tool_depreciation_golden",
        "kind": "depreciation",
        "input": {"nilai_perolehan": 450000.0, "nilai_sisa": 50000.0, "umur_pakai": 200.0, "alokasi_alat": 1.0},
        "expected_golden": {"depreciation": 2000.0},
    },
    {
        "id": "hpp_batik_tulis_sekar_jagad",
        "pytest_name": "test_hpp_batik_tulis_sekar_jagad_golden",
        "kind": "calculate",
        "payload": {
            "items": [
                {"nama": "Kain Mori Primissima", "pemakaian_qty": 2.5, "harga_wma": 42000.0, "susut_persen": 4.0, "jumlah_celup": 1},
                {"nama": "Lilin Malam Klowong", "pemakaian_qty": 0.85, "harga_wma": 65800.0, "susut_persen": 5.0, "jumlah_celup": 1},
                {"nama": "Pewarna Indigosol", "pemakaian_qty": 0.12, "harga_wma": 340000.0, "susut_persen": 3.0, "jumlah_celup": 3},
            ],
            "m_canting": 2.5,
            "u_canting": 150000.0,
            "u_warna": 110000.0,
            "u_lorod": 60000.0,
            "biaya_energi": 72000.0,
            "biaya_kemasan": 40000.0,
            "nilai_perolehan": 1500000.0,
            "nilai_sisa": 150000.0,
            "umur_pakai": 150.0,
            "alokasi_alat": 1.0,
            "yield_qty": 1.0,
            "m_target": 0.47,
        },
        "expected_golden": {
            "bb": 293998.5,
            "tkl": 545000.0,
            "penyusutan_alat": 9000.0,
            "bop": 121000.0,
            "hpp_unit": 959998.5,
            "harga_saran": 1811317.92,
        },
    },
    {
        "id": "hpp_seragam_asn_batch_yield",
        "pytest_name": "test_hpp_seragam_asn_batch_yield_golden",
        "kind": "calculate",
        "payload": {
            "items": [
                {"nama": "Kain Mori Primissima", "pemakaian_qty": 22.0, "harga_wma": 42000.0, "susut_persen": 2.0, "jumlah_celup": 1},
                {"nama": "Lilin Malam Tembokan", "pemakaian_qty": 3.5, "harga_wma": 58000.0, "susut_persen": 4.0, "jumlah_celup": 1},
                {"nama": "Pewarna Naptol", "pemakaian_qty": 0.8, "harga_wma": 320000.0, "susut_persen": 2.0, "jumlah_celup": 2},
            ],
            "m_canting": 22.0,
            "u_canting": 18000.0,
            "u_warna": 180000.0,
            "u_lorod": 120000.0,
            "biaya_energi": 140000.0,
            "biaya_kemasan": 100000.0,
            "nilai_perolehan": 2500000.0,
            "nilai_sisa": 250000.0,
            "umur_pakai": 150.0,
            "alokasi_alat": 2.0,
            "yield_qty": 10.0,
            "m_target": 0.35,
        },
        "assertions": {"hpp_unit_lt_harga_saran": True},
    },
    {
        "id": "hpp_validation_guards",
        "pytest_name": "test_hpp_validation_guards",
        "kind": "validation",
        "valid_payload": {
            "items": [{"nama": "Kain Mori", "pemakaian_qty": 2.0, "harga_wma": 40000.0}],
            "m_canting": 2.0,
            "u_canting": 100000.0,
            "u_warna": 50000.0,
            "u_lorod": 30000.0,
            "biaya_energi": 20000.0,
            "biaya_kemasan": 10000.0,
            "nilai_perolehan": 500000.0,
            "nilai_sisa": 50000.0,
            "umur_pakai": 100.0,
            "alokasi_alat": 1.0,
        },
        "invalid_cases": [
            {"label": "yield_zero", "type": "calculate", "overrides": {"yield_qty": 0.0, "m_target": 0.4}},
            {"label": "margin_one", "type": "calculate", "overrides": {"yield_qty": 1.0, "m_target": 1.0}},
            {
                "label": "ns_gt_np",
                "type": "depreciation",
                "input": {"nilai_perolehan": 100000.0, "nilai_sisa": 200000.0, "umur_pakai": 100.0, "alokasi_alat": 1.0},
            },
        ],
    },
    {
        "id": "wrangling_zero_sensitive_data",
        "pytest_name": "test_wrangling_zero_sensitive_data_and_currency",
        "kind": "python_only_wrangling",
        "expected_golden": {"laba_kotor": 2200000.0, "dropped_sensitive_columns": ["nik", "no_hp"]},
    },
    {
        "id": "synthetic_500_rows_integrity",
        "pytest_name": "test_synthetic_500_rows_integrity",
        "kind": "python_only_synthetic",
        "expected_golden": {"rows": 500, "all_sintetis": True, "min_total_hpp_gt_zero": True},
    },
    {
        "id": "hpp_selendang_batik_sutra",
        "pytest_name": "test_hpp_selendang_batik_sutra_golden",
        "kind": "calculate",
        "payload": {
            "items": [
                {"nama": "Kain Sutra / Mori Halus", "pemakaian_qty": 1.8, "harga_wma": 52000.0, "susut_persen": 3.0, "jumlah_celup": 1},
                {"nama": "Lilin Malam Klowong", "pemakaian_qty": 0.45, "harga_wma": 66000.0, "susut_persen": 4.0, "jumlah_celup": 1},
                {"nama": "Pewarna Indigosol", "pemakaian_qty": 0.08, "harga_wma": 340000.0, "susut_persen": 2.0, "jumlah_celup": 2},
            ],
            "m_canting": 1.8,
            "u_canting": 85000.0,
            "u_warna": 70000.0,
            "u_lorod": 40000.0,
            "biaya_energi": 45000.0,
            "biaya_kemasan": 25000.0,
            "nilai_perolehan": 1200000.0,
            "nilai_sisa": 150000.0,
            "umur_pakai": 150.0,
            "alokasi_alat": 1.0,
            "yield_qty": 1.0,
            "m_target": 0.45,
        },
        "expected_golden": {
            "bb": 182784.0,
            "tkl": 263000.0,
            "penyusutan_alat": 7000.0,
            "bop": 77000.0,
            "hpp_unit": 522784.0,
            "harga_saran": 950516.36,
        },
    },
    {
        "id": "hpp_tas_etnik_batik_kulit",
        "pytest_name": "test_hpp_tas_etnik_batik_kulit_golden",
        "kind": "calculate",
        "payload": {
            "items": [
                {"nama": "Kain Batik Tulis Potongan", "pemakaian_qty": 3.2, "harga_wma": 42000.0, "susut_persen": 5.0, "jumlah_celup": 1},
                {"nama": "Kulit & Furing Pelapis", "pemakaian_qty": 4.0, "harga_wma": 95000.0, "susut_persen": 2.0, "jumlah_celup": 1},
                {"nama": "Pewarna Soga Alam", "pemakaian_qty": 0.2, "harga_wma": 280000.0, "susut_persen": 3.0, "jumlah_celup": 2},
            ],
            "m_canting": 3.2,
            "u_canting": 60000.0,
            "u_warna": 90000.0,
            "u_lorod": 50000.0,
            "biaya_energi": 60000.0,
            "biaya_kemasan": 80000.0,
            "nilai_perolehan": 2000000.0,
            "nilai_sisa": 200000.0,
            "umur_pakai": 180.0,
            "alokasi_alat": 2.0,
            "yield_qty": 4.0,
            "m_target": 0.40,
        },
        "assertions": {"hpp_unit_lt_harga_saran": True},
    },
    {
        "id": "hpp_below_cost_margin_alert",
        "pytest_name": "test_hpp_below_cost_margin_alert_golden",
        "kind": "calculate",
        "payload": {
            "items": [{"nama": "Kain Mori", "pemakaian_qty": 2.0, "harga_wma": 42000.0}],
            "m_canting": 2.0,
            "u_canting": 100000.0,
            "u_warna": 60000.0,
            "u_lorod": 40000.0,
            "biaya_energi": 30000.0,
            "biaya_kemasan": 20000.0,
            "nilai_perolehan": 500000.0,
            "nilai_sisa": 50000.0,
            "umur_pakai": 150.0,
            "alokasi_alat": 1.0,
            "yield_qty": 1.0,
            "m_target": 0.30,
        },
        "assertions": {"hpp_unit_gt": 350000.0},
    },
]

CASES_BY_ID = {case["id"]: case for case in GOLDEN_CASES}



def _calculate(case_id):
    case = CASES_BY_ID[case_id]
    payload = {key: value for key, value in case["payload"].items() if key != "items"}
    payload["items"] = _lines(case["payload"]["items"])
    return calculate_hpp(**payload)


def test_wma_multi_purchase_golden():
    # Pembelian 1: 20 kg @ Rp 64.500, Pembelian 2: 15 kg @ Rp 68.000 -> WMA = 66.000
    case = CASES_BY_ID["wma_multi_purchase"]
    lots = [
        PurchaseLot(qty_beli=lot["qty_beli"], harga_per_satuan=lot["harga_per_satuan"])
        for lot in case["lots"]
    ]
    assert compute_wma_price(lots) == 66000.0


def test_material_cost_shrinkage_and_multi_dip():
    # 0.12 kg * (1 + 0.03) * 3 celup * Rp 340.000 = Rp 126.072
    cost = compute_material_cost(**CASES_BY_ID["material_cost_shrinkage_multi_dip"]["input"])
    assert cost == 126072.0


def test_tool_depreciation_golden():
    # (NP 450.000 - NS 50.000) / UP 200 * alokasi 1.0 = Rp 2.000
    dep = compute_tool_depreciation(**CASES_BY_ID["tool_depreciation"]["input"])
    assert dep == 2000.0


def test_hpp_batik_tulis_sekar_jagad_golden():
    result = _calculate("hpp_batik_tulis_sekar_jagad")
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
    result = _calculate("hpp_seragam_asn_batch_yield")
    assert result["hpp_unit"] < result["harga_saran"]
    assert round(result["hpp_unit"] / 0.65, 2) == result["harga_saran"]


def test_hpp_validation_guards():
    case = CASES_BY_ID["hpp_validation_guards"]
    base = case["valid_payload"]
    items = _lines(base["items"])
    common = {key: value for key, value in base.items() if key != "items"}
    with pytest.raises(ValueError):
        calculate_hpp(items=items, **common, yield_qty=0.0, m_target=0.4)
    with pytest.raises(ValueError):
        calculate_hpp(items=items, **common, yield_qty=1.0, m_target=1.0)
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
    result = _calculate("hpp_selendang_batik_sutra")
    assert result["bb"] == 182784.0
    assert result["tkl"] == 263000.0
    assert result["penyusutan_alat"] == 7000.0
    assert result["bop"] == 77000.0
    assert result["hpp_unit"] == 522784.0
    assert result["harga_saran"] == round(522784.0 / 0.55, 2)


def test_hpp_tas_etnik_batik_kulit_golden():
    result = _calculate("hpp_tas_etnik_batik_kulit")
    assert result["hpp_unit"] < result["harga_saran"]
    assert round(result["hpp_unit"] / 0.60, 2) == result["harga_saran"]


def test_hpp_below_cost_margin_alert_golden():
    result = _calculate("hpp_below_cost_margin_alert")
    harga_tawar_kustom = 350000.0
    assert harga_tawar_kustom < float(result["hpp_unit"])




_NUMERIC_FIELDS = ("bb", "tkl", "penyusutan_alat", "bop", "total_produksi", "hpp_unit", "harga_saran")


def _numeric_subset(result):
    return {field: float(result[field]) for field in _NUMERIC_FIELDS}


def _live_result(case):
    kind = case["kind"]
    if kind == "wma":
        lots = [
            PurchaseLot(qty_beli=lot["qty_beli"], harga_per_satuan=lot["harga_per_satuan"])
            for lot in case["lots"]
        ]
        return {"wma": float(compute_wma_price(lots))}
    if kind == "material_cost":
        return {"cost": float(compute_material_cost(**case["input"]))}
    if kind == "depreciation":
        return {"depreciation": float(compute_tool_depreciation(**case["input"]))}
    if kind == "calculate":
        return _numeric_subset(_calculate(case["id"]))
    if kind == "validation":
        base = case["valid_payload"]
        items = _lines(base["items"])
        common = {key: value for key, value in base.items() if key != "items"}
        results = []
        for invalid in case["invalid_cases"]:
            raised = False
            try:
                if invalid["type"] == "calculate":
                    calculate_hpp(items=items, **{**common, **invalid["overrides"]})
                else:
                    compute_tool_depreciation(**invalid["input"])
            except ValueError:
                raised = True
            results.append({"label": invalid["label"], "raised": raised})
        return {"results": results}
    if kind == "python_only_wrangling":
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
        return {
            "laba_kotor": float(cleaned.loc[0, "laba_kotor"]),
            "dropped_sensitive_columns": list(report["dropped_sensitive_columns"]),
        }
    if kind == "python_only_synthetic":
        df = generate_synthetic_transactions(n_rows=500, seed=42)
        return {
            "rows": int(len(df)),
            "all_sintetis": bool((df["data_origin"] == "SINTETIS").all()),
            "min_total_hpp": float(df["total_hpp"].min()),
        }
    raise ValueError(f"kind tidak dikenal: {kind}")


def build_parity_dump():
    cases = []
    for case in GOLDEN_CASES:
        entry = dict(case)
        entry["expected_live"] = _live_result(case)
        cases.append(entry)
    return {
        "engine": "data-science/hpp_engine.py",
        "source_matrix": "data-science/golden_test_hpp.py",
        "tolerance": 0.01,
        "case_count": len(cases),
        "cases": cases,
    }


if __name__ == "__main__":
    if "--dump-json" in sys.argv:
        print(json.dumps(build_parity_dump(), ensure_ascii=False))
    else:  # pragma: no cover - pemakaian manual
        print("Gunakan: python golden_test_hpp.py --dump-json", file=sys.stderr)
        sys.exit(2)
