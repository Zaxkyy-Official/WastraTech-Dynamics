import type {
  AuditBadgeVariant,
  AuditLogInput,
  AuditResolvedRefs,
  FormattedAuditEntry,
} from './auditTypes.ts';
import { ACTION_META, ENTITY_LABELS, ROLE_LABELS } from './auditLabels.ts';
import {
  formatAuditWibDateTime,
  formatRelativeTimeId,
  isRecord,
  toTitleCase,
} from './auditValues.ts';
import { mergeRefs, sanitizeJsonValue } from './auditFieldFormat.ts';
import {
  computeFieldDiffs,
  computeItemDiffs,
  extractDetails,
  normalizeItems,
  resolveEntitySubtext,
} from './auditItems.ts';
import {
  buildCreateSummary,
  buildDeleteSummary,
  buildUpdateSummary,
} from './auditSummaries.ts';


export function formatAuditEntry(
  log: AuditLogInput,
  extraRefs?: AuditResolvedRefs | null,
  nowMs?: number
): FormattedAuditEntry {
  const refs = mergeRefs(log.resolved_refs, extraRefs);
  const rawAction = String(log.action || '').trim();
  const actionMeta = ACTION_META[rawAction] || {
    label: toTitleCase(rawAction || 'Aktivitas'),
    variant: rawAction.includes('delete')
      ? ('danger' as const)
      : rawAction.includes('create')
        ? ('sage' as const)
        : rawAction.includes('update')
          ? ('info' as const)
          : ('neutral' as const),
  };

  const rawEntity = String(log.entity_type || '').trim();
  const entityLabel = ENTITY_LABELS[rawEntity] || toTitleCase(rawEntity || 'Data');

  const beforeObj = isRecord(log.before_json) ? log.before_json : null;
  const afterObj = isRecord(log.after_json) ? log.after_json : null;

  let kind: 'create' | 'update' | 'delete';
  if (beforeObj && !afterObj) {
    kind = 'delete';
  } else if (!beforeObj && afterObj) {
    kind = 'create';
  } else {
    kind = 'update';
  }

  const beforeItems = normalizeItems(beforeObj, refs);
  const afterItems = normalizeItems(afterObj, refs);
  const itemDiffs = kind === 'update' ? computeItemDiffs(beforeItems, afterItems) : [];
  const fieldDiffs =
    kind === 'update' && beforeObj && afterObj ? computeFieldDiffs(beforeObj, afterObj, refs) : [];
  const details =
    kind === 'delete'
      ? extractDetails(beforeObj, rawAction, refs)
      : kind === 'create'
        ? extractDetails(afterObj, rawAction, refs)
        : [];

  let summary: string;
  if (kind === 'delete') {
    summary = buildDeleteSummary(log, beforeObj, beforeItems, entityLabel, refs);
  } else if (kind === 'create') {
    summary = buildCreateSummary(log, afterObj, afterItems, entityLabel, refs);
  } else if (beforeObj && afterObj) {
    summary = buildUpdateSummary(log, beforeObj, afterObj, fieldDiffs, itemDiffs, afterItems, refs);
  } else {
    summary = `${actionMeta.label} pada ${entityLabel.toLowerCase()}`;
  }

  const actorRoleKey = typeof log.actor_role === 'string' ? log.actor_role.toLowerCase() : '';
  const actorRoleLabel = ROLE_LABELS[actorRoleKey] || null;
  const actorRoleVariant: AuditBadgeVariant =
    actorRoleKey === 'owner' ? 'forest' : actorRoleKey === 'cashier' ? 'soga' : 'neutral';

  let actorName: string;
  let isSystemActor = false;
  if (typeof log.actor_name === 'string' && log.actor_name.trim()) {
    actorName = log.actor_name.trim();
  } else if (typeof log.actor_email === 'string' && log.actor_email.trim()) {
    actorName = log.actor_email.trim();
  } else if (!log.actor_id) {
    actorName = 'Sistem (Otomatis)';
    isSystemActor = true;
  } else {
    actorName = 'Pengguna Terhapus';
  }

  return {
    kind,
    actionLabel: actionMeta.label,
    actionBadgeVariant: actionMeta.variant,
    entityLabel,
    entitySubtext: resolveEntitySubtext(log, beforeObj, afterObj, refs),
    actorName,
    actorEmail: log.actor_email || null,
    actorRoleLabel,
    actorRoleVariant,
    isSystemActor,
    timestampWib: formatAuditWibDateTime(log.created_at),
    relativeTime: formatRelativeTimeId(log.created_at, nowMs),
    summary,
    fieldDiffs,
    details,
    beforeItems,
    afterItems,
    itemDiffs,
    sanitizedBefore: sanitizeJsonValue(log.before_json),
    sanitizedAfter: sanitizeJsonValue(log.after_json),
  };
}
