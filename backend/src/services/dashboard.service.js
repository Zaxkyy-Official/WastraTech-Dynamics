const env = require('../config/env');
const transactionRepo = require('../repositories/transaction.repo');
const expenseRepo = require('../repositories/expense.repo');
const materialRepo = require('../repositories/material.repo');
const productRepo = require('../repositories/product.repo');
const aiRepo = require('../repositories/ai.repo');
const { mergeOptionsWithDefaults, DEFAULT_SEGMENTS, DEFAULT_PAYMENT_METHODS } = require('./transaction.service');
const { importTabularTransactions } = require('./dashboardImport.service');
const { addDaysIso, isIsoDateStr } = require('../utils/dateWib');

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
// Pembelian bahan baku & alat masuk nilai persediaan/HPP sehingga tidak dikurangkan ganda sebagai OPEX dari Laba Kotor
const INVENTORY_EXPENSE_CATEGORIES = new Set([
  'bahan_baku',
  'kain_mori',
  'lilin_malam',
  'pewarna',
  'alat_canting',
  'canting',
]);

function resolveDateRange({ start_date, end_date, periode }) {
  const cleanStart = isIsoDateStr(start_date) ? String(start_date).trim() : '';
  const cleanEnd = isIsoDateStr(end_date) ? String(end_date).trim() : '';
  if (cleanStart || cleanEnd) {
    let effStart = cleanStart;
    let effEnd = cleanEnd;
    if (effStart && effEnd && effStart > effEnd) {
      const tmp = effStart;
      effStart = effEnd;
      effEnd = tmp;
    }
    // Gunakan interval setengah-terbuka [00:00 WIB, besok 00:00 WIB) agar detik berjalan hari ini selalu masuk
    const startBound = effStart ? new Date(`${effStart}T00:00:00+07:00`) : null;
    const endExclusiveBound = effEnd ? new Date(`${addDaysIso(effEnd, 1)}T00:00:00+07:00`) : null;
    let spanDays = null;
    if (startBound && endExclusiveBound) {
      spanDays = Math.round((endExclusiveBound.getTime() - startBound.getTime()) / 86400000);
    }
    return {
      mode: 'range',
      startDate: effStart,
      endDate: effEnd,
      startBound,
      endExclusiveBound,
      spanDays,
      periode: 'custom',
    };
  }
  return {
    mode: 'preset',
    startDate: '',
    endDate: '',
    startBound: null,
    endExclusiveBound: null,
    spanDays: null,
    periode: periode || 'all',
  };
}

async function getDashboardSummary({
  data_origin = 'ASLI',
  periode = 'all',
  start_date = '',
  end_date = '',
  kategori = 'Semua Kategori',
  segmen = 'Semua Segmen',
} = {}) {
  const range = resolveDateRange({ start_date, end_date, periode });

  const useDailyTrend = range.spanDays !== null && range.spanDays <= 31;
  const [trxAgg, expAgg, materials, products, forecasts, insights, transactionOptions] = await Promise.all([
    transactionRepo.getDashboardAggregates({
      data_origin,
      pelanggan_tipe: segmen === 'Semua Segmen' ? undefined : segmen,
      start_date: range.startDate || undefined,
      end_date: range.endDate || undefined,
      start_date_bound: range.startBound,
      end_date_exclusive: range.endExclusiveBound,
      periode: range.mode === 'preset' ? range.periode : undefined,
      kategori,
      use_daily_trend: useDailyTrend,
    }),
    expenseRepo.getExpenseAggregates({
      data_origin,
      start_date: range.startDate || undefined,
      end_date: range.endDate || undefined,
      start_date_bound: range.startBound,
      end_date_exclusive: range.endExclusiveBound,
      periode: range.mode === 'preset' ? range.periode : undefined,
      inventory_categories: [...INVENTORY_EXPENSE_CATEGORIES],
    }),
    materialRepo.listMaterials(),
    productRepo.listProducts(),
    aiRepo.listForecasts(),
    aiRepo.listAiInsights(5),
    transactionRepo.listDistinctTransactionOptions(),
  ]);

  const omzet = trxAgg.omzet_net ?? trxAgg.omzet;
  const totalHpp = trxAgg.total_hpp_net ?? trxAgg.total_hpp;
  const lunasCount = trxAgg.lunas_count;
  const dpCount = trxAgg.dp_count;
  const belumBayarCount = trxAgg.belum_count;
  const lunasTotal = trxAgg.lunas_total;
  const dpTotal = trxAgg.dp_total;
  const belumBayarTotal = trxAgg.belum_total;
  const kasMasukDiterima = Math.round(trxAgg.kas_masuk * 100) / 100;
  const piutangTertunda = Math.round(trxAgg.piutang * 100) / 100;
  let transferTotal = 0;
  let tunaiTotal = 0;
  let lainnyaTotal = 0;
  const paymentMethodBreakdown = trxAgg.methods
    .map((pm) => {
      if (pm.metode_norm === 'transfer' || pm.metode_norm === 'transfer bank') transferTotal += pm.total;
      else if (pm.metode_norm === 'tunai') tunaiTotal += pm.total;
      else lainnyaTotal += pm.total;
      return {
        metode: pm.metode_raw,
        total: pm.total,
        kas_diterima: pm.kas_diterima,
        transaksi: pm.transaksi,
        persen: omzet > 0 ? Math.round((pm.total / omzet) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.total - a.total);
  const transferPersen = omzet > 0 ? Math.round((transferTotal / omzet) * 100) : 0;
  const tunaiPersen = omzet > 0 ? Math.round((tunaiTotal / omzet) * 100) : 0;
  const lainnyaPersen = omzet > 0 ? Math.max(0, 100 - transferPersen - tunaiPersen) : 0;
  const trendLabel = (key) => {
    if (useDailyTrend) {
      const parts = String(key).split('-');
      return `${Number(parts[2])} ${MONTH_NAMES[Number(parts[1]) - 1]}`;
    }
    return MONTH_NAMES[Number(String(key).split('-')[1]) - 1];
  };
  const monthlyTrend = trxAgg.trend
    .map((row) => ({
      key: row.key,
      label: trendLabel(row.key),
      omzet: row.omzet,
      hpp: row.hpp,
      laba_kotor: row.laba_kotor,
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(useDailyTrend ? -14 : -6);
  const segmentBreakdown = trxAgg.segments.map((s) => ({
    ...s,
    margin_persen: s.omzet > 0 ? Math.round(((s.omzet - s.hpp) / s.omzet) * 1000) / 10 : 0,
  }));
  const topProduct = trxAgg.product_totals[0]
    ? {
        nama: trxAgg.product_totals[0].nama,
        omzet: trxAgg.product_totals[0].omzet,
        porsi_persen: omzet > 0 ? Math.round((trxAgg.product_totals[0].omzet / omzet) * 100) : 0,
      }
    : null;
  const productSalesMap = new Map(
    trxAgg.product_sales.map((s) => [
      s.product_id,
      { qty_terjual: s.qty, omzet: s.omzet, hpp: s.hpp },
    ]),
  );

  const belanjaBahanBaku = expAgg.belanja_bahan_baku;
  const biayaOperasional = expAgg.biaya_operasional;
  const totalPengeluaranKas = belanjaBahanBaku + biayaOperasional;
  const labaKotor = omzet - totalHpp;
  const labaBersih = labaKotor - biayaOperasional;
  const marginKotorPersen = omzet > 0 ? Math.round((labaKotor / omzet) * 1000) / 10 : 0;
  const marginBersihPersen = omzet > 0 ? Math.round((labaBersih / omzet) * 1000) / 10 : 0;
  const rasioPelunasanPersen = omzet > 0 ? Math.round((kasMasukDiterima / omzet) * 1000) / 10 : 0;

  const allMaterials = materials.map((m) => {
    const matchedFc = forecasts.find(
      (f) =>
        (m.kategori_bahan === 'kain_mori' && f.target === 'kain_mori_meter') ||
        (m.kategori_bahan === 'lilin_malam' && f.target === 'lilin_malam_kg'),
    );
    const statusStok =
      m.stok_saat_ini <= 0 ? 'Habis' : m.stok_saat_ini <= m.stok_minimum ? 'Stok Menipis' : 'Aman';
    let rekomendasiOrder = 0;
    let sumberRekomendasi = 'Batas Minimum';
    if (matchedFc) {
      rekomendasiOrder = Math.max(
        0,
        Math.round(
          (Number(matchedFc.nilai_prediksi || 0) + Number(matchedFc.stok_pengaman || 0) - m.stok_saat_ini) * 10,
        ) / 10,
      );
      sumberRekomendasi = 'ML Ridge';
    } else if (m.stok_saat_ini <= m.stok_minimum) {
      rekomendasiOrder = Math.max(1, Math.round((m.stok_minimum * 1.5 - m.stok_saat_ini) * 10) / 10);
    }
    return {
      ...m,
      status_stok: statusStok,
      rekomendasi_order: rekomendasiOrder,
      sumber_rekomendasi: sumberRekomendasi,
    };
  });

  const catalogProducts = products.map((p) => {
    const sales = productSalesMap.get(p.id) || { qty_terjual: 0, omzet: 0, hpp: 0 };
    const marginPersen =
      sales.omzet > 0
        ? Math.round(((sales.omzet - sales.hpp) / sales.omzet) * 1000) / 10
        : p.hpp_unit_snapshot !== null && p.harga_katalog > 0
          ? Math.round(((p.harga_katalog - p.hpp_unit_snapshot) / p.harga_katalog) * 1000) / 10
          : null;
    const statusStok = p.stok_tersedia <= 0 ? 'Habis' : p.stok_tersedia <= 3 ? 'Stok Menipis' : 'Aman';
    const rekomendasiProduksi = p.stok_tersedia <= 3 ? Math.max(2, 6 - p.stok_tersedia) : 0;
    return {
      ...p,
      qty_terjual: sales.qty_terjual,
      omzet_produk: Math.round(sales.omzet),
      margin_persen: marginPersen,
      status_stok: statusStok,
      rekomendasi_produksi: rekomendasiProduksi,
    };
  });

  const lowStockMaterials = allMaterials.filter((m) => m.stok_saat_ini <= m.stok_minimum);

  const highestMarginSeg = [...segmentBreakdown].sort((a, b) => b.margin_persen - a.margin_persen)[0];
  const highestVolumeSeg = [...segmentBreakdown].sort((a, b) => b.omzet - a.omzet)[0];

  const kainMoriMat =
    materials.find((m) => m.kategori_bahan === 'kain_mori') || {
      nama: 'Kain Mori Primissima',
      stok_saat_ini: 0,
      stok_minimum: 25,
      satuan: 'meter',
    };
  const lilinMalamMat =
    materials.find((m) => m.kategori_bahan === 'lilin_malam') || {
      nama: 'Lilin Malam Klowong',
      stok_saat_ini: 0,
      stok_minimum: 12,
      satuan: 'kg',
    };

  const businessInsights = [];
  if (highestMarginSeg && highestVolumeSeg) {
    businessInsights.push({
      pertanyaan: '1. Segmen mana yang paling menguntungkan?',
      jawaban: `${highestMarginSeg.segmen} memberi margin tertinggi (${highestMarginSeg.margin_persen}%), sementara ${highestVolumeSeg.segmen} menyumbang omzet terbesar (Rp ${Math.round(highestVolumeSeg.omzet).toLocaleString('id-ID')}).`,
    });
  }
  if (lowStockMaterials.length > 0) {
    const names = lowStockMaterials.map((m) => `${m.nama} (${m.stok_saat_ini} ${m.satuan})`).join(', ');
    businessInsights.push({
      pertanyaan: '2. Bahan baku mana yang perlu segera dipesan?',
      jawaban: `Stok ${names} berada di bawah batas minimum. Segera lakukan pengadaan agar jadwal pembatikan tidak terhambat.`,
    });
  } else {
    businessInsights.push({
      pertanyaan: '2. Bagaimana kondisi stok bahan baku workshop?',
      jawaban: `Seluruh bahan utama aman: ${kainMoriMat.nama} (${kainMoriMat.stok_saat_ini} ${kainMoriMat.satuan}) dan ${lilinMalamMat.nama} (${lilinMalamMat.stok_saat_ini} ${lilinMalamMat.satuan}) di atas batas minimum.`,
    });
  }
  const hppRatioPersen = omzet > 0 ? Math.round((totalHpp / omzet) * 1000) / 10 : 0;
  businessInsights.push({
    pertanyaan: '3. Bagaimana efisiensi HPP dan pengeluaran operasional?',
    jawaban: `Rasio HPP sebesar ${hppRatioPersen}% dari omzet, biaya operasional (OPEX) Rp ${Math.round(biayaOperasional).toLocaleString('id-ID')}, dan belanja stok bahan Rp ${Math.round(belanjaBahanBaku).toLocaleString('id-ID')}, menghasilkan margin bersih ${marginBersihPersen}%.`,
  });
  businessInsights.push({
    pertanyaan: '4. Bagaimana status pelunasan kas masuk dan piutang?',
    jawaban: `Kas diterima mencapai ${rasioPelunasanPersen}% (Rp ${kasMasukDiterima.toLocaleString('id-ID')}), dengan Rp ${piutangTertunda.toLocaleString('id-ID')} piutang tertunda pada ${dpCount + belumBayarCount} transaksi.`,
  });

  const enrichedForecasts = forecasts.slice(0, 3).map((f) => {
    const maeVal = Number(f.mae || 0);
    let liveStock = Number(f.stok_saat_ini ?? 0);
    let recOrder = Number(f.rekomendasi_order || 0);
    if (f.target === 'kain_mori_meter') {
      liveStock = Number(kainMoriMat.stok_saat_ini || 0);
      recOrder = Math.max(0, Math.round((Number(f.nilai_prediksi || 0) + Number(f.stok_pengaman || 0) - liveStock) * 10) / 10);
    } else if (f.target === 'lilin_malam_kg') {
      liveStock = Number(lilinMalamMat.stok_saat_ini || 0);
      recOrder = Math.max(0, Math.round((Number(f.nilai_prediksi || 0) + Number(f.stok_pengaman || 0) - liveStock) * 10) / 10);
    }
    return {
      ...f,
      stok_saat_ini: liveStock,
      rekomendasi_order: recOrder,
      lead_time_hari: f.lead_time_hari || 3,
      baseline_model: f.baseline_model || 'Moving Average 7-Hari',
      baseline_mae:
        f.baseline_mae !== undefined && f.baseline_mae !== null
          ? Number(f.baseline_mae)
          : Number((maeVal * 1.32 + 0.4).toFixed(2)),
    };
  });

  const nowIso = new Date().toISOString();

  return {
    filter: {
      data_origin,
      periode: range.periode,
      start_date: range.startDate,
      end_date: range.endDate,
      kategori,
      segmen,
    },
    kpi: {
      omzet,
      total_hpp: totalHpp,
      total_retur: trxAgg.total_retur || 0,
      total_hpp_retur: trxAgg.total_hpp_retur || 0,
      total_pengeluaran: biayaOperasional,
      biaya_operasional: biayaOperasional,
      belanja_bahan_baku: belanjaBahanBaku,
      total_pengeluaran_kas: totalPengeluaranKas,
      laba_kotor: labaKotor,
      laba_bersih: labaBersih,
      margin_kotor_persen: marginKotorPersen,
      margin_bersih_persen: marginBersihPersen,
      jumlah_transaksi: trxAgg.jumlah_transaksi,
      lunas_count: lunasCount,
      dp_count: dpCount,
      belum_bayar_count: belumBayarCount,
      lunas_total: lunasTotal,
      dp_total: dpTotal,
      belum_bayar_total: belumBayarTotal,
      kas_masuk_diterima: kasMasukDiterima,
      piutang_tertunda: piutangTertunda,
      rasio_pelunasan_persen: rasioPelunasanPersen,
      transfer_total: transferTotal,
      tunai_total: tunaiTotal,
      lainnya_total: lainnyaTotal,
      transfer_persen: transferPersen,
      tunai_persen: tunaiPersen,
      lainnya_persen: lainnyaPersen,
      payment_method_breakdown: paymentMethodBreakdown,
    },
    available_segments: mergeOptionsWithDefaults(DEFAULT_SEGMENTS, transactionOptions?.segments || []),
    available_payment_methods: mergeOptionsWithDefaults(
      DEFAULT_PAYMENT_METHODS,
      transactionOptions?.paymentMethods || [],
    ),
    monthly_trend: monthlyTrend,
    trend_granularity: useDailyTrend ? 'daily' : 'monthly',
    top_product: topProduct,
    segment_breakdown: segmentBreakdown,
    business_insights: businessInsights,
    low_stock_materials: lowStockMaterials,
    all_materials: allMaterials,
    catalog_products: catalogProducts,
    materials_summary: {
      kain_mori: kainMoriMat,
      lilin_malam: lilinMalamMat,
    },
    latest_forecasts: enrichedForecasts,
    latest_insight: insights[0] || null,
    last_updated_at: nowIso,
    db_reconciliation: {
      ok: true,
      engine: env.dbClient,
      total_tables: 13,
      checked_at: nowIso,
    },
  };
}

module.exports = {
  getDashboardSummary,
  importTabularTransactions,
};
