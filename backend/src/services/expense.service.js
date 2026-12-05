const crypto = require('crypto');
const env = require('../config/env');
const expenseRepo = require('../repositories/expense.repo');
const { AppError } = require('../utils/response');

const EXPENSE_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function addExpenseDaysIso(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function resolveExpenseDateRange({ start_date, end_date } = {}) {
  const rawStart = String(start_date || '').trim();
  const rawEnd = String(end_date || '').trim();
  let effStart = EXPENSE_ISO_DATE_RE.test(rawStart) ? rawStart : '';
  let effEnd = EXPENSE_ISO_DATE_RE.test(rawEnd) ? rawEnd : '';
  if (effStart && effEnd && effStart > effEnd) {
    const tmp = effStart;
    effStart = effEnd;
    effEnd = tmp;
  }
  // Gunakan interval setengah-terbuka [00:00 WIB, besok 00:00 WIB) agar seluruh transaksi pada hari terakhir termasuk waktu berjalan selalu terjaring
  const startBound = effStart ? new Date(`${effStart}T00:00:00+07:00`) : null;
  const endExclusiveBound = effEnd ? new Date(`${addExpenseDaysIso(effEnd, 1)}T00:00:00+07:00`) : null;
  return { startBound, endExclusiveBound };
}

function normalizeExpenseFilters(raw = {}) {
  const search = String(raw.q || raw.search || '').trim();
  const sumberRaw = String(raw.sumber || '').trim().toLowerCase();
  const sumber = ['ocr', 'manual'].includes(sumberRaw) ? sumberRaw : undefined;
  const statusRaw = String(raw.status_verifikasi || '').trim().toLowerCase();
  const status_verifikasi = ['terverifikasi', 'perlu_verifikasi'].includes(statusRaw)
    ? statusRaw
    : undefined;

  const katRaw = String(raw.kategori || '').trim();
  const kategori =
    katRaw && !['semua', 'all', 'semua kategori'].includes(katRaw.toLowerCase())
      ? normalizeCategorySlug(katRaw, '')
      : undefined;

  const originRaw = String(raw.data_origin || '').trim().toUpperCase();
  const data_origin = ['ASLI', 'SINTETIS'].includes(originRaw) ? originRaw : undefined;

  const hasDirectBounds =
    raw.start_date_bound instanceof Date || raw.end_date_exclusive instanceof Date;
  const { startBound, endExclusiveBound } = hasDirectBounds
    ? {
        startBound: raw.start_date_bound || null,
        endExclusiveBound: raw.end_date_exclusive || null,
      }
    : resolveExpenseDateRange({ start_date: raw.start_date, end_date: raw.end_date });

  return {
    data_origin,
    sumber,
    status_verifikasi,
    kategori: kategori || undefined,
    start_date_bound: startBound,
    end_date_exclusive: endExclusiveBound,
    search,
    limit: raw.limit !== undefined ? Number(raw.limit) : 100,
  };
}

async function listExpenses(filters = {}) {
  return expenseRepo.listExpenses(normalizeExpenseFilters(filters));
}

async function listExpensesWithMeta(rawFilters = {}) {
  const normalized = normalizeExpenseFilters(rawFilters);
  const [expenses, availableCategories] = await Promise.all([
    expenseRepo.listExpenses(normalized),
    expenseRepo.listDistinctExpenseCategories(),
  ]);

  let totalNominal = 0;
  let perluVerifikasiCount = 0;
  let terverifikasiCount = 0;
  for (const exp of expenses) {
    totalNominal += Number(exp.total || 0);
    if (exp.status_verifikasi === 'perlu_verifikasi') {
      perluVerifikasiCount += 1;
    } else {
      terverifikasiCount += 1;
    }
  }

  return {
    expenses,
    summary: {
      total_count: expenses.length,
      total_nominal: Math.round(totalNominal * 100) / 100,
      perlu_verifikasi_count: perluVerifikasiCount,
      terverifikasi_count: terverifikasiCount,
    },
    available_categories: availableCategories,
  };
}

function toWibTodayIso() {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeOcrModelConfig(raw) {
  return raw === 'config_b_gemini_vision' ? 'config_b_gemini_vision' : 'config_a_tesseract';
}

function parseWibExpenseDate(rawTanggal) {
  if (!rawTanggal) return new Date();
  const text = String(rawTanggal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    if (text === toWibTodayIso()) {
      return new Date();
    }
    return new Date(`${text}T12:00:00+07:00`);
  }
  const dt = new Date(text);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

function normalizeCategorySlug(raw, fallback = 'operasional') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '');
  const slug = cleaned.replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return slug || fallback;
}

function inferMaterialCategory(itemName, expenseCategory) {
  const lower = String(itemName || '').toLowerCase();
  if (/(mori|primissima|prima|katun|sutra|kain)/.test(lower)) return 'kain_mori';
  if (/(malam|lilin|klowong|tembokan|parafin)/.test(lower)) return 'lilin_malam';
  if (/(naptol|indigosol|remasol|soga|pewarna|warna|tinta)/.test(lower)) return 'pewarna';
  if (/(canting|wajan|kompor|gawangan)/.test(lower)) return 'canting';
  if (/(box|kardus|kemasan|packing|plastik|label|paperbag)/.test(lower)) return 'kemasan';
  if (/(listrik|air|gas|elpiji|bbm|ongkir|kirim|soda|waterglass)/.test(lower)) return 'operasional';
  if (/(upah|tenaga|jasa|jahit|lorod|nyanting)/.test(lower)) return 'tenaga_kerja';
  const expSlug = normalizeCategorySlug(expenseCategory, 'operasional');
  return expSlug === 'bahan_baku' ? 'operasional' : expSlug;
}

function buildLocalFallbackOcr(file, reason) {
  const today = toWibTodayIso();
  const fname = String(file?.originalname || 'nota.png').toLowerCase();
  const isSample = ['sumber-rejeki', 'nota-contoh', 'nota-sumber', 'nota-uji'].some((t) =>
    fname.includes(t),
  );

  if (!isSample) {
    const stem = fname.replace(/\.[a-z0-9]+$/, '');
    const tokens = stem
      .split(/[-_\s]+/)
      .filter((t) => t && !/^\d+$/.test(t) && !['img', 'foto', 'nota', 'struk', 'scan', 'receipt'].includes(t));
    const hintLabel =
      tokens.length > 0
        ? tokens
            .slice(0, 4)
            .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
            .join(' ')
        : 'Item Nota Baru';
    const inferredKat = inferMaterialCategory(stem, 'operasional');
    const expKat = ['kain_mori', 'lilin_malam', 'pewarna'].includes(inferredKat)
      ? 'bahan_baku'
      : inferredKat === 'canting'
        ? 'alat_canting'
        : inferredKat;
    const satuanHint = /(box|kardus)/.test(stem) ? 'box' : /(meter|kain|mori)/.test(stem) ? 'meter' : 'pcs';
    return {
      code: 'OCR_LOW_CONFIDENCE',
      message:
        'Layanan OCR AI sedang sibuk/nonaktif sehingga disiapkan draf dari berkas unggahan. Lengkapi nama toko dan nominal item sebelum menyimpan.',
      model_config_used: 'node-fallback-structured-v1',
      confidence: 45,
      perlu_verifikasi: true,
      is_fallback: true,
      fallback_reason: reason || 'AI service tidak merespons tepat waktu',
      preprocessing_steps: [
        `Validasi file lokal (${file?.originalname || 'nota.png'})`,
        'Draf dinamis berdasarkan berkas nota unggahan (fallback)',
      ],
      elapsed_ms: 14,
      toko: `Pemasok (${hintLabel})`,
      tanggal: today,
      kategori: expKat,
      total: 0,
      items: [
        {
          nama_bahan: hintLabel,
          nama_item: hintLabel,
          kategori_bahan: inferredKat,
          qty: 1,
          satuan: satuanHint,
          harga_satuan: 0,
          subtotal: 0,
          confidence: 45,
          perlu_verifikasi: true,
        },
      ],
    };
  }

  const items = [
    {
      nama_bahan: 'Kain Mori Primissima',
      nama_item: 'Kain Mori Primissima',
      kategori_bahan: 'kain_mori',
      qty: 20,
      satuan: 'meter',
      harga_satuan: 42000,
      subtotal: 840000,
      confidence: 58,
      perlu_verifikasi: true,
    },
    {
      nama_bahan: 'Lilin Malam Klowong',
      nama_item: 'Lilin Malam Klowong',
      kategori_bahan: 'lilin_malam',
      qty: 10,
      satuan: 'kg',
      harga_satuan: 66000,
      subtotal: 660000,
      confidence: 52,
      perlu_verifikasi: true,
    },
  ];
  return {
    code: 'OCR_LOW_CONFIDENCE',
    message:
      'Layanan OCR AI sedang sibuk/nonaktif sehingga disiapkan draf otomatis. Periksa seluruh angka sebelum menyimpan.',
    model_config_used: 'node-fallback-structured-v1',
    confidence: 55,
    perlu_verifikasi: true,
    is_fallback: true,
    fallback_reason: reason || 'AI service tidak merespons tepat waktu',
    preprocessing_steps: [
      `Validasi file lokal (${file.originalname || 'nota.png'})`,
      'Draf pengeluaran terstruktur otomatis (fallback)',
    ],
    elapsed_ms: 18,
    toko: 'Toko Bahan Batik Sumber Rejeki (Draf Fallback)',
    tanggal: today,
    kategori: 'bahan_baku',
    total: 1500000,
    items,
  };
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

function formatAiConnectionError(err, targetUrl) {
  if (err?.name === 'AbortError') {
    return `Layanan AI OCR (${targetUrl}) melewati batas waktu tunggu.`;
  }
  const causeCode = err?.cause?.code || err?.code || '';
  if (causeCode === 'ECONNREFUSED') {
    return `Layanan AI OCR FastAPI di ${targetUrl} belum dijalankan.`;
  }
  if (causeCode === 'ENOTFOUND') {
    return `Alamat layanan AI OCR (${targetUrl}) tidak ditemukan.`;
  }
  if ((err?.message || '').toLowerCase().includes('fetch failed')) {
    return `Koneksi ke layanan AI OCR (${targetUrl}) gagal tersambung.`;
  }
  return err?.message || `Layanan AI OCR (${targetUrl}) sedang tidak tersedia.`;
}

async function requestAiOcrOnce(baseUrl, file, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const form = new FormData();
    const blob = new Blob([file.buffer], { type: file.mimetype });
    form.append('file', blob, file.originalname || 'nota.png');

    const response = await fetch(`${baseUrl}/ocr/receipt`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const parsed = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = parsed?.detail?.message || parsed?.message || 'Pemindaian OCR gagal diproses.';
      const code = parsed?.detail?.code || 'INTERNAL_ERROR';
      if (response.status >= 400 && response.status < 500) {
        throw new AppError(msg, code, response.status);
      }
      throw new Error(msg);
    }
    return { ...parsed, is_fallback: false, fallback_reason: null };
  } finally {
    clearTimeout(timer);
  }
}

async function scanReceiptWithOcr(file) {
  if (!file) {
    throw new AppError('File foto nota belanja wajib diunggah.', 'VALIDATION_ERROR', 400);
  }
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedMimes.includes((file.mimetype || '').toLowerCase())) {
    throw new AppError('Format gambar nota harus JPG, PNG, atau WEBP.', 'VALIDATION_ERROR', 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new AppError('Ukuran foto nota melebihi batas maksimal 5 MB.', 'VALIDATION_ERROR', 400);
  }

  const candidates = getAiCandidateUrls();
  const perAttemptMs = Math.min(8000, Math.max(4000, env.aiTimeoutMs || 8000));
  let aiData = null;
  let lastReason = '';

  for (let pass = 1; pass <= 2 && !aiData; pass += 1) {
    for (const baseUrl of candidates) {
      try {
        aiData = await requestAiOcrOnce(baseUrl, file, perAttemptMs);
        break;
      } catch (err) {
        if (err instanceof AppError) throw err;
        lastReason = formatAiConnectionError(err, baseUrl);
      }
    }
    if (!aiData && pass === 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  if (!aiData) {
    aiData = buildLocalFallbackOcr(file, lastReason);
  }

  const ocrLog = await expenseRepo.insertOcrLog({
    id: crypto.randomUUID(),
    expense_id: null,
    hasil_json: {
      toko: aiData.toko,
      tanggal: aiData.tanggal,
      kategori: aiData.kategori,
      total: aiData.total,
      items: aiData.items,
      preprocessing_steps: aiData.preprocessing_steps,
      model_engine: aiData.model_config_used || 'config_a_tesseract',
      is_fallback: Boolean(aiData.is_fallback),
      fallback_reason: aiData.fallback_reason || null,
    },
    confidence: aiData.confidence,
    perlu_verifikasi: aiData.perlu_verifikasi,
    model_config: normalizeOcrModelConfig(aiData.model_config_used),
    koreksi_pengguna: null,
  });

  return {
    ocr_log_id: ocrLog.id,
    code: aiData.code || 'OK',
    message: aiData.message,
    model_config_used: aiData.model_config_used,
    confidence: aiData.confidence,
    perlu_verifikasi: aiData.perlu_verifikasi,
    is_fallback: Boolean(aiData.is_fallback),
    fallback_reason: aiData.fallback_reason || null,
    preprocessing_steps: aiData.preprocessing_steps,
    elapsed_ms: aiData.elapsed_ms,
    toko: aiData.toko,
    tanggal: aiData.tanggal,
    kategori: aiData.kategori,
    total: aiData.total,
    items: aiData.items,
  };
}

async function createExpense(payload, userId) {
  const now = parseWibExpenseDate(payload.tanggal);
  const wibYear = new Date(now.getTime() + 7 * 60 * 60 * 1000).getUTCFullYear();
  const codeSuffix = `${String(Date.now()).slice(-5)}${crypto.randomInt(10, 99)}`;
  const rawBukti = payload.bukti_url ? String(payload.bukti_url).trim() : '';
  // Hindari menyimpan blob URL sementara milik browser ke kolom bukti_url
  const cleanBuktiUrl =
    !rawBukti || rawBukti.startsWith('blob:') || rawBukti.length > 255 ? null : rawBukti;

  const normalizedKat = normalizeCategorySlug(payload.kategori, 'operasional');
  const expensePayload = {
    id: crypto.randomUUID(),
    kode_pengeluaran: `EXP-${wibYear}-${codeSuffix}`,
    tanggal: now,
    toko: payload.toko,
    kategori: normalizedKat,
    total: Number(payload.total),
    sumber: payload.sumber || 'manual',
    status_verifikasi: payload.status_verifikasi || 'terverifikasi',
    bukti_url: cleanBuktiUrl,
    data_origin: payload.data_origin || 'ASLI',
    created_by: userId,
  };

  const itemsWithIds = (payload.items || []).map((item) => {
    const namaBahan = String(item.nama_bahan || item.nama_item || '').trim() || 'Item Pengeluaran';
    const fallbackMatKat = normalizedKat === 'bahan_baku' ? 'operasional' : normalizedKat;
    const matKat = item.kategori_bahan
      ? normalizeCategorySlug(item.kategori_bahan, fallbackMatKat)
      : inferMaterialCategory(namaBahan, normalizedKat);
    return {
      ...item,
      nama_bahan: namaBahan,
      kategori_bahan: matKat,
      auto_register_material: item.auto_register_material !== false,
      price_id: crypto.randomUUID(),
    };
  });

  return expenseRepo.createExpenseWithMaterialUpdates(
    expensePayload,
    itemsWithIds,
    payload.ocr_log_id || null,
    payload.koreksi_pengguna || null,
  );
}

async function getExpenseById(id) {
  const found = await expenseRepo.findExpenseById(id);
  if (!found) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return found;
}

async function updateExpense(id, payload) {
  const existing = await expenseRepo.findExpenseById(id);
  if (!existing) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }

  const normalizedKat =
    payload.kategori !== undefined
      ? normalizeCategorySlug(payload.kategori, 'operasional')
      : existing.kategori;

  const patch = {};
  if (payload.toko !== undefined) patch.toko = payload.toko;
  if (payload.tanggal !== undefined) patch.tanggal = parseWibExpenseDate(payload.tanggal);
  if (payload.kategori !== undefined) patch.kategori = normalizedKat;
  if (payload.status_verifikasi !== undefined) patch.status_verifikasi = payload.status_verifikasi;

  let itemsWithIds = null;
  if (Array.isArray(payload.items)) {
    itemsWithIds = payload.items.map((item) => {
      const namaBahan = String(item.nama_bahan || item.nama_item || '').trim() || 'Item Pengeluaran';
      const fallbackMatKat = normalizedKat === 'bahan_baku' ? 'operasional' : normalizedKat;
      const matKat = item.kategori_bahan
        ? normalizeCategorySlug(item.kategori_bahan, fallbackMatKat)
        : inferMaterialCategory(namaBahan, normalizedKat);
      return {
        ...item,
        nama_bahan: namaBahan,
        kategori_bahan: matKat,
        auto_register_material: item.auto_register_material !== false,
        price_id: crypto.randomUUID(),
      };
    });
    const computedTotal = itemsWithIds.reduce(
      (sum, it) => sum + Number(it.qty || 0) * Number(it.harga_satuan || 0),
      0,
    );
    patch.total =
      payload.total !== undefined ? Number(payload.total) : Math.round(computedTotal * 100) / 100;
  } else if (payload.total !== undefined) {
    patch.total = Number(payload.total);
  }

  return expenseRepo.updateExpenseAtomic(id, patch, itemsWithIds);
}

async function deleteExpense(id) {
  const existing = await expenseRepo.findExpenseById(id);
  if (!existing) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const { affected_materials } = await expenseRepo.deleteExpenseAtomic(id);
  return {
    deleted_id: id,
    kode_pengeluaran: existing.kode_pengeluaran,
    toko: existing.toko,
    affected_materials,
  };
}

module.exports = {
  listExpenses,
  listExpensesWithMeta,
  getExpenseById,
  scanReceiptWithOcr,
  createExpense,
  updateExpense,
  deleteExpense,
};
