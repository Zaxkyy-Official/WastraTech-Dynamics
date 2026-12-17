import type { AuditResolvedRefs } from './auditTypes.ts';
import {
  CURRENCY_FIELDS,
  FIELD_LABELS,
  ISO_DATE_ONLY_RE,
  ISO_DATETIME_RE,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  ROLE_LABELS,
  SENSITIVE_KEY_RE,
  UUID_RE,
  VERIFICATION_STATUS_LABELS,
} from './auditLabels.ts';
import {
  formatAuditWibDateTime,
  formatDateOnlyId,
  formatRupiah,
  isRecord,
  toFiniteNumber,
  toTitleCase,
} from './auditValues.ts';


export function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 6) return '[Dipotong]';
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item, depth + 1));
  }
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (SENSITIVE_KEY_RE.test(key)) continue;
    out[key] = sanitizeJsonValue(raw, depth + 1);
  }
  return out;
}

export function mergeRefs(
  logRefs: AuditResolvedRefs | null | undefined,
  extraRefs?: AuditResolvedRefs | null
): { products: Record<string, string>; materials: Record<string, string> } {
  return {
    products: {
      ...(extraRefs?.products || {}),
      ...(logRefs?.products || {}),
    },
    materials: {
      ...(extraRefs?.materials || {}),
      ...(logRefs?.materials || {}),
    },
  };
}

export function formatFieldLabel(key: string): string {
  return FIELD_LABELS[key] || toTitleCase(key);
}

export function formatFieldValue(
  key: string,
  value: unknown,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): string {
  if (value === null || value === undefined || value === '') return '-';

  if (key === 'status_bayar' && typeof value === 'string') {
    return PAYMENT_STATUS_LABELS[value.toLowerCase()] || toTitleCase(value);
  }
  if (key === 'status_verifikasi' && typeof value === 'string') {
    return VERIFICATION_STATUS_LABELS[value.toLowerCase()] || toTitleCase(value);
  }
  if (key === 'metode_bayar' && typeof value === 'string') {
    return PAYMENT_METHOD_LABELS[value.toLowerCase()] || toTitleCase(value);
  }
  if (key === 'role' && typeof value === 'string') {
    return ROLE_LABELS[value.toLowerCase()] || toTitleCase(value);
  }
  if (key === 'is_active' && typeof value === 'boolean') {
    return value ? 'Aktif' : 'Nonaktif';
  }
  if (key === 'forced_first_change' && typeof value === 'boolean') {
    return value ? 'Ya' : 'Tidak';
  }
  if (key === 'change_type' && typeof value === 'string') {
    return value === 'self_service' ? 'Mandiri oleh Pengguna' : toTitleCase(value);
  }
  if (key === 'product_id' && typeof value === 'string') {
    return refs.products[value] || 'Produk tidak diketahui';
  }
  if (key === 'material_id' && typeof value === 'string') {
    return refs.materials[value] || 'Bahan tidak diketahui';
  }
  if (CURRENCY_FIELDS.has(key)) {
    const num = toFiniteNumber(value);
    return num === null ? '-' : formatRupiah(num);
  }
  if (typeof value === 'boolean') {
    return value ? 'Ya' : 'Tidak';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '-';
    return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '-';
    if (ISO_DATE_ONLY_RE.test(trimmed)) return formatDateOnlyId(trimmed);
    if (ISO_DATETIME_RE.test(trimmed)) return formatAuditWibDateTime(trimmed);
    if (UUID_RE.test(trimmed)) {
      return refs.products[trimmed] || refs.materials[trimmed] || `ID #${trimmed.slice(0, 8)}`;
    }
    return trimmed;
  }
  if (Array.isArray(value)) {
    return `${value.length} entri`;
  }
  return '-';
}
