function round2(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

function computeWmaPrice(purchases) {
  if (!Array.isArray(purchases) || purchases.length === 0) {
    throw new Error('Daftar pembelian bahan tidak boleh kosong.');
  }
  let totalQty = 0;
  let totalValue = 0;
  for (const lot of purchases) {
    const qty = Number(lot.qty_beli);
    const price = Number(lot.harga_per_satuan);
    if (qty <= 0 || price < 0) {
      throw new Error('Kuantitas pembelian harus > 0 dan harga >= 0.');
    }
    totalQty += qty;
    totalValue += qty * price;
  }
  return round2(totalValue / totalQty);
}

function computeMaterialCost({ pemakaian_qty, harga_wma, susut_persen = 0, jumlah_celup = 1 }) {
  const qty = Number(pemakaian_qty);
  const price = Number(harga_wma);
  const shrink = Number(susut_persen);
  const dips = Number(jumlah_celup);
  if (qty < 0 || price < 0 || shrink < 0 || shrink >= 100 || dips < 1) {
    throw new Error('Parameter pemakaian bahan baku HPP tidak valid.');
  }
  return round2(qty * (1 + shrink / 100) * dips * price);
}

function computeToolDepreciation({ nilai_perolehan, nilai_sisa, umur_pakai, alokasi_alat }) {
  const np = Number(nilai_perolehan);
  const ns = Number(nilai_sisa);
  const up = Number(umur_pakai);
  const a = Number(alokasi_alat);
  if (np < 0 || ns < 0 || a < 0 || ns > np || up <= 0) {
    throw new Error('Parameter penyusutan alat ((NP - NS) / UP * a) tidak valid.');
  }
  return round2(((np - ns) / up) * a);
}

function calculateHpp({
  items = [],
  m_canting = 0,
  u_canting = 0,
  u_warna = 0,
  u_lorod = 0,
  biaya_energi = 0,
  biaya_kemasan = 0,
  nilai_perolehan = 0,
  nilai_sisa = 0,
  umur_pakai = 1,
  alokasi_alat = 0,
  yield_qty = 1,
  m_target = 0.4,
  penyusutan_override = null,
}) {
  const yieldVal = Number(yield_qty);
  const targetVal = Number(m_target);
  if (yieldVal <= 0) {
    throw new Error('Yield output layak harus lebih besar dari nol.');
  }
  if (targetVal < 0 || targetVal >= 1) {
    throw new Error('Target margin (m_target) harus di antara 0 dan < 1.');
  }

  let bbTotal = 0;
  const rincianBahan = items.map((item) => {
    const biaya = computeMaterialCost({
      pemakaian_qty: item.pemakaian_qty,
      harga_wma: item.harga_wma,
      susut_persen: item.susut_persen ?? 0,
      jumlah_celup: item.jumlah_celup ?? 1,
    });
    bbTotal += biaya;
    return {
      material_id: item.material_id || null,
      nama: item.nama || 'Bahan Baku',
      satuan: item.satuan || '',
      pemakaian_qty: Number(item.pemakaian_qty),
      harga_wma: Number(item.harga_wma),
      susut_persen: Number(item.susut_persen ?? 0),
      jumlah_celup: Number(item.jumlah_celup ?? 1),
      biaya,
    };
  });

  bbTotal = round2(bbTotal);
  const upahNyanting = round2(Number(m_canting) * Number(u_canting));
  const tklTotal = round2(upahNyanting + Number(u_warna) + Number(u_lorod));

  const penyusutanAlat =
    penyusutan_override !== null && penyusutan_override !== undefined
      ? round2(Number(penyusutan_override))
      : computeToolDepreciation({ nilai_perolehan, nilai_sisa, umur_pakai, alokasi_alat });

  const bopTotal = round2(penyusutanAlat + Number(biaya_energi) + Number(biaya_kemasan));
  const totalProduksi = round2(bbTotal + tklTotal + bopTotal);
  const hppUnit = round2(totalProduksi / yieldVal);
  const hargaSaran = round2(hppUnit / (1 - targetVal));
  const labaPerUnit = round2(hargaSaran - hppUnit);

  const bbPct = totalProduksi > 0 ? Math.round((bbTotal / totalProduksi) * 1000) / 10 : 0;
  const tklPct = totalProduksi > 0 ? Math.round((tklTotal / totalProduksi) * 1000) / 10 : 0;
  const bopPct = totalProduksi > 0 ? Math.round((100 - bbPct - tklPct) * 10) / 10 : 0;

  return {
    bb: bbTotal,
    upah_nyanting: upahNyanting,
    tkl: tklTotal,
    penyusutan_alat: penyusutanAlat,
    bop: bopTotal,
    total_produksi: totalProduksi,
    yield_qty: yieldVal,
    hpp_unit: hppUnit,
    m_target: targetVal,
    harga_saran: hargaSaran,
    laba_per_unit: labaPerUnit,
    bb_pct: bbPct,
    tkl_pct: tklPct,
    bop_pct: bopPct,
    rincian_bahan: rincianBahan,
  };
}

module.exports = {
  computeWmaPrice,
  computeMaterialCost,
  computeToolDepreciation,
  calculateHpp,
};
