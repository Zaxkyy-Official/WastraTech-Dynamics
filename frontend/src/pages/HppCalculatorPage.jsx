import { useCallback, useEffect, useState } from 'react';
import AppShell from '../components/AppShell';
import { ErrorState, LoadingState } from '../components/StatePanel';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api, { extractErrorInfo } from '../lib/api';
import { emitDataUpdated, useDataSync } from '../lib/dataSync';
import { formatNumber, formatPercent, formatRupiah } from '../lib/format';

function round2(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

function computeLocalHpp(form, materialsMap) {
  let bb = 0;
  const itemCosts = (form.items || []).map((item) => {
    const mat = materialsMap.get(item.material_id);
    const wma = Number(mat?.harga_rata_rata_tertimbang ?? item.harga_wma ?? 0);
    const qty = Number(item.pemakaian_qty || 0);
    const susut = Number(item.susut_persen || 0);
    const celup = Math.max(1, Number(item.jumlah_celup || 1));
    const biaya = round2(qty * (1 + susut / 100) * celup * wma);
    bb += biaya;
    return {
      ...item,
      nama: mat?.nama || item.nama || 'Bahan',
      satuan: mat?.satuan || item.satuan || '',
      harga_wma: wma,
      biaya,
    };
  });

  bb = round2(bb);
  const upahNyanting = round2(Number(form.m_canting || 0) * Number(form.u_canting || 0));
  const tkl = round2(upahNyanting + Number(form.u_warna || 0) + Number(form.u_lorod || 0));

  const np = Number(form.nilai_perolehan || 0);
  const ns = Number(form.nilai_sisa || 0);
  const up = Math.max(0.01, Number(form.umur_pakai || 1));
  const a = Number(form.alokasi_alat || 0);
  const invalidDepreciation = ns > np;
  const penyusutan = invalidDepreciation ? 0 : round2(((np - ns) / up) * a);
  const bop = round2(penyusutan + Number(form.biaya_energi || 0) + Number(form.biaya_kemasan || 0));

  const totalProduksi = round2(bb + tkl + bop);
  const yieldQty = Math.max(0.01, Number(form.yield_qty || 1));
  const mTarget = Math.min(0.95, Math.max(0, Number(form.m_target || 0.4)));
  const hppUnit = round2(totalProduksi / yieldQty);
  const hargaSaran = round2(hppUnit / (1 - mTarget));
  const labaUnit = round2(hargaSaran - hppUnit);

  const bbPct = totalProduksi > 0 ? Math.round((bb / totalProduksi) * 1000) / 10 : 0;
  const tklPct = totalProduksi > 0 ? Math.round((tkl / totalProduksi) * 1000) / 10 : 0;
  const bopPct = totalProduksi > 0 ? Math.round((100 - bbPct - tklPct) * 10) / 10 : 0;

  return {
    bb,
    upah_nyanting: upahNyanting,
    tkl,
    penyusutan_alat: penyusutan,
    invalid_depreciation: invalidDepreciation,
    bop,
    total_produksi: totalProduksi,
    hpp_unit: hppUnit,
    harga_saran: hargaSaran,
    laba_per_unit: labaUnit,
    bb_pct: bbPct,
    tkl_pct: tklPct,
    bop_pct: bopPct,
    itemCosts,
  };
}

function normalizeRecipeToForm(recipe) {
  if (!recipe) return null;
  return {
    ...recipe,
    id: recipe.id ? String(recipe.id) : null,
    product_id: recipe.product_id ? String(recipe.product_id) : '',
    product_nama: recipe.product_nama || '',
    product_kategori: recipe.product_kategori || '',
    nama_resep: recipe.nama_resep || '',
    items: (recipe.items || []).map((it) => ({
      ...it,
      material_id: it.material_id ? String(it.material_id) : '',
      pemakaian_qty: Number(it.pemakaian_qty ?? 0),
      susut_persen: Number(it.susut_persen ?? 0),
      jumlah_celup: Math.max(1, Number(it.jumlah_celup ?? 1)),
    })),
  };
}

export default function HppCalculatorPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isOwner = user?.role === 'owner';

  const [recipes, setRecipes] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');

  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    deleting: false,
    errorInfo: null,
  });

  const buildDraftRecipeForm = useCallback((prodList, matList) => {
    const firstProd = prodList[0];
    const firstMat = matList[0];
    return {
      id: null,
      product_id: firstProd?.id ? String(firstProd.id) : '',
      product_nama: firstProd?.nama || '',
      product_kategori: firstProd?.kategori || '',
      nama_resep: 'Resep Baru Batik Tulis',
      yield_qty: 1,
      m_target: 0.45,
      m_canting: 2.5,
      u_canting: 150000,
      u_warna: 110000,
      u_lorod: 60000,
      biaya_energi: 70000,
      biaya_kemasan: 40000,
      nilai_perolehan: 1500000,
      nilai_sisa: 150000,
      umur_pakai: 150,
      alokasi_alat: 1,
      items: firstMat
        ? [{ material_id: String(firstMat.id), pemakaian_qty: 2.5, susut_persen: 4, jumlah_celup: 1 }]
        : [],
    };
  }, []);

  const loadData = useCallback(
    async (preferredRecipeId = null, { silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setErrorInfo(null);
      }
      try {
        const [recRes, matRes, prodRes] = await Promise.all([
          api.get('/hpp/recipes'),
          api.get('/materials'),
          api.get('/products'),
        ]);
        const recList = recRes.data.data.recipes || [];
        const matList = matRes.data.data.materials || [];
        const prodList = prodRes.data.data.products || [];
        setRecipes(recList);
        setMaterials(matList);
        setProducts(prodList);

        if (silent) {
          // Pertahankan pilihan pengguna; hanya isi fallback awal bila field masih kosong
          setSelectedProductId((prevId) => {
            if (prevId) return prevId;
            return prodList.length > 0 ? String(prodList[0].id) : '';
          });
          setForm((prev) => {
            if (!prev) return prev;
            if (!prev.product_id && prodList.length > 0) {
              return {
                ...prev,
                product_id: String(prodList[0].id),
                product_nama: prodList[0].nama || '',
                product_kategori: prodList[0].kategori || '',
              };
            }
            return prev;
          });
        } else if (recList.length > 0) {
          const target =
            (preferredRecipeId &&
              recList.find((r) => String(r.id) === String(preferredRecipeId))) ||
            recList[0];
          const normalized = normalizeRecipeToForm(target);
          setSelectedRecipeId(String(target.id));
          setSelectedProductId(normalized.product_id);
          setForm(normalized);
        } else {
          const draft = buildDraftRecipeForm(prodList, matList);
          setSelectedRecipeId('__new__');
          setSelectedProductId(draft.product_id);
          setForm(draft);
        }
      } catch (err) {
        if (!silent) {
          setErrorInfo(extractErrorInfo(err, 'Gagal memuat resep HPP dan master bahan baku.'));
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [buildDraftRecipeForm],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useDataSync(['materials', 'products', 'expenses', 'inventory'], () =>
    loadData(selectedRecipeId, { silent: true }),
  );

  const handleSelectRecipe = (id) => {
    const nextId = String(id || '');
    setSelectedRecipeId(nextId);
    setActionError(null);
    if (nextId === '__new__') {
      const draft = buildDraftRecipeForm(products, materials);
      setSelectedProductId(draft.product_id);
      setForm(draft);
      return;
    }
    const found = recipes.find((r) => String(r.id) === nextId);
    if (found) {
      const normalized = normalizeRecipeToForm(found);
      setSelectedProductId(normalized.product_id);
      setForm(normalized);
    }
  };

  const handleProductChange = (e) => {
    const nextProductId = String(e.target.value || '');
    const matchedProd = products.find((p) => String(p.id) === nextProductId);
    setSelectedProductId(nextProductId);
    setActionError(null);
    setForm((prev) =>
      prev
        ? {
            ...prev,
            product_id: nextProductId,
            product_nama: matchedProd?.nama || prev.product_nama || '',
            product_kategori: matchedProd?.kategori || prev.product_kategori || '',
          }
        : prev,
    );
  };

  const updateItem = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const removeItem = (idx) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const addItem = () => {
    if (materials.length === 0) return;
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          material_id: materials[0].id,
          pemakaian_qty: 1,
          susut_persen: 2,
          jumlah_celup: 1,
        },
      ],
    }));
  };

  const handleSave = async () => {
    const effectiveProductId = String(selectedProductId || form?.product_id || '').trim();
    if (!form || !effectiveProductId || form.items.length === 0) {
      const msg = 'Pilih produk dan pastikan minimal ada 1 bahan baku dalam resep.';
      setActionError({
        code: 'VALIDATION_ERROR',
        message: msg,
        step: 'Pilih produk katalog dan tambahkan minimal 1 bahan baku pada resep.',
      });
      showToast(msg, 'warning');
      return;
    }
    if (Number(form.nilai_sisa || 0) > Number(form.nilai_perolehan || 0)) {
      const msg = 'Nilai sisa (NS) tidak boleh melebihi nilai perolehan alat (NP).';
      setActionError({
        code: 'VALIDATION_ERROR',
        message: msg,
        step: 'Sesuaikan Nilai Sisa agar lebih kecil atau sama dengan Nilai Perolehan Alat.',
      });
      showToast(msg, 'warning');
      return;
    }
    setSaving(true);
    setActionError(null);
    try {
      const payload = {
        product_id: effectiveProductId,
        nama_resep: form.nama_resep,
        yield_qty: Number(form.yield_qty),
        m_target: Number(form.m_target),
        m_canting: Number(form.m_canting),
        u_canting: Number(form.u_canting),
        u_warna: Number(form.u_warna),
        u_lorod: Number(form.u_lorod),
        biaya_energi: Number(form.biaya_energi),
        biaya_kemasan: Number(form.biaya_kemasan),
        nilai_perolehan: Number(form.nilai_perolehan),
        nilai_sisa: Number(form.nilai_sisa),
        umur_pakai: Number(form.umur_pakai),
        alokasi_alat: Number(form.alokasi_alat),
        items: form.items.map((it) => ({
          material_id: String(it.material_id),
          pemakaian_qty: Number(it.pemakaian_qty),
          susut_persen: Number(it.susut_persen),
          jumlah_celup: Number(it.jumlah_celup),
        })),
      };

      if (selectedRecipeId && selectedRecipeId !== '__new__') {
        const res = await api.put(`/hpp/recipes/${selectedRecipeId}`, payload);
        const savedRecipe = res.data?.data?.recipe;
        if (savedRecipe) {
          const normalizedSaved = normalizeRecipeToForm(savedRecipe);
          setSelectedRecipeId(String(savedRecipe.id));
          setSelectedProductId(normalizedSaved.product_id);
          setForm(normalizedSaved);
          setRecipes((prev) =>
            prev.map((r) => (String(r.id) === String(savedRecipe.id) ? savedRecipe : r)),
          );
        }
        showToast('Resep HPP diperbarui beserta produk terkait dan snapshot harga saran terbaru.');
        emitDataUpdated('hpp', { action: 'update_recipe' });
        emitDataUpdated('products', { action: 'update_recipe' });
        emitDataUpdated('inventory', { action: 'update_recipe' });
        await loadData(savedRecipe?.id || selectedRecipeId, { silent: true });
      } else {
        const res = await api.post('/hpp/recipes', payload);
        const savedRecipe = res.data?.data?.recipe;
        if (savedRecipe) {
          const normalizedSaved = normalizeRecipeToForm(savedRecipe);
          setSelectedRecipeId(String(savedRecipe.id));
          setSelectedProductId(normalizedSaved.product_id);
          setForm(normalizedSaved);
          setRecipes((prev) => [savedRecipe, ...prev]);
        }
        showToast('Resep HPP baru berhasil disimpan ke database.');
        emitDataUpdated('hpp', { action: 'create_recipe' });
        emitDataUpdated('products', { action: 'create_recipe' });
        emitDataUpdated('inventory', { action: 'create_recipe' });
        await loadData(savedRecipe?.id || null, { silent: true });
      }
    } catch (err) {
      const info = extractErrorInfo(err, 'Gagal menyimpan resep HPP.');
      setActionError(info);
      showToast(info.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!deleteModal.open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !deleteModal.deleting) {
        setDeleteModal({ open: false, deleting: false, errorInfo: null });
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [deleteModal.open, deleteModal.deleting]);

  const handleConfirmDeleteRecipe = async () => {
    if (!selectedRecipeId || selectedRecipeId === '__new__') return;
    setDeleteModal((prev) => ({ ...prev, deleting: true, errorInfo: null }));
    setActionError(null);
    try {
      const res = await api.delete(`/hpp/recipes/${selectedRecipeId}`);
      const deletedName = res.data?.data?.nama_resep || form?.nama_resep || 'Resep HPP';
      showToast(`Resep "${deletedName}" berhasil dihapus dari database.`);
      setDeleteModal({ open: false, deleting: false, errorInfo: null });
      emitDataUpdated('hpp', { action: 'delete_recipe' });
      emitDataUpdated('products', { action: 'delete_recipe' });
      emitDataUpdated('inventory', { action: 'delete_recipe' });
      await loadData(null);
    } catch (err) {
      const info = extractErrorInfo(err, 'Gagal menghapus resep HPP dari database.');
      setDeleteModal((prev) => ({ ...prev, deleting: false, errorInfo: info }));
      setActionError(info);
      showToast(info.message, 'error');
    }
  };

  const materialsMap = new Map(materials.map((m) => [m.id, m]));
  const calc = form ? computeLocalHpp(form, materialsMap) : null;

  return (
    <AppShell>
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-0.5">
            <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
              Biaya Produksi Atelier · Azrya Batik
            </span>
            <span className="px-2 py-0.5 rounded border border-success/25 bg-success-container text-on-success-container dark:border-green-700/50 dark:bg-green-950/70 dark:text-green-200 font-mono text-[11px] font-medium">
              Golden-Test Validated
            </span>
          </div>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-semibold tracking-tight">
            Kalkulator HPP Dinamis Batik Tulis
          </h1>
          <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Formula: <code className="font-mono text-[12px] bg-light-surface-container-low dark:bg-dark-surface-container-low px-1.5 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant">HPP_unit = (BB + TKL + BOP) / Yield</code> &amp;{' '}
            <code className="font-mono text-[12px] bg-light-surface-container-low dark:bg-dark-surface-container-low px-1.5 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant">Harga Saran = HPP_unit / (1 - m_target)</code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Pilih resep HPP"
            value={String(selectedRecipeId || '')}
            onChange={(e) => handleSelectRecipe(e.target.value)}
            className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface px-3 py-2 font-label text-[13px] font-medium"
          >
            {recipes.map((r) => (
              <option key={String(r.id)} value={String(r.id)}>
                {r.nama_resep}
              </option>
            ))}
            <option value="__new__">+ Buat Resep Baru</option>
          </select>
          {isOwner && selectedRecipeId && selectedRecipeId !== '__new__' && (
            <button
              type="button"
              onClick={() => setDeleteModal({ open: true, deleting: false, errorInfo: null })}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-error/35 dark:border-dark-error/35 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container px-3.5 py-2 font-label text-[13px] font-medium hover:opacity-90 active:scale-[0.985] transition-[opacity,transform] duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
              <span>Hapus Resep</span>
            </button>
          )}
        </div>
      </header>

      {actionError && (
        <ErrorState
          code={actionError.code}
          message={actionError.message}
          step={actionError.step}
        />
      )}

      {loading && <LoadingState label="Memuat resep HPP dan harga WMA bahan baku..." />}
      {!loading && errorInfo && (
        <ErrorState
          code={errorInfo.code}
          message={errorInfo.message}
          step={errorInfo.step}
          onRetry={loadData}
        />
      )}

      {!loading && !errorInfo && form && calc && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Form Sections */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {/* Metadata Resep */}
            <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[12px] font-semibold">Nama Resep Produksi</span>
                <input
                  type="text"
                  value={form.nama_resep}
                  onChange={(e) => setForm((p) => ({ ...p, nama_resep: e.target.value }))}
                  className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
                />
              </label>
              <div className="flex flex-col gap-1">
                <label htmlFor="hpp-product-select" className="font-label text-[12px] font-semibold">
                  Produk Katalog Terkait
                </label>
                <select
                  id="hpp-product-select"
                  value={String(selectedProductId || '')}
                  onChange={handleProductChange}
                  className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface px-3 py-2 text-[14px]"
                >
                  {!selectedProductId && (
                    <option value="" disabled>
                      Pilih produk katalog...
                    </option>
                  )}
                  {selectedProductId &&
                    !products.some((p) => String(p.id) === String(selectedProductId)) && (
                      <option value={String(selectedProductId)}>
                        {form.product_nama || `Produk (${selectedProductId})`}
                      </option>
                    )}
                  {products.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {p.nama}
                    </option>
                  ))}
                </select>
                {(() => {
                  const selectedProd = products.find(
                    (p) => String(p.id) === String(selectedProductId),
                  );
                  return selectedProd ? (
                    <span className="font-body text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      Kode: {selectedProd.kode_produk} | Kategori: {selectedProd.kategori}
                    </span>
                  ) : null;
                })()}
              </div>
            </article>

            {/* 1. Biaya Bahan Baku (BB) - Kartu per bahan agar select WMA tidak bertumpuk */}
            <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-4">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
                <div>
                  <h2 className="font-headline text-[18px] font-semibold">1. Biaya Bahan Baku (BB)</h2>
                  <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Formula per bahan: Qty Pakai x (1 + Susut%) x Celup x Harga WMA
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-label text-[14px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                    Subtotal: {formatRupiah(calc.bb)}
                  </span>
                  <button
                    type="button"
                    onClick={addItem}
                    className="min-h-[40px] px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-[12px] font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                  >
                    + Tambah Bahan
                  </button>
                </div>
              </header>

              <div className="flex flex-col gap-3">
                {calc.itemCosts.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <label className="flex flex-col gap-1 flex-1 min-w-0">
                        <span className="font-label text-[12px] font-semibold">
                          Bahan Baku #{idx + 1} (Harga WMA Aktif)
                        </span>
                        <select
                          value={item.material_id}
                          onChange={(e) => updateItem(idx, { material_id: e.target.value })}
                          className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container px-3 py-2 text-[13px] font-medium"
                        >
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nama} ({formatRupiah(m.harga_rata_rata_tertimbang)} / {m.satuan})
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex items-end justify-between sm:justify-end gap-2 shrink-0">
                        <div className="flex flex-col items-start sm:items-end">
                          <span className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Biaya Bahan
                          </span>
                          <span className="font-headline text-[16px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                            {formatRupiah(item.biaya)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          aria-label={`Hapus bahan ${item.nama}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container dark:hover:bg-dark-error-container"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px] tabular-nums">
                      <div className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Harga WMA / {item.satuan || 'unit'}
                        </span>
                        <div className="min-h-[42px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2.5 font-semibold">
                          {formatRupiah(item.harga_wma)}
                        </div>
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-semibold">
                          Qty Pakai ({item.satuan || 'unit'})
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.pemakaian_qty}
                          onChange={(e) =>
                            updateItem(idx, { pemakaian_qty: Number(e.target.value) || 0 })
                          }
                          className="min-h-[42px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-semibold">Susut (%)</span>
                        <input
                          type="number"
                          min="0"
                          max="99"
                          step="0.5"
                          value={item.susut_persen}
                          onChange={(e) =>
                            updateItem(idx, { susut_persen: Number(e.target.value) || 0 })
                          }
                          className="min-h-[42px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-semibold">Jumlah Celup</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={item.jumlah_celup}
                          onChange={(e) =>
                            updateItem(idx, { jumlah_celup: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className="min-h-[42px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </article>

            {/* 2. Tenaga Kerja Langsung (TKL) */}
            <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-3">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div>
                  <h2 className="font-headline text-[18px] font-semibold">2. Tenaga Kerja Langsung (TKL)</h2>
                  <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    ({formatNumber(form.m_canting, 1)} m x {formatRupiah(form.u_canting)}) + {formatRupiah(form.u_warna)} + {formatRupiah(form.u_lorod)}
                  </p>
                </div>
                <span className="font-label text-[14px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                  Subtotal: {formatRupiah(calc.tkl)}
                </span>
              </header>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[13px] tabular-nums">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Panjang Nyanting (m_canting)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={form.m_canting}
                    onChange={(e) => setForm((p) => ({ ...p, m_canting: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Upah / m (u_canting)</span>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.u_canting}
                    onChange={(e) => setForm((p) => ({ ...p, u_canting: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Upah Pewarnaan (u_warna)</span>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.u_warna}
                    onChange={(e) => setForm((p) => ({ ...p, u_warna: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Upah Ngelorod (u_lorod)</span>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.u_lorod}
                    onChange={(e) => setForm((p) => ({ ...p, u_lorod: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
              </div>
            </article>

            {/* 3. BOP & Yield */}
            <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-3">
              <header className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <h2 className="font-headline text-[18px] font-semibold">
                  3. Biaya Overhead Pabrik (BOP) &amp; Yield
                </h2>
                <span className="font-label text-[14px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                  Subtotal: {formatRupiah(calc.bop)}
                </span>
              </header>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[13px] tabular-nums">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Nilai Perolehan Alat (NP)</span>
                  <input
                    type="number"
                    min="0"
                    step="10000"
                    value={form.nilai_perolehan}
                    onChange={(e) => setForm((p) => ({ ...p, nilai_perolehan: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Nilai Sisa (NS)</span>
                  <input
                    type="number"
                    min="0"
                    step="10000"
                    value={form.nilai_sisa}
                    onChange={(e) => setForm((p) => ({ ...p, nilai_sisa: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Umur Pakai (UP batch)</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.umur_pakai}
                    onChange={(e) => setForm((p) => ({ ...p, umur_pakai: Math.max(1, Number(e.target.value) || 1) }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Alokasi Alat (a)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={form.alokasi_alat}
                    onChange={(e) => setForm((p) => ({ ...p, alokasi_alat: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Energi (Gas/Listrik/Air)</span>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.biaya_energi}
                    onChange={(e) => setForm((p) => ({ ...p, biaya_energi: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Kemasan Box &amp; Label</span>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={form.biaya_kemasan}
                    onChange={(e) => setForm((p) => ({ ...p, biaya_kemasan: Number(e.target.value) || 0 }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Yield (Output Layak)</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.yield_qty}
                    onChange={(e) => setForm((p) => ({ ...p, yield_qty: Math.max(1, Number(e.target.value) || 1) }))}
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2"
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Penyusutan Alat</span>
                  <div className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2.5 font-semibold">
                    {formatRupiah(calc.penyusutan_alat)}
                  </div>
                </div>
              </div>
              {calc.invalid_depreciation && (
                <p className="font-body text-[12px] text-light-error dark:text-dark-error font-semibold" role="alert">
                  Nilai Sisa (NS) tidak boleh melebihi Nilai Perolehan Alat (NP).
                </p>
              )}
            </article>
          </div>

            {/* Right: Deep Forest Summary */}
          <aside className="lg:col-span-4 bg-deep-forest text-on-deep-forest border border-white/10 rounded-md p-6 flex flex-col gap-5 sticky top-6 shadow-[0_12px_28px_rgba(4,47,46,0.18)]">
            <div className="flex flex-col gap-2">
              <span className="font-mono text-[12px] text-white/75">
                Total HPP per Unit (Yield {formatNumber(form.yield_qty, 0)})
              </span>
              <p className="font-headline text-[30px] lg:text-[34px] font-semibold tracking-tight tabular-nums leading-none">
                {formatRupiah(calc.hpp_unit)}
              </p>
              <div className="w-full h-2.5 rounded-sm overflow-hidden flex bg-deep-emerald mt-1">
                <div
                  className="bg-emerald-300 h-full transition-[width] duration-surface-enter ease-azrya"
                  style={{ width: `${calc.bb_pct}%` }}
                  title={`BB ${formatPercent(calc.bb_pct)}`}
                />
                <div
                  className="bg-amber-300 h-full transition-[width] duration-surface-enter ease-azrya"
                  style={{ width: `${calc.tkl_pct}%` }}
                  title={`TKL ${formatPercent(calc.tkl_pct)}`}
                />
                <div
                  className="bg-sky-300 h-full transition-[width] duration-surface-enter ease-azrya"
                  style={{ width: `${Math.max(0, calc.bop_pct)}%` }}
                  title={`BOP ${formatPercent(calc.bop_pct)}`}
                />
              </div>
              <span className="font-mono text-[11.5px] text-white/75 tabular-nums">
                BB {formatPercent(calc.bb_pct)} | TKL {formatPercent(calc.tkl_pct)} | BOP {formatPercent(calc.bop_pct)}
              </span>
            </div>

            <div className="rounded bg-deep-emerald/80 p-4 flex flex-col gap-3 border border-white/10">
              <div className="flex items-center justify-between">
                <span className="font-label text-[13px] font-medium">Target Margin (m_target)</span>
                <span className="font-headline text-[18px] font-semibold tabular-nums">
                  {Math.round(Number(form.m_target) * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Target Margin Persen"
                min="15"
                max="65"
                value={Math.round(Number(form.m_target) * 100)}
                onChange={(e) => setForm((p) => ({ ...p, m_target: Number(e.target.value) / 100 }))}
                className="w-full accent-sogan-gold cursor-pointer"
              />
              <div className="pt-2.5 border-t border-white/10 flex flex-col gap-1 tabular-nums">
                <span className="font-body text-[12px] text-white/75">Harga Jual Disarankan</span>
                <span className="font-headline text-[26px] font-semibold tracking-tight leading-tight">
                  {formatRupiah(calc.harga_saran)}
                </span>
                <span className="font-mono text-[12px] text-amber-300">
                  Laba per Unit: {formatRupiah(calc.laba_per_unit)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded bg-light-primary text-light-on-primary px-4 py-2.5 font-label text-[14px] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-light-secondary active:scale-[0.985] disabled:opacity-60 transition-[background-color,transform] duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
              <span>{saving ? 'Menyimpan Resep...' : 'Simpan Resep ke hpp_recipes'}</span>
            </button>
          </aside>
        </div>
      )}

      {deleteModal.open && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-recipe-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteModal.deleting) {
              setDeleteModal({ open: false, deleting: false, errorInfo: null });
            }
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
                <h2 id="confirm-delete-recipe-title" className="font-headline text-[19px] font-bold">
                  Hapus Resep HPP?
                </h2>
              </div>
              <button
                type="button"
                disabled={deleteModal.deleting}
                onClick={() => setDeleteModal({ open: false, deleting: false, errorInfo: null })}
                aria-label="Tutup konfirmasi hapus resep HPP"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
              </button>
            </div>

            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-1.5 text-[13px]">
              <span className="font-title text-[14px] font-semibold">{form?.nama_resep}</span>
              <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Menghapus resep ini akan menghapus seluruh komposisi bahan pada <code className="font-mono">hpp_recipe_items</code> dan menyegarkan snapshot HPP produk terkait.
              </p>
            </div>

            {deleteModal.errorInfo && (
              <ErrorState
                code={deleteModal.errorInfo.code}
                message={deleteModal.errorInfo.message}
                step={deleteModal.errorInfo.step}
              />
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={deleteModal.deleting}
                onClick={() => setDeleteModal({ open: false, deleting: false, errorInfo: null })}
                className="min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-4 py-2 font-label text-[13px] font-semibold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleteModal.deleting}
                onClick={handleConfirmDeleteRecipe}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded bg-light-error text-light-on-error dark:bg-dark-error dark:text-dark-on-error px-4 py-2 font-label text-[13px] font-semibold hover:opacity-90 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                <span>{deleteModal.deleting ? 'Menghapus Resep...' : 'Ya, Hapus Permanen'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
