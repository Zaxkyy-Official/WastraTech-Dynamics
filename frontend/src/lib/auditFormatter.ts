/**
 * Barrel Audit Trail: seluruh pemanggil lama (`lib/auditFormatter`) tetap bekerja.
 * Implementasi dipecah per tanggung jawab: tipe, label, helper nilai, format field,
 * item diff, ringkasan, dan perakitan entri.
 */

export type {
  AuditBadgeVariant,
  AuditFieldDiff,
  AuditFormattedItem,
  AuditItemDiff,
  AuditKeyValue,
  AuditLogInput,
  AuditResolvedRefs,
  FormattedAuditEntry,
} from './audit/auditTypes.ts';

export {
  formatAuditWibDateTime,
  formatDateOnlyId,
  formatQtyNumber,
  formatRelativeTimeId,
  formatRupiah,
} from './audit/auditValues.ts';

export { formatFieldLabel, formatFieldValue } from './audit/auditFieldFormat.ts';
export { normalizeItems } from './audit/auditItems.ts';
export { formatAuditEntry } from './audit/auditEntry.ts';
