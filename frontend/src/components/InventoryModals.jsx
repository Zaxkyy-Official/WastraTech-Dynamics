import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingState } from './StatePanel';
import { OriginBadge, StockStatusBadge } from './StatusBadge';
import api, { extractErrorInfo, resolveImageUrl } from '../lib/api';
import {
  formatDateId,
  formatDateTimeId,
  formatNumber,
  formatPercent,
  formatRupiah,
  toLocalDateInputValue,
} from '../lib/format';

export const PRODUCT_CATEGORIES = [
  'Kain Batik Tulis',
  'Seragam Instansi / ASN',
  'Selendang',
  'Tas Etnik',
];

export const PRODUCT_IMAGE_PRESETS = [
  { url: '/products/sekar-jagad.svg', label: 'Sekar Jagad' },
  { url: '/products/parang-rusak.svg', label: 'Parang Rusak' },
  { url: '/products/seragam-asn.svg', label: 'Seragam ASN' },
  { url: '/products/selendang-sutra.svg', label: 'Selendang' },
  { url: '/products/tas-etnik.svg', label: 'Tas Etnik' },
  { url: '/products/kawung-klasik.svg', label: 'Kawung' },
];

export function ItemDetailModal({
  open,
  onClose,
  itemType,
  item,
  loading = false,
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

  if (!open || !item) return null;

  const titleByType = {
    product: 'Detail Produk Katalog',
    material: 'Detail Bahan Baku & Stok',
    price: 'Detail Riwayat Harga Bahan',
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="inventory-detail-title" className="font-headline text-[20px] font-bold">
                {titleByType[itemType] || 'Detail Data Master'}
              </h2>
              <OriginBadge origin={item.data_origin || 'ASLI'} />
            </div>
            <p className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {itemType === 'product' && `${item.kode_produk || '-'} | ${item.kategori || '-'}`}
              {itemType === 'material' && `${item.kode_bahan || '-'} | ${item.kategori_bahan || '-'}`}
              {itemType === 'price' && `${item.kode_bahan || item.material_id || '-'} | Sumber: ${String(item.sumber || '-').toUpperCase()}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela detail"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        {loading && (
          <LoadingState label="Memuat detail keterkaitan resep HPP dan transaksi dari database..." />
        )}

        {itemType === 'product' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row gap-4 items-start rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4">
              <img
                src={resolveImageUrl(item.image_url)}
                alt={item.nama}
                onError={(e) => {
                  e.currentTarget.src = '/products/sekar-jagad.svg';
                }}
                className="w-28 h-28 rounded object-cover shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-low"
              />
              <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] tabular-nums">
                <div className="sm:col-span-2">
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                    Nama Produk
                  </span>
                  <span className="font-headline text-[16px] font-bold">{item.nama}</span>
                </div>
                <div>
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                    Harga Jual Katalog
                  </span>
                  <span className="font-semibold text-light-primary dark:text-dark-primary">
                    {formatRupiah(item.harga_katalog)} / {item.satuan || 'pcs'}
                  </span>
                </div>
                <div>
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                    Stok Katalog Tersedia
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {formatNumber(item.stok_tersedia, 0)} {item.satuan || 'pcs'}
                    </span>
                    <StockStatusBadge
                      status={item.stok_tersedia <= 0 ? 'Habis' : item.stok_tersedia <= 3 ? 'Stok Menipis' : 'Aman'}
                    />
                  </div>
                </div>
                <div>
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                    Snapshot HPP per Unit
                  </span>
                  <span className="font-semibold">
                    {item.hpp_unit_snapshot !== null && item.hpp_unit_snapshot !== undefined
                      ? formatRupiah(item.hpp_unit_snapshot)
                      : 'Belum ada resep HPP'}
                  </span>
                </div>
                <div>
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                    Harga Saran (Resep Terbaru)
                  </span>
                  <span className="font-semibold">
                    {item.harga_saran_snapshot !== null && item.harga_saran_snapshot !== undefined
                      ? formatRupiah(item.harga_saran_snapshot)
                      : '-'}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-title text-[14px] font-semibold">Resep HPP Terhubung</h3>
                <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  Riwayat transaksi POS: {item.transaction_count ?? '-'} item
                </span>
              </div>
              {Array.isArray(item.hpp_recipes) && item.hpp_recipes.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {item.hpp_recipes.map((rec) => {
                    const marginPct =
                      rec.harga_saran_snapshot > 0
                        ? ((rec.harga_saran_snapshot - rec.hpp_unit_snapshot) / rec.harga_saran_snapshot) * 100
                        : 0;
                    return (
                      <div
                        key={rec.id}
                        className="rounded border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] tabular-nums"
                      >
                        <div>
                          <span className="font-semibold block">{rec.nama_resep}</span>
                          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Yield: {formatNumber(rec.yield_qty, 0)} unit | Target margin: {formatPercent(Number(rec.m_target || 0) * 100)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-semibold block">HPP {formatRupiah(rec.hpp_unit_snapshot)}</span>
                          <span className="text-[11px] text-light-primary dark:text-dark-primary">
                            Saran {formatRupiah(rec.harga_saran_snapshot)} ({formatPercent(marginPct)})
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="font-body text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Belum ada resep HPP yang ditautkan ke produk ini.{' '}
                  <Link to="/hpp-calculator" className="text-light-primary dark:text-dark-primary font-semibold hover:underline">
                    Buka Kalkulator HPP
                  </Link>
                </p>
              )}
            </div>
          </div>
        )}

        {itemType === 'material' && (
          <div className="flex flex-col gap-4">
            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] tabular-nums">
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                    Nama Bahan Baku
                  </span>
                  <span className="font-headline text-[16px] font-bold">{item.nama}</span>
                </div>
                <StockStatusBadge status={item.status_stok} />
              </div>
              <div>
                <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                  Stok Saat Ini
                </span>
                <span className="font-semibold">
                  {formatNumber(item.stok_saat_ini, 1)} {item.satuan}
                </span>
              </div>
              <div>
                <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                  Stok Minimum (Batas Peringatan)
                </span>
                <span className="font-semibold">
                  {formatNumber(item.stok_minimum, 1)} {item.satuan}
                </span>
              </div>
              <div>
                <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                  Harga Rata-Rata Tertimbang (WMA)
                </span>
                <span className="font-semibold text-light-primary dark:text-dark-primary">
                  {formatRupiah(item.harga_rata_rata_tertimbang)} / {item.satuan}
                </span>
              </div>
              <div>
                <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                  Kategori &amp; Satuan
                </span>
                <span className="font-semibold">
                  {item.kategori_bahan} ({item.satuan})
                </span>
              </div>
            </div>

            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2">
              <h3 className="font-title text-[14px] font-semibold">Resep HPP yang Menggunakan Bahan Ini</h3>
              {Array.isArray(item.linked_recipes) && item.linked_recipes.length > 0 ? (
                <ul className="flex flex-col gap-1.5 text-[12.5px]">
                  {item.linked_recipes.map((rec) => (
                    <li
                      key={rec.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5"
                    >
                      <span className="font-semibold">{rec.nama_resep}</span>
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Produk: {rec.product_nama}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-body text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Bahan baku ini belum dipakai pada resep HPP aktif (aman dihapus bila sudah tidak diperlukan).
                </p>
              )}
            </div>

            {Array.isArray(item.recent_prices) && item.recent_prices.length > 0 && (
              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2">
                <h3 className="font-title text-[14px] font-semibold">Riwayat Harga Beli Terakhir</h3>
                <div className="flex flex-col gap-1.5 text-[12.5px] tabular-nums">
                  {item.recent_prices.slice(0, 5).map((pr) => (
                    <div
                      key={pr.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant pb-1.5 last:pb-0"
                    >
                      <span>
                        {formatDateId(pr.tanggal)} ({String(pr.sumber || '').toUpperCase()})
                      </span>
                      <span>
                        {formatNumber(pr.qty_beli, 1)} {item.satuan} x {formatRupiah(pr.harga_per_satuan)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {itemType === 'price' && (
          <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] tabular-nums">
            <div className="sm:col-span-2">
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Nama Bahan Baku
              </span>
              <span className="font-headline text-[16px] font-bold">{item.material_nama}</span>
            </div>
            <div>
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Tanggal Pembelian
              </span>
              <span className="font-semibold">{formatDateId(item.tanggal)}</span>
            </div>
            <div>
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Sumber Pencatatan
              </span>
              <span className="font-semibold uppercase">{item.sumber}</span>
            </div>
            <div>
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Harga Satuan Tercatat
              </span>
              <span className="font-semibold text-light-primary dark:text-dark-primary">
                {formatRupiah(item.harga_per_satuan)} / {item.satuan}
              </span>
            </div>
            <div>
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                Kuantitas &amp; Nilai Lot
              </span>
              <span className="font-semibold">
                {formatNumber(item.qty_beli, 1)} {item.satuan} ({formatRupiah(Number(item.qty_beli || 0) * Number(item.harga_per_satuan || 0))})
              </span>
            </div>
            {item.expense_kode && (
              <div className="sm:col-span-2">
                <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                  Nota Pengeluaran Terhubung
                </span>
                <span className="font-semibold">
                  {item.expense_kode} {item.expense_toko ? `(${item.expense_toko})` : ''}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low px-3.5 py-2.5 flex flex-wrap justify-between gap-2 font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
          <span>Dibuat: {formatDateTimeId(item.created_at)}</span>
          {item.updated_at && <span>Diperbarui: {formatDateTimeId(item.updated_at)}</span>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {isOwner && onRequestEdit && (
            <button
              type="button"
              onClick={() => onRequestEdit(itemType, item)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
              <span>Edit Data</span>
            </button>
          )}
          {isOwner && onRequestDelete && (
            <button
              type="button"
              onClick={() => onRequestDelete(itemType, item)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-error/40 dark:border-dark-error/40 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container px-4 py-2 font-label text-[13px] font-semibold hover:opacity-90"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
              <span>Hapus Data</span>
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

export function EditProductModal({ open, onClose, product, onSaved }) {
  const [form, setForm] = useState({
    kode_produk: '',
    nama: '',
    kategori: 'Kain Batik Tulis',
    harga_katalog: '',
    stok_tersedia: '',
    satuan: 'pcs',
    image_url: '/products/sekar-jagad.svg',
  });
  const [imageMode, setImageMode] = useState('upload');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open || !product) return;
    const currentUrl = product.image_url || '/products/sekar-jagad.svg';
    setForm({
      kode_produk: product.kode_produk || '',
      nama: product.nama || '',
      kategori: product.kategori || 'Kain Batik Tulis',
      harga_katalog: String(product.harga_katalog ?? 0),
      stok_tersedia: String(product.stok_tersedia ?? 0),
      satuan: product.satuan || 'pcs',
      image_url: currentUrl,
    });
    const isPreset = PRODUCT_IMAGE_PRESETS.some((p) => p.url === currentUrl);
    setImageMode(isPreset ? 'preset' : currentUrl.startsWith('http') ? 'url' : 'upload');
    setImageUploadError('');
    setErrorInfo(null);
  }, [open, product]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving && !uploadingImage) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, uploadingImage, onClose]);

  if (!open || !product) return null;

  const baseUnits = ['pcs', 'lembar', 'meter', 'set', 'potong'];
  const unitOptions = baseUnits.includes(form.satuan) ? baseUnits : [form.satuan, ...baseUnits];

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageUploadError('');
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      setImageUploadError('Format gambar harus JPG, PNG, atau WEBP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setImageUploadError('Ukuran gambar maksimal 3 MB.');
      return;
    }
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await api.post('/products/upload-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm((p) => ({ ...p, image_url: res.data.data.image_url }));
    } catch (err) {
      setImageUploadError(extractErrorInfo(err, 'Gagal mengunggah gambar produk baru.').message);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const harga = Number(form.harga_katalog);
    const stok = Number(form.stok_tersedia);
    if (Number.isNaN(harga) || harga < 0 || Number.isNaN(stok) || stok < 0) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Harga katalog dan stok tersedia harus berupa angka >= 0.',
        step: 'Perbaiki nilai harga atau stok lalu klik Simpan Perubahan.',
      });
      return;
    }
    setSaving(true);
    setErrorInfo(null);
    try {
      const res = await api.put(`/products/${product.id}`, {
        kode_produk: form.kode_produk.trim(),
        nama: form.nama.trim(),
        kategori: form.kategori,
        harga_katalog: harga,
        stok_tersedia: stok,
        satuan: form.satuan.trim() || 'pcs',
        image_url: form.image_url.trim() || '/products/sekar-jagad.svg',
      });
      onSaved(res.data.data.product);
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal menyimpan perubahan produk katalog.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-product-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !uploadingImage) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="modal-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-product-title" className="font-headline text-[20px] font-bold">
              Edit Produk Katalog
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Perubahan langsung memperbarui katalog /inventory, kasir POS bergambar, dan pilihan Kalkulator HPP.
            </p>
          </div>
          <button
            type="button"
            disabled={saving || uploadingImage}
            onClick={onClose}
            aria-label="Tutup form edit produk"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Kode Produk</span>
            <input
              type="text"
              required
              value={form.kode_produk}
              onChange={(e) => setForm((p) => ({ ...p, kode_produk: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Kategori Produk</span>
            <select
              value={form.kategori}
              onChange={(e) => setForm((p) => ({ ...p, kategori: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-[12px] font-semibold">Nama Produk Batik</span>
            <input
              type="text"
              required
              value={form.nama}
              onChange={(e) => setForm((p) => ({ ...p, nama: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Harga Katalog (Rp)</span>
            <input
              type="number"
              min="0"
              required
              value={form.harga_katalog}
              onChange={(e) => setForm((p) => ({ ...p, harga_katalog: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Stok Katalog</span>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.stok_tersedia}
                onChange={(e) => setForm((p) => ({ ...p, stok_tersedia: e.target.value }))}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Satuan</span>
              <select
                value={form.satuan}
                onChange={(e) => setForm((p) => ({ ...p, satuan: e.target.value }))}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-2.5 py-2 text-[14px]"
              >
                {unitOptions.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-[12px] font-semibold">Ubah Gambar Produk</span>
            <div className="inline-flex rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-0.5">
              {[
                { id: 'upload', label: 'Unggah File' },
                { id: 'preset', label: 'Pilih Prasetel' },
                { id: 'url', label: 'URL Gambar' },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setImageMode(mode.id)}
                  className={`min-h-[36px] px-2.5 rounded font-label text-[11px] font-semibold ${
                    imageMode === mode.id
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
            <div className="md:col-span-8 flex flex-col gap-2">
              {imageMode === 'upload' && (
                <div className="flex flex-col gap-1.5">
                  <label className="min-h-[44px] cursor-pointer rounded border border-dashed border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3.5 py-2 flex items-center justify-between gap-3 hover:border-light-primary dark:hover:border-dark-primary">
                    <span className="inline-flex items-center gap-2 font-body text-[13px]">
                      <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                        upload_file
                      </span>
                      <span>
                        {uploadingImage ? 'Mengunggah foto baru...' : 'Pilih foto baru (JPG, PNG, WEBP maks. 3 MB)'}
                      </span>
                    </span>
                    <span className="px-2.5 py-1 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-[11px] font-semibold shrink-0">
                      Pilih File
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>
                  {imageUploadError && (
                    <p className="font-body text-[12px] text-light-error dark:text-dark-error" role="alert">
                      {imageUploadError}
                    </p>
                  )}
                </div>
              )}

              {imageMode === 'preset' && (
                <div className="grid grid-cols-3 gap-2">
                  {PRODUCT_IMAGE_PRESETS.map((preset) => {
                    const selected = form.image_url === preset.url;
                    return (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, image_url: preset.url }))}
                        className={`rounded p-1.5 border text-left flex flex-col gap-1 ${
                          selected
                            ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container/30 dark:bg-dark-primary-container/30'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface'
                        }`}
                      >
                        <img src={preset.url} alt={preset.label} className="aspect-[4/3] w-full rounded object-cover" />
                        <span className="font-label text-[10px] font-semibold truncate block">{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {imageMode === 'url' && (
                <input
                  type="text"
                  value={form.image_url}
                  onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))}
                  placeholder="https://... atau /products/sekar-jagad.svg"
                  aria-label="URL gambar produk"
                  className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px] font-mono"
                />
              )}
            </div>

            <div className="md:col-span-4 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-2.5 flex items-center gap-2.5">
              <img
                src={resolveImageUrl(form.image_url)}
                alt={form.nama || 'Pratinjau foto produk'}
                onError={(e) => {
                  e.currentTarget.src = '/products/sekar-jagad.svg';
                }}
                className="w-16 h-14 rounded object-cover shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-low"
              />
              <div className="min-w-0">
                <span className="font-label text-[11px] font-semibold text-light-primary dark:text-dark-primary block">
                  Pratinjau Live
                </span>
                <span className="font-mono text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-all line-clamp-2">
                  {form.image_url}
                </span>
              </div>
            </div>
          </div>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            disabled={saving || uploadingImage}
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving || uploadingImage}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function EditMaterialPriceModal({ open, onClose, price, materials = [], onSaved }) {
  const [form, setForm] = useState({
    material_id: '',
    tanggal: '',
    harga_per_satuan: '',
    qty_beli: '',
    sumber: 'manual',
  });
  const [saving, setSaving] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open || !price) return;
    setForm({
      material_id: price.material_id || materials[0]?.id || '',
      tanggal: toLocalDateInputValue(price.tanggal || new Date()),
      harga_per_satuan: String(price.harga_per_satuan ?? 0),
      qty_beli: String(price.qty_beli ?? 1),
      sumber: String(price.sumber || 'manual').toLowerCase(),
    });
    setErrorInfo(null);
  }, [open, price, materials]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open || !price) return null;

  const selectedMat = materials.find((m) => m.id === form.material_id);
  const totalLot = Number(form.harga_per_satuan || 0) * Number(form.qty_beli || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const harga = Number(form.harga_per_satuan);
    const qty = Number(form.qty_beli);
    if (!form.material_id || Number.isNaN(harga) || harga < 0 || Number.isNaN(qty) || qty <= 0) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Pilih bahan baku yang valid serta isi harga >= 0 dan qty > 0.',
        step: 'Periksa kembali kolom Bahan Baku, Harga Beli, dan Qty Pembelian.',
      });
      return;
    }
    setSaving(true);
    setErrorInfo(null);
    try {
      const res = await api.put(`/material-prices/${price.id}`, {
        material_id: form.material_id,
        tanggal: form.tanggal,
        harga_per_satuan: harga,
        qty_beli: qty,
        sumber: form.sumber,
      });
      onSaved(res.data.data);
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal memperbarui riwayat harga bahan.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-price-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="modal-panel w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-price-title" className="font-headline text-[20px] font-bold">
              Edit Riwayat Harga Bahan
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Saat disimpan, harga rata-rata tertimbang (WMA) pada bahan baku &amp; Kalkulator HPP dihitung ulang otomatis.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup form edit riwayat harga"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-[12px] font-semibold">Bahan Baku</span>
            <select
              required
              value={form.material_id}
              onChange={(e) => setForm((p) => ({ ...p, material_id: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nama} ({m.satuan})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Tanggal Pembelian</span>
            <input
              type="date"
              required
              value={form.tanggal}
              onChange={(e) => setForm((p) => ({ ...p, tanggal: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Sumber Data</span>
            <select
              value={form.sumber}
              onChange={(e) => setForm((p) => ({ ...p, sumber: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              <option value="manual">MANUAL</option>
              <option value="ocr">OCR</option>
              <option value="seed">SEED</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">
              Harga Beli / {selectedMat?.satuan || price.satuan || 'Satuan'} (Rp)
            </span>
            <input
              type="number"
              min="0"
              required
              value={form.harga_per_satuan}
              onChange={(e) => setForm((p) => ({ ...p, harga_per_satuan: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">
              Qty Pembelian ({selectedMat?.satuan || price.satuan || 'satuan'})
            </span>
            <input
              type="number"
              min="0.01"
              step="0.1"
              required
              value={form.qty_beli}
              onChange={(e) => setForm((p) => ({ ...p, qty_beli: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
        </div>

        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px] tabular-nums">
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Total Nilai Lot</span>
          <strong className="font-headline text-[15px] text-light-primary dark:text-dark-primary">
            {formatRupiah(Number.isFinite(totalLot) ? totalLot : 0)}
          </strong>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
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
            <span>{saving ? 'Menyimpan & Hitung WMA...' : 'Simpan & Hitung Ulang WMA'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function ConfirmDeleteModal({
  open,
  onClose,
  onConfirm,
  itemType,
  item,
  deleting = false,
  errorInfo = null,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, deleting, onClose]);

  if (!open || !item) return null;

  const subjectMap = {
    product: {
      heading: 'Hapus Produk Katalog?',
      itemName: `${item.nama} (${item.kode_produk || '-'})`,
      warning:
        'Produk yang sudah memiliki riwayat transaksi POS dilindungi oleh aturan integritas database. Produk tanpa transaksi POS akan dihapus beserta resep HPP terkait.',
    },
    material: {
      heading: 'Hapus Bahan Baku?',
      itemName: `${item.nama} (${item.kode_bahan || '-'})`,
      warning:
        'Bahan baku yang masih dipakai di resep HPP dilindungi agar kalkulasi biaya tidak rusak. Menghapus bahan baku juga menghapus riwayat harganya.',
    },
    price: {
      heading: 'Hapus Riwayat Harga Bahan?',
      itemName: `${item.material_nama} (${formatDateId(item.tanggal)}, ${formatRupiah(item.harga_per_satuan)})`,
      warning:
        'Entri pembelian ini akan dihapus dari riwayat harga dan nilai WMA bahan baku akan dihitung ulang secara otomatis dari sisa riwayat.',
    },
  };

  const copy = subjectMap[itemType] || subjectMap.product;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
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
            <h2 id="confirm-delete-title" className="font-headline text-[19px] font-bold">
              {copy.heading}
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Tutup konfirmasi hapus"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-1.5">
          <span className="font-title text-[14px] font-semibold">{copy.itemName}</span>
          <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {copy.warning}
          </p>
        </div>

        {errorInfo && (
          <ErrorState
            code={errorInfo.code}
            message={errorInfo.message}
            step={errorInfo.step}
          />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-50"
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

function normalizeMaterialSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function EditMaterialModal({ open, onClose, material, categoryOptions = [], onSaved }) {
  const [form, setForm] = useState({
    kode_bahan: '',
    nama: '',
    kategori_bahan: 'kain_mori',
    satuan: 'meter',
    stok_saat_ini: '0',
    stok_minimum: '0',
    harga_rata_rata_tertimbang: '0',
  });
  const [showCustomCat, setShowCustomCat] = useState(false);
  const [customCatDraft, setCustomCatDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open || !material) return;
    setForm({
      kode_bahan: material.kode_bahan || '',
      nama: material.nama || '',
      kategori_bahan: material.kategori_bahan || 'operasional',
      satuan: material.satuan || 'pcs',
      stok_saat_ini: String(material.stok_saat_ini ?? 0),
      stok_minimum: String(material.stok_minimum ?? 0),
      harga_rata_rata_tertimbang: String(material.harga_rata_rata_tertimbang ?? 0),
    });
    setShowCustomCat(false);
    setCustomCatDraft('');
    setErrorInfo(null);
  }, [open, material]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open || !material) return null;

  const baseCategories = [
    'kain_mori',
    'lilin_malam',
    'pewarna',
    'canting',
    'kemasan',
    'operasional',
    'tenaga_kerja',
    ...categoryOptions,
    material.kategori_bahan,
  ].filter(Boolean);
  const uniqueCategories = [...new Set(baseCategories)];

  const baseUnits = ['meter', 'kg', 'gram', 'liter', 'pcs', 'set', 'box'];
  const unitOptions = baseUnits.includes(form.satuan) ? baseUnits : [form.satuan, ...baseUnits];

  const handleSubmit = async (e) => {
    e.preventDefault();
    const resolvedKat =
      showCustomCat && customCatDraft.trim()
        ? normalizeMaterialSlug(customCatDraft)
        : normalizeMaterialSlug(form.kategori_bahan);
    const stokSaatIni = Number(form.stok_saat_ini);
    const stokMinimum = Number(form.stok_minimum);
    const hargaWma = Number(form.harga_rata_rata_tertimbang);

    if (form.kode_bahan.trim().length < 2 || form.nama.trim().length < 2) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Kode bahan dan nama bahan minimal 2 karakter.',
        step: 'Lengkapi Kode Bahan dan Nama Bahan Baku.',
      });
      return;
    }
    if (resolvedKat.length < 2) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Kategori bahan minimal 2 karakter.',
        step: 'Pilih kategori yang tersedia atau isi kategori baru minimal 2 karakter.',
      });
      return;
    }
    if (
      Number.isNaN(stokSaatIni) ||
      stokSaatIni < 0 ||
      Number.isNaN(stokMinimum) ||
      stokMinimum < 0 ||
      Number.isNaN(hargaWma) ||
      hargaWma < 0
    ) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Stok saat ini, stok minimum, dan harga WMA harus bernilai >= 0.',
        step: 'Periksa kembali nilai angka sebelum menyimpan.',
      });
      return;
    }

    setSaving(true);
    setErrorInfo(null);
    try {
      const res = await api.put(`/materials/${material.id}`, {
        kode_bahan: form.kode_bahan.trim(),
        nama: form.nama.trim(),
        kategori_bahan: resolvedKat,
        satuan: form.satuan.trim() || 'pcs',
        stok_saat_ini: stokSaatIni,
        stok_minimum: stokMinimum,
        harga_rata_rata_tertimbang: hargaWma,
      });
      onSaved(res.data.data.material);
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal menyimpan perubahan bahan baku.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-material-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="modal-panel w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-material-title" className="font-headline text-[20px] font-bold">
              Edit Master Bahan Baku
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pembaruan stok, satuan, dan harga WMA langsung tersinkron ke Kalkulator HPP dan Dashboard.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup form edit bahan baku"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Kode Bahan</span>
            <input
              type="text"
              required
              value={form.kode_bahan}
              onChange={(e) => setForm((p) => ({ ...p, kode_bahan: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Satuan</span>
            <select
              value={form.satuan}
              onChange={(e) => setForm((p) => ({ ...p, satuan: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              {unitOptions.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-[12px] font-semibold">Nama Bahan Baku</span>
            <input
              type="text"
              required
              value={form.nama}
              onChange={(e) => setForm((p) => ({ ...p, nama: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            />
          </label>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold">Kategori Bahan</span>
              <select
                value={showCustomCat ? '__custom__' : form.kategori_bahan}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setShowCustomCat(true);
                  } else {
                    setShowCustomCat(false);
                    setForm((p) => ({ ...p, kategori_bahan: e.target.value }));
                  }
                }}
                className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
              >
                {uniqueCategories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
                <option value="__custom__">+ Kategori Baru...</option>
              </select>
            </label>
            {showCustomCat && (
              <input
                type="text"
                required
                placeholder="Nama kategori baru (mis. benang_emas)"
                value={customCatDraft}
                onChange={(e) => setCustomCatDraft(e.target.value)}
                className="min-h-[42px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px]"
              />
            )}
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Stok Saat Ini ({form.satuan})</span>
            <input
              type="number"
              min="0"
              step="0.1"
              required
              value={form.stok_saat_ini}
              onChange={(e) => setForm((p) => ({ ...p, stok_saat_ini: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold">Stok Minimum ({form.satuan})</span>
            <input
              type="number"
              min="0"
              step="0.1"
              required
              value={form.stok_minimum}
              onChange={(e) => setForm((p) => ({ ...p, stok_minimum: e.target.value }))}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-label text-[12px] font-semibold">Harga WMA Aktif (Rp / {form.satuan})</span>
            <input
              type="number"
              min="0"
              step="100"
              required
              value={form.harga_rata_rata_tertimbang}
              onChange={(e) =>
                setForm((p) => ({ ...p, harga_rata_rata_tertimbang: e.target.value }))
              }
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
            />
          </label>
        </div>

        {errorInfo && (
          <ErrorState code={errorInfo.code} message={errorInfo.message} step={errorInfo.step} />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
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
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
