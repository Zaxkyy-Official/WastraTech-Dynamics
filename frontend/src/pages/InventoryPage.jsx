import { useCallback, useEffect, useState } from 'react';
import AppShell from '../components/AppShell';
import {
  ConfirmDeleteModal,
  EditMaterialModal,
  EditMaterialPriceModal,
  EditProductModal,
  ItemDetailModal,
  PRODUCT_IMAGE_PRESETS,
} from '../components/InventoryModals';
import { ErrorState, LoadingState } from '../components/StatePanel';
import { OriginBadge, StockStatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api, { extractErrorInfo, resolveImageUrl } from '../lib/api';
import { emitDataUpdated, useDataSync } from '../lib/dataSync';
import { formatDateId, formatNumber, formatRupiah } from '../lib/format';

export default function InventoryPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isOwner = user?.role === 'owner';

  const [activeTab, setActiveTab] = useState('materials');
  const [materials, setMaterials] = useState([]);
  const [products, setProducts] = useState([]);
  const [prices, setPrices] = useState([]);
  const [dictionary, setDictionary] = useState(null);

  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);

  const [priceForm, setPriceForm] = useState({
    material_id: '',
    harga_per_satuan: '',
    qty_beli: '',
  });
  const [savingPrice, setSavingPrice] = useState(false);

  const [newMatForm, setNewMatForm] = useState({
    kode_bahan: '',
    nama: '',
    kategori_bahan: 'kain_mori',
    satuan: 'meter',
    stok_saat_ini: '',
    stok_minimum: '',
    harga_rata_rata_tertimbang: '',
  });
  const [savingMat, setSavingMat] = useState(false);
  const [customMatCat, setCustomMatCat] = useState('');

  const [newProdForm, setNewProdForm] = useState({
    kode_produk: '',
    nama: '',
    kategori: 'Kain Batik Tulis',
    harga_katalog: '',
    stok_tersedia: '',
    image_url: '/products/sekar-jagad.svg',
  });
  const [imageMode, setImageMode] = useState('upload');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState('');
  const [savingProd, setSavingProd] = useState(false);

  const [detailModal, setDetailModal] = useState({
    open: false,
    itemType: 'material',
    item: null,
    loading: false,
  });
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    itemType: 'material',
    item: null,
    deleting: false,
    errorInfo: null,
  });
  const [editMaterialModal, setEditMaterialModal] = useState({ open: false, material: null });
  const [editProductModal, setEditProductModal] = useState({ open: false, product: null });
  const [editPriceModal, setEditPriceModal] = useState({ open: false, price: null });

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorInfo(null);
    }
    try {
      const [matRes, prodRes, priceRes, dictRes] = await Promise.all([
        api.get('/materials'),
        api.get('/products'),
        api.get('/materials/prices'),
        api.get('/dictionary'),
      ]);
      const matList = matRes.data.data.materials || [];
      setMaterials(matList);
      setProducts(prodRes.data.data.products || []);
      setPrices(priceRes.data.data.prices || []);
      setDictionary(dictRes.data.data || null);
      if (matList.length > 0) {
        setPriceForm((p) => (p.material_id ? p : { ...p, material_id: matList[0].id }));
      }
    } catch (err) {
      if (!silent) {
        setErrorInfo(extractErrorInfo(err, 'Gagal memuat master bahan baku, katalog produk, dan kamus data.'));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useDataSync(['transactions', 'expenses', 'hpp', 'materials', 'products', 'inventory'], () =>
    loadAll({ silent: true }),
  );

  const openProductDetail = async (product) => {
    setDetailModal({ open: true, itemType: 'product', item: product, loading: true });
    try {
      const res = await api.get(`/products/${product.id}`);
      setDetailModal((prev) =>
        prev.open ? { ...prev, item: res.data.data.product, loading: false } : prev,
      );
    } catch (err) {
      showToast(extractErrorInfo(err, 'Gagal memuat detail produk.').message, 'error');
      setDetailModal((prev) => ({ ...prev, loading: false }));
    }
  };

  const openMaterialDetail = async (material) => {
    setDetailModal({ open: true, itemType: 'material', item: material, loading: true });
    try {
      const res = await api.get(`/materials/${material.id}`);
      setDetailModal((prev) =>
        prev.open ? { ...prev, item: res.data.data.material, loading: false } : prev,
      );
    } catch (err) {
      showToast(extractErrorInfo(err, 'Gagal memuat detail bahan baku.').message, 'error');
      setDetailModal((prev) => ({ ...prev, loading: false }));
    }
  };

  const openPriceDetail = (price) => {
    setDetailModal({ open: true, itemType: 'price', item: price, loading: false });
  };

  const openDeleteConfirm = (itemType, item) => {
    setDetailModal((prev) => ({ ...prev, open: false }));
    setDeleteModal({ open: true, itemType, item, deleting: false, errorInfo: null });
  };

  const openEditFromDetail = (itemType, item) => {
    setDetailModal((prev) => ({ ...prev, open: false }));
    if (itemType === 'material') {
      setEditMaterialModal({ open: true, material: item });
    } else if (itemType === 'product') {
      setEditProductModal({ open: true, product: item });
    } else if (itemType === 'price') {
      setEditPriceModal({ open: true, price: item });
    }
  };

  const handleMaterialSaved = async (updatedMaterial) => {
    setEditMaterialModal({ open: false, material: null });
    showToast(`Bahan baku "${updatedMaterial.nama}" berhasil diperbarui.`);
    emitDataUpdated('materials', { action: 'update_material' });
    emitDataUpdated('inventory', { action: 'update_material' });
    await loadAll({ silent: true });
  };

  const handleProductSaved = async (updatedProduct) => {
    setEditProductModal({ open: false, product: null });
    showToast(`Produk "${updatedProduct.nama}" berhasil diperbarui.`);
    emitDataUpdated('products', { action: 'update_product' });
    emitDataUpdated('inventory', { action: 'update_product' });
    await loadAll({ silent: true });
  };

  const handlePriceSaved = async (resultData) => {
    setEditPriceModal({ open: false, price: null });
    showToast(
      `Riwayat harga diperbarui. Harga WMA terbaru ${resultData.material_nama}: ${formatRupiah(resultData.wma_baru)}.`,
    );
    emitDataUpdated('materials', { action: 'update_price' });
    emitDataUpdated('inventory', { action: 'update_price' });
    await loadAll({ silent: true });
  };

  const handleConfirmDelete = async () => {
    const { itemType, item } = deleteModal;
    if (!item) return;
    setDeleteModal((prev) => ({ ...prev, deleting: true, errorInfo: null }));
    try {
      let endpoint = `/products/${item.id}`;
      let successMsg = `Produk "${item.nama}" berhasil dihapus dari katalog.`;
      let domain = 'products';
      if (itemType === 'material') {
        endpoint = `/materials/${item.id}`;
        successMsg = `Bahan baku "${item.nama}" berhasil dihapus.`;
        domain = 'materials';
      } else if (itemType === 'price') {
        endpoint = `/material-prices/${item.id}`;
        domain = 'materials';
      }

      const res = await api.delete(endpoint);
      if (itemType === 'price') {
        const resData = res.data.data;
        successMsg = resData?.wma_recalculated
          ? `Riwayat harga dihapus. WMA "${resData.material_nama}" diperbarui ke ${formatRupiah(resData.wma_baru)}.`
          : `Riwayat harga "${item.material_nama}" berhasil dihapus.`;
      }

      showToast(successMsg);
      setDeleteModal({ open: false, itemType: 'material', item: null, deleting: false, errorInfo: null });
      emitDataUpdated(domain, { action: `delete_${itemType}` });
      emitDataUpdated('inventory', { action: `delete_${itemType}` });
      await loadAll({ silent: true });
    } catch (err) {
      const info = extractErrorInfo(err, 'Gagal menghapus data dari database.');
      setDeleteModal((prev) => ({ ...prev, deleting: false, errorInfo: info }));
      showToast(info.message, 'error');
    }
  };

  const handleAddPrice = async (e) => {
    e.preventDefault();
    if (!priceForm.material_id || !priceForm.harga_per_satuan || !priceForm.qty_beli) {
      showToast('Lengkapi bahan, harga per satuan, dan jumlah pembelian.', 'warning');
      return;
    }
    setSavingPrice(true);
    try {
      const res = await api.post(`/materials/${priceForm.material_id}/prices`, {
        harga_per_satuan: Number(priceForm.harga_per_satuan),
        qty_beli: Number(priceForm.qty_beli),
        sumber: 'manual',
        data_origin: 'ASLI',
      });
      showToast(
        `Riwayat harga ditambahkan. Harga WMA baru: ${formatRupiah(res.data.data.wma_baru)}.`,
      );
      setPriceForm((p) => ({ ...p, harga_per_satuan: '', qty_beli: '' }));
      emitDataUpdated('inventory', { action: 'add_price' });
      await loadAll({ silent: true });
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setSavingPrice(false);
    }
  };

  const dynamicMaterialCategories = [
    ...new Set([
      'kain_mori',
      'lilin_malam',
      'pewarna',
      'canting',
      'kemasan',
      'operasional',
      'tenaga_kerja',
      ...materials.map((m) => m.kategori_bahan).filter(Boolean),
    ]),
  ];

  const handleAddMaterial = async (e) => {
    e.preventDefault();
    const rawCat =
      newMatForm.kategori_bahan === '__custom__' ? customMatCat : newMatForm.kategori_bahan;
    const normalizedCat = String(rawCat || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s_-]/g, '')
      .replace(/[\s-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
    if (normalizedCat.length < 2) {
      showToast('Nama kategori bahan minimal 2 karakter.', 'warning');
      return;
    }

    setSavingMat(true);
    try {
      await api.post('/materials', {
        ...newMatForm,
        kategori_bahan: normalizedCat,
        stok_saat_ini: Number(newMatForm.stok_saat_ini || 0),
        stok_minimum: Number(newMatForm.stok_minimum || 0),
        harga_rata_rata_tertimbang: Number(newMatForm.harga_rata_rata_tertimbang || 0),
        data_origin: 'ASLI',
      });
      showToast(`Bahan baku "${newMatForm.nama}" berhasil ditambahkan.`);
      setNewMatForm({
        kode_bahan: '',
        nama: '',
        kategori_bahan: normalizedCat,
        satuan: 'meter',
        stok_saat_ini: '',
        stok_minimum: '',
        harga_rata_rata_tertimbang: '',
      });
      setCustomMatCat('');
      emitDataUpdated('materials', { action: 'add_material' });
      emitDataUpdated('inventory', { action: 'add_material' });
      await loadAll({ silent: true });
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setSavingMat(false);
    }
  };

  const handleProductImageUpload = async (e) => {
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
      const uploadedUrl = res.data.data.image_url;
      setNewProdForm((p) => ({ ...p, image_url: uploadedUrl }));
      showToast('Gambar produk berhasil diunggah dan siap disimpan.');
    } catch (err) {
      const msg = extractErrorInfo(err, 'Gagal mengunggah gambar produk.').message;
      setImageUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setSavingProd(true);
    try {
      await api.post('/products', {
        ...newProdForm,
        harga_katalog: Number(newProdForm.harga_katalog || 0),
        stok_tersedia: Number(newProdForm.stok_tersedia || 0),
        satuan: 'pcs',
        data_origin: 'ASLI',
        image_url: newProdForm.image_url?.trim() || '/products/sekar-jagad.svg',
      });
      showToast(`Produk "${newProdForm.nama}" berhasil ditambahkan ke katalog.`);
      setNewProdForm({
        kode_produk: '',
        nama: '',
        kategori: 'Kain Batik Tulis',
        harga_katalog: '',
        stok_tersedia: '',
        image_url: '/products/sekar-jagad.svg',
      });
      setImageUploadError('');
      emitDataUpdated('products', { action: 'create_product' });
      emitDataUpdated('inventory', { action: 'create_product' });
      await loadAll({ silent: true });
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setSavingProd(false);
    }
  };

  const tabs = [
    { id: 'materials', label: 'Bahan Baku & Stok' },
    { id: 'products', label: 'Produk Katalog' },
    { id: 'prices', label: 'Riwayat Harga Bahan' },
    { id: 'dictionary', label: 'Kamus Data & API' },
  ];

  const apiBaseRoot = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1').replace(
    /\/$/,
    '',
  );

  return (
    <AppShell>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div>
          <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
            Inventori, Harga WMA &amp; Skema 13 Tabel · Azrya Batik
          </span>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-semibold tracking-tight">
            Master Produk, Bahan Baku, Kamus Data &amp; Riwayat Harga
          </h1>
          <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Kelola stok bahan baku, harga rata-rata tertimbang (WMA), katalog batik, dan dokumentasi 13 tabel database.
          </p>
        </div>
        <a
          href={`${apiBaseRoot}/docs`}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] w-fit inline-flex items-center gap-2 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3.5 py-2 font-label text-[13px] font-medium hover:border-light-primary/60 dark:hover:border-dark-primary/60 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:scale-[0.985] transition-[background-color,border-color,transform] duration-state-change ease-azrya shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">api</span>
          <span>Swagger / API Docs (/api/v1/docs)</span>
        </a>
      </header>

      <div
        className="flex flex-wrap gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3"
        role="tablist"
        aria-label="Tab Master Data dan Kamus"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[44px] px-4 py-2 rounded font-label text-[13px] font-medium transition-colors duration-state-change ease-azrya ${
              activeTab === tab.id
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && <LoadingState label="Memuat data master inventori dan kamus tabel..." />}
      {!loading && errorInfo && (
        <ErrorState
          code={errorInfo.code}
          message={errorInfo.message}
          step={errorInfo.step}
          onRetry={loadAll}
        />
      )}

      {!loading && !errorInfo && (
        <>
          {activeTab === 'materials' && (
            <section key="inv-materials" className="flex flex-col gap-4 animate-tab-panel">
              {isOwner && (
                <form
                  onSubmit={handleAddMaterial}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end"
                >
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] font-semibold">Kode Bahan</span>
                    <input
                      type="text"
                      required
                      placeholder="MAT-MORI-02"
                      value={newMatForm.kode_bahan}
                      onChange={(e) => setNewMatForm((p) => ({ ...p, kode_bahan: e.target.value }))}
                      className="min-h-[40px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 lg:col-span-2">
                    <span className="font-label text-[11px] font-semibold">Nama Bahan Baku</span>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Kain Sutra ATBM"
                      value={newMatForm.nama}
                      onChange={(e) => setNewMatForm((p) => ({ ...p, nama: e.target.value }))}
                      className="min-h-[40px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13px]"
                    />
                  </label>
                  <div className="flex flex-col gap-1">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[11px] font-semibold">Kategori</span>
                      <select
                        value={newMatForm.kategori_bahan}
                        onChange={(e) => setNewMatForm((p) => ({ ...p, kategori_bahan: e.target.value }))}
                        className="min-h-[40px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1.5 text-[13px]"
                      >
                        {dynamicMaterialCategories.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                        <option value="__custom__">+ Kategori Baru...</option>
                      </select>
                    </label>
                    {newMatForm.kategori_bahan === '__custom__' && (
                      <input
                        type="text"
                        required
                        placeholder="Kategori baru (mis. kemasan)"
                        value={customMatCat}
                        onChange={(e) => setCustomMatCat(e.target.value)}
                        className="min-h-[36px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-2 py-1 text-[12px]"
                      />
                    )}
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] font-semibold">Satuan</span>
                    <select
                      value={newMatForm.satuan}
                      onChange={(e) => setNewMatForm((p) => ({ ...p, satuan: e.target.value }))}
                      className="min-h-[40px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1.5 text-[13px]"
                    >
                      <option value="meter">meter</option>
                      <option value="kg">kg</option>
                      <option value="gram">gram</option>
                      <option value="liter">liter</option>
                      <option value="pcs">pcs</option>
                      <option value="set">set</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] font-semibold">Stok / Min / Harga</span>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        required
                        placeholder="Stok"
                        value={newMatForm.stok_saat_ini}
                        onChange={(e) => setNewMatForm((p) => ({ ...p, stok_saat_ini: e.target.value }))}
                        className="min-h-[40px] w-1/3 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-1.5 py-1 text-[12px] tabular-nums"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        required
                        placeholder="Min"
                        value={newMatForm.stok_minimum}
                        onChange={(e) => setNewMatForm((p) => ({ ...p, stok_minimum: e.target.value }))}
                        className="min-h-[40px] w-1/3 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-1.5 py-1 text-[12px] tabular-nums"
                      />
                      <input
                        type="number"
                        min="0"
                        required
                        placeholder="Rp"
                        value={newMatForm.harga_rata_rata_tertimbang}
                        onChange={(e) =>
                          setNewMatForm((p) => ({ ...p, harga_rata_rata_tertimbang: e.target.value }))
                        }
                        className="min-h-[40px] w-1/3 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-1.5 py-1 text-[12px] tabular-nums"
                      />
                    </div>
                  </label>
                  <button
                    type="submit"
                    disabled={savingMat}
                    className="min-h-[40px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1.5 font-label text-[13px] font-semibold hover:bg-deep-emerald"
                  >
                    {savingMat ? 'Menyimpan...' : '+ Tambah Bahan'}
                  </button>
                </form>
              )}
              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Nama Bahan (materials)</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Kategori</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Stok Saat Ini</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Stok Minimum</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Harga WMA</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Status</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-body text-[13px] tabular-nums">
                    {materials.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3">
                          <span className="font-title text-[14px] font-semibold block">{m.nama}</span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {m.kode_bahan}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {m.kategori_bahan}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">
                          {`${formatNumber(m.stok_saat_ini, 1)} ${m.satuan}`}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {`${formatNumber(m.stok_minimum, 1)} ${m.satuan}`}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">
                          {formatRupiah(m.harga_rata_rata_tertimbang)} / {m.satuan}
                        </td>
                        <td className="px-4 py-3">
                          <StockStatusBadge status={m.status_stok} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openMaterialDetail(m)}
                              className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                visibility
                              </span>
                              <span>Detail</span>
                            </button>
                            {isOwner && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditMaterialModal({ open: true, material: m })}
                                  className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    edit
                                  </span>
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDeleteConfirm('material', m)}
                                  className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-error/35 dark:border-dark-error/35 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container font-label text-[12px] font-semibold hover:opacity-90"
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    delete
                                  </span>
                                  <span>Hapus</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'products' && (
            <section key="inv-products" className="flex flex-col gap-4 animate-tab-panel">
              {isOwner && (
                <form
                  onSubmit={handleAddProduct}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 flex flex-col gap-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[11px] font-semibold">Kode Produk</span>
                      <input
                        type="text"
                        required
                        placeholder="PRD-BTK-03"
                        value={newProdForm.kode_produk}
                        onChange={(e) => setNewProdForm((p) => ({ ...p, kode_produk: e.target.value }))}
                        className="min-h-[42px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13px]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 lg:col-span-2">
                      <span className="font-label text-[11px] font-semibold">Nama Produk Batik</span>
                      <input
                        type="text"
                        required
                        placeholder="Contoh: Kain Batik Tulis Mega Mendung"
                        value={newProdForm.nama}
                        onChange={(e) => setNewProdForm((p) => ({ ...p, nama: e.target.value }))}
                        className="min-h-[42px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13px]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[11px] font-semibold">Kategori</span>
                      <select
                        value={newProdForm.kategori}
                        onChange={(e) => setNewProdForm((p) => ({ ...p, kategori: e.target.value }))}
                        className="min-h-[42px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1.5 text-[13px]"
                      >
                        <option value="Kain Batik Tulis">Kain Batik Tulis</option>
                        <option value="Seragam Instansi / ASN">Seragam Instansi / ASN</option>
                        <option value="Selendang">Selendang</option>
                        <option value="Tas Etnik">Tas Etnik</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[11px] font-semibold">Harga (Rp) &amp; Stok</span>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min="0"
                          required
                          placeholder="Harga"
                          value={newProdForm.harga_katalog}
                          onChange={(e) =>
                            setNewProdForm((p) => ({ ...p, harga_katalog: e.target.value }))
                          }
                          className="min-h-[42px] w-2/3 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1 text-[12px] tabular-nums"
                        />
                        <input
                          type="number"
                          min="0"
                          required
                          placeholder="Stok"
                          value={newProdForm.stok_tersedia}
                          onChange={(e) =>
                            setNewProdForm((p) => ({ ...p, stok_tersedia: e.target.value }))
                          }
                          className="min-h-[42px] w-1/3 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2 py-1 text-[12px] tabular-nums"
                        />
                      </div>
                    </label>
                    <button
                      type="submit"
                      disabled={savingProd || uploadingImage}
                      className="min-h-[42px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1.5 font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
                    >
                      {savingProd ? 'Menyimpan...' : '+ Tambah Produk'}
                    </button>
                  </div>

                  {/* Pemilih Gambar Produk & Live Preview */}
                  <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3.5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                    <div className="md:col-span-8 flex flex-col gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label text-[12px] font-semibold">
                          Gambar Produk Katalog (Tampil di /inventory &amp; /pos)
                        </span>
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
                              className={`min-h-[34px] px-2.5 rounded font-label text-[11px] font-semibold ${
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

                      {imageMode === 'upload' && (
                        <div className="flex flex-col gap-2">
                          <label className="min-h-[44px] cursor-pointer rounded border border-dashed border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-4 py-2.5 flex items-center justify-between gap-3 hover:border-light-primary dark:hover:border-dark-primary">
                            <span className="inline-flex items-center gap-2 font-body text-[13px]">
                              <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                                upload_file
                              </span>
                              <span>
                                {uploadingImage
                                  ? 'Sedang mengunggah gambar produk...'
                                  : 'Pilih foto produk batik (JPG, PNG, WEBP maks. 3 MB)'}
                              </span>
                            </span>
                            <span className="px-2.5 py-1 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-[11px] font-semibold shrink-0">
                              Pilih Berkas
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={handleProductImageUpload}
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
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                          {PRODUCT_IMAGE_PRESETS.map((preset) => {
                            const selected = newProdForm.image_url === preset.url;
                            return (
                              <button
                                key={preset.url}
                                type="button"
                                onClick={() => setNewProdForm((p) => ({ ...p, image_url: preset.url }))}
                                className={`rounded p-1.5 border text-left flex flex-col gap-1 transition-colors ${
                                  selected
                                    ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container/30 dark:bg-dark-primary-container/30'
                                    : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface'
                                }`}
                              >
                                <img
                                  src={preset.url}
                                  alt={preset.label}
                                  className="aspect-[4/3] w-full rounded object-cover"
                                />
                                <span className="font-label text-[10px] font-semibold truncate block">
                                  {preset.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {imageMode === 'url' && (
                        <input
                          type="text"
                          value={newProdForm.image_url}
                          onChange={(e) => setNewProdForm((p) => ({ ...p, image_url: e.target.value }))}
                          placeholder="https://... atau /products/sekar-jagad.svg"
                          aria-label="URL gambar produk"
                          className="min-h-[42px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px] font-mono"
                        />
                      )}
                    </div>

                    <div className="md:col-span-4 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-2.5 flex items-center gap-3">
                      <img
                        src={resolveImageUrl(newProdForm.image_url)}
                        alt={newProdForm.nama || 'Pratinjau gambar produk'}
                        onError={(e) => {
                          e.currentTarget.src = '/products/sekar-jagad.svg';
                        }}
                        className="w-20 h-16 rounded object-cover shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-low"
                      />
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="font-label text-[11px] font-semibold text-light-primary dark:text-dark-primary">
                          Pratinjau Kartu
                        </span>
                        <span className="font-title text-[13px] font-semibold truncate">
                          {newProdForm.nama || 'Nama Produk Baru'}
                        </span>
                        <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {newProdForm.image_url || '/products/sekar-jagad.svg'}
                        </span>
                      </div>
                    </div>
                  </div>
                </form>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {products.map((p) => (
                <article
                  key={p.id}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3.5">
                    <img
                      src={resolveImageUrl(p.image_url)}
                      alt={p.nama}
                      onError={(e) => {
                        e.currentTarget.src = '/products/sekar-jagad.svg';
                      }}
                      className="w-16 h-16 rounded object-cover shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-low"
                    />
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-label text-[11px] font-semibold text-light-primary dark:text-dark-primary truncate">
                          {p.kategori}
                        </span>
                        <OriginBadge origin={p.data_origin || 'ASLI'} />
                      </div>
                      <h2 className="font-title text-[14px] font-semibold truncate">{p.nama}</h2>
                      <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {p.kode_produk}
                      </span>
                      <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        HPP: {p.hpp_unit_snapshot ? formatRupiah(p.hpp_unit_snapshot) : 'Belum diset'} | Jual:{' '}
                        {formatRupiah(p.harga_katalog)}
                      </p>
                      <span className="font-body text-[12px] tabular-nums">
                        Stok Katalog: <strong>{p.stok_tersedia} {p.satuan}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <button
                      type="button"
                      onClick={() => openProductDetail(p)}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        visibility
                      </span>
                      <span>Lihat Detail</span>
                    </button>
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditProductModal({ open: true, product: p })}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            edit
                          </span>
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteConfirm('product', p)}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-error/35 dark:border-dark-error/35 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container font-label text-[12px] font-semibold hover:opacity-90"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            delete
                          </span>
                          <span>Hapus</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
              </div>
            </section>
          )}

          {activeTab === 'prices' && (
            <section key="inv-prices" className="flex flex-col gap-4 animate-tab-panel">
              {isOwner && (
                <form
                  onSubmit={handleAddPrice}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[12px] font-semibold">Pilih Bahan Baku</span>
                    <select
                      value={priceForm.material_id}
                      onChange={(e) => setPriceForm((p) => ({ ...p, material_id: e.target.value }))}
                      className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[13px]"
                    >
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nama} ({m.satuan})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[12px] font-semibold">Harga Beli / Satuan (Rp)</span>
                    <input
                      type="number"
                      min="1"
                      required
                      placeholder="Contoh: 45000"
                      value={priceForm.harga_per_satuan}
                      onChange={(e) =>
                        setPriceForm((p) => ({ ...p, harga_per_satuan: e.target.value }))
                      }
                      className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[13px] tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[12px] font-semibold">Qty Pembelian</span>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      required
                      placeholder="Contoh: 25"
                      value={priceForm.qty_beli}
                      onChange={(e) => setPriceForm((p) => ({ ...p, qty_beli: e.target.value }))}
                      className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[13px] tabular-nums"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingPrice}
                    className="min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
                  >
                    {savingPrice ? 'Menghitung WMA...' : 'Catat Harga & Hitung WMA'}
                  </button>
                </form>
              )}

              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Tanggal</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Bahan</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Sumber</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Qty Beli</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Harga Beli</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-body text-[13px] tabular-nums">
                    {prices.map((pr) => (
                      <tr key={pr.id}>
                        <td className="px-4 py-3">{formatDateId(pr.tanggal)}</td>
                        <td className="px-4 py-3 font-semibold">{pr.material_nama}</td>
                        <td className="px-4 py-3 uppercase text-[12px]">{pr.sumber}</td>
                        <td className="px-4 py-3 text-right">
                          {formatNumber(pr.qty_beli, 1)} {pr.satuan}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">
                          {formatRupiah(pr.harga_per_satuan)} / {pr.satuan}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPriceDetail(pr)}
                              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                visibility
                              </span>
                              <span>Detail</span>
                            </button>
                            {isOwner && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditPriceModal({ open: true, price: pr })}
                                  className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    edit
                                  </span>
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDeleteConfirm('price', pr)}
                                  className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-error/35 dark:border-dark-error/35 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container font-label text-[12px] font-semibold hover:opacity-90"
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    delete
                                  </span>
                                  <span>Hapus</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'dictionary' && dictionary && (
            <section key="inv-dict" className="flex flex-col gap-4 animate-tab-panel">
              <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-[18px] font-semibold">
                      Kamus Data 13 Tabel ({dictionary.db_engine})
                    </h2>
                    <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {dictionary.kebijakan_privasi} | Formula: <code className="font-mono text-[12px]">{dictionary.formula_hpp}</code>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(dictionary.ringkasan_origin_transaksi || []).map((o) => (
                      <span
                        key={o.data_origin}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-label text-[12px] font-semibold tabular-nums"
                      >
                        {o.data_origin}: {o.jumlah} transaksi
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {dictionary.tables.map((tbl) => (
                    <article
                      key={tbl.nama_tabel}
                      className="rounded bg-light-surface dark:bg-dark-surface p-3.5 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono text-[13px] font-semibold text-light-primary dark:text-dark-primary">
                          {tbl.nama_tabel}
                        </code>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[12px] tabular-nums">
                            {tbl.jumlah_baris} baris
                          </span>
                          <OriginBadge origin={tbl.provenance === 'SINTETIS' ? 'SINTETIS' : 'ASLI'} />
                        </div>
                      </div>
                      <p className="font-body text-[13px]">{tbl.deskripsi}</p>
                      <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Kolom: {tbl.kolom_utama}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      <ItemDetailModal
        open={detailModal.open}
        onClose={() => setDetailModal((prev) => ({ ...prev, open: false }))}
        itemType={detailModal.itemType}
        item={detailModal.item}
        loading={detailModal.loading}
        isOwner={isOwner}
        onRequestEdit={openEditFromDetail}
        onRequestDelete={openDeleteConfirm}
      />
      <EditMaterialModal
        open={editMaterialModal.open}
        onClose={() => setEditMaterialModal({ open: false, material: null })}
        material={editMaterialModal.material}
        categoryOptions={dynamicMaterialCategories}
        onSaved={handleMaterialSaved}
      />
      <EditProductModal
        open={editProductModal.open}
        onClose={() => setEditProductModal({ open: false, product: null })}
        product={editProductModal.product}
        onSaved={handleProductSaved}
      />
      <EditMaterialPriceModal
        open={editPriceModal.open}
        onClose={() => setEditPriceModal({ open: false, price: null })}
        price={editPriceModal.price}
        materials={materials}
        onSaved={handlePriceSaved}
      />
      <ConfirmDeleteModal
        open={deleteModal.open}
        onClose={() =>
          setDeleteModal((prev) =>
            prev.deleting ? prev : { ...prev, open: false, errorInfo: null },
          )
        }
        onConfirm={handleConfirmDelete}
        itemType={deleteModal.itemType}
        item={deleteModal.item}
        deleting={deleteModal.deleting}
        errorInfo={deleteModal.errorInfo}
      />
    </AppShell>
  );
}
