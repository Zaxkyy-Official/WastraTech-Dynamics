import { MONTH_SHORT_ID } from './auditLabels.ts';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function formatRupiah(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const negative = value < 0;
  const abs = Math.round(Math.abs(value));
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return `${negative ? '-' : ''}Rp ${formatted}`;
}

export function formatQtyNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(value);
}

export function formatAuditWibDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).formatToParts(date);

  const map = new Map<string, string>();
  for (const p of parts) map.set(p.type, p.value);
  const day = Number(map.get('day') || 0);
  const monthIdx = Number(map.get('month') || 1) - 1;
  const year = map.get('year') || '';
  const hour = map.get('hour') || '00';
  const minute = map.get('minute') || '00';
  const monthLabel = MONTH_SHORT_ID[monthIdx] || '';
  if (!day || !monthLabel || !year) return '-';
  return `${day} ${monthLabel} ${year}, ${hour}.${minute}`;
}

export function formatDateOnlyId(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return value;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthLabel = MONTH_SHORT_ID[monthIdx];
  if (!monthLabel) return value;
  return `${day} ${monthLabel} ${year}`;
}

export function formatRelativeTimeId(
  value: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!value) return '';
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.round((nowMs - ts) / 1000);
  if (diffSec < 0) return 'Baru saja';
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Kemarin';
  if (diffDay < 7) return `${diffDay} hari lalu`;
  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 5) return `${diffWeek} minggu lalu`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth} bulan lalu`;
  const diffYear = Math.floor(diffDay / 365);
  return `${diffYear} tahun lalu`;
}

export function toTitleCase(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}
