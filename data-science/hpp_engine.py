"""Mesin kalkulasi HPP dinamis untuk kerajinan batik tulis Azrya Batik."""

from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class PurchaseLot:
    qty_beli: float
    harga_per_satuan: float


@dataclass(frozen=True)
class RecipeMaterialLine:
    nama: str
    pemakaian_qty: float
    harga_wma: float
    susut_persen: float = 0.0
    jumlah_celup: int = 1


def compute_wma_price(purchases: List[PurchaseLot]) -> float:
    """Menghitung rata-rata bergerak terbobot harga bahan baku dari riwayat pembelian."""
    if not purchases:
        raise ValueError("Daftar pembelian bahan tidak boleh kosong.")

    total_qty = 0.0
    total_nilai = 0.0
    for lot in purchases:
        if lot.qty_beli <= 0 or lot.harga_per_satuan < 0:
            raise ValueError("Kuantitas pembelian harus > 0 dan harga >= 0.")
        total_qty += float(lot.qty_beli)
        total_nilai += float(lot.qty_beli) * float(lot.harga_per_satuan)

    if total_qty <= 0:
        raise ValueError("Total kuantitas pembelian harus lebih dari nol.")

    return round(total_nilai / total_qty, 2)


def compute_material_cost(
    pemakaian_qty: float,
    harga_wma: float,
    susut_persen: float = 0.0,
    jumlah_celup: int = 1,
) -> float:
    """Menghitung biaya satu baris bahan baku termasuk faktor susut dan jumlah celupan."""
    if pemakaian_qty < 0 or harga_wma < 0:
        raise ValueError("Pemakaian bahan dan harga WMA tidak boleh negatif.")
    if susut_persen < 0 or susut_persen >= 100:
        raise ValueError("Persentase susut harus berada di rentang 0 hingga < 100.")
    if jumlah_celup < 1:
        raise ValueError("Jumlah celup minimal 1.")

    return round(
        float(pemakaian_qty)
        * (1.0 + float(susut_persen) / 100.0)
        * int(jumlah_celup)
        * float(harga_wma),
        2,
    )


def compute_tool_depreciation(
    nilai_perolehan: float,
    nilai_sisa: float,
    umur_pakai: float,
    alokasi_alat: float,
) -> float:
    """Menghitung penyusutan alat produksi per batch: ((NP - NS) / UP) * a."""
    if nilai_perolehan < 0 or nilai_sisa < 0 or alokasi_alat < 0:
        raise ValueError("Nilai perolehan, nilai sisa, dan alokasi alat tidak boleh negatif.")
    if nilai_sisa > nilai_perolehan:
        raise ValueError("Nilai sisa (NS) tidak boleh melebihi nilai perolehan (NP).")
    if umur_pakai <= 0:
        raise ValueError("Umur pakai (UP) harus lebih besar dari nol.")

    return round(((float(nilai_perolehan) - float(nilai_sisa)) / float(umur_pakai)) * float(alokasi_alat), 2)


def calculate_hpp(
    items: List[RecipeMaterialLine],
    m_canting: float,
    u_canting: float,
    u_warna: float,
    u_lorod: float,
    biaya_energi: float,
    biaya_kemasan: float,
    nilai_perolehan: float,
    nilai_sisa: float,
    umur_pakai: float,
    alokasi_alat: float,
    yield_qty: float = 1.0,
    m_target: float = 0.40,
    penyusutan_override: Optional[float] = None,
) -> Dict[str, object]:
    """Menghitung total BB, TKL, BOP, HPP_unit, dan Harga Saran sesuai formula Azrya Batik."""
    if yield_qty <= 0:
        raise ValueError("Yield output layak harus lebih besar dari nol.")
    if m_target < 0 or m_target >= 1:
        raise ValueError("Target margin (m_target) harus berada di rentang [0, 1).")
    if min(m_canting, u_canting, u_warna, u_lorod, biaya_energi, biaya_kemasan) < 0:
        raise ValueError("Komponen upah dan biaya overhead tidak boleh bernilai negatif.")

    item_breakdowns = []
    bb_total = 0.0
    for item in items:
        line_cost = compute_material_cost(
            pemakaian_qty=item.pemakaian_qty,
            harga_wma=item.harga_wma,
            susut_persen=item.susut_persen,
            jumlah_celup=item.jumlah_celup,
        )
        bb_total += line_cost
        item_breakdowns.append(
            {
                "nama": item.nama,
                "pemakaian_qty": float(item.pemakaian_qty),
                "harga_wma": float(item.harga_wma),
                "susut_persen": float(item.susut_persen),
                "jumlah_celup": int(item.jumlah_celup),
                "biaya": line_cost,
            }
        )

    bb_total = round(bb_total, 2)
    upah_nyanting = round(float(m_canting) * float(u_canting), 2)
    tkl_total = round(upah_nyanting + float(u_warna) + float(u_lorod), 2)

    if penyusutan_override is not None:
        if penyusutan_override < 0:
            raise ValueError("Penyusutan alat tidak boleh negatif.")
        penyusutan_alat = round(float(penyusutan_override), 2)
    else:
        penyusutan_alat = compute_tool_depreciation(
            nilai_perolehan=nilai_perolehan,
            nilai_sisa=nilai_sisa,
            umur_pakai=umur_pakai,
            alokasi_alat=alokasi_alat,
        )

    bop_total = round(penyusutan_alat + float(biaya_energi) + float(biaya_kemasan), 2)
    total_produksi = round(bb_total + tkl_total + bop_total, 2)
    hpp_unit = round(total_produksi / float(yield_qty), 2)
    harga_saran = round(hpp_unit / (1.0 - float(m_target)), 2)
    laba_per_unit = round(harga_saran - hpp_unit, 2)

    if total_produksi > 0:
        bb_pct = round((bb_total / total_produksi) * 100.0, 1)
        tkl_pct = round((tkl_total / total_produksi) * 100.0, 1)
        bop_pct = round(100.0 - bb_pct - tkl_pct, 1)
    else:
        bb_pct = 0.0
        tkl_pct = 0.0
        bop_pct = 0.0

    return {
        "bb": bb_total,
        "upah_nyanting": upah_nyanting,
        "tkl": tkl_total,
        "penyusutan_alat": penyusutan_alat,
        "bop": bop_total,
        "total_produksi": total_produksi,
        "yield_qty": float(yield_qty),
        "hpp_unit": hpp_unit,
        "m_target": float(m_target),
        "harga_saran": harga_saran,
        "laba_per_unit": laba_per_unit,
        "bb_pct": bb_pct,
        "tkl_pct": tkl_pct,
        "bop_pct": bop_pct,
        "rincian_bahan": item_breakdowns,
    }
