import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAuditEntry,
  formatAuditWibDateTime,
  formatRelativeTimeId,
  type AuditLogInput,
} from '../src/lib/auditFormatter.ts';

const PRODUCT_UUID = '22222222-2222-4222-8222-222222222201';
const PRODUCT_UUID_2 = '22222222-2222-4222-8222-222222222202';
const TRX_UUID = '45a4b81a-2724-42ce-adf8-590de909a852';

test('transaction.delete produces readable Indonesian summary without raw JSON, UUID, or -> null', () => {
  const log: AuditLogInput = {
    id: 'audit-del-1',
    actor_id: '11111111-1111-4111-8111-111111111101',
    actor_name: 'Ibu Sari Pemilik',
    actor_email: 'owner@azryabatik.id',
    actor_role: 'owner',
    action: 'transaction.delete',
    entity_type: 'transaction',
    entity_id: TRX_UUID,
    entity_code: 'TRX-2026-000142',
    resolved_refs: {
      products: {
        [PRODUCT_UUID]: 'Batik Tulis Mega Mendung',
      },
      materials: {},
    },
    before_json: {
      kode_transaksi: 'TRX-2026-000142',
      tanggal: '2026-12-14T14:27:49.000Z',
      pelanggan_tipe: 'B2C',
      total: 5550000,
      status_bayar: 'lunas',
      items: [
        {
          qty: 3,
          subtotal: 5550000,
          product_id: PRODUCT_UUID,
          harga_satuan: 1850000,
          hpp_snapshot: 1036000,
        },
      ],
    },
    after_json: null,
    ip: '127.0.0.1',
    created_at: '2026-12-14T14:27:49.000Z',
  };

  const formatted = formatAuditEntry(log, null, new Date('2026-12-14T14:32:49.000Z').getTime());

  assert.equal(formatted.kind, 'delete');
  assert.equal(formatted.actionLabel, 'Hapus Transaksi');
  assert.equal(formatted.actionBadgeVariant, 'danger');
  assert.equal(formatted.entityLabel, 'Transaksi POS');
  assert.equal(formatted.entitySubtext, 'TRX-2026-000142');
  assert.equal(formatted.actorName, 'Ibu Sari Pemilik');
  assert.equal(formatted.actorRoleLabel, 'Pemilik');
  assert.equal(formatted.isSystemActor, false);
  assert.equal(formatted.timestampWib, '14 Des 2026, 21.27');
  assert.equal(formatted.relativeTime, '5 menit lalu');

  assert.ok(!formatted.summary.includes('{'), `Summary must not contain '{': ${formatted.summary}`);
  assert.ok(!formatted.summary.includes('→ null'), `Summary must not contain '→ null': ${formatted.summary}`);
  assert.ok(!formatted.summary.includes(PRODUCT_UUID), `Summary must not leak UUID: ${formatted.summary}`);
  assert.ok(!formatted.summary.includes('22222222'), `Summary must not leak partial UUID: ${formatted.summary}`);
  assert.ok(formatted.summary.includes('Batik Tulis Mega Mendung'), formatted.summary);
  assert.ok(formatted.summary.includes('3 pcs'), formatted.summary);
  assert.ok(formatted.summary.includes('Rp 5.550.000'), formatted.summary);
  assert.equal(formatted.beforeItems.length, 1);
  assert.equal(formatted.beforeItems[0].name, 'Batik Tulis Mega Mendung');
  assert.equal(formatted.beforeItems[0].subtotal, 5550000);
});

test('transaction.update with subtotal: null computes subtotal cleanly and never renders null or NaN', () => {
  const log: AuditLogInput = {
    id: 'audit-upd-1',
    actor_id: '11111111-1111-4111-8111-111111111101',
    actor_name: 'Rina Kasir',
    actor_email: 'kasir@azryabatik.id',
    actor_role: 'cashier',
    action: 'transaction.update',
    entity_type: 'transaction',
    entity_id: TRX_UUID,
    resolved_refs: {
      products: {
        [PRODUCT_UUID]: 'Batik Tulis Sekar Jagad',
      },
      materials: {},
    },
    before_json: {
      kode_transaksi: 'TRX-2026-000143',
      status_bayar: 'dp',
      nominal_dibayar: 500000,
      sisa_tagihan: 3200000,
      total: 3700000,
      items: [
        {
          product_id: PRODUCT_UUID,
          qty: 2,
          harga_satuan: 1850000,
          hpp_snapshot: null,
          subtotal: null,
        },
      ],
    },
    after_json: {
      kode_transaksi: 'TRX-2026-000143',
      status_bayar: 'lunas',
      nominal_dibayar: 5550000,
      sisa_tagihan: 0,
      total: 5550000,
      items: [
        {
          product_id: PRODUCT_UUID,
          qty: 3,
          harga_satuan: 1850000,
          hpp_snapshot: 1036000,
          subtotal: null,
        },
      ],
    },
    ip: '127.0.0.1',
    created_at: '2026-12-14T14:27:49.000Z',
  };

  const formatted = formatAuditEntry(log);

  assert.equal(formatted.kind, 'update');
  assert.equal(formatted.actionLabel, 'Ubah Transaksi');
  assert.equal(formatted.actionBadgeVariant, 'info');
  assert.equal(formatted.actorRoleLabel, 'Kasir');

  assert.equal(formatted.beforeItems[0].subtotal, 3700000);
  assert.equal(formatted.afterItems[0].subtotal, 5550000);

  assert.ok(!formatted.summary.includes('null'), `Summary must not contain 'null': ${formatted.summary}`);
  assert.ok(!formatted.summary.includes('NaN'), `Summary must not contain 'NaN': ${formatted.summary}`);
  assert.ok(!formatted.summary.includes('{'), formatted.summary);
  assert.ok(!formatted.summary.includes(PRODUCT_UUID), formatted.summary);
  assert.ok(formatted.summary.includes('Status Bayar: DP → Lunas'), formatted.summary);
  assert.ok(formatted.summary.includes('Batik Tulis Sekar Jagad (qty 2 → 3)'), formatted.summary);
  assert.ok(formatted.fieldDiffs.some((d) => d.key === 'status_bayar' && d.before === 'DP' && d.after === 'Lunas'));
  assert.ok(!formatted.fieldDiffs.some((d) => d.key === 'kode_transaksi'), 'Unchanged fields must not appear in diffs');
});

test('transaction.update with legacy null harga_satuan and null subtotal still avoids null and NaN', () => {
  const log: AuditLogInput = {
    id: 'audit-upd-legacy',
    actor_id: null,
    action: 'transaction.update',
    entity_type: 'transaction',
    entity_id: TRX_UUID,
    resolved_refs: {
      products: { [PRODUCT_UUID]: 'Batik Tulis Parang' },
      materials: {},
    },
    before_json: {
      kode_transaksi: 'TRX-2026-000144',
      total: 3700000,
      items: [{ product_id: PRODUCT_UUID, qty: 2, harga_satuan: null, hpp_snapshot: null, subtotal: null }],
    },
    after_json: {
      kode_transaksi: 'TRX-2026-000144',
      total: 3700000,
      items: [{ product_id: PRODUCT_UUID, qty: 2, harga_satuan: 1850000, hpp_snapshot: 1036000, subtotal: 3700000 }],
    },
    ip: null,
    created_at: '2026-12-14T14:27:49.000Z',
  };

  const formatted = formatAuditEntry(log);

  assert.equal(formatted.actorName, 'Sistem (Otomatis)');
  assert.equal(formatted.isSystemActor, true);
  assert.equal(formatted.beforeItems[0].subtotal, null);
  assert.ok(!formatted.summary.includes('null'), formatted.summary);
  assert.ok(!formatted.summary.includes('NaN'), formatted.summary);
});

test('transaction.create formats count, total, and status cleanly', () => {
  const log: AuditLogInput = {
    id: 'audit-create-1',
    actor_id: '11111111-1111-4111-8111-111111111101',
    actor_name: 'Pemilik Utama',
    actor_role: 'owner',
    action: 'transaction.create',
    entity_type: 'transaction',
    entity_id: TRX_UUID,
    resolved_refs: {
      products: {
        [PRODUCT_UUID]: 'Batik Tulis Mega Mendung',
        [PRODUCT_UUID_2]: 'Selendang Sutra',
      },
    },
    before_json: null,
    after_json: {
      kode_transaksi: 'TRX-2026-000150',
      total: 1850000,
      status_bayar: 'lunas',
      items: [
        { product_id: PRODUCT_UUID, qty: 1, harga_satuan: 1200000, subtotal: 1200000 },
        { product_id: PRODUCT_UUID_2, qty: 1, harga_satuan: 650000, subtotal: 650000 },
      ],
    },
    ip: '127.0.0.1',
    created_at: '2026-12-14T14:27:49.000Z',
  };

  const formatted = formatAuditEntry(log);
  assert.equal(formatted.kind, 'create');
  assert.equal(formatted.actionLabel, 'Tambah Transaksi');
  assert.equal(formatted.actionBadgeVariant, 'sage');
  assert.equal(formatted.summary, 'Menambahkan 2 item • Total Rp 1.850.000 • Status: Lunas');
});

test('sensitive keys such as password, password_hash, and token never appear in summary, details, or sanitized JSON', () => {
  const log: AuditLogInput = {
    id: 'audit-sec-1',
    actor_id: '11111111-1111-4111-8111-111111111101',
    actor_name: 'Pemilik',
    actor_role: 'owner',
    action: 'user.reset_password',
    entity_type: 'users',
    entity_id: '33333333-3333-4333-8333-333333333301',
    entity_code: 'Kasir Baru',
    before_json: null,
    after_json: {
      password_changed: true,
      password_hash: '$2a$12$secret',
      token: 'jwt-secret-value',
    },
    ip: '127.0.0.1',
    created_at: '2026-12-14T14:27:49.000Z',
  };

  const formatted = formatAuditEntry(log);
  const serialized = JSON.stringify({
    summary: formatted.summary,
    details: formatted.details,
    sanitizedBefore: formatted.sanitizedBefore,
    sanitizedAfter: formatted.sanitizedAfter,
  });

  assert.equal(formatted.actionLabel, 'Reset Kata Sandi');
  assert.equal(formatted.entityLabel, 'Pengguna');
  assert.equal(formatted.entitySubtext, 'Kasir Baru');
  assert.ok(!serialized.includes('password_hash'), serialized);
  assert.ok(!serialized.includes('$2a$12$secret'), serialized);
  assert.ok(!serialized.includes('jwt-secret-value'), serialized);
});

test('WIB timestamp and relative time formatters work deterministically', () => {
  assert.equal(formatAuditWibDateTime('2026-12-14T14:27:49.000Z'), '14 Des 2026, 21.27');
  assert.equal(
    formatRelativeTimeId('2026-12-14T14:27:49.000Z', new Date('2026-12-14T16:27:49.000Z').getTime()),
    '2 jam lalu'
  );
});

test('product.create formats owner actor, badge, entity code, and Rupiah summary without raw JSON', () => {
  const log: AuditLogInput = {
    id: 'audit-prod-create-1',
    actor_id: '11111111-1111-4111-8111-111111111101',
    actor_name: 'Ibu Anik Pemilik',
    actor_email: 'owner@azryabatik.id',
    actor_role: 'owner',
    action: 'product.create',
    entity_type: 'product',
    entity_id: PRODUCT_UUID,
    entity_code: 'PRD-BTK-215',
    before_json: null,
    after_json: {
      kode_produk: 'PRD-BTK-215',
      nama: 'Batik Tulis Sido Mukti',
      kategori: 'Kain Batik Tulis',
      satuan: 'lembar',
      harga_katalog: 1850000,
      stok_tersedia: 10,
      image_key: null,
    },
    ip: '127.0.0.1',
    created_at: '2026-12-16T04:30:00.000Z',
  };

  const formatted = formatAuditEntry(log);

  assert.equal(formatted.kind, 'create');
  assert.equal(formatted.actionLabel, 'Tambah Produk');
  assert.equal(formatted.actionBadgeVariant, 'sage');
  assert.equal(formatted.entityLabel, 'Produk');
  assert.equal(formatted.entitySubtext, 'PRD-BTK-215');
  assert.equal(formatted.actorName, 'Ibu Anik Pemilik');
  assert.equal(formatted.actorRoleLabel, 'Pemilik');
  assert.equal(formatted.isSystemActor, false);
  assert.ok(!formatted.summary.includes('{'), formatted.summary);
  assert.ok(!formatted.summary.includes('null'), formatted.summary);
  assert.ok(formatted.summary.includes('Batik Tulis Sido Mukti'), formatted.summary);
  assert.ok(formatted.summary.includes('Rp 1.850.000'), formatted.summary);
  assert.ok(formatted.summary.includes('10 lembar'), formatted.summary);
});
