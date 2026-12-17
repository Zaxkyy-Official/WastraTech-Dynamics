// Helper tanggal zona waktu WIB (Asia/Jakarta, UTC+7).

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDateStr(val) {
  const s = String(val || '').trim();
  if (!ISO_DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

// DEF-02: tolak tanggal mustahil (2026-02-31) sebelum di-rollover otomatis oleh Date.
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function isStrictDateOrDateTime(val) {
  const text = String(val || '').trim();
  if (isIsoDateStr(text)) return true;
  const m = text.match(ISO_DATETIME_RE);
  if (!m) return false;
  const [, y, mo, d, hh, mi, ss, offset] = m;
  if (!isIsoDateStr(`${y}-${mo}-${d}`)) return false;
  if (Number(hh) > 23 || Number(mi) > 59) return false;
  if (ss !== undefined && Number(ss) > 59) return false;
  if (offset !== 'Z') {
    const [ofsH, ofsM] = offset.slice(1).split(':').map(Number);
    if (ofsH > 23 || ofsM > 59) return false;
  }
  return true;
}

function addDaysIso(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function toWibTodayIso() {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const m = val.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!m) return null;
    return m[1];
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

module.exports = {
  ISO_DATE_RE,
  isIsoDateStr,
  isStrictDateOrDateTime,
  addDaysIso,
  toWibTodayIso,
  toWibParts,
  formatDateOnly,
};
