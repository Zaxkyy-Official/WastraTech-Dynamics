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

const SENSITIVE_KEY_RE = /(password|passwd|token|secret|cookie|authorization|csrf|credential|session)/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const ACTION_META: Record<string, { label: string; variant: AuditBadgeVariant }> = {
  'transaction.create': { label: 'Tambah Transaksi', variant: 'sage' },
  'transaction.update': { label: 'Ubah Transaksi', variant: 'info' },
  'transaction.status_change': { label: 'Ubah Status Bayar', variant: 'warning' },
  'transaction.status': { label: 'Ubah Status Bayar', variant: 'warning' },
  'transaction.delete': { label: 'Hapus Transaksi', variant: 'danger' },
  'transaction.return': { label: 'Retur Penjualan', variant: 'warning' },
  'transaction.payment_add': { label: 'Cicilan Piutang', variant: 'sage' },
  'expense.create': { label: 'Tambah Pengeluaran', variant: 'sage' },
  'expense.update': { label: 'Ubah Pengeluaran', variant: 'info' },
  'expense.approve': { label: 'Verifikasi Pengeluaran', variant: 'sage' },
  'expense.delete': { label: 'Hapus Pengeluaran', variant: 'danger' },
  'expense.receipt_upload': { label: 'Unggah Bukti Nota', variant: 'info' },
  'dashboard.import': { label: 'Impor Data Transaksi', variant: 'info' },
  'user.create': { label: 'Tambah Pengguna', variant: 'sage' },
  'user.update': { label: 'Ubah Pengguna', variant: 'info' },
  'user.status_change': { label: 'Ubah Status Akun', variant: 'warning' },
  'user.reset_password': { label: 'Reset Kata Sandi', variant: 'warning' },
  'user.delete': { label: 'Hapus Pengguna', variant: 'danger' },
  'auth.password_change': { label: 'Ganti Kata Sandi', variant: 'warning' },
  'product.create': { label: 'Tambah Produk', variant: 'sage' },
  'product.update': { label: 'Ubah Produk', variant: 'info' },
  'product.delete': { label: 'Hapus Produk', variant: 'danger' },
  'material.create': { label: 'Tambah Bahan Baku', variant: 'sage' },
  'material.update': { label: 'Ubah Bahan Baku', variant: 'info' },
  'material.delete': { label: 'Hapus Bahan Baku', variant: 'danger' },
  'hpp_recipe.create': { label: 'Tambah Resep HPP', variant: 'sage' },
  'hpp_recipe.update': { label: 'Ubah Resep HPP', variant: 'info' },
  'hpp_recipe.delete': { label: 'Hapus Resep HPP', variant: 'danger' },
};

const ENTITY_LABELS: Record<string, string> = {
  transaction: 'Transaksi POS',
  expense: 'Pengeluaran',
  product: 'Produk',
  material: 'Bahan Baku',
  hpp_recipe: 'Resep HPP',
  user: 'Pengguna',
  users: 'Pengguna',
  dashboard: 'Dashboard',
};

const FIELD_LABELS: Record<string, string> = {
  kode_transaksi: 'Kode Transaksi',
  kode_pengeluaran: 'Kode Pengeluaran',
  kode_retur: 'Kode Retur',
  kode_produk: 'Kode Produk',
  kode_bahan: 'Kode Bahan',
  tanggal: 'Tanggal',
  tanggal_bayar: 'Tanggal Bayar',
  tanggal_jatuh_tempo: 'Jatuh Tempo',
  pelanggan_tipe: 'Segmen Pelanggan',
  nama_pelanggan_anonim: 'Nama Pelanggan',
  metode_bayar: 'Metode Bayar',
  status_bayar: 'Status Bayar',
  status_verifikasi: 'Status Verifikasi',
  total: 'Total',
  total_hpp: 'Total HPP',
  laba_kotor: 'Laba Kotor',
  nominal: 'Nominal Cicilan',
  nominal_dibayar: 'Nominal Dibayar',
  sisa_tagihan: 'Sisa Tagihan',
  total_retur: 'Total Retur',
  total_hpp_retur: 'HPP Retur',
  alasan: 'Alasan',
  catatan: 'Catatan',
  toko: 'Toko / Pemasok',
  kategori: 'Kategori',
  sumber: 'Sumber Input',
  data_origin: 'Asal Data',
  nama: 'Nama',
  email: 'Email',
  role: 'Peran',
  is_active: 'Status Akun',
  inserted_rows: 'Baris Diimpor',
  skipped_rows: 'Baris Dilewati',
  dropped_sensitive_fields: 'Kolom Sensitif Dibuang',
  bukti_key: 'Berkas Nota',
  mime_type: 'Tipe Berkas',
  size_bytes: 'Ukuran Berkas',
  change_type: 'Jenis Perubahan',
  forced_first_change: 'Wajib Ganti Awal',
};

const CURRENCY_FIELDS = new Set([
  'total',
  'total_hpp',
  'laba_kotor',
  'nominal',
  'nominal_dibayar',
  'sisa_tagihan',
  'total_retur',
  'total_hpp_retur',
  'harga_satuan',
  'harga_katalog',
  'hpp_default',
  'hpp_snapshot',
  'subtotal',
]);

const SKIP_SUMMARY_KEYS = new Set([
  'id',
  'items',
  'payment_id',
  'return_id',
  'transaction_id',
  'transaction_item_id',
  'created_by',
  'updated_by',
  'bukti_url',
]);

const PRIORITY_DIFF_KEYS = [
  'status_bayar',
  'nominal_dibayar',
  'sisa_tagihan',
  'total',
  'status_verifikasi',
  'is_active',
  'metode_bayar',
  'pelanggan_tipe',
  'nama_pelanggan_anonim',
  'tanggal_jatuh_tempo',
  'toko',
  'kategori',
  'nama',
  'role',
  'alasan',
];

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  lunas: 'Lunas',
  dp: 'DP',
  belum_bayar: 'Belum Bayar',
};

const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  terverifikasi: 'Terverifikasi',
  perlu_verifikasi: 'Perlu Verifikasi',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  transfer: 'Transfer',
  tunai: 'Tunai',
  qris: 'QRIS',
};

const ROLE_LABELS: Record<string, string> = {
  owner: 'Pemilik',
  cashier: 'Kasir',
};

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | null {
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

function formatDateOnlyId(value: string): string {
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

function toTitleCase(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function sanitizeJsonValue(value: unknown, depth = 0): unknown {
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

function mergeRefs(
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

function formatFieldLabel(key: string): string {
  return FIELD_LABELS[key] || toTitleCase(key);
}

function formatFieldValue(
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

function normalizeItems(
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

function computeItemDiffs(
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

function computeFieldDiffs(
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

function extractDetails(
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

function resolveEntitySubtext(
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

function formatSingleItemSnippet(item: AuditFormattedItem): string {
  const qtyText = item.qty !== null ? `${formatQtyNumber(item.qty)} ${item.unit}` : '';
  const priceText = item.subtotal !== null ? formatRupiah(item.subtotal) : '';
  const metaParts = [qtyText, priceText].filter(Boolean);
  if (metaParts.length === 0) return item.name;
  return `${item.name} (${metaParts.join(' — ')})`;
}

function buildDeleteSummary(
  log: AuditLogInput,
  before: Record<string, unknown> | null,
  beforeItems: AuditFormattedItem[],
  entityLabel: string,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): string {
  if (log.entity_type === 'users' || log.entity_type === 'user') {
    const nama = typeof before?.nama === 'string' ? before.nama : '';
    const email = typeof before?.email === 'string' ? before.email : '';
    const roleText =
      typeof before?.role === 'string' ? ROLE_LABELS[before.role.toLowerCase()] || before.role : '';
    const parts = [
      nama ? `Menghapus akun ${nama}${email ? ` (${email})` : ''}` : 'Menghapus akun pengguna',
      roleText ? `Peran: ${roleText}` : '',
    ].filter(Boolean);
    return parts.join(' • ');
  }

  const totalNum = toFiniteNumber(before?.total);
  if (beforeItems.length > 0) {
    const shown = beforeItems.slice(0, 2).map(formatSingleItemSnippet);
    const remaining = beforeItems.length - shown.length;
    const itemList = remaining > 0 ? `${shown.join(', ')} +${remaining} lainnya` : shown.join(', ');
    const parts = [`Menghapus ${beforeItems.length} item: ${itemList}`];
    if (totalNum !== null) parts.push(`Total ${formatRupiah(totalNum)}`);
    return parts.join(' • ');
  }

  const parts: string[] = [];
  const toko = typeof before?.toko === 'string' && before.toko.trim() ? before.toko.trim() : '';
  if (toko) {
    parts.push(`Menghapus ${entityLabel.toLowerCase()} ${toko}`);
  } else {
    parts.push(`Menghapus data ${entityLabel.toLowerCase()}`);
  }
  if (totalNum !== null) parts.push(`Total ${formatRupiah(totalNum)}`);
  const kategori = typeof before?.kategori === 'string' && before.kategori.trim() ? before.kategori : '';
  if (kategori) parts.push(`Kategori: ${formatFieldValue('kategori', kategori, refs)}`);
  return parts.join(' • ');
}

function buildCreateSummary(
  log: AuditLogInput,
  after: Record<string, unknown> | null,
  afterItems: AuditFormattedItem[],
  entityLabel: string,
  refs: { products: Record<string, string>; materials: Record<string, string> }
): string {
  if (log.action === 'dashboard.import') {
    const inserted = toFiniteNumber(after?.inserted_rows) ?? 0;
    const skipped = toFiniteNumber(after?.skipped_rows) ?? 0;
    const origin = typeof after?.data_origin === 'string' ? after.data_origin : 'ASLI';
    const parts = [`Mengimpor ${inserted} baris transaksi (${origin})`];
    if (skipped > 0) parts.push(`${skipped} baris dilewati`);
    return parts.join(' • ');
  }

  if (log.action === 'user.reset_password') {
    return 'Kata sandi akun direset (wajib diganti saat login berikutnya)';
  }

  if (log.action === 'auth.password_change') {
    const forced = Boolean(after?.forced_first_change);
    return forced
      ? 'Penggantian kata sandi wajib pertama kali berhasil disimpan'
      : 'Kata sandi akun diperbarui secara mandiri';
  }

  if (log.entity_type === 'users' || log.entity_type === 'user') {
    const nama = typeof after?.nama === 'string' ? after.nama : '';
    const email = typeof after?.email === 'string' ? after.email : '';
    const roleText =
      typeof after?.role === 'string' ? ROLE_LABELS[after.role.toLowerCase()] || after.role : '';
    const parts = [
      nama ? `Menambahkan akun ${nama}${email ? ` (${email})` : ''}` : 'Menambahkan akun pengguna',
      roleText ? `Peran: ${roleText}` : '',
    ].filter(Boolean);
    return parts.join(' • ');
  }

  const totalNum = toFiniteNumber(after?.total);
  const statusBayar =
    typeof after?.status_bayar === 'string'
      ? formatFieldValue('status_bayar', after.status_bayar, refs)
      : '';

  if (afterItems.length > 0) {
    const parts = [`Menambahkan ${afterItems.length} item`];
    if (totalNum !== null) parts.push(`Total ${formatRupiah(totalNum)}`);
    if (statusBayar && statusBayar !== '-') parts.push(`Status: ${statusBayar}`);
    return parts.join(' • ');
  }

  const parts: string[] = [];
  const toko = typeof after?.toko === 'string' && after.toko.trim() ? after.toko.trim() : '';
  parts.push(toko ? `Menambahkan ${entityLabel.toLowerCase()} di ${toko}` : `Menambahkan data ${entityLabel.toLowerCase()}`);
  if (totalNum !== null) parts.push(`Total ${formatRupiah(totalNum)}`);
  if (statusBayar && statusBayar !== '-') parts.push(`Status: ${statusBayar}`);
  return parts.join(' • ');
}

function buildUpdateSummary(
  log: AuditLogInput,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fieldDiffs: AuditFieldDiff[],
  itemDiffs: AuditItemDiff[],
  afterItems: AuditFormattedItem[],
  refs: { products: Record<string, string>; materials: Record<string, string> }
): string {
  if (log.action === 'transaction.return') {
    const kodeRetur = typeof after.kode_retur === 'string' ? after.kode_retur : '';
    const totalRetur = toFiniteNumber(after.total_retur);
    const parts = [kodeRetur ? `Retur ${kodeRetur}` : 'Retur penjualan'];
    if (afterItems.length > 0) {
      parts.push(afterItems.slice(0, 2).map(formatSingleItemSnippet).join(', '));
    }
    if (totalRetur !== null) parts.push(`Nilai retur ${formatRupiah(totalRetur)}`);
    return parts.join(' • ');
  }

  if (log.action === 'transaction.payment_add') {
    const nominal = toFiniteNumber(after.nominal);
    const metode =
      typeof after.metode_bayar === 'string'
        ? formatFieldValue('metode_bayar', after.metode_bayar, refs)
        : '';
    const sisa = toFiniteNumber(after.sisa_tagihan);
    const prevStatus = formatFieldValue('status_bayar', before.status_bayar, refs);
    const nextStatus = formatFieldValue('status_bayar', after.status_bayar, refs);
    const parts: string[] = [];
    if (nominal !== null) {
      parts.push(`Cicilan ${formatRupiah(nominal)}${metode && metode !== '-' ? ` (${metode})` : ''}`);
    }
    if (prevStatus !== nextStatus && nextStatus !== '-') {
      parts.push(`Status Bayar: ${prevStatus} → ${nextStatus}`);
    }
    if (sisa !== null) {
      parts.push(sisa === 0 ? 'Sisa Tagihan: Rp 0 (Lunas)' : `Sisa Tagihan: ${formatRupiah(sisa)}`);
    }
    if (parts.length > 0) return parts.join(' • ');
  }

  const parts: string[] = [];
  for (const diff of fieldDiffs.slice(0, 3)) {
    parts.push(`${diff.label}: ${diff.before} → ${diff.after}`);
  }

  const changedItems = itemDiffs.filter((item) => item.status !== 'unchanged');
  if (changedItems.length > 0) {
    const itemTexts = changedItems.slice(0, 2).map((item) => {
      if (item.status === 'added') {
        return `Tambah ${item.name} (${formatQtyNumber(item.afterQty)} ${item.unit})`;
      }
      if (item.status === 'removed') {
        return `Hapus ${item.name} (${formatQtyNumber(item.beforeQty)} ${item.unit})`;
      }
      if (item.beforeQty !== item.afterQty) {
        return `${item.name} (qty ${formatQtyNumber(item.beforeQty)} → ${formatQtyNumber(item.afterQty)})`;
      }
      if (
        item.beforeUnitPrice !== null &&
        item.afterUnitPrice !== null &&
        item.beforeUnitPrice !== item.afterUnitPrice
      ) {
        return `${item.name} (harga ${formatRupiah(item.beforeUnitPrice)} → ${formatRupiah(item.afterUnitPrice)})`;
      }
      return `${item.name} diperbarui`;
    });
    const extra = changedItems.length > 2 ? ` +${changedItems.length - 2} lainnya` : '';
    parts.push(`Item: ${itemTexts.join(', ')}${extra}`);
  }

  if (fieldDiffs.length > 3) {
    parts.push(`+${fieldDiffs.length - 3} perubahan lain`);
  }

  if (parts.length === 0) {
    return 'Data diperbarui tanpa perubahan nilai utama';
  }
  return parts.join(' • ');
}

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
