import { useEffect, useState } from 'react';
import { ErrorState } from './StatePanel';
import { OriginBadge } from './StatusBadge';
import api, { extractErrorInfo } from '../lib/api';
import { formatDateId, formatDateTimeId, formatNumber, formatRupiah, toLocalDateInputValue } from '../lib/format';

function normalizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function ExpenseDetailModal({
  open,
  onClose,
  expense,
  formatCategoryLabel,
  isOwner = false,
  onRequestEdit,
  onRequestDelete,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !expense) return null;

  const itemList = Array.isArray(expense.items) ? expense.items : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="expense-detail-title" className="font-headline text-[20px] font-bold">
                Detail Nota Pengeluaran
              </h2>
              <OriginBadge origin={expense.data_origin || 'ASLI'} />
              <span
                className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold ${
                  expense.status_verifikasi === 'terverifikasi'
                    ? 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
                    : 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
                }`}
              >
                {expense.status_verifikasi === 'terverifikasi' ? 'Terverifikasi' : 'Perlu Verifikasi'}
              </span>
            </div>
            <p className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {expense.kode_pengeluaran} | Sumber: {String(expense.sumber || 'manual').toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail pengeluaran"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] tabular-nums">
          <div>
            <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Nama Toko / Pemasok
            </span>
            <span className="font-title text-[15px] font-semibold">{expense.toko}</span>
          </div>
          <div>
            <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Tanggal Nota
            </span>
            <span className="font-semibold">{formatDateId(expense.tanggal)}</span>
          </div>
          <div>
            <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Kategori Pengeluaran
            </span>
            <span className="font-semibold">
              {formatCategoryLabel ? formatCategoryLabel(expense.kategori) : expense.kategori}{' '}
              <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ({expense.kategori})
              </span>
            </span>
          </div>
          <div>
            <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
              Total Nota
            </span>
            <span className="font-headline text-[16px] font-bold text-light-primary dark:text-dark-primary">
              {formatRupiah(expense.total)}
            </span>
          </div>
          {expense.ocr_summary && (
            <div className="sm:col-span-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mesin: {expense.ocr_summary.model_engine} | Keyakinan OCR: {formatNumber(expense.ocr_summary.confidence, 1)}%
            </div>
          )}
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2">
          <h3 className="font-title text-[14px] font-semibold">
            Rincian Item Nota ({itemList.length} item)
          </h3>
          {itemList.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12.5px] tabular-nums">
                <thead className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <tr>
                    <th className="py-2 pr-3 font-label font-semibold">Nama Item / Bahan</th>
                    <th className="py-2 px-3 font-label font-semibold text-right">Qty</th>
                    <th className="py-2 px-3 font-label font-semibold text-right">Harga Satuan</th>
                    <th className="py-2 pl-3 font-label font-semibold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                  {itemList.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-semibold">{it.nama_bahan}</td>
                      <td className="py-2 px-3 text-right">
                        {formatNumber(it.qty, 1)} {it.satuan}
                      </td>
                      <td className="py-2 px-3 text-right">{formatRupiah(it.harga_satuan)}</td>
                      <td className="py-2 pl-3 text-right font-semibold">{formatRupiah(it.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="font-body text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tidak ada rincian baris item tersimpan untuk nota ini.
            </p>
          )}
        </div>

        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low px-3.5 py-2 flex flex-wrap justify-between gap-2 font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
          <span>Dicatat: {formatDateTimeId(expense.created_at)}</span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {onRequestEdit && (
            <button
              type="button"
              onClick={() => onRequestEdit(expense)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
              <span>Edit Nota</span>
            </button>
          )}
          {isOwner && onRequestDelete && (
            <button
              type="button"
              onClick={() => onRequestDelete(expense)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-error/40 dark:border-dark-error/40 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container px-4 py-2 font-label text-[13px] font-semibold hover:opacity-90"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
              <span>Hapus</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

export function EditExpenseModal({
  open,
  onClose,
  expense,
  materials = [],
  expenseCategories = [],
  materialCategories = [],
  onSaved,
}) {
  const [form, setForm] = useState({
    toko: '',
    tanggal: '',
    kategori: 'bahan_baku',
    status_verifikasi: 'terverifikasi',
  });
  const [customKatDraft, setCustomKatDraft] = useState('');
  const [showCustomKat, setShowCustomKat] = useState(false);
  const [items, setItems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open || !expense) return;
    setForm({
      toko: expense.toko || '',
      tanggal: toLocalDateInputValue(expense.tanggal || new Date()),
      kategori: expense.kategori || 'operasional',
      status_verifikasi: expense.status_verifikasi || 'terverifikasi',
    });
    setShowCustomKat(false);
    setCustomKatDraft('');
    const seededItems =
      Array.isArray(expense.items) && expense.items.length > 0
        ? expense.items.map((it) => {
            const matched =
              materials.find((m) => m.id === it.material_id) ||
              materials.find(
                (m) => m.nama.toLowerCase().trim() === String(it.nama_bahan || '').toLowerCase().trim(),
              );
            return {
              material_id: matched ? matched.id : it.material_id || '',
              nama_bahan: it.nama_bahan || '',
              kategori_bahan:
                it.kategori_bahan ||
                matched?.kategori_bahan ||
                (expense.kategori === 'bahan_baku' ? 'operasional' : expense.kategori || 'operasional'),
              qty: Number(it.qty || 1),
              satuan: it.satuan || matched?.satuan || 'pcs',
              harga_satuan: Number(it.harga_satuan || 0),
            };
          })
        : [];
    setItems(seededItems);
    setErrorInfo(null);
  }, [open, expense, materials]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open || !expense) return null;

  const computedTotal =
    items.length > 0
      ? items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.harga_satuan || 0), 0)
      : Number(expense.total || 0);

  const updateRow = (idx, patch) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const resolvedKat =
      showCustomKat && customKatDraft.trim()
        ? normalizeSlug(customKatDraft)
        : normalizeSlug(form.kategori) || 'operasional';

    if (!form.toko.trim()) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Nama Toko / Pemasok wajib diisi.',
        step: 'Isi kolom Nama Toko / Pemasok lalu klik Simpan Perubahan.',
      });
      return;
    }
    if (items.some((it) => !String(it.nama_bahan || '').trim() || Number(it.qty || 0) <= 0)) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Setiap baris item harus memiliki nama bahan/item dan qty lebih dari 0.',
        step: 'Lengkapi atau hapus baris item yang kosong.',
      });
      return;
    }

    setSaving(true);
    setErrorInfo(null);
    try {
      const res = await api.put(`/expenses/${expense.id}`, {
        toko: form.toko.trim(),
        tanggal: form.tanggal,
        kategori: resolvedKat,
        status_verifikasi: form.status_verifikasi,
        total: computedTotal,
        items: items.map((it) => ({
          material_id: it.material_id || null,
          nama_bahan: String(it.nama_bahan || '').trim(),
          nama_item: String(it.nama_bahan || '').trim(),
          kategori_bahan:
            normalizeSlug(it.kategori_bahan) ||
            (resolvedKat === 'bahan_baku' ? 'operasional' : resolvedKat),
          auto_register_material: true,
          qty: Number(it.qty || 1),
          satuan: String(it.satuan || 'pcs').trim(),
          harga_satuan: Number(it.harga_satuan || 0),
        })),
      });
      onSaved(res.data.data);
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal menyimpan perubahan nota pengeluaran.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-expense-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="modal-panel w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-expense-title" className="font-headline text-[20px] font-bold">
              Edit Nota Pengeluaran ({expense.kode_pengeluaran})
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mengubah item atau qty otomatis menyesuaikan stok bahan baku dan menghitung ulang harga WMA.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup form edit pengeluaran"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1 lg:col-span-2">
            <span className="font-label text-[12px] font-semibold">Nama Toko / Pemasok</span>
            <input
              type="text"
              required
              value={form.toko}
              onChange={(e) => setForm((p) => ({ ...p, toko: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Tanggal Nota</span>
            <input
              type="date"
              required
              value={form.tanggal}
              onChange={(e) => setForm((p) => ({ ...p, tanggal: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Status Verifikasi</span>
            <select
              value={form.status_verifikasi}
              onChange={(e) => setForm((p) => ({ ...p, status_verifikasi: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              <option value="terverifikasi">Terverifikasi</option>
              <option value="perlu_verifikasi">Perlu Verifikasi</option>
            </select>
          </label>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Kategori Pengeluaran</span>
              <select
                value={showCustomKat ? '__custom__' : form.kategori}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setShowCustomKat(true);
                  } else {
                    setShowCustomKat(false);
                    setForm((p) => ({ ...p, kategori: e.target.value }));
                  }
                }}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
              >
                {expenseCategories.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
                <option value="__custom__">+ Kategori Baru...</option>
              </select>
            </label>
            {showCustomKat && (
              <input
                type="text"
                required
                placeholder="Nama kategori baru (mis. kemasan_eksklusif)"
                value={customKatDraft}
                onChange={(e) => setCustomKatDraft(e.target.value)}
                className="min-h-[40px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-1.5 text-[13px]"
              />
            )}
          </div>
        </div>

        <datalist id="edit-expense-mat-categories">
          {materialCategories.map((cat) => (
            <option key={cat} value={cat} />
          ))}
        </datalist>

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-[13px] font-semibold">Daftar Item Pengeluaran</span>
            <button
              type="button"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  {
                    material_id: '',
                    nama_bahan: '',
                    kategori_bahan: form.kategori === 'bahan_baku' ? 'operasional' : form.kategori,
                    qty: 1,
                    satuan: 'pcs',
                    harga_satuan: 0,
                  },
                ])
              }
              className="min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1 font-label text-[12px] font-semibold"
            >
              + Tambah Baris Item
            </button>
          </div>

          {items.map((it, idx) => (
            <div
              key={idx}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                  <select
                    aria-label={`Pilih master bahan baris ${idx + 1}`}
                    value={it.material_id}
                    onChange={(e) => {
                      const m = materials.find((x) => x.id === e.target.value);
                      updateRow(idx, {
                        material_id: e.target.value,
                        nama_bahan: m ? m.nama : it.nama_bahan,
                        kategori_bahan: m ? m.kategori_bahan : it.kategori_bahan,
                        satuan: m ? m.satuan : it.satuan,
                      });
                    }}
                    className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1 text-[13px] font-semibold"
                  >
                    <option value="">+ Bahan / Item Baru</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nama} ({m.satuan})
                      </option>
                    ))}
                  </select>
                  {!it.material_id && (
                    <>
                      <input
                        type="text"
                        required
                        placeholder="Nama bahan / item"
                        value={it.nama_bahan}
                        onChange={(e) => updateRow(idx, { nama_bahan: e.target.value })}
                        className="min-h-[38px] flex-1 min-w-[150px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1 text-[13px]"
                      />
                      <input
                        type="text"
                        list="edit-expense-mat-categories"
                        placeholder="Kategori bahan"
                        value={it.kategori_bahan || ''}
                        onChange={(e) => updateRow(idx, { kategori_bahan: e.target.value })}
                        className="min-h-[38px] w-36 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1 text-[12px]"
                      />
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Hapus baris ${idx + 1}`}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded text-light-error dark:text-dark-error hover:bg-light-error-container dark:hover:bg-dark-error-container"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12.5px] tabular-nums">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.1"
                    value={it.qty}
                    onChange={(e) => updateRow(idx, { qty: Number(e.target.value) || 0 })}
                    className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Satuan</span>
                  <input
                    type="text"
                    value={it.satuan}
                    onChange={(e) => updateRow(idx, { satuan: e.target.value })}
                    className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Harga Satuan (Rp)</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={it.harga_satuan}
                    onChange={(e) => updateRow(idx, { harga_satuan: Number(e.target.value) || 0 })}
                    className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1"
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Subtotal</span>
                  <div className="min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-2.5 py-2 font-semibold">
                    {formatRupiah(Number(it.qty || 0) * Number(it.harga_satuan || 0))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="font-headline text-[17px] font-bold tabular-nums">
            Total Nota Baru: {formatRupiah(computedTotal)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
              <span>{saving ? 'Menyimpan & Hitung WMA...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function ConfirmDeleteExpenseModal({
  open,
  onClose,
  expense,
  deleting = false,
  errorInfo = null,
  onConfirm,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, deleting, onClose]);

  if (!open || !expense) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-expense-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[20px]">warning</span>
            </span>
            <h2 id="confirm-delete-expense-title" className="font-headline text-[19px] font-bold">
              Hapus Nota Pengeluaran?
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Tutup konfirmasi hapus pengeluaran"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-1.5 text-[13px] tabular-nums">
          <span className="font-title text-[14px] font-semibold">
            {expense.kode_pengeluaran} | {expense.toko}
          </span>
          <span>
            Tanggal {formatDateId(expense.tanggal)} | Total <strong>{formatRupiah(expense.total)}</strong>
          </span>
          <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Menghapus nota ini juga menghapus log OCR terkait, membatalkan penambahan stok &amp; riwayat harga dari nota ini, dan menghitung ulang WMA bahan baku terkait.
          </p>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-error text-light-on-error dark:bg-dark-error dark:text-dark-on-error px-4 py-2 font-label text-[13px] font-semibold hover:opacity-90 disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
            <span>{deleting ? 'Menghapus dari DB...' : 'Ya, Hapus Permanen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
