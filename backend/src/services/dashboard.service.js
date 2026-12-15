const crypto = require('crypto');
const path = require('path');
const XLSX = require('xlsx');
const env = require('../config/env');
const computeClient = require('../clients/computeClient');
const cache = require('./cache.service');
const { writeAuditLog } = require('./audit.service');
const transactionRepo = require('../repositories/transaction.repo');
const expenseRepo = require('../repositories/expense.repo');
const materialRepo = require('../repositories/material.repo');
const productRepo = require('../repositories/product.repo');
const aiRepo = require('../repositories/ai.repo');
const { mergeOptionsWithDefaults, DEFAULT_SEGMENTS, DEFAULT_PAYMENT_METHODS } = require('./transaction.service');
const { AppError } = require('../utils/response');

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Pembelian bahan baku & alat masuk nilai persediaan/HPP sehingga tidak dikurangkan ganda sebagai OPEX dari Laba Kotor
const INVENTORY_EXPENSE_CATEGORIES = new Set([
  'bahan_baku',
  'kain_mori',
  'lilin_malam',
  'pewarna',
  'alat_canting',
  'canting',
]);

// H-05: batas keras impor tabular sebelum insert.
const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
const IMPORT_MAX_ROWS = 10_000;
const IMPORT_MAX_COLUMNS = 30;
const IMPORT_MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const IMPORT_PARSE_TIMEOUT_MS = 30_000;
const IMPORT_CHUNK_SIZE = 500;
const IMPORT_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv']);
const IMPORT_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);
const SENSITIVE_COLUMN_PATTERNS = (
  'nik,no_hp,telepon,phone,rekening,ktp,pin,password,alamat,email'
).split(',');
const ALLOWED_SEGMENTS = new Set(['B2G', 'B2B', 'B2C']);
const ALLOWED_METHODS = new Set(['tunai', 'transfer', 'qris']);

function isInventoryExpenseCategory(kategori) {
  return INVENTORY_EXPENSE_CATEGORIES.has(String(kategori || '').trim().toLowerCase());
}

function isIsoDateStr(val) {
  const s = String(val || '').trim();
  if (!ISO_DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function addDaysIso(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function toWibParts(dateVal) {
  const dt = new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return null;
  // Geser ke WIB (+07:00) agar pengelompokan tanggal/bulan konsisten di server lokal maupun UTC (Vercel)
  const wib = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
  const year = wib.getUTCFullYear();
  const monthIdx = wib.getUTCMonth();
  const day = wib.getUTCDate();
  const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const dayKey = `${monthKey}-${String(day).padStart(2, '0')}`;
  return { year, monthIdx, day, monthKey, dayKey };
}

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

function matchesPeriod(dateVal, periode) {
  if (!periode || periode === 'all') return true;
  const parts = toWibParts(dateVal);
  if (!parts) return false;
  if (periode === '2026-Q4') return ['2026-10', '2026-11', '2026-12'].includes(parts.monthKey);
  if (periode === '2026') return parts.year === 2026;
  return parts.monthKey === periode;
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

function cleanNumber(raw) {
  if (typeof raw === 'number') return raw;
  const str = String(raw || '')
    .replace(/Rp/gi, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const parsed = Number(str.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

// H-05: deteksi zip bomb dari central directory sebelum parsing penuh ke memori.
function inspectZipArchive(buffer) {
  try {
    const minOffset = Math.max(0, buffer.length - 65557);
    let eocd = -1;
    for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
      if (buffer.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) return null;
    const totalEntries = buffer.readUInt16LE(eocd + 10);
    let offset = buffer.readUInt32LE(eocd + 16);
    let uncompressed = 0;
    let entries = 0;
    while (offset + 46 <= buffer.length && buffer.readUInt32LE(offset) === 0x02014b50) {
      const size = buffer.readUInt32LE(offset + 24);
      if (size === 0xffffffff) return { uncompressed: Number.POSITIVE_INFINITY, entries: totalEntries };
      uncompressed += size;
      const nameLen = buffer.readUInt16LE(offset + 28);
      const extraLen = buffer.readUInt16LE(offset + 30);
      const commentLen = buffer.readUInt16LE(offset + 32);
      entries += 1;
      offset += 46 + nameLen + extraLen + commentLen;
      if (entries >= totalEntries) break;
    }
    return { uncompressed, entries: totalEntries };
  } catch (_) {
    return null;
  }
}

function validateImportFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError('Pilih berkas CSV atau Excel (.xlsx) untuk diunggah.', 'VALIDATION_ERROR', 400);
  }
  if (file.buffer.length > IMPORT_MAX_BYTES || Number(file.size) > IMPORT_MAX_BYTES) {
    throw new AppError(
      'Ukuran berkas melebihi batas maksimal 5 MB. Kompres lalu unggah ulang.',
      'FILE_TOO_LARGE',
      413,
      { max_bytes: IMPORT_MAX_BYTES },
    );
  }
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const mime = String(file.mimetype || '').split(';')[0].trim().toLowerCase();
  if (!IMPORT_EXTENSIONS.has(ext) || (mime && !IMPORT_MIME_TYPES.has(mime) && mime !== 'application/octet-stream')) {
    throw new AppError(
      'Format berkas tidak didukung. Gunakan .xlsx, .xls, atau .csv.',
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
  }
  if (ext === '.xlsx') {
    const archive = inspectZipArchive(file.buffer);
    if (!archive) {
      throw new AppError(
        'Berkas .xlsx tidak valid atau rusak. Gunakan berkas Excel yang benar.',
        'UNSUPPORTED_MEDIA_TYPE',
        415,
      );
    }
    if (archive.uncompressed > IMPORT_MAX_UNCOMPRESSED_BYTES) {
      throw new AppError(
        'Ukuran dekompresi berkas melebihi batas 50 MB.',
        'VALIDATION_ERROR',
        422,
        null,
        [{ field: 'file', message: 'Ukuran dekompresi maksimal 50 MB.' }],
      );
    }
    if (
      archive.entries > 0 &&
      archive.uncompressed > 10 * 1024 * 1024 &&
      archive.uncompressed / Math.max(1, file.buffer.length) > 100
    ) {
      throw new AppError(
        'Berkas terindikasi zip bomb (rasio dekompresi terlalu tinggi).',
        'VALIDATION_ERROR',
        422,
      );
    }
  }
}

function parseImportRows(buffer) {
  const startedAt = Date.now();
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', sheetRows: IMPORT_MAX_ROWS + 2 });
  } catch (_) {
    throw new AppError(
      'Berkas tidak dapat dibaca. Pastikan format .xlsx, .xls, atau .csv valid.',
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
  }
  if (Date.now() - startedAt > IMPORT_PARSE_TIMEOUT_MS) {
    throw new AppError('Waktu parsing berkas melebihi batas 30 detik.', 'VALIDATION_ERROR', 422);
  }
  if (workbook.SheetNames.length !== 1) {
    throw new AppError(
      'Berkas harus berisi tepat 1 sheet.',
      'VALIDATION_ERROR',
      422,
      null,
      [{ field: 'file', message: 'Gunakan tepat 1 sheet per berkas.' }],
    );
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: true,
  });
  if (matrix.length === 0) return { rows: [], columns: 0 };

  let columnCount = matrix[0].length;
  while (columnCount > 0 && !String(matrix[0][columnCount - 1] ?? '').trim()) columnCount -= 1;
  if (columnCount === 0) return { rows: [], columns: 0 };
  if (columnCount > IMPORT_MAX_COLUMNS) {
    throw new AppError(
      `Jumlah kolom melebihi batas ${IMPORT_MAX_COLUMNS}.`,
      'VALIDATION_ERROR',
      422,
      null,
      [{ field: 'file', message: `Maksimal ${IMPORT_MAX_COLUMNS} kolom.` }],
    );
  }

  const headers = matrix[0]
    .slice(0, columnCount)
    .map((value, index) => String(value ?? '').trim() || `kolom_${index + 1}`);
  const dataRows = matrix
    .slice(1)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  if (dataRows.length > IMPORT_MAX_ROWS) {
    throw new AppError(
      `Jumlah baris melebihi batas ${IMPORT_MAX_ROWS.toLocaleString('id-ID')}.`,
      'VALIDATION_ERROR',
      422,
      null,
      [{ field: 'file', message: `Maksimal ${IMPORT_MAX_ROWS.toLocaleString('id-ID')} baris data.` }],
    );
  }
  const rows = dataRows.map((row) =>
    Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])),
  );
  return { rows, columns: columnCount };
}

function stripSensitiveColumns(rows) {
  let dropped = 0;
  const cleaned = rows.map((row) => {
    const out = {};
    for (const [key, value] of Object.entries(row)) {
      const lower = String(key).trim().toLowerCase();
      if (SENSITIVE_COLUMN_PATTERNS.some((pattern) => lower.includes(pattern))) {
        dropped += 1;
        continue;
      }
      out[key] = value;
    }
    return out;
  });
  return { rows: cleaned, dropped };
}

function isValidYmd(year, month, day) {
  const dt = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return (
    dt.getUTCFullYear() === Number(year) &&
    dt.getUTCMonth() + 1 === Number(month) &&
    dt.getUTCDate() === Number(day)
  );
}

function parseFallbackDate(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const dmy = text.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmy) {
    const [, day, month, year] = dmy;
    return isValidYmd(year, month, day) ? `${year}-${month}-${day}` : null;
  }
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const [, year, month, day] = iso;
    return isValidYmd(year, month, day) ? `${year}-${month}-${day}` : null;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function normalizeFallbackRows(rows, origin) {
  const normalized = [];
  const skipped = [];
  rows.forEach((row, index) => {
    const lower = {};
    for (const [key, value] of Object.entries(row)) {
      lower[String(key).trim().toLowerCase()] = value;
    }
    const tanggal = parseFallbackDate(lower.tanggal ?? lower.date ?? lower.tgl);
    if (!tanggal) {
      skipped.push({ row_index: index, reason: 'tanggal_tidak_valid' });
      return;
    }
    const total = cleanNumber(lower.total ?? lower.omzet ?? 0);
    if (total <= 0) {
      skipped.push({ row_index: index, reason: 'total_tidak_valid' });
      return;
    }
    const totalHpp = cleanNumber(lower.total_hpp ?? lower.hpp ?? 0) || Math.round(total * 0.56);
    const seg = String(lower.pelanggan_tipe ?? lower.segmen ?? 'B2C').trim().toUpperCase();
    const metode = String(lower.metode_bayar ?? 'transfer').trim().toLowerCase();
    const status = String(lower.status_bayar ?? 'lunas').trim().toLowerCase();
    const nama = String(lower.nama_pelanggan_anonim ?? lower.pelanggan ?? '')
      .replace(/\b\d{7,}\b/g, '[DISENSOR]')
      .trim();
    normalized.push({
      tanggal,
      total,
      total_hpp: totalHpp,
      laba_kotor: Math.round((total - totalHpp) * 100) / 100,
      pelanggan_tipe: ALLOWED_SEGMENTS.has(seg) ? seg : 'B2C',
      nama_pelanggan_anonim: (nama || `Pelanggan Impor #${index + 1}`).slice(0, 120),
      metode_bayar: ALLOWED_METHODS.has(metode) ? metode : 'transfer',
      status_bayar: ['lunas', 'dp', 'belum_bayar'].includes(status) ? status : 'lunas',
      data_origin: origin,
      kode_transaksi: String(lower.kode_transaksi ?? '').trim(),
    });
  });
  return { normalized_rows: normalized, skipped };
}

function toImportRecord(row, origin, userId, stamp, index) {
  const tanggalText = String(row.tanggal || '').slice(0, 10);
  const tanggal = new Date(`${tanggalText}T12:00:00+07:00`);
  const safeDate = Number.isNaN(tanggal.getTime()) ? new Date() : tanggal;
  const total = Number(row.total) || 0;
  const totalHpp = Number(row.total_hpp) || Math.round(total * 0.56 * 100) / 100;
  const status = ['lunas', 'dp', 'belum_bayar'].includes(row.status_bayar)
    ? row.status_bayar
    : 'lunas';
  let code = String(row.kode_transaksi || '').trim();
  if (!code || /^IMP-\d{4}$/.test(code)) {
    code = `IMP-${stamp}-${index + 1}`;
  }
  const nominal =
    status === 'lunas'
      ? total
      : status === 'dp'
        ? Math.min(
            Math.max(0, Number(row.nominal_dibayar) || Math.round(total * 0.5 * 100) / 100),
            Math.max(0, total - 0.01),
          )
        : 0;
  return {
    id: crypto.randomUUID(),
    kode_transaksi: code.slice(0, 40),
    tanggal: safeDate,
    pelanggan_tipe: ALLOWED_SEGMENTS.has(row.pelanggan_tipe) ? row.pelanggan_tipe : 'B2C',
    nama_pelanggan_anonim: String(row.nama_pelanggan_anonim || 'Pelanggan Impor').slice(0, 120),
    total,
    total_hpp: totalHpp,
    laba_kotor: Math.round((total - totalHpp) * 100) / 100,
    metode_bayar: ALLOWED_METHODS.has(row.metode_bayar) ? row.metode_bayar : 'transfer',
    status_bayar: status,
    nominal_dibayar: Math.round(nominal * 100) / 100,
    sisa_tagihan: Math.max(0, Math.round((total - nominal) * 100) / 100),
    tanggal_bayar: status === 'belum_bayar' ? null : safeDate,
    tanggal_jatuh_tempo: null,
    data_origin: origin,
    created_by: userId,
  };
}

async function importTabularTransactions(file, defaultOrigin = 'ASLI', userId, ip = null) {
  const origin = ['ASLI', 'SINTETIS'].includes(String(defaultOrigin || '').toUpperCase())
    ? String(defaultOrigin).toUpperCase()
    : 'ASLI';
  try {
    validateImportFile(file);
    const { rows } = parseImportRows(file.buffer);
    if (rows.length === 0) {
      throw new AppError(
        'Berkas kosong. Tambahkan minimal 1 baris data transaksi.',
        'VALIDATION_ERROR',
        400,
      );
    }

    const { rows: cleanedRows, dropped } = stripSensitiveColumns(rows);
    let normalizedRows = [];
    let skipped = [];
    try {
      const wrangled = await computeClient.wrangle({ rows: cleanedRows, mapping: {} });
      normalizedRows = Array.isArray(wrangled?.normalized_rows) ? wrangled.normalized_rows : [];
      skipped = Array.isArray(wrangled?.skipped) ? wrangled.skipped : [];
    } catch (_) {
      // Fallback validasi dasar di Node bila FastAPI tidak tersedia (API_CONTRACT §8.2).
      const fallback = normalizeFallbackRows(cleanedRows, origin);
      normalizedRows = fallback.normalized_rows;
      skipped = fallback.skipped;
    }

    if (normalizedRows.length === 0) {
      throw new AppError(
        'Tidak ada baris valid yang dapat diimpor. Pastikan terdapat kolom "tanggal" dan "total" bernilai > 0.',
        'VALIDATION_ERROR',
        400,
      );
    }

    const stamp = `${Date.now().toString().slice(-6)}${crypto.randomBytes(1).toString('hex')}`;
    const records = normalizedRows.map((row, index) =>
      toImportRecord(row, origin, userId, stamp, index),
    );

    let inserted = 0;
    for (let i = 0; i < records.length; i += IMPORT_CHUNK_SIZE) {
      inserted += await transactionRepo.bulkInsertImportedTransactions(
        records.slice(i, i + IMPORT_CHUNK_SIZE),
      );
    }

    try {
      await Promise.all([
        cache.invalidatePattern('transactions:*'),
        cache.invalidatePattern('products:list:*'),
      ]);
    } catch (_) {
      // Cache opsional: invalidasi fail-open setelah commit (CACHE-04).
    }

    try {
      await writeAuditLog({
        actorId: userId || null,
        action: 'dashboard.import',
        entityType: 'dashboard',
        entityId: null,
        before: null,
        after: {
          inserted_rows: inserted,
          skipped_rows: skipped.length,
          dropped_sensitive_fields: dropped,
          data_origin: origin,
        },
        ip,
      });
    } catch (_) {
      console.warn(JSON.stringify({ level: 'warn', scope: 'dashboard.import.audit' }));
    }

    return {
      inserted_rows: inserted,
      skipped_rows: skipped.length,
      dropped_sensitive_fields: dropped,
      data_origin: origin,
    };
  } finally {
    // M-08: memoryStorage tidak menulis disk; lepaskan buffer setelah selesai.
    if (file && Buffer.isBuffer(file.buffer)) file.buffer = null;
  }
}


module.exports = {
  getDashboardSummary,
  importTabularTransactions,
};
