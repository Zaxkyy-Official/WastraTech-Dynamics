const crypto = require('crypto');
const path = require('path');
const XLSX = require('xlsx');
const computeClient = require('../clients/computeClient');
const cache = require('./cache.service');
const { writeAuditLog } = require('./audit.service');
const transactionRepo = require('../repositories/transaction.repo');
const { AppError } = require('../utils/response');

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
  importTabularTransactions,
};
