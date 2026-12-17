/** Tipe & label domain Audit Trail (dipisah dari logika format agar file tetap ringkas). */

export type AuditBadgeVariant =
  | 'sage'
  | 'forest'
  | 'soga'
  | 'info'
  | 'warning'
  | 'danger'
  | 'neutral';

export interface AuditResolvedRefs {
  products?: Record<string, string>;
  materials?: Record<string, string>;
}

export interface AuditLogInput {
  id: string;
  actor_id: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_code?: string | null;
  resolved_refs?: AuditResolvedRefs | null;
  before_json: unknown;
  after_json: unknown;
  ip: string | null;
  created_at: string;
}

export interface AuditFieldDiff {
  key: string;
  label: string;
  before: string;
  after: string;
}

export interface AuditKeyValue {
  key: string;
  label: string;
  value: string;
}

export interface AuditFormattedItem {
  key: string;
  name: string;
  qty: number | null;
  unit: string;
  unitPrice: number | null;
  subtotal: number | null;
}

export interface AuditItemDiff {
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  name: string;
  unit: string;
  beforeQty: number | null;
  afterQty: number | null;
  beforeUnitPrice: number | null;
  afterUnitPrice: number | null;
  beforeSubtotal: number | null;
  afterSubtotal: number | null;
}

export interface FormattedAuditEntry {
  kind: 'create' | 'update' | 'delete';
  actionLabel: string;
  actionBadgeVariant: AuditBadgeVariant;
  entityLabel: string;
  entitySubtext: string | null;
  actorName: string;
  actorEmail: string | null;
  actorRoleLabel: string | null;
  actorRoleVariant: AuditBadgeVariant;
  isSystemActor: boolean;
  timestampWib: string;
  relativeTime: string;
  summary: string;
  fieldDiffs: AuditFieldDiff[];
  details: AuditKeyValue[];
  beforeItems: AuditFormattedItem[];
  afterItems: AuditFormattedItem[];
  itemDiffs: AuditItemDiff[];
  sanitizedBefore: unknown;
  sanitizedAfter: unknown;
}

export type ResolvedRefs = { products: Record<string, string>; materials: Record<string, string> };
