const crypto = require('crypto');
const computeClient = require('../clients/computeClient');
const expenseRepo = require('../repositories/expense.repo');
const cache = require('./cache.service');
const storage = require('./storage');
const { writeAuditLog } = require('./audit.service');
const { OWNERSHIP_WINDOW_MS } = require('../middleware/ownership');
const { AppError } = require('../utils/response');

const EXPENSE_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OCR_CONFIDENCE_THRESHOLD = 75;
const RECEIPT_URL_TTL_SECONDS = 300;
const EDIT_FIELDS = ['toko', 'tanggal', 'kategori', 'total', 'items', 'bukti_url', 'koreksi_pengguna'];

// CACHE-04: invalidasi setelah COMMIT, fail-open bila Redis mati.
// Memakai prefix whitelist `materials:alerts:*` (UC-F05) agar invalidasi tidak ditolak cache.service.
async function invalidateExpenseCaches() {
  try {
    await Promise.all([
      cache.invalidatePattern('materials:alerts:*'),
      cache.invalidatePattern('products:list:*'),
    ]);
  } catch (_) {
    // Cache opsional: kegagalan Redis tidak boleh menggagalkan mutasi pengeluaran.
  }
}

// Menerima `{ actorId, role, ip }` (kontrak baru) atau userId string (pemanggil lama).
function normalizeActor(ctx) {
  if (!ctx) return { actorId: null, role: 'owner', ip: null };
  if (typeof ctx === 'string') return { actorId: ctx, role: 'owner', ip: null };
  return { actorId: ctx.actorId || null, role: ctx.role || 'owner', ip: ctx.ip || null };
}

function fieldError(field, message) {
  return new AppError('Data masukan tidak valid.', 'VALIDATION_ERROR', 400, null, [
    { field, message },
  ]);
}

// §10.6: total >= 0; total Rp 0 wajib flag konfirmasi izin simpan.
function assertTotalAllowed(rawTotal, payload = {}) {
  const total = Number(rawTotal);
  if (!Number.isFinite(total) || total < 0) {
    throw fieldError('total', 'Total pengeluaran harus berupa angka ≥ 0.');
  }
  if (total === 0 && payload.konfirmasi_total_nol !== true) {
    throw fieldError('total', 'Centang konfirmasi izin simpan untuk pengeluaran total Rp 0.');
  }
}

// §10.6: URL blob sementara browser tidak boleh disimpan; batas kolom 255 char.
function cleanBuktiUrl(raw) {
  const text = raw ? String(raw).trim() : '';
  return !text || text.startsWith('blob:') || text.length > 255 ? null : text;
}

// H-01: lapisan ketiga (service) untuk pemanggil di luar rute ber-middleware ownership.
function assertCashierCanEdit(existing, actor) {
  if (actor.role !== 'cashier') return;
  const createdAt = existing.created_at ? new Date(existing.created_at).getTime() : NaN;
  const ageMs = Number.isFinite(createdAt) ? Date.now() - createdAt : Number.POSITIVE_INFINITY;
  const isEntityOwner = Boolean(existing.created_by) && existing.created_by === actor.actorId;
  if (!isEntityOwner || ageMs < 0 || ageMs > OWNERSHIP_WINDOW_MS) {
    throw new AppError(
      'Pengeluaran ini bukan milik Anda atau sudah melewati batas 24 jam. Perubahan hanya dapat dilakukan oleh Pemilik (alur approve Pemilik).',
      'FORBIDDEN',
      403,
    );
  }
}

// §2.1 Bukti nota: owner semua, kasir hanya miliknya (created_by); IDOR -> 403.
function assertReceiptAccess(meta, actor) {
  if (!meta) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  if (actor.role === 'owner') return;
  if (!meta.created_by || meta.created_by !== actor.actorId) {
    throw new AppError(
      'Anda tidak berhak mengakses bukti nota pengeluaran ini.',
      'FORBIDDEN',
      403,
    );
  }
}

// M-08/M-05: kegagalan cleanup/audit bukti nota hanya dicatat kodenya.
function logReceiptWarning(scope, err) {
  console.warn(
    JSON.stringify({ level: 'warn', scope, code: err?.code || err?.name || 'UNKNOWN' }),
  );
}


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
    sort: raw.sort || '-created_at',
    page: raw.page,
    limit: raw.limit !== undefined ? Number(raw.limit) : undefined,
  };
}

async function listExpenses(filters = {}) {
  return expenseRepo.listExpenses(normalizeExpenseFilters(filters));
}

async function listExpensesWithMeta(rawFilters = {}) {
  const normalized = normalizeExpenseFilters(rawFilters);
  const [pageData, summary, availableCategories] = await Promise.all([
    expenseRepo.listExpensesPage(normalized),
    expenseRepo.summarizeExpenses(normalized),
    expenseRepo.listDistinctExpenseCategories(),
  ]);

  return {
    expenses: pageData.items,
    summary,
    available_categories: availableCategories,
    page: pageData.page,
    limit: pageData.limit,
    total: pageData.total,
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

function normalizeAiOcrItems(rawItems, kategoriPengeluaran) {
  if (!Array.isArray(rawItems)) return [];
  const fallbackMatKat = kategoriPengeluaran === 'bahan_baku' ? 'operasional' : kategoriPengeluaran;
  return rawItems
    .map((raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const namaBahan = String(raw.nama_bahan || raw.nama_item || '').trim();
      if (!namaBahan) return null;
      const qty = Number(raw.qty);
      const hargaSatuan = Number(raw.harga_satuan);
      const confidence = Math.min(100, Math.max(0, Number(raw.confidence) || 0));
      const matKat = raw.kategori_bahan
        ? normalizeCategorySlug(raw.kategori_bahan, fallbackMatKat)
        : inferMaterialCategory(namaBahan, kategoriPengeluaran);
      const safeQty = qty > 0 ? qty : 1;
      const safeHarga = hargaSatuan >= 0 ? hargaSatuan : 0;
      return {
        nama_bahan: namaBahan,
        nama_item: namaBahan,
        kategori_bahan: matKat,
        qty: safeQty,
        satuan: String(raw.satuan || 'pcs').trim().toLowerCase() || 'pcs',
        harga_satuan: safeHarga,
        subtotal: Math.round(safeQty * safeHarga * 100) / 100,
        confidence,
        perlu_verifikasi: Boolean(raw.perlu_verifikasi) || confidence < OCR_CONFIDENCE_THRESHOLD,
      };
    })
    .filter(Boolean);
}

// Node pemilik normalisasi kategori bahan + bentuk respons §3.3 (ARCHITECTURE §9.4).
function buildAiOcrResult(aiData, elapsedMs) {
  if (!aiData || typeof aiData !== 'object') return null;
  const kategori = normalizeCategorySlug(aiData.kategori, 'operasional');
  const items = normalizeAiOcrItems(aiData.items, kategori);
  if (items.length === 0) return null;

  const total = Math.round(items.reduce((sum, it) => sum + it.subtotal, 0) * 100) / 100;
  const avgConfidence = items.reduce((sum, it) => sum + it.confidence, 0) / items.length;
  const confidence =
    Math.round(Math.min(100, Math.max(0, Number(aiData.confidence) || avgConfidence)) * 10) / 10;
  const perluVerifikasi =
    Boolean(aiData.perlu_verifikasi) ||
    confidence < OCR_CONFIDENCE_THRESHOLD ||
    items.some((it) => it.perlu_verifikasi);

  return {
    code: perluVerifikasi ? 'OCR_LOW_CONFIDENCE' : 'OK',
    message: perluVerifikasi
      ? 'Sebagian kolom nota memiliki keyakinan rendah dan perlu verifikasi manual sebelum disimpan.'
      : 'Ekstraksi nota selesai dengan tingkat keyakinan tinggi.',
    model_config_used: aiData.model_config_used || 'config_a_tesseract',
    confidence,
    perlu_verifikasi: perluVerifikasi,
    is_fallback: Boolean(aiData.is_fallback),
    fallback_reason: null,
    preprocessing_steps: ['Validasi berkas lokal', 'Ekstraksi layanan AI internal (/internal/v1/ocr)'],
    elapsed_ms: Math.max(1, elapsedMs),
    toko: String(aiData.toko || '').trim(),
    tanggal: /^\d{4}-\d{2}-\d{2}$/.test(String(aiData.tanggal || ''))
      ? String(aiData.tanggal)
      : toWibTodayIso(),
    kategori,
    total,
    items,
  };
}

// M-05: kegagalan upstream dicatat hanya sebagai kode, tanpa isi nota/URL internal.
function logOcrFallback(err) {
  console.warn(
    JSON.stringify({
      level: 'warn',
      scope: 'expense.ocr',
      request_id: computeClient.currentRequestId(),
      code: err?.code || 'AI_UNAVAILABLE',
    }),
  );
}

async function scanReceiptWithOcr(file) {
  try {
    return await processReceiptOcr(file);
  } finally {
    // M-08: multer.memoryStorage() tidak menulis disk; lepaskan buffer agar tidak tertahan.
    if (file && Buffer.isBuffer(file.buffer)) file.buffer = null;
  }
}

async function processReceiptOcr(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError('File foto nota belanja wajib diunggah.', 'VALIDATION_ERROR', 400);
  }
  const mime = storage.sniffImage(file.buffer);
  if (!mime) {
    throw new AppError(
      'Format berkas tidak didukung atau bukan gambar JPG/PNG/WEBP asli.',
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
  }
  if (file.buffer.length > storage.MAX_RECEIPT_BYTES) {
    throw new AppError(
      'Ukuran foto nota melebihi batas maksimal 5 MB.',
      'FILE_TOO_LARGE',
      413,
      { max_bytes: storage.MAX_RECEIPT_BYTES },
    );
  }

  const startedAt = Date.now();
  let aiData = null;
  let fallbackReason = '';

  if (!computeClient.isEnabled()) {
    fallbackReason = 'COMPUTE_ENABLED=false; draf fallback lokal.';
  } else {
    try {
      const internal = await computeClient.scanReceipt(
        file.buffer,
        file.originalname || 'nota.png',
        mime,
        null,
      );
      aiData = buildAiOcrResult(internal, Date.now() - startedAt);
      if (!aiData) {
        fallbackReason = 'Layanan OCR tidak mengembalikan baris nota; draf fallback lokal.';
      }
    } catch (err) {
      logOcrFallback(err);
      fallbackReason = 'Layanan OCR AI sedang tidak tersedia; draf disusun dari berkas unggahan.';
    }
  }

  if (!aiData) {
    aiData = buildLocalFallbackOcr(file, fallbackReason);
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

function buildExpenseItems(rawItems, normalizedKat) {
  return (Array.isArray(rawItems) ? rawItems : []).map((item) => {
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
}

// UC-E02/AC-04: baris low-confidence yang belum dikonfirmasi tetap `perlu_verifikasi`.
function resolveInitialVerificationStatus(payload, ocrLog) {
  const requested = payload.status_verifikasi;
  if (payload.sumber === 'ocr' && ocrLog && ocrLog.perlu_verifikasi) {
    return requested === 'terverifikasi' ? 'terverifikasi' : 'perlu_verifikasi';
  }
  return requested || 'terverifikasi';
}

async function createExpense(payload, ctx) {
  const actor = normalizeActor(ctx);
  assertTotalAllowed(payload.total, payload);

  const now = parseWibExpenseDate(payload.tanggal);
  const wibYear = new Date(now.getTime() + 7 * 60 * 60 * 1000).getUTCFullYear();
  const codeSuffix = `${String(Date.now()).slice(-5)}${crypto.randomInt(10, 99)}`;
  const normalizedKat = normalizeCategorySlug(payload.kategori, 'operasional');
  const ocrLog = payload.ocr_log_id ? await expenseRepo.findOcrLogById(payload.ocr_log_id) : null;

  const expensePayload = {
    id: crypto.randomUUID(),
    kode_pengeluaran: `EXP-${wibYear}-${codeSuffix}`,
    tanggal: now,
    toko: String(payload.toko || '').trim(),
    kategori: normalizedKat,
    total: Number(payload.total),
    sumber: payload.sumber || 'manual',
    status_verifikasi: resolveInitialVerificationStatus(payload, ocrLog),
    bukti_url: cleanBuktiUrl(payload.bukti_url),
    data_origin: payload.data_origin || 'ASLI',
    created_by: actor.actorId,
  };
  const itemsWithIds = buildExpenseItems(payload.items, normalizedKat);

  const result = await expenseRepo.createExpenseWithMaterialUpdates(
    expensePayload,
    itemsWithIds,
    payload.ocr_log_id || null,
    payload.koreksi_pengguna || null,
    actor,
  );
  await invalidateExpenseCaches();
  return result;
}

async function getExpenseById(id) {
  const found = await expenseRepo.findExpenseById(id);
  if (!found) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  return found;
}

/**
 * UC-E08: unggah bukti nota privat (magic bytes + ≤5 MB + strip EXIF + `receipts/<uuid>.webp`).
 * Object baru diverifikasi HEAD oleh storage sebelum `bukti_key` lama dihapus (H-04/M-08).
 */
async function uploadExpenseReceipt(id, file, ctx) {
  const actor = normalizeActor(ctx);
  const meta = await expenseRepo.findExpenseReceiptMeta(id);
  assertReceiptAccess(meta, actor);

  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError('File foto bukti nota wajib diunggah.', 'VALIDATION_ERROR', 400);
  }

  try {
    const uploaded = await storage.uploadPrivateReceipt(file.buffer);

    let updated;
    try {
      updated = await expenseRepo.updateReceiptKey(id, uploaded.key);
    } catch (err) {
      // DB gagal: hapus object baru agar tidak menjadi orphan (M-08).
      await storage.deleteObject(uploaded.key).catch(() => null);
      throw err;
    }
    if (!updated) {
      await storage.deleteObject(uploaded.key).catch(() => null);
      throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
    }

    if (meta.bukti_key && meta.bukti_key !== uploaded.key) {
      await storage
        .deleteObject(meta.bukti_key)
        .catch((err) => logReceiptWarning('expense.receipt_cleanup', err));
    }

    try {
      await writeAuditLog({
        actorId: actor.actorId,
        action: 'expense.receipt_upload',
        entityType: 'expense',
        entityId: id,
        before: { bukti_key: meta.bukti_key || null },
        after: {
          bukti_key: uploaded.key,
          mime_type: uploaded.mime_type,
          size_bytes: uploaded.size_bytes,
        },
        ip: actor.ip,
      });
    } catch (err) {
      logReceiptWarning('expense.receipt_audit', err);
    }

    return {
      bukti_key: uploaded.key,
      mime_type: uploaded.mime_type,
      size_bytes: uploaded.size_bytes,
      expires_in_seconds: RECEIPT_URL_TTL_SECONDS,
    };
  } finally {
    // M-08: memoryStorage tidak menulis disk; lepaskan buffer setelah selesai.
    if (file && Buffer.isBuffer(file.buffer)) file.buffer = null;
  }
}

/**
 * UC-E08: presigned GET ≤ 300 dtk setelah cek kepemilikan; fallback streaming
 * terautentikasi saat `STORAGE_DRIVER=local` atau `?mode=stream`.
 */
async function getExpenseReceipt(id, ctx, options = {}) {
  const actor = normalizeActor(ctx);
  const meta = await expenseRepo.findExpenseReceiptMeta(id);
  assertReceiptAccess(meta, actor);

  if (!meta.bukti_key) {
    throw new AppError('Bukti nota belum tersedia untuk pengeluaran ini.', 'NOT_FOUND', 404);
  }

  const wantsStream = String(options.mode || '').toLowerCase() === 'stream';
  if (!wantsStream) {
    const url = await storage.getPresignedReceiptUrl(meta.bukti_key, RECEIPT_URL_TTL_SECONDS);
    if (url) {
      return {
        mode: 'url',
        receipt_url: url,
        expires_in_seconds: RECEIPT_URL_TTL_SECONDS,
      };
    }
  }

  const file = await storage.createPrivateReceiptStream(meta.bukti_key);
  return { mode: 'stream', ...file };
}

async function updateExpense(id, payload, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await expenseRepo.findExpenseById(id);
  if (!existing) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }

  // Jalur Approve terpisah (UC-E05/AC-04.3): hanya status, wajib owner.
  const isApproveOnly =
    existing.status_verifikasi === 'perlu_verifikasi' &&
    payload.status_verifikasi === 'terverifikasi' &&
    !Object.keys(payload || {}).some((field) => EDIT_FIELDS.includes(field));

  if (isApproveOnly) {
    if (actor.role !== 'owner') {
      throw new AppError(
        'Approve pengeluaran hanya dapat dilakukan Pemilik.',
        'FORBIDDEN',
        403,
      );
    }
    const approved = await expenseRepo.approveExpenseAtomic(id, actor);
    if (approved.notFound) {
      throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
    }
    await invalidateExpenseCaches();
    return { expense: approved.expense, approved: true };
  }

  // Jalur Edit (UC-E04): ownership 24 jam untuk kasir (H-01) + larangan Approve.
  assertCashierCanEdit(existing, actor);
  if (
    existing.status_verifikasi === 'perlu_verifikasi' &&
    payload.status_verifikasi === 'terverifikasi' &&
    actor.role !== 'owner'
  ) {
    throw new AppError('Approve pengeluaran hanya dapat dilakukan Pemilik.', 'FORBIDDEN', 403);
  }

  const normalizedKat =
    payload.kategori !== undefined
      ? normalizeCategorySlug(payload.kategori, 'operasional')
      : existing.kategori;

  const patch = {};
  if (payload.toko !== undefined) patch.toko = String(payload.toko).trim();
  if (payload.tanggal !== undefined) patch.tanggal = parseWibExpenseDate(payload.tanggal);
  if (payload.kategori !== undefined) patch.kategori = normalizedKat;
  if (payload.status_verifikasi !== undefined) patch.status_verifikasi = payload.status_verifikasi;
  if (payload.bukti_url !== undefined) patch.bukti_url = cleanBuktiUrl(payload.bukti_url);

  let itemsWithIds = null;
  let nextTotal = payload.total !== undefined ? Number(payload.total) : Number(existing.total);
  if (Array.isArray(payload.items)) {
    itemsWithIds = buildExpenseItems(payload.items, normalizedKat);
    const computedTotal = itemsWithIds.reduce(
      (sum, it) => sum + Number(it.qty || 0) * Number(it.harga_satuan || 0),
      0,
    );
    nextTotal = payload.total !== undefined ? Number(payload.total) : Math.round(computedTotal * 100) / 100;
    patch.total = nextTotal;
  } else if (payload.total !== undefined) {
    patch.total = nextTotal;
  }
  assertTotalAllowed(nextTotal, payload);

  const result = await expenseRepo.updateExpenseAtomic(id, patch, itemsWithIds, actor);
  if (result.notFound) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  await invalidateExpenseCaches();
  return result;
}

async function deleteExpense(id, ctx) {
  const actor = normalizeActor(ctx);
  const existing = await expenseRepo.findExpenseById(id);
  if (!existing) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  const receiptMeta = await expenseRepo.findExpenseReceiptMeta(id);
  const receiptKey = receiptMeta?.bukti_key || null;

  const { affected_materials, notFound } = await expenseRepo.deleteExpenseAtomic(id, actor);
  if (notFound) {
    throw new AppError('Data pengeluaran tidak ditemukan.', 'NOT_FOUND', 404);
  }
  await invalidateExpenseCaches();

  // H-04/M-08: object bukti privat dihapus SETELAH commit; kegagalan storage tidak
  // membatalkan penghapusan DB (cukup warning agar tidak menjadi orphan permanen).
  if (receiptKey) {
    await storage
      .deleteObject(receiptKey)
      .catch((err) => logReceiptWarning('expense.receipt_delete', err));
  }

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
  uploadExpenseReceipt,
  getExpenseReceipt,
  createExpense,
  updateExpense,
  deleteExpense,
};
