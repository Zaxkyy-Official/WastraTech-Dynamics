import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../../hooks/useToast';
import { isRequestCanceled } from '../../services/apiClient';
import { listMaterials, listProducts, type Material } from '../../services/masterDataService';
import {
  calculateHppPreview,
  createHppRecipe,
  deleteHppRecipe,
  hppConflictRecipeId,
  hppErrorMessage,
  hppFieldErrors,
  listHppRecipes,
  updateHppRecipe,
  type HppCalculatePayload,
  type HppCalculateResult,
  type HppRecipeDTO,
  type HppRecipePayload,
} from '../../services/hppService';
import type { Product } from '../../types/api';
import { emitDataSync } from '../inventory/dataSync';

export const AUTO_RECALC_DEBOUNCE_MS = 350;

export interface HppFormItem {
  key: string;
  materialId: string;
  pemakaian: string;
  susutPct: string;
  celup: string;
}

export interface HppFormState {
  productId: string;
  namaResep: string;
  yieldQty: string;
  marginPct: string;
  mCanting: string;
  uCanting: string;
  uWarna: string;
  uLorod: string;
  biayaEnergi: string;
  biayaKemasan: string;
  nilaiPerolehan: string;
  nilaiSisa: string;
  umurPakai: string;
  alokasiAlat: string;
  items: HppFormItem[];
}

export type HppFieldErrors = Record<string, string>;

export const EMPTY_FORM: HppFormState = {
  productId: '',
  namaResep: '',
  yieldQty: '1',
  marginPct: '35',
  mCanting: '0',
  uCanting: '0',
  uWarna: '0',
  uLorod: '0',
  biayaEnergi: '0',
  biayaKemasan: '0',
  nilaiPerolehan: '0',
  nilaiSisa: '0',
  umurPakai: '1',
  alokasiAlat: '1',
  items: [],
};

let itemSeq = 0;
export function newItemKey(): string {
  itemSeq += 1;
  return `item-${itemSeq}`;
}

export function num(value: string | number | undefined | null): number {
  const parsed = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formFromRecipe(recipe: HppRecipeDTO): HppFormState {
  return {
    productId: recipe.product_id,
    namaResep: recipe.nama_resep,
    yieldQty: String(recipe.yield_qty ?? 1),
    marginPct: String(Math.round(Number(recipe.m_target ?? 0.35) * 100)),
    mCanting: String(recipe.m_canting ?? 0),
    uCanting: String(recipe.u_canting ?? 0),
    uWarna: String(recipe.u_warna ?? 0),
    uLorod: String(recipe.u_lorod ?? 0),
    biayaEnergi: String(recipe.biaya_energi ?? 0),
    biayaKemasan: String(recipe.biaya_kemasan ?? 0),
    nilaiPerolehan: String(recipe.nilai_perolehan ?? 0),
    nilaiSisa: String(recipe.nilai_sisa ?? 0),
    umurPakai: String(recipe.umur_pakai ?? 1),
    alokasiAlat: String(recipe.alokasi_alat ?? 0),
    items: (recipe.items || []).map((item) => ({
      key: newItemKey(),
      materialId: item.material_id,
      pemakaian: String(item.pemakaian_qty ?? 0),
      susutPct: String(item.susut_persen ?? 0),
      celup: String(item.jumlah_celup ?? 1),
    })),
  };
}

export function payloadFromForm(form: HppFormState): HppCalculatePayload {
  return {
    items: form.items.map((item) => ({
      material_id: item.materialId,
      pemakaian_qty: num(item.pemakaian),
      susut_persen: num(item.susutPct),
      jumlah_celup: Math.max(1, Math.round(num(item.celup))),
    })),
    m_canting: num(form.mCanting),
    u_canting: num(form.uCanting),
    u_warna: num(form.uWarna),
    u_lorod: num(form.uLorod),
    biaya_energi: num(form.biayaEnergi),
    biaya_kemasan: num(form.biayaKemasan),
    nilai_perolehan: num(form.nilaiPerolehan),
    nilai_sisa: num(form.nilaiSisa),
    umur_pakai: num(form.umurPakai),
    alokasi_alat: num(form.alokasiAlat),
    yield_qty: num(form.yieldQty),
    m_target: num(form.marginPct) / 100,
  };
}

/** Validasi klien yang mencerminkan aturan server (§10.7): angka, margin, NS<=NP, kelengkapan bahan. */
export function validateHppForm(form: HppFormState): { errors: HppFieldErrors; firstField: string | null } {
  const errors: HppFieldErrors = {};
  const payload = payloadFromForm(form);

  if (payload.yield_qty <= 0) errors.yield_qty = 'Yield harus lebih besar dari 0.';
  if (payload.m_target < 0 || payload.m_target > 0.95) {
    errors.m_target = 'Margin target harus di antara 0 dan 0,95.';
  }
  if (payload.umur_pakai <= 0) errors.umur_pakai = 'Umur pakai alat harus lebih besar dari 0.';
  if (payload.nilai_perolehan < 0 || payload.nilai_sisa < 0) {
    errors.nilai_perolehan = 'Nilai perolehan dan nilai sisa tidak boleh negatif.';
  } else if (payload.nilai_sisa > payload.nilai_perolehan) {
    errors.nilai_sisa = 'Nilai sisa (NS) tidak boleh melebihi nilai perolehan alat (NP).';
  }
  if (payload.items.length === 0) errors.items = 'Minimal 1 bahan pada resep.';

  payload.items.forEach((item, index) => {
    if (!item.material_id) errors[`items.${index}.material_id`] = 'Pilih bahan baku terdaftar.';
    if (item.pemakaian_qty < 0) errors[`items.${index}.pemakaian_qty`] = 'Pemakaian bahan tidak boleh negatif.';
    if (item.susut_persen < 0 || item.susut_persen > 99.99) {
      errors[`items.${index}.susut_persen`] = 'Susut bahan harus di antara 0 dan 99,99%.';
    }
  });

  return { errors, firstField: Object.keys(errors)[0] || null };
}

export function validateHppForSave(form: HppFormState): { errors: HppFieldErrors; firstField: string | null } {
  const base = validateHppForm(form);
  const errors: HppFieldErrors = { ...base.errors };
  if (!form.productId) errors.product_id = 'Produk tujuan wajib dipilih.';
  const nama = form.namaResep.trim();
  if (nama.length < 2 || nama.length > 160) errors.nama_resep = 'Nama resep harus 2–160 karakter.';
  return { errors, firstField: base.firstField || Object.keys(errors)[0] || null };
}

function focusIdFor(field: string): string {
  const itemMatch = /^items\.(\d+)\.(\w+)$/.exec(field);
  if (itemMatch) return `hpp-item-${itemMatch[1]}-${itemMatch[2]}`;
  return `hpp-${field}`;
}

function focusField(field: string | null): void {
  if (!field || typeof document === 'undefined') return;
  document.getElementById(focusIdFor(field))?.focus();
}

export function serializeHppForm(form: HppFormState): string {
  return JSON.stringify(form);
}

const NAV_GUARD_SELECTOR =
  'aside[aria-label^="Sidebar"] button, nav[aria-label="Navigasi utama aplikasi"] button, nav[aria-label="Navigasi cepat seluler"] button, header button, header a';


export function useHppFeature() {
  const { showToast } = useToast();

  const [recipes, setRecipes] = useState<HppRecipeDTO[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [form, setForm] = useState<HppFormState>(EMPTY_FORM);
  const [baseline, setBaseline] = useState<string>(serializeHppForm(EMPTY_FORM));
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [result, setResult] = useState<HppCalculateResult | null>(null);
  const [calcError, setCalcError] = useState('');
  const [calcAt, setCalcAt] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<HppFieldErrors>({});
  const [saveError, setSaveError] = useState('');
  const [conflictRecipeId, setConflictRecipeId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HppRecipeDTO | null>(null);
  const [unsavedPrompt, setUnsavedPrompt] = useState<{ label: string } | null>(null);
  const [openSections, setOpenSections] = useState({ section1: true, section2: true, section3: true });

  const pendingActionRef = useRef<(() => void) | null>(null);
  const pendingNavRef = useRef<HTMLElement | null>(null);
  const isDirty = useMemo(() => serializeHppForm(form) !== baseline, [form, baseline]);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const materialById = useMemo(() => {
    const map = new Map<string, Material>();
    for (const material of materials) map.set(material.id, material);
    return map;
  }, [materials]);

  const loadRecipeForm = useCallback((recipe: HppRecipeDTO) => {
    const next = formFromRecipe(recipe);
    setForm(next);
    setEditingRecipeId(recipe.id);
    setBaseline(serializeHppForm(next));
    setFieldErrors({});
    setSaveError('');
    setConflictRecipeId(null);
    setResult(
      recipe.breakdown
        ? { hpp_unit: recipe.breakdown.hpp_unit, harga_saran: recipe.breakdown.harga_saran, breakdown: recipe.breakdown }
        : null
    );
  }, []);

  const fetchRecipes = useCallback(
    async (signal?: AbortSignal) => {
      const list = await listHppRecipes(signal);
      if (signal?.aborted) return list;
      setRecipes(list);
      return list;
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);
    Promise.all([
      fetchRecipes(controller.signal),
      listProducts({ limit: 200, sort: 'nama' }, controller.signal),
      listMaterials({ limit: 200, sort: 'nama' }, controller.signal),
    ])
      .then(([list, productPage, materialPage]) => {
        if (controller.signal.aborted) return;
        setProducts(productPage.items);
        setMaterials(materialPage.items);
        if (list.length > 0) loadRecipeForm(list[0]);
      })
      .catch((error) => {
        if (controller.signal.aborted || isRequestCanceled(error)) return;
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [fetchRecipes, loadRecipeForm]);

  const payload = useMemo(() => payloadFromForm(form), [form]);
  const payloadKey = useMemo(() => JSON.stringify(payload), [payload]);
  const validation = useMemo(() => validateHppForm(form), [form]);

  // Auto-recalc ke server (debounce) — server tetap sumber kebenaran angka HPP.
  useEffect(() => {
    if (!validation.firstField) {
      setCalcError('');
    } else {
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsCalculating(true);
      calculateHppPreview(payload, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          setResult(next);
          setCalcError('');
          setCalcAt(new Date().toLocaleTimeString('id-ID'));
        })
        .catch((error) => {
          if (controller.signal.aborted || isRequestCanceled(error)) return;
          setCalcError(hppErrorMessage(error));
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsCalculating(false);
        });
    }, AUTO_RECALC_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [payloadKey, validation.firstField]);

  const completeness = useMemo(() => {
    const hasItems = payload.items.length > 0;
    const section1 =
      Boolean(form.productId) &&
      form.namaResep.trim().length >= 2 &&
      payload.yield_qty > 0 &&
      hasItems &&
      payload.items.every((item) => Boolean(item.material_id));
    const laborTotal =
      payload.m_canting + payload.u_canting + payload.u_warna + payload.u_lorod + payload.biaya_energi + payload.biaya_kemasan;
    const section2 = laborTotal > 0;
    const section3 =
      payload.nilai_perolehan > 0 &&
      payload.umur_pakai > 0 &&
      payload.nilai_sisa <= payload.nilai_perolehan &&
      payload.m_target >= 0 &&
      payload.m_target <= 0.95;
    return { section1, section2, section3 };
  }, [form.productId, form.namaResep, payload]);


  const unsavedPromptRef = useRef(unsavedPrompt);
  unsavedPromptRef.current = unsavedPrompt;

  const requestGuarded = useCallback((label: string, action: () => void) => {
    if (!isDirtyRef.current) {
      action();
      return;
    }
    pendingActionRef.current = action;
    pendingNavRef.current = null;
    setUnsavedPrompt({ label });
  }, []);

  const stayHere = useCallback(() => {
    pendingActionRef.current = null;
    pendingNavRef.current = null;
    setUnsavedPrompt(null);
  }, []);

  const leaveWithoutSaving = useCallback(() => {
    const action = pendingActionRef.current;
    const navElement = pendingNavRef.current;
    pendingActionRef.current = null;
    pendingNavRef.current = null;
    setUnsavedPrompt(null);
    setBaseline(serializeHppForm(form));
    isDirtyRef.current = false;
    if (action) {
      action();
    } else if (navElement) {
      window.setTimeout(() => navElement.click(), 0);
    }
  }, [form]);

  // UX-R10: peringatan tutup tab/reload saat form dirty.
  useEffect(() => {
    if (!isDirty) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // UX-R10: tahan klik navigasi sidebar/navbar selama form dirty (BrowserRouter tanpa data-router blocker).
  useEffect(() => {
    if (!isDirty) return undefined;
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const navElement = target?.closest<HTMLElement>(NAV_GUARD_SELECTOR);
      if (!navElement || unsavedPromptRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      pendingActionRef.current = null;
      pendingNavRef.current = navElement;
      setUnsavedPrompt({ label: 'Pindah halaman' });
    };
    document.addEventListener('click', handler, true);
    return () => document.removeEventListener('click', handler, true);
  }, [isDirty]);

  const switchRecipe = useCallback(
    (recipeId: string) => {
      const next = recipes.find((recipe) => recipe.id === recipeId);
      if (!next || next.id === editingRecipeId) return;
      requestGuarded(`Memuat resep "${next.nama_resep}"`, () => {
        loadRecipeForm(next);
        showToast(`Resep "${next.nama_resep}" dimuat.`, 'success', 2500);
      });
    },
    [editingRecipeId, loadRecipeForm, recipes, requestGuarded, showToast]
  );

  const startNewRecipe = useCallback(() => {
    requestGuarded('Membuat resep baru', () => {
      const next: HppFormState = {
        ...EMPTY_FORM,
        items: [{ key: newItemKey(), materialId: '', pemakaian: '1', susutPct: '0', celup: '1' }],
      };
      setForm(next);
      setEditingRecipeId(null);
      setBaseline(serializeHppForm(next));
      setResult(null);
      setFieldErrors({});
      setSaveError('');
      setConflictRecipeId(null);
    });
  }, [requestGuarded]);

  const updateField = useCallback(<K extends keyof HppFormState>(key: K, value: HppFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
  }, []);

  const updateItem = useCallback((index: number, field: keyof HppFormItem, value: string) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    }));
    const serverField = field === 'materialId' ? 'material_id' : field === 'pemakaian' ? 'pemakaian_qty' : field === 'susutPct' ? 'susut_persen' : 'jumlah_celup';
    const key = `items.${index}.${serverField}`;
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const addItem = useCallback(() => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, { key: newItemKey(), materialId: '', pemakaian: '1', susutPct: '0', celup: '1' }],
    }));
  }, []);

  const removeItem = useCallback((index: number) => {
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  }, []);

  const toggleSection = useCallback((section: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }));
  }, []);

  const handleManualRecalculate = useCallback(async () => {
    if (validation.firstField) {
      setFieldErrors(validation.errors);
      focusField(validation.firstField);
      showToast(validation.errors[validation.firstField], 'error');
      return;
    }
    setIsCalculating(true);
    try {
      const next = await calculateHppPreview(payload);
      setResult(next);
      setCalcError('');
      setCalcAt(new Date().toLocaleTimeString('id-ID'));
      showToast('Kalkulasi HPP berhasil diperbarui dari server.', 'success', 2500);
    } catch (error) {
      setCalcError(hppErrorMessage(error));
      showToast(hppErrorMessage(error), 'error', 6000);
    } finally {
      setIsCalculating(false);
    }
  }, [payload, showToast, validation]);


  const handleSave = useCallback(async () => {
    const check = validateHppForSave(form);
    setFieldErrors(check.errors);
    setSaveError('');
    setConflictRecipeId(null);
    if (check.firstField) {
      focusField(check.firstField);
      showToast(check.errors[check.firstField], 'error', 4500);
      return;
    }

    const recipePayload: HppRecipePayload = {
      ...payloadFromForm(form),
      product_id: form.productId,
      nama_resep: form.namaResep.trim(),
    };

    setIsSaving(true);
    try {
      const saved = editingRecipeId
        ? await updateHppRecipe(editingRecipeId, recipePayload)
        : await createHppRecipe(recipePayload);
      const list = await fetchRecipes();
      const fresh = list.find((recipe) => recipe.id === saved.recipe.id) || saved.recipe;
      loadRecipeForm(fresh);
      setResult({ hpp_unit: saved.breakdown.hpp_unit, harga_saran: saved.breakdown.harga_saran, breakdown: saved.breakdown });
      showToast(
        editingRecipeId ? 'Resep HPP berhasil diperbarui.' : 'Resep HPP baru berhasil disimpan.',
        'success'
      );
      emitDataSync(['hpp', 'products']);
    } catch (error) {
      const mapped: HppFieldErrors = {};
      for (const item of hppFieldErrors(error)) mapped[item.field] = item.message;
      setFieldErrors(mapped);
      setSaveError(hppErrorMessage(error));
      const conflictId = hppConflictRecipeId(error);
      if (conflictId) setConflictRecipeId(conflictId);
      if (Object.keys(mapped).length > 0) focusField(Object.keys(mapped)[0]);
      showToast(hppErrorMessage(error), 'error', 6000);
    } finally {
      setIsSaving(false);
    }
  }, [editingRecipeId, fetchRecipes, form, loadRecipeForm, showToast]);

  const requestDelete = useCallback(
    (recipe: HppRecipeDTO) => {
      if (isDirtyRef.current) {
        pendingActionRef.current = () => setDeleteTarget(recipe);
        setUnsavedPrompt({ label: `Menghapus resep "${recipe.nama_resep}"` });
        return;
      }
      setDeleteTarget(recipe);
    },
    []
  );

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const removed = await deleteHppRecipe(deleteTarget.id);
      const list = await fetchRecipes();
      setDeleteTarget(null);
      if (list.length > 0) {
        loadRecipeForm(list[0]);
      } else {
        const blank: HppFormState = {
          ...EMPTY_FORM,
          items: [{ key: newItemKey(), materialId: '', pemakaian: '1', susutPct: '0', celup: '1' }],
        };
        setForm(blank);
        setEditingRecipeId(null);
        setBaseline(serializeHppForm(blank));
        setResult(null);
      }
      showToast(`Resep "${removed.nama_resep}" berhasil dihapus.`, 'success');
      emitDataSync(['hpp', 'products']);
    } catch (error) {
      setDeleteTarget(null);
      showToast(hppErrorMessage(error), 'error', 6000);
    } finally {
      setIsDeleting(false);
    }
  }, [deleteTarget, fetchRecipes, loadRecipeForm, showToast]);

  const openConflictRecipe = useCallback(() => {
    if (!conflictRecipeId) return;
    const target = recipes.find((recipe) => recipe.id === conflictRecipeId);
    setConflictRecipeId(null);
    if (!target) {
      showToast('Resep eksisting tidak ditemukan. Muat ulang daftar resep.', 'error', 5000);
      return;
    }
    requestGuarded(`Memuat resep "${target.nama_resep}"`, () => loadRecipeForm(target));
  }, [conflictRecipeId, loadRecipeForm, recipes, requestGuarded, showToast]);

  const zeroWmaItems = useMemo(
    () =>
      form.items
        .map((item) => materialById.get(item.materialId))
        .filter((material): material is Material => material !== undefined)
        .filter((material) => Number(material.harga_rata_rata_tertimbang) === 0)
        .map((material) => material.nama),
    [form.items, materialById]
  );

  const activeRecipe = useMemo(
    () => recipes.find((recipe) => recipe.id === editingRecipeId) || null,
    [editingRecipeId, recipes]
  );

  return {
    recipes,
    products,
    materials,
    materialById,
    form,
    activeRecipe,
    editingRecipeId,
    result,
    calcError,
    calcAt,
    isCalculating,
    isLoading,
    loadError,
    isSaving,
    isDeleting,
    fieldErrors,
    saveError,
    conflictRecipeId,
    deleteTarget,
    unsavedPrompt,
    openSections,
    completeness,
    isDirty,
    zeroWmaItems,
    toggleSection,
    switchRecipe,
    startNewRecipe,
    updateField,
    updateItem,
    addItem,
    removeItem,
    handleManualRecalculate,
    handleSave,
    requestDelete,
    handleDelete,
    openConflictRecipe,
    stayHere,
    leaveWithoutSaving,
    setDeleteTarget,
    retryLoad: useCallback(() => {
      setIsLoading(true);
      setLoadError(null);
      fetchRecipes()
        .then((list) => {
          if (list.length > 0) loadRecipeForm(list[0]);
        })
        .catch((error) => setLoadError(error))
        .finally(() => setIsLoading(false));
    }, [fetchRecipes, loadRecipeForm]),
  };
}

