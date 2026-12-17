import type {
  AuditFieldDiff,
  AuditFormattedItem,
  AuditItemDiff,
  AuditKeyValue,
  AuditLogInput,
} from './auditTypes.ts';
import { PRIORITY_DIFF_KEYS, SENSITIVE_KEY_RE, SKIP_SUMMARY_KEYS } from './auditLabels.ts';
import { formatQtyNumber, formatRupiah, isRecord, toFiniteNumber } from './auditValues.ts';
import { formatFieldLabel, formatFieldValue } from './auditFieldFormat.ts';


export function normalizeItems(
  raw: unknown,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): AuditFormattedItem[] {
  if (!isRecord(raw) || !Array.isArray(raw.items)) return [];

  return raw.items
    .filter((entry): entry is Record<string, unknown> => isRecord(entry))
    .map((item, idx) => {
      const productId = typeof item.product_id === 'string' ? item.product_id : '';
      const materialId = typeof item.material_id === 'string' ? item.material_id : '';
      const inlineName =
        (typeof item.nama_produk === 'string' && item.nama_produk.trim()) ||
        (typeof item.product_nama === 'string' && item.product_nama.trim()) ||
        (typeof item.nama_bahan === 'string' && item.nama_bahan.trim()) ||
        (typeof item.material_nama === 'string' && item.material_nama.trim()) ||
        (typeof item.nama_item === 'string' && item.nama_item.trim()) ||
        (typeof item.nama === 'string' && item.nama.trim()) ||
        '';

      const resolvedName =
        inlineName ||
        (productId ? refs.products[productId] : '') ||
        (materialId ? refs.materials[materialId] : '') ||
        (materialId ? 'Bahan tidak diketahui' : 'Produk tidak diketahui');

      const qty = toFiniteNumber(item.qty ?? item.qty_retur);
      const unit =
        typeof item.satuan === 'string' && item.satuan.trim()
          ? item.satuan.trim()
          : materialId
            ? 'unit'
            : 'pcs';

      const unitPrice = toFiniteNumber(
        item.harga_satuan ?? item.harga_satuan_snapshot ?? item.harga_per_satuan
      );

      let subtotal = toFiniteNumber(item.subtotal ?? item.subtotal_retur);
      if (subtotal === null && qty !== null && unitPrice !== null) {
        subtotal = Math.round(qty * unitPrice * 100) / 100;
      }

      const stableKey = productId || materialId || `${resolvedName.toLowerCase()}#${idx}`;
      return {
        key: stableKey,
        name: resolvedName,
        qty,
        unit,
        unitPrice,
        subtotal,
      };
    });
}

export function computeItemDiffs(
  beforeItems: AuditFormattedItem[],
  afterItems: AuditFormattedItem[]
): AuditItemDiff[] {
  const beforeMap = new Map<string, AuditFormattedItem>();
  const afterMap = new Map<string, AuditFormattedItem>();
  const order: string[] = [];

  for (const item of beforeItems) {
    beforeMap.set(item.key, item);
    order.push(item.key);
  }
  for (const item of afterItems) {
    afterMap.set(item.key, item);
    if (!beforeMap.has(item.key)) order.push(item.key);
  }

  return order.map((key) => {
    const b = beforeMap.get(key) || null;
    const a = afterMap.get(key) || null;
    if (b && !a) {
      return {
        status: 'removed',
        name: b.name,
        unit: b.unit,
        beforeQty: b.qty,
        afterQty: null,
        beforeUnitPrice: b.unitPrice,
        afterUnitPrice: null,
        beforeSubtotal: b.subtotal,
        afterSubtotal: null,
      };
    }
    if (!b && a) {
      return {
        status: 'added',
        name: a.name,
        unit: a.unit,
        beforeQty: null,
        afterQty: a.qty,
        beforeUnitPrice: null,
        afterUnitPrice: a.unitPrice,
        beforeSubtotal: null,
        afterSubtotal: a.subtotal,
      };
    }
    const prev = b as AuditFormattedItem;
    const next = a as AuditFormattedItem;
    const qtyChanged = prev.qty !== next.qty;
    const priceChanged =
      prev.unitPrice !== null && next.unitPrice !== null && prev.unitPrice !== next.unitPrice;
    const subtotalChanged =
      prev.subtotal !== null && next.subtotal !== null && prev.subtotal !== next.subtotal;

    return {
      status: qtyChanged || priceChanged || subtotalChanged ? 'changed' : 'unchanged',
      name: next.name || prev.name,
      unit: next.unit || prev.unit,
      beforeQty: prev.qty,
      afterQty: next.qty,
      beforeUnitPrice: prev.unitPrice,
      afterUnitPrice: next.unitPrice,
      beforeSubtotal: prev.subtotal,
      afterSubtotal: next.subtotal,
    };
  });
}

export function computeFieldDiffs(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): AuditFieldDiff[] {
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  const diffs: AuditFieldDiff[] = [];

  for (const key of keys) {
    if (SKIP_SUMMARY_KEYS.has(key) || SENSITIVE_KEY_RE.test(key)) continue;
    const rawBefore = before[key];
    const rawAfter = after[key];
    if (isRecord(rawBefore) || isRecord(rawAfter) || Array.isArray(rawBefore) || Array.isArray(rawAfter)) {
      continue;
    }
    const beforeFormatted = formatFieldValue(key, rawBefore, refs);
    const afterFormatted = formatFieldValue(key, rawAfter, refs);
    if (beforeFormatted === afterFormatted) continue;

    diffs.push({
      key,
      label: formatFieldLabel(key),
      before: beforeFormatted,
      after: afterFormatted,
    });
  }

  diffs.sort((a, b) => {
    const idxA = PRIORITY_DIFF_KEYS.indexOf(a.key);
    const idxB = PRIORITY_DIFF_KEYS.indexOf(b.key);
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    return rankA - rankB;
  });

  return diffs;
}

export function extractDetails(
  data: Record<string, unknown> | null,
  action: string,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): AuditKeyValue[] {
  if (!data) return [];

  if (action === 'user.reset_password') {
    return [
      {
        key: 'status_sandi',
        label: 'Status Kata Sandi',
        value: 'Direset oleh Pemilik (wajib diganti saat masuk berikutnya)',
      },
    ];
  }

  const orderedKeys = Object.keys(data).filter(
    (key) => !SKIP_SUMMARY_KEYS.has(key) && !SENSITIVE_KEY_RE.test(key)
  );
  const details: AuditKeyValue[] = [];

  for (const key of orderedKeys) {
    const raw = data[key];
    if (raw === null || raw === undefined || raw === '') continue;
    if (isRecord(raw) || Array.isArray(raw)) continue;
    const formatted = formatFieldValue(key, raw, refs);
    if (formatted === '-') continue;
    details.push({
      key,
      label: formatFieldLabel(key),
      value: formatted,
    });
  }

  return details;
}

export function resolveEntitySubtext(
  log: AuditLogInput,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): string | null {
  if (typeof log.entity_code === 'string' && log.entity_code.trim()) {
    return log.entity_code.trim();
  }

  const codeKeys = [
    'kode_transaksi',
    'kode_pengeluaran',
    'kode_retur',
    'kode_produk',
    'kode_bahan',
    'nama',
    'email',
  ];
  for (const key of codeKeys) {
    const fromAfter = after && typeof after[key] === 'string' ? String(after[key]).trim() : '';
    if (fromAfter) return fromAfter;
    const fromBefore = before && typeof before[key] === 'string' ? String(before[key]).trim() : '';
    if (fromBefore) return fromBefore;
  }

  if (log.entity_type === 'dashboard') {
    const origin =
      (after && typeof after.data_origin === 'string' && after.data_origin) ||
      (before && typeof before.data_origin === 'string' && before.data_origin) ||
      '';
    if (origin) return `Data ${origin}`;
  }

  if (log.entity_id) {
    const resolved = refs.products[log.entity_id] || refs.materials[log.entity_id];
    if (resolved) return resolved;
    return `ID #${log.entity_id.slice(0, 8)}`;
  }

  return null;
}

export function formatSingleItemSnippet(item: AuditFormattedItem): string {
  const qtyText = item.qty !== null ? `${formatQtyNumber(item.qty)} ${item.unit}` : '';
  const priceText = item.subtotal !== null ? formatRupiah(item.subtotal) : '';
  const metaParts = [qtyText, priceText].filter(Boolean);
  if (metaParts.length === 0) return item.name;
  return `${item.name} (${metaParts.join(' — ')})`;
}
