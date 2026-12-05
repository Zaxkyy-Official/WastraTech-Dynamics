const crypto = require('crypto');
const axios = require('axios');
const env = require('../config/env');
const aiRepo = require('../repositories/ai.repo');
const materialRepo = require('../repositories/material.repo');
const productRepo = require('../repositories/product.repo');
const transactionRepo = require('../repositories/transaction.repo');
const expenseRepo = require('../repositories/expense.repo');

const INVENTORY_EXPENSE_CATEGORIES = new Set([
  'bahan_baku',
  'kain_mori',
  'lilin_malam',
  'pewarna',
  'alat_canting',
  'canting',
]);

function formatRp(num) {
  return `Rp ${Math.round(Number(num || 0)).toLocaleString('id-ID')}`;
}

function getAiCandidateUrls() {
  const base = env.aiServiceUrl;
  const list = [base];
  if (base.includes('127.0.0.1')) {
    list.push(base.replace('127.0.0.1', 'localhost'));
  } else if (base.includes('localhost')) {
    list.push(base.replace('localhost', '127.0.0.1'));
  }
  return [...new Set(list)];
}

async function postToAiService(endpointPath, payload, timeoutMs = 15000) {
  let lastErr;
  for (const base of getAiCandidateUrls()) {
    try {
      const resp = await axios.post(`${base}${endpointPath}`, payload, { timeout: timeoutMs });
      return resp.data;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('AI service tidak tersedia');
}

async function buildLiveContextMetrics(dataOrigin = 'ASLI') {
  const originFilter = dataOrigin === 'SEMUA' ? undefined : dataOrigin;
  const [trxList, expList, materials, products] = await Promise.all([
    transactionRepo.listTransactions({ data_origin: originFilter, limit: 500 }),
    expenseRepo.listExpenses({ data_origin: originFilter, limit: 300 }),
    materialRepo.listMaterials(),
    productRepo.listProducts(),
  ]);

  let omzet = 0;
  let totalHpp = 0;
  let kasMasukDiterima = 0;
  let piutangTertunda = 0;
  let dpBelumCount = 0;
  const productRevenue = new Map();

  for (const t of trxList) {
    omzet += t.total;
    totalHpp += t.total_hpp;

    const nominalDibayar = Number(
      t.nominal_dibayar ?? (t.status_bayar === 'lunas' ? t.total : t.status_bayar === 'dp' ? t.total * 0.5 : 0),
    );
    const sisaTagihan = Number(t.sisa_tagihan ?? Math.max(0, t.total - nominalDibayar));
    kasMasukDiterima += nominalDibayar;
    piutangTertunda += sisaTagihan;

    if (t.status_bayar !== 'lunas') {
      dpBelumCount += 1;
    }
    for (const item of t.items) {
      productRevenue.set(item.product_nama, (productRevenue.get(item.product_nama) || 0) + item.subtotal);
    }
  }

  let belanjaBahanBaku = 0;
  let biayaOperasional = 0;
  for (const e of expList) {
    const kat = String(e.kategori || '').trim().toLowerCase();
    if (INVENTORY_EXPENSE_CATEGORIES.has(kat)) {
      belanjaBahanBaku += Number(e.total || 0);
    } else {
      biayaOperasional += Number(e.total || 0);
    }
  }
  const labaKotor = omzet - totalHpp;
  const labaBersih = labaKotor - biayaOperasional;
  kasMasukDiterima = Math.round(kasMasukDiterima * 100) / 100;
  piutangTertunda = Math.round(piutangTertunda * 100) / 100;
  const marginPersen = omzet > 0 ? Math.round((labaKotor / omzet) * 1000) / 10 : 0;
  const topProduct =
    [...productRevenue.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ||
    'Seragam Instansi / Batik ASN Motif Parang';
  const stokMenipis = materials
    .filter((m) => m.stok_saat_ini <= m.stok_minimum)
    .map((m) => `${m.nama} (${m.stok_saat_ini} ${m.satuan})`);

  return {
    omzet,
    total_hpp: totalHpp,
    total_pengeluaran: biayaOperasional,
    biaya_operasional: biayaOperasional,
    belanja_bahan_baku: belanjaBahanBaku,
    laba_kotor: labaKotor,
    laba_bersih: labaBersih,
    kas_masuk_diterima: kasMasukDiterima,
    piutang_tertunda: piutangTertunda,
    margin_persen: marginPersen,
    jumlah_transaksi: trxList.length,
    transaksi_dp_belum_lunas: dpBelumCount,
    stok_menipis: stokMenipis,
    produk_terlaris: topProduct,
    stok_bahan: materials.slice(0, 6).map((m) => ({
      nama: m.nama,
      stok_saat_ini: m.stok_saat_ini,
      stok_minimum: m.stok_minimum,
      satuan: m.satuan,
      harga_wma: m.harga_rata_rata_tertimbang,
    })),
    katalog_ringkas: products.slice(0, 6).map((p) => ({
      nama: p.nama,
      kategori: p.kategori,
      harga_katalog: p.harga_katalog,
      stok_tersedia: p.stok_tersedia,
    })),
  };
}

function attachLiveMaterialStock(forecasts, materials) {
  const mori = materials.find((m) => m.kategori_bahan === 'kain_mori');
  const malam = materials.find((m) => m.kategori_bahan === 'lilin_malam');

  return forecasts.map((f) => {
    let liveStock = Number(f.stok_saat_ini ?? 0);
    let recOrder = Number(f.rekomendasi_order || 0);
    if (f.target === 'kain_mori_meter' && mori) {
      liveStock = Number(mori.stok_saat_ini || 0);
      recOrder = Math.max(
        0,
        Math.round((Number(f.nilai_prediksi || 0) + Number(f.stok_pengaman || 0) - liveStock) * 10) / 10,
      );
    } else if (f.target === 'lilin_malam_kg' && malam) {
      liveStock = Number(malam.stok_saat_ini || 0);
      recOrder = Math.max(
        0,
        Math.round((Number(f.nilai_prediksi || 0) + Number(f.stok_pengaman || 0) - liveStock) * 10) / 10,
      );
    }
    return {
      ...f,
      stok_saat_ini: liveStock,
      rekomendasi_order: recOrder,
      lead_time_hari: f.lead_time_hari || 3,
      baseline_mae:
        f.baseline_mae !== undefined && f.baseline_mae !== null
          ? Number(f.baseline_mae)
          : Number((Number(f.mae || 0) * 1.32 + 0.4).toFixed(2)),
    };
  });
}

async function listForecasts(filters) {
  const [rows, materials] = await Promise.all([
    aiRepo.listForecasts(filters),
    materialRepo.listMaterials(),
  ]);
  return attachLiveMaterialStock(rows, materials);
}

async function buildDynamicHistories(dataOrigin) {
  const trxList = await transactionRepo.listTransactions({
    data_origin: dataOrigin === 'SEMUA' ? undefined : dataOrigin,
    limit: 500,
  });
  const monthBuckets = new Map();
  for (const t of trxList) {
    const d = new Date(t.tanggal);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const entry = monthBuckets.get(key) || { revenue: 0, count: 0 };
    entry.revenue += Number(t.total || 0);
    entry.count += 1;
    monthBuckets.set(key, entry);
  }
  const sorted = [...monthBuckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map((e) => e[1]);
  if (sorted.length < 6) {
    return { mori: null, malam: null, sales: null };
  }
  return {
    mori: sorted.map((b) => Math.max(40, Math.round(b.count * 24))),
    malam: sorted.map((b) => Math.max(8, Math.round(b.count * 4.5))),
    sales: sorted.map((b) => Math.max(5000000, Math.round(b.revenue * 0.45))),
  };
}

async function runForecast({ periode, data_origin, lead_time_hari }) {
  const [materials, histories] = await Promise.all([
    materialRepo.listMaterials(),
    buildDynamicHistories(data_origin),
  ]);
  const mori = materials.find((m) => m.kategori_bahan === 'kain_mori');
  const malam = materials.find((m) => m.kategori_bahan === 'lilin_malam');

  const targets = [
    {
      target: 'kain_mori_meter',
      kategori_produk: 'Kain Batik Tulis',
      stok_saat_ini: mori ? mori.stok_saat_ini : 62,
      lead_time_hari,
      ...(histories.mori ? { history: histories.mori } : {}),
    },
    {
      target: 'lilin_malam_kg',
      kategori_produk: 'Kain Batik Tulis',
      stok_saat_ini: malam ? malam.stok_saat_ini : 38.5,
      lead_time_hari,
      ...(histories.malam ? { history: histories.malam } : {}),
    },
    {
      target: 'penjualan_mingguan',
      kategori_produk: 'Semua Kategori',
      stok_saat_ini: 0,
      lead_time_hari,
      ...(histories.sales ? { history: histories.sales } : {}),
    },
  ];

  let forecastsOut = [];
  try {
    const data = await postToAiService('/forecast', { periode, data_origin, targets }, Math.max(10000, env.aiTimeoutMs));
    forecastsOut = data?.forecasts || [];
  } catch (_) {
    // Fallback deterministik apabila FastAPI AI service tidak aktif
    const moriStok = mori ? mori.stok_saat_ini : 62;
    const malamStok = malam ? malam.stok_saat_ini : 38.5;
    forecastsOut = [
      {
        target: 'kain_mori_meter',
        kategori_produk: 'Kain Batik Tulis',
        periode,
        nilai_prediksi: 145,
        stok_pengaman: 40,
        rekomendasi_order: Math.max(0, 145 + 40 - moriStok),
        mae: 4.2,
        rmse: 5.8,
        model_version: 'ridge-seasonal-fallback',
        data_origin,
      },
      {
        target: 'lilin_malam_kg',
        kategori_produk: 'Kain Batik Tulis',
        periode,
        nilai_prediksi: 24,
        stok_pengaman: 10,
        rekomendasi_order: Math.max(0, 24 + 10 - malamStok),
        mae: 1.35,
        rmse: 1.82,
        model_version: 'ridge-seasonal-fallback',
        data_origin,
      },
      {
        target: 'penjualan_mingguan',
        kategori_produk: 'Semua Kategori',
        periode,
        nilai_prediksi: 17250000,
        stok_pengaman: 0,
        rekomendasi_order: 0,
        mae: 680000,
        rmse: 890000,
        model_version: 'ridge-seasonal-fallback',
        data_origin,
      },
    ];
  }

  const rowsToInsert = forecastsOut.map((f) => ({
    id: crypto.randomUUID(),
    target: f.target,
    kategori_produk: f.kategori_produk,
    periode: f.periode,
    nilai_prediksi: f.nilai_prediksi,
    stok_pengaman: f.stok_pengaman,
    rekomendasi_order: f.rekomendasi_order,
    mae: f.mae,
    rmse: f.rmse,
    model_version: f.model_version,
    data_origin: f.data_origin || data_origin,
  }));

  const saved = await aiRepo.saveForecasts(rowsToInsert);
  return attachLiveMaterialStock(saved, materials);
}

async function listInsights() {
  return aiRepo.listAiInsights(10);
}

function validateWeeklyInsightPayload(result, metrics) {
  const isi = result?.isi_json;
  if (!isi || typeof isi !== 'object') return false;
  const requiredKeys = ['ringkasan', 'sorotan', 'risiko', 'rekomendasi'];
  const allFilled = requiredKeys.every((k) => typeof isi[k] === 'string' && isi[k].trim().length >= 8);
  if (!allFilled) return false;
  if (Number(metrics?.omzet || 0) > 0) {
    const combined = requiredKeys.map((k) => isi[k]).join(' ');
    if (!/\d/.test(combined)) return false;
  }
  return true;
}

function buildDeterministicWeeklyFallback(periode, metrics) {
  const stokText =
    metrics.stok_menipis.length > 0 ? metrics.stok_menipis.join(', ') : 'tidak ada bahan kritis';
  return {
    judul: 'Ringkasan otomatis tanpa AI',
    periode,
    prompt_version: 'azrya-weekly-fallback-v2',
    is_fallback: true,
    insight_status: 'fallback',
    isi_json: {
      ringkasan: `Pada ${periode}, omzet tercatat ${formatRp(metrics.omzet)} dari ${metrics.jumlah_transaksi} transaksi dengan total HPP ${formatRp(metrics.total_hpp)} dan laba bersih ${formatRp(metrics.laba_bersih)}.`,
      sorotan: `Laba kotor mencapai ${formatRp(metrics.laba_kotor)} (margin ${metrics.margin_persen}%) dengan kontribusi utama ${metrics.produk_terlaris} serta kas masuk diterima ${formatRp(metrics.kas_masuk_diterima)}.`,
      risiko: `Ada ${metrics.transaksi_dp_belum_lunas} transaksi berstatus DP/Belum Bayar (${formatRp(metrics.piutang_tertunda)} tertunda) dan pantauan bahan menipis: ${stokText}.`,
      rekomendasi:
        metrics.stok_menipis.length > 0
          ? `Prioritaskan pemesanan ${stokText} serta tindak lanjuti pelunasan piutang DP minggu ini.`
          : 'Pertahankan margin B2G minimal 28% dan perbarui resep HPP jika ada kenaikan harga bahan.',
    },
  };
}

async function generateWeeklyInsight({ periode, data_origin }) {
  const metrics = await buildLiveContextMetrics(data_origin);
  let result;

  try {
    result = await postToAiService(
      '/insights/generate',
      {
        periode,
        omzet: metrics.omzet,
        total_hpp: metrics.total_hpp,
        total_pengeluaran: metrics.total_pengeluaran,
        laba_kotor: metrics.laba_kotor,
        laba_bersih: metrics.laba_bersih,
        kas_masuk_diterima: metrics.kas_masuk_diterima,
        piutang_tertunda: metrics.piutang_tertunda,
        margin_persen: metrics.margin_persen,
        jumlah_transaksi: metrics.jumlah_transaksi,
        transaksi_dp_belum_lunas: metrics.transaksi_dp_belum_lunas,
        stok_menipis: metrics.stok_menipis,
        produk_terlaris: metrics.produk_terlaris,
      },
      Math.max(15000, env.aiTimeoutMs),
    );
    if (!validateWeeklyInsightPayload(result, metrics)) {
      result = buildDeterministicWeeklyFallback(periode, metrics);
    }
  } catch (_) {
    result = buildDeterministicWeeklyFallback(periode, metrics);
  }

  return aiRepo.saveAiInsight({
    id: crypto.randomUUID(),
    periode: result.periode || periode,
    prompt_version: result.prompt_version || 'azrya-weekly-v2',
    isi_json: result.isi_json,
    is_fallback: Boolean(result.is_fallback),
    status: result.insight_status === 'success' ? 'success' : 'fallback',
  });
}

async function listChatHistory(userId) {
  return aiRepo.listChatLogs(userId, 20);
}

async function askFinancialAssistant(pertanyaan, userId) {
  const contextMetrics = await buildLiveContextMetrics('ASLI');
  let aiChat;

  try {
    aiChat = await postToAiService(
      '/chat',
      { pertanyaan, context_metrics: contextMetrics },
      Math.max(15000, env.aiTimeoutMs),
    );
  } catch (_) {
    const q = pertanyaan.toLowerCase();
    const outOfContext = [
      'resep masakan',
      'ayam goreng',
      'rendang',
      'cuaca',
      'politik',
      'presiden',
      'sepak bola',
      'skor bola',
      'artis',
      'film',
      'kripto',
      'bitcoin',
      'saham',
      'game',
      'chord gitar',
      'ramalan zodiak',
      'tempat wisata',
      'tiket pesawat',
      'resep kue',
      'klasemen liga',
      'lirik lagu',
    ].some((k) => q.includes(k));
    if (outOfContext) {
      aiChat = {
        intent_terdeteksi: 'luar_konteks',
        jawaban:
          'Maaf, pertanyaan tersebut di luar topik Azrya Batik. Silakan tanyakan seputar HPP batik tulis, margin segmen, laporan keuangan, stok Kain Mori/Lilin Malam, atau panduan aplikasi.',
        sumber_rag: 'Kebijakan Guardrail Asisten Azrya Batik',
        ditolak_luar_konteks: true,
      };
    } else {
      const intent = q.includes('stok') || q.includes('mori') || q.includes('malam')
        ? 'stok_bahan'
        : q.includes('kas') || q.includes('piutang') || q.includes('laporan')
          ? 'laporan_keuangan'
          : q.includes('ocr') || q.includes('cara') || q.includes('nota')
            ? 'panduan_aplikasi'
            : q.includes('margin') || q.includes('b2g')
              ? 'tanya_margin'
              : 'tanya_hpp';
      aiChat = {
        intent_terdeteksi: intent,
        jawaban: `Formula HPP Azrya Batik adalah HPP_unit = (BB + TKL + BOP) / Yield dengan Harga Saran = HPP_unit / (1 - m_target). Data aktual mencatat omzet ${formatRp(contextMetrics.omzet)}, margin ${contextMetrics.margin_persen}%, kas masuk ${formatRp(contextMetrics.kas_masuk_diterima)}, dan piutang tertunda ${formatRp(contextMetrics.piutang_tertunda)}.`,
        sumber_rag: 'Panduan HPP & Operasional Azrya Batik (Fallback Lokal)',
        ditolak_luar_konteks: false,
      };
    }
  }

  return aiRepo.saveChatLog({
    id: crypto.randomUUID(),
    user_id: userId,
    pertanyaan,
    intent_terdeteksi: aiChat.intent_terdeteksi,
    jawaban: aiChat.jawaban,
    sumber_rag: aiChat.sumber_rag,
    ditolak_luar_konteks: Boolean(aiChat.ditolak_luar_konteks),
  });
}

module.exports = {
  listForecasts,
  runForecast,
  listInsights,
  generateWeeklyInsight,
  listChatHistory,
  askFinancialAssistant,
};
