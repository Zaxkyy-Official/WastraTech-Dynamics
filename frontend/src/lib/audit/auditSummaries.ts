import type {
  AuditFieldDiff,
  AuditFormattedItem,
  AuditItemDiff,
  AuditLogInput,
} from './auditTypes.ts';
import { ROLE_LABELS } from './auditLabels.ts';
import { formatQtyNumber, formatRupiah, toFiniteNumber } from './auditValues.ts';
import { formatFieldValue } from './auditFieldFormat.ts';
import { formatSingleItemSnippet } from './auditItems.ts';


export function buildDeleteSummary(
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

export function buildCreateSummary(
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

  if (log.entity_type === 'product') {
    const nama = typeof after?.nama === 'string' && after.nama.trim() ? after.nama.trim() : '';
    const kategori = typeof after?.kategori === 'string' && after.kategori.trim() ? after.kategori.trim() : '';
    const harga = toFiniteNumber(after?.harga_katalog);
    const stok = toFiniteNumber(after?.stok_tersedia);
    const satuan = typeof after?.satuan === 'string' && after.satuan.trim() ? after.satuan.trim() : 'pcs';
    const parts = [nama ? `Menambahkan produk ${nama}` : 'Menambahkan produk katalog'];
    if (kategori) parts.push(`Kategori: ${kategori}`);
    if (harga !== null) parts.push(`Harga ${formatRupiah(harga)}`);
    if (stok !== null) parts.push(`Stok ${formatQtyNumber(stok)} ${satuan}`);
    return parts.join(' • ');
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

export function buildUpdateSummary(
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
