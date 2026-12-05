import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppShell from '../components/AppShell';
import ExpenseHistoryFilters from '../components/ExpenseHistoryFilters';
import { ConfirmDeleteExpenseModal, EditExpenseModal, ExpenseDetailModal } from '../components/ExpenseModals';
import { EmptyState, ErrorState, LoadingState } from '../components/StatePanel';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api, { extractErrorInfo } from '../lib/api';
import { emitDataUpdated, useDataSync } from '../lib/dataSync';
import { formatDateId, formatNumber, formatRupiah, toLocalDateInputValue } from '../lib/format';

const STANDARD_EXPENSE_CATEGORIES = [
  { value: 'bahan_baku', label: 'Bahan Baku (Mori/Malam/Pewarna)' },
  { value: 'alat_canting', label: 'Alat Produksi (Canting/Wajan)' },
  { value: 'kemasan', label: 'Kemasan & Pelabelan Produk' },
  { value: 'operasional', label: 'Energi & Operasional' },
  { value: 'tenaga_kerja', label: 'Tenaga Kerja Lepas' },
];

const STANDARD_MATERIAL_CATEGORIES = [
  'kain_mori',
  'lilin_malam',
  'pewarna',
  'canting',
  'kemasan',
  'operasional',
  'tenaga_kerja',
];

function normalizeSlugClient(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function formatCategoryLabel(slug) {
  const found = STANDARD_EXPENSE_CATEGORIES.find((c) => c.value === slug);
  if (found) return found.label;
  return String(slug || 'operasional')
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export default function OcrExpensesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isOwner = user?.role === 'owner';

  const [materials, setMaterials] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);

  const [manualMode, setManualMode] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('/samples/nota-contoh.png');
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ocrError, setOcrError] = useState(null);
  const [checkingAi, setCheckingAi] = useState(false);
  const [aiHealth, setAiHealth] = useState({
    checked: false,
    reachable: false,
    url: 'http://127.0.0.1:8000',
  });

  const [ocrMeta, setOcrMeta] = useState({
    ocr_log_id: null,
    confidence: 82.0,
    perlu_verifikasi: true,
    is_fallback: false,
    fallback_reason: null,
    preprocessing_steps: ['Auto-orient', 'Grayscale', 'Denoise', 'Kontras & Threshold', 'Resize (<=1600px)'],
    elapsed_ms: 0,
    code: 'OCR_LOW_CONFIDENCE',
  });

  const [toko, setToko] = useState('');
  const [tanggal, setTanggal] = useState(() => toLocalDateInputValue(new Date()));
  const [kategori, setKategori] = useState('bahan_baku');
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [allowZeroTotal, setAllowZeroTotal] = useState(false);
  const [recentSavedId, setRecentSavedId] = useState(null);
  const [showAllExpenses, setShowAllExpenses] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterSumber, setFilterSumber] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterKategori, setFilterKategori] = useState('all');
  const [filterDatePreset, setFilterDatePreset] = useState('all');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [availableCategories, setAvailableCategories] = useState([]);
  const [filteringExpenses, setFilteringExpenses] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const fetchSeqRef = useRef(0);
  const didMountFilterRef = useRef(false);
  const [detailModal, setDetailModal] = useState({ open: false, expense: null });
  const [editModal, setEditModal] = useState({ open: false, expense: null });
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    expense: null,
    deleting: false,
    errorInfo: null,
  });
  const [items, setItems] = useState([
    {
      material_id: '',
      nama_bahan: '',
      kategori_bahan: 'bahan_baku',
      qty: 1,
      satuan: 'pcs',
      harga_satuan: 0,
      confidence: 100,
      perlu_verifikasi: false,
    },
  ]);

  const matchMaterialId = (name, matList) => {
    const target = String(name || '').toLowerCase().trim();
    if (!target) return '';
    const targetWords = target.split(/\s+/).filter((w) => w.length >= 2);
    const found =
      matList.find((m) => m.nama.toLowerCase().trim() === target) ||
      matList.find((m) => {
        const mName = m.nama.toLowerCase().trim();
        return mName.length >= 4 && target.includes(mName);
      }) ||
      matList.find((m) => {
        const mName = m.nama.toLowerCase().trim();
        return target.length >= 8 && targetWords.length >= 2 && mName.includes(target);
      });
    return found ? found.id : '';
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const buildExpenseFilterParams = useCallback(() => {
    const params = { limit: 200 };
    if (debouncedSearch) params.q = debouncedSearch;
    if (filterSumber !== 'all') params.sumber = filterSumber;
    if (filterStatus !== 'all') params.status_verifikasi = filterStatus;
    if (filterKategori !== 'all') params.kategori = filterKategori;
    if (filterStartDate) params.start_date = filterStartDate;
    if (filterEndDate) params.end_date = filterEndDate;
    return params;
  }, [debouncedSearch, filterSumber, filterStatus, filterKategori, filterStartDate, filterEndDate]);

  const fetchExpenses = useCallback(
    async ({ silent = false, overrideParams = null } = {}) => {
      const seq = ++fetchSeqRef.current;
      if (!silent) {
        setFilteringExpenses(true);
      }
      setHistoryError(null);
      try {
        const res = await api.get('/expenses', {
          params: overrideParams || buildExpenseFilterParams(),
        });
        if (seq !== fetchSeqRef.current) return;
        const expPayload = res.data?.data || {};
        setExpenses(expPayload.expenses || []);
        if (Array.isArray(expPayload.available_categories)) {
          setAvailableCategories(expPayload.available_categories);
        }
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setHistoryError(extractErrorInfo(err, 'Gagal memuat riwayat pengeluaran terfilter.'));
      } finally {
        if (seq === fetchSeqRef.current && !silent) {
          setFilteringExpenses(false);
        }
      }
    },
    [buildExpenseFilterParams],
  );

  const reloadMaterials = useCallback(async () => {
    try {
      const matRes = await api.get('/materials');
      const matList = matRes.data.data.materials || [];
      setMaterials(matList);
      setItems((prev) =>
        prev.map((it) => ({
          ...it,
          material_id: it.material_id || matchMaterialId(it.nama_bahan, matList),
        })),
      );
    } catch (_) {
      // Abaikan kegagalan sinkronisasi senyap agar formulir aktif tetap aman
    }
  }, []);

  const loadInitial = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorInfo(null);
    }
    try {
      const [matRes, expRes] = await Promise.all([
        api.get('/materials'),
        api.get('/expenses', { params: { limit: 200 } }),
      ]);
      const matList = matRes.data.data.materials || [];
      const expPayload = expRes.data?.data || {};
      setMaterials(matList);
      setExpenses(expPayload.expenses || []);
      if (Array.isArray(expPayload.available_categories)) {
        setAvailableCategories(expPayload.available_categories);
      }
      setItems((prev) =>
        prev.map((it) => ({
          ...it,
          material_id: it.material_id || matchMaterialId(it.nama_bahan, matList),
        })),
      );
    } catch (err) {
      if (!silent) {
        setErrorInfo(extractErrorInfo(err, 'Gagal memuat daftar bahan baku dan riwayat pengeluaran.'));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  const checkAiHealth = useCallback(async () => {
    setCheckingAi(true);
    try {
      const res = await api.get('/health/ai');
      const d = res.data?.data || {};
      setAiHealth({
        checked: true,
        reachable: Boolean(d.reachable),
        url: d.url || 'http://127.0.0.1:8000',
      });
    } catch (_) {
      setAiHealth({
        checked: true,
        reachable: false,
        url: 'http://127.0.0.1:8000',
      });
    } finally {
      setCheckingAi(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
    checkAiHealth();
  }, [loadInitial, checkAiHealth]);

  useEffect(() => {
    if (!didMountFilterRef.current) {
      didMountFilterRef.current = true;
      return;
    }
    fetchExpenses();
  }, [fetchExpenses]);

  useDataSync(['materials', 'inventory', 'expenses'], () => {
    reloadMaterials();
    fetchExpenses({ silent: true });
  });

  const runOcrFile = async (fileObj, localPreview) => {
    if (localPreview) setPreviewUrl(localPreview);
    setScanning(true);
    setOcrError(null);
    try {
      const formData = new FormData();
      formData.append('file', fileObj);
      const res = await api.post('/expenses/scan', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const data = res.data.data;
      setOcrMeta({
        ocr_log_id: data.ocr_log_id,
        confidence: data.confidence,
        perlu_verifikasi: data.perlu_verifikasi,
        is_fallback: Boolean(data.is_fallback),
        fallback_reason: data.fallback_reason || null,
        preprocessing_steps: data.preprocessing_steps || [],
        elapsed_ms: data.elapsed_ms || 0,
        code: data.code || 'OK',
      });
      const detectedKat = normalizeSlugClient(data.kategori) || 'operasional';
      setToko(data.toko || '');
      setTanggal(data.tanggal || toLocalDateInputValue(new Date()));
      setKategori(detectedKat);
      setShowCustomCategory(false);
      setCustomCategoryInput('');
      setItems(
        (data.items || []).map((it) => {
          const itemName = it.nama_item || it.nama_bahan || 'Item Pengeluaran';
          const fallbackMatKat = detectedKat === 'bahan_baku' ? 'operasional' : detectedKat;
          return {
            ...it,
            nama_bahan: itemName,
            kategori_bahan: normalizeSlugClient(it.kategori_bahan) || fallbackMatKat,
            material_id: matchMaterialId(itemName, materials),
          };
        }),
      );
      setManualMode(false);
      showToast(
        data.is_fallback
          ? 'Draf otomatis disiapkan karena layanan AI sibuk/nonaktif. Periksa baris kuning sebelum menyimpan.'
          : data.perlu_verifikasi
            ? 'Nota dipindai. Periksa baris bertanda kuning sebelum disimpan.'
            : 'Nota berhasil diekstrak dengan keyakinan tinggi.',
        data.perlu_verifikasi || data.is_fallback ? 'warning' : 'success',
      );
    } catch (err) {
      const info = extractErrorInfo(err, 'Pemindaian OCR gagal.');
      setOcrError(info);
    } finally {
      setScanning(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    runOcrFile(file, objUrl);
  };

  const handleSampleScan = async () => {
    try {
      const resp = await fetch('/samples/nota-contoh.png');
      const blob = await resp.blob();
      const file = new File([blob], 'nota-contoh.png', { type: 'image/png' });
      await runOcrFile(file, '/samples/nota-contoh.png');
    } catch (_) {
      showToast('Gagal memuat gambar nota contoh lokal.', 'error');
    }
  };

  const updateItem = (idx, patch) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const totalNota = items.reduce(
    (sum, it) => sum + Number(it.qty || 0) * Number(it.harga_satuan || 0),
    0,
  );

  const dynamicExpenseCategories = [
    ...STANDARD_EXPENSE_CATEGORIES,
    ...[
      ...new Set([
        ...availableCategories,
        ...expenses.map((ex) => ex.kategori),
        kategori,
      ].filter(Boolean)),
    ]
      .filter((slug) => !STANDARD_EXPENSE_CATEGORIES.some((c) => c.value === slug))
      .map((slug) => ({ value: slug, label: `${formatCategoryLabel(slug)} (Kustom)` })),
  ];

  const dynamicMaterialCategories = [
    ...new Set([
      ...STANDARD_MATERIAL_CATEGORIES,
      ...materials.map((m) => m.kategori_bahan).filter(Boolean),
    ]),
  ];

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      filterSumber !== 'all' ||
      filterStatus !== 'all' ||
      filterKategori !== 'all' ||
      filterStartDate ||
      filterEndDate,
  );

  const applyHistoryDatePreset = (preset) => {
    const todayStr = toLocalDateInputValue(new Date());
    setShowAllExpenses(false);
    if (preset === 'today') {
      setFilterDatePreset('today');
      setFilterStartDate(todayStr);
      setFilterEndDate(todayStr);
      return;
    }
    if (preset === '7d') {
      const start = new Date();
      start.setDate(start.getDate() - 6);
      setFilterDatePreset('7d');
      setFilterStartDate(toLocalDateInputValue(start));
      setFilterEndDate(todayStr);
      return;
    }
    if (preset === 'month') {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      setFilterDatePreset('month');
      setFilterStartDate(toLocalDateInputValue(firstDay));
      setFilterEndDate(todayStr);
      return;
    }
    setFilterDatePreset('all');
    setFilterStartDate('');
    setFilterEndDate('');
  };

  const handleHistoryStartDateChange = (val) => {
    setShowAllExpenses(false);
    setFilterStartDate(val);
    setFilterDatePreset(val || filterEndDate ? 'custom' : 'all');
  };

  const handleHistoryEndDateChange = (val) => {
    setShowAllExpenses(false);
    setFilterEndDate(val);
    setFilterDatePreset(filterStartDate || val ? 'custom' : 'all');
  };

  const resetHistoryFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilterSumber('all');
    setFilterStatus('all');
    setFilterKategori('all');
    setFilterDatePreset('all');
    setFilterStartDate('');
    setFilterEndDate('');
    setShowAllExpenses(false);
  }, []);

  const visibleExpenses = useMemo(() => {
    const needle = searchInput.trim().toLowerCase();
    let effStart = filterStartDate;
    let effEnd = filterEndDate;
    if (effStart && effEnd && effStart > effEnd) {
      effStart = filterEndDate;
      effEnd = filterStartDate;
    }
    const startMs = effStart ? new Date(`${effStart}T00:00:00`).getTime() : null;
    const endMs = effEnd ? new Date(`${effEnd}T23:59:59.999`).getTime() : null;

    return expenses.filter((exp) => {
      if (filterSumber !== 'all' && String(exp.sumber || '').toLowerCase() !== filterSumber) {
        return false;
      }
      if (
        filterStatus !== 'all' &&
        String(exp.status_verifikasi || '').toLowerCase() !== filterStatus
      ) {
        return false;
      }
      if (filterKategori !== 'all' && String(exp.kategori || '').toLowerCase() !== filterKategori) {
        return false;
      }
      if (startMs !== null || endMs !== null) {
        const expMs = new Date(exp.tanggal).getTime();
        if (Number.isNaN(expMs)) return false;
        if (startMs !== null && expMs < startMs) return false;
        if (endMs !== null && expMs > endMs) return false;
      }
      if (needle) {
        const matchCode = String(exp.kode_pengeluaran || '').toLowerCase().includes(needle);
        const matchToko = String(exp.toko || '').toLowerCase().includes(needle);
        const rawKat = String(exp.kategori || '').toLowerCase();
        const labelKat = formatCategoryLabel(exp.kategori).toLowerCase();
        const matchKat = rawKat.includes(needle) || labelKat.includes(needle);
        const matchItem =
          Array.isArray(exp.items) &&
          exp.items.some((it) => String(it.nama_bahan || '').toLowerCase().includes(needle));
        if (!matchCode && !matchToko && !matchKat && !matchItem) return false;
      }
      return true;
    });
  }, [expenses, searchInput, filterSumber, filterStatus, filterKategori, filterStartDate, filterEndDate]);

  const historySummary = useMemo(() => {
    let totalNominal = 0;
    let perluVerifikasiCount = 0;
    for (const exp of visibleExpenses) {
      totalNominal += Number(exp.total || 0);
      if (exp.status_verifikasi === 'perlu_verifikasi') {
        perluVerifikasiCount += 1;
      }
    }
    return {
      filteredCount: visibleExpenses.length,
      totalNominal: Math.round(totalNominal * 100) / 100,
      perluVerifikasiCount,
    };
  }, [visibleExpenses]);

  const handleApplyCustomCategory = () => {
    const slug = normalizeSlugClient(customCategoryInput);
    if (!slug) {
      showToast('Masukkan nama kategori minimal 2 karakter.', 'warning');
      return;
    }
    setKategori(slug);
    setShowCustomCategory(false);
    setCustomCategoryInput('');
    showToast(`Kategori "${formatCategoryLabel(slug)}" siap digunakan.`);
  };

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    setSaveError(null);
    const resolvedKat =
      showCustomCategory && customCategoryInput.trim()
        ? normalizeSlugClient(customCategoryInput)
        : normalizeSlugClient(kategori) || 'operasional';

    if (!toko.trim()) {
      const msg = 'Lengkapi Nama Toko / Pemasok sebelum menyimpan pengeluaran.';
      setSaveError({
        code: 'VALIDATION_ERROR',
        message: msg,
        step: 'Isi kolom Nama Toko / Pemasok minimal 2 karakter.',
      });
      showToast(msg, 'warning');
      return;
    }
    if (items.length === 0 || items.some((it) => !String(it.nama_bahan || '').trim() || Number(it.qty || 0) <= 0)) {
      const msg = 'Pastikan setiap baris item memiliki nama dan qty lebih besar dari nol.';
      setSaveError({
        code: 'VALIDATION_ERROR',
        message: msg,
        step: 'Periksa daftar item dan pastikan seluruh kolom terisi valid.',
      });
      showToast(msg, 'warning');
      return;
    }
    if (totalNota <= 0 && !allowZeroTotal) {
      const msg = 'Total nota masih Rp 0. Isi harga satuan item atau centang izin simpan Rp 0 bila memang disengaja.';
      setSaveError({
        code: 'VALIDATION_ERROR',
        message: msg,
        step: 'Masukkan Harga Satuan (Rp) pada baris item agar Total Nota terhitung otomatis.',
      });
      showToast(msg, 'warning');
      return;
    }

    setSaving(true);
    try {
      const sanitizedBukti =
        manualMode || !previewUrl || previewUrl.startsWith('blob:') ? null : previewUrl;
      const res = await api.post('/expenses', {
        toko: toko.trim(),
        tanggal,
        kategori: resolvedKat,
        total: totalNota,
        sumber: manualMode ? 'manual' : 'ocr',
        status_verifikasi: 'terverifikasi',
        bukti_url: sanitizedBukti,
        data_origin: 'ASLI',
        ocr_log_id: ocrMeta.ocr_log_id,
        koreksi_pengguna: manualMode ? null : { items },
        items: items.map((it) => ({
          material_id: it.material_id || null,
          nama_bahan: String(it.nama_bahan || '').trim(),
          nama_item: String(it.nama_bahan || '').trim(),
          kategori_bahan:
            normalizeSlugClient(it.kategori_bahan) ||
            (resolvedKat === 'bahan_baku' ? 'operasional' : resolvedKat),
          auto_register_material: true,
          qty: Number(it.qty || 1),
          satuan: String(it.satuan || 'pcs').trim(),
          harga_satuan: Number(it.harga_satuan || 0),
        })),
      });
      const savedExpense = res.data.data.expense;
      const createdMats = res.data.data.created_materials || [];
      const updatedList = res.data.data.wma_updates || [];
      if (createdMats.length > 0) {
        const newText = createdMats.map((m) => `${m.nama} (${m.kode_bahan})`).join(', ');
        showToast(
          `Pengeluaran tersimpan dan tampil teratas di riwayat. Bahan baru otomatis masuk Master Bahan & WMA: ${newText}.`,
        );
      } else if (updatedList.length > 0) {
        const wmaText = updatedList
          .map((u) => `${u.nama} (${formatRupiah(u.wma_baru)}/${u.satuan})`)
          .join(', ');
        showToast(`Pengeluaran tersimpan dan WMA diperbarui: ${wmaText}.`);
      } else {
        showToast('Pengeluaran berhasil disimpan dan tampil di Riwayat Pengeluaran Terakhir.');
      }
      resetHistoryFilters();
      if (savedExpense) {
        setRecentSavedId(savedExpense.id);
        setExpenses((prev) => [savedExpense, ...prev.filter((x) => x.id !== savedExpense.id)]);
      }
      setOcrMeta((prev) => ({ ...prev, ocr_log_id: null }));
      setKategori(resolvedKat);
      setShowCustomCategory(false);
      setCustomCategoryInput('');
      setAllowZeroTotal(false);
      setToko('');
      setItems([
        {
          material_id: '',
          nama_bahan: '',
          kategori_bahan: resolvedKat === 'bahan_baku' ? 'operasional' : resolvedKat,
          qty: 1,
          satuan: 'pcs',
          harga_satuan: 0,
          confidence: 100,
          perlu_verifikasi: false,
        },
      ]);
      emitDataUpdated('expenses', { action: 'create' });
      emitDataUpdated('materials', { action: 'wma_update' });
      emitDataUpdated('inventory', { action: 'expense_sync' });
      await Promise.all([
        reloadMaterials(),
        fetchExpenses({ silent: true, overrideParams: { limit: 200 } }),
      ]);
    } catch (err) {
      const info = extractErrorInfo(err, 'Gagal menyimpan pengeluaran ke database.');
      setSaveError(info);
      showToast(info.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExpenseEdited = async (resultData) => {
    setEditModal({ open: false, expense: null });
    const edited = resultData?.expense;
    if (edited) {
      setRecentSavedId(edited.id);
    }
    showToast(`Pengeluaran "${edited?.kode_pengeluaran || ''}" berhasil diperbarui.`);
    emitDataUpdated('expenses', { action: 'update' });
    emitDataUpdated('materials', { action: 'wma_update' });
    emitDataUpdated('inventory', { action: 'expense_sync' });
    await Promise.all([reloadMaterials(), fetchExpenses({ silent: true })]);
  };

  const handleConfirmDeleteExpense = async () => {
    const exp = deleteModal.expense;
    if (!exp) return;
    setDeleteModal((prev) => ({ ...prev, deleting: true, errorInfo: null }));
    try {
      await api.delete(`/expenses/${exp.id}`);
      showToast(`Pengeluaran "${exp.kode_pengeluaran}" berhasil dihapus dan stok/WMA disesuaikan.`);
      setDeleteModal({ open: false, expense: null, deleting: false, errorInfo: null });
      emitDataUpdated('expenses', { action: 'delete' });
      emitDataUpdated('materials', { action: 'wma_update' });
      emitDataUpdated('inventory', { action: 'expense_sync' });
      await Promise.all([reloadMaterials(), fetchExpenses({ silent: true })]);
    } catch (err) {
      const info = extractErrorInfo(err, 'Gagal menghapus pengeluaran dari database.');
      setDeleteModal((prev) => ({ ...prev, deleting: false, errorInfo: info }));
      showToast(info.message, 'error');
    }
  };

  return (
    <AppShell>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div>
          <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
            Pencatatan Belanja Bahan &amp; WMA · Azrya Batik
          </span>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-semibold tracking-tight">
            Pengeluaran Cerdas via OCR Nota
          </h1>
          <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Unggah foto nota belanja bahan baku. Angka terverifikasi otomatis memperbarui Harga Rata-rata Tertimbang (WMA) HPP.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setManualMode((v) => !v)}
          className="min-h-[44px] w-fit inline-flex items-center gap-2 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-4 py-2 font-label text-[13px] font-medium hover:border-light-primary/60 dark:hover:border-dark-primary/60 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:scale-[0.985] transition-[background-color,border-color,transform] duration-state-change ease-azrya shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit_note</span>
          <span>{manualMode ? 'Kembali ke Mode OCR Nota' : 'Input Pengeluaran Manual'}</span>
        </button>
      </header>

      {loading && <LoadingState label="Memuat daftar bahan baku dan catatan pengeluaran..." />}
      {!loading && errorInfo && (
        <ErrorState
          code={errorInfo.code}
          message={errorInfo.message}
          step={errorInfo.step}
          onRetry={loadInitial}
        />
      )}

      {!loading && !errorInfo && (
        <>
          {/* Upload & Preprocessing Banner */}
          <section className="ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded border border-light-primary/20 dark:border-dark-primary/25 bg-light-primary-container/80 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  document_scanner
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-title text-[15px] font-semibold">
                    {scanning
                      ? 'Sedang menjalankan pra-pemrosesan dan ekstraksi OCR...'
                      : `Pra-pemrosesan Nota Siap (${ocrMeta.elapsed_ms || 180} ms)`}
                  </p>
                  {aiHealth.checked && (
                    <span
                      className={`px-2 py-0.5 rounded border font-mono text-[11px] font-medium ${
                        aiHealth.reachable
                          ? 'border-success/25 bg-success-container text-on-success-container dark:bg-green-950/70 dark:text-green-200'
                          : 'border-sogan-gold/30 bg-warning-container text-on-warning-container dark:bg-amber-950/70 dark:text-amber-200'
                      }`}
                    >
                      {aiHealth.reachable ? 'FastAPI OCR Aktif (:8000)' : 'FastAPI OCR Offline (Fallback Siap)'}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tahap: {ocrMeta.preprocessing_steps.join(' -> ')} (JPG/PNG &lt; 5MB)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={checkAiHealth}
                disabled={checkingAi}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-2 font-label text-[12.5px] font-medium hover:border-light-primary dark:hover:border-dark-primary active:scale-[0.985] transition-[border-color,transform] duration-state-change ease-azrya"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
                <span>{checkingAi ? 'Memeriksa...' : 'Cek AI OCR'}</span>
              </button>
              <button
                type="button"
                onClick={handleSampleScan}
                disabled={scanning}
                className="min-h-[44px] inline-flex items-center gap-2 rounded border border-light-primary/25 dark:border-dark-primary/30 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container px-3.5 py-2 font-label text-[13px] font-medium hover:opacity-90 active:scale-[0.985] transition-[opacity,transform] duration-state-change ease-azrya"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">receipt_long</span>
                <span>Uji dengan Nota Contoh</span>
              </button>
              <label className="min-h-[44px] cursor-pointer inline-flex items-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 font-label text-[13px] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-deep-emerald active:scale-[0.985] transition-[background-color,transform] duration-state-change ease-azrya">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">photo_camera</span>
                <span>Foto / Unggah Nota</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </section>

          {ocrError && (
            <ErrorState
              code={ocrError.code}
              message={ocrError.message}
              step={ocrError.step}
            />
          )}

          {/* Split View: Receipt Image & Editable Extraction */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {!manualMode && (
              <article className="lg:col-span-5 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 flex flex-col gap-3 animate-tab-panel">
                <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <h2 className="font-headline text-[18px] font-semibold">Pratinjau Nota</h2>
                  <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {ocrMeta.ocr_log_id ? `ocr_log ${ocrMeta.ocr_log_id.slice(0, 8)}` : 'Nota Contoh'}
                  </span>
                </div>
                <img
                  src={previewUrl}
                  alt="Pratinjau Nota Belanja Bahan Batik"
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant object-contain max-h-[460px] bg-light-surface-container-low dark:bg-dark-surface-container-low"
                />
                <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2 flex items-center justify-between gap-2 text-[13px]">
                  <span>Skor Keyakinan OCR</span>
                  <span
                    className={`px-2 py-0.5 rounded border font-mono text-[11.5px] font-medium tabular-nums ${
                      ocrMeta.perlu_verifikasi
                        ? 'border-sogan-gold/30 bg-warning-container text-on-warning-container dark:bg-amber-950/70 dark:text-amber-200'
                        : 'border-success/25 bg-success-container text-on-success-container dark:bg-green-950/70 dark:text-green-200'
                    }`}
                  >
                    {formatNumber(ocrMeta.confidence, 1)}% ({ocrMeta.perlu_verifikasi ? 'Perlu Verifikasi' : 'Tinggi'})
                  </span>
                </div>
              </article>
            )}

            <form
              onSubmit={handleSaveExpense}
              className={`${
                manualMode ? 'lg:col-span-12' : 'lg:col-span-7'
              } ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-5 animate-tab-panel`}
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
                <div>
                  <h2 className="font-headline text-[18px] font-semibold">
                    {manualMode ? 'Input Pengeluaran Manual' : 'Hasil Ekstraksi & Verifikasi'}
                  </h2>
                  <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Periksa kolom bertanda kuning sebelum menyimpan ke tabel pengeluaran &amp; riwayat harga WMA.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-[12px] font-semibold">
                  {manualMode
                    ? 'Mode Manual'
                    : ocrMeta.is_fallback
                      ? 'Draf Fallback Terstruktur'
                      : 'Hasil OCR Terstruktur'}
                </span>
              </header>

              {!manualMode && ocrMeta.is_fallback && (
                <div
                  className="rounded bg-warning-container text-on-warning-container dark:bg-amber-950/60 dark:text-amber-100 border border-sogan-gold px-3.5 py-2.5 flex items-start gap-2.5 text-[12px]"
                  role="status"
                >
                  <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
                    warning
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label font-semibold">
                      Mode Draf Fallback Aktif (Perlu Verifikasi)
                    </span>
                    <p className="font-body leading-5">
                      {ocrMeta.fallback_reason || 'Layanan AI OCR FastAPI belum aktif.'} Sesuaikan item dari foto nota di kiri sebelum menyimpan, atau jalankan <code className="font-mono font-semibold">npm run dev:core</code> / <code className="font-mono font-semibold">npm run dev:ai</code> lalu klik &ldquo;Uji dengan Nota Contoh&rdquo;.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Nama Toko / Pemasok</span>
                  <input
                    type="text"
                    value={toko}
                    placeholder="Contoh: Toko Kemasan Batik Probolinggo"
                    onChange={(e) => setToko(e.target.value)}
                    required
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[12px] font-semibold">Tanggal Nota</span>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    required
                    className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[12px] font-semibold">Kategori Pengeluaran</span>
                    <select
                      value={showCustomCategory ? '__custom__' : kategori}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setShowCustomCategory(true);
                        } else {
                          setShowCustomCategory(false);
                          setKategori(e.target.value);
                        }
                      }}
                      className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
                    >
                      {dynamicExpenseCategories.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                      <option value="__custom__">+ Tambah Kategori Baru...</option>
                    </select>
                  </label>
                  {showCustomCategory && (
                    <div className="flex gap-1.5 mt-1">
                      <input
                        type="text"
                        placeholder="Contoh: kemasan_eksklusif"
                        value={customCategoryInput}
                        onChange={(e) => setCustomCategoryInput(e.target.value)}
                        className="min-h-[38px] flex-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-2.5 py-1 text-[12px]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCustomCategory}
                        className="min-h-[38px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1 font-label text-[12px] font-semibold"
                      >
                        Pakai
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <datalist id="master-material-categories">
                {dynamicMaterialCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[13px] font-semibold">Daftar Item Bahan / Pengeluaran</span>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [
                        ...prev,
                        {
                          material_id: '',
                          nama_bahan: '',
                          kategori_bahan: kategori === 'bahan_baku' ? 'operasional' : kategori,
                          qty: 1,
                          satuan: 'pcs',
                          harga_satuan: 0,
                          confidence: 100,
                          perlu_verifikasi: false,
                        },
                      ])
                    }
                    className="min-h-[38px] px-3 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold"
                  >
                    + Tambah Baris
                  </button>
                </div>

                {items.map((item, idx) => {
                  const lowConf = !manualMode && item.perlu_verifikasi;
                  return (
                    <div
                      key={idx}
                      className={`rounded p-3.5 flex flex-col gap-2.5 border ${
                        lowConf
                          ? 'border-2 border-sogan-gold bg-warning-container/30 dark:bg-amber-950/30'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                          <select
                            aria-label={`Hubungkan master bahan item ${idx + 1}`}
                            value={item.material_id}
                            onChange={(e) => {
                              const m = materials.find((x) => x.id === e.target.value);
                              updateItem(idx, {
                                material_id: e.target.value,
                                nama_bahan: m ? m.nama : item.nama_bahan,
                                kategori_bahan: m ? m.kategori_bahan : item.kategori_bahan,
                                satuan: m ? m.satuan : item.satuan,
                              });
                            }}
                            className="min-h-[38px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1 text-[13px] font-semibold"
                          >
                            <option value="">+ Bahan / Item Baru (Otomatis ke Master)</option>
                            {materials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.nama} ({m.satuan})
                              </option>
                            ))}
                          </select>

                          {!item.material_id && (
                            <>
                              <input
                                type="text"
                                aria-label={`Nama item baru ${idx + 1}`}
                                value={item.nama_bahan}
                                required
                                placeholder="Nama item atau bahan baru dari nota"
                                onChange={(e) => updateItem(idx, { nama_bahan: e.target.value })}
                                className="min-h-[38px] flex-1 min-w-[160px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1 text-[13px]"
                              />
                              <input
                                type="text"
                                list="master-material-categories"
                                aria-label={`Kategori master item baru ${idx + 1}`}
                                value={item.kategori_bahan || ''}
                                placeholder="Kategori (mis. kemasan)"
                                onChange={(e) => updateItem(idx, { kategori_bahan: e.target.value })}
                                className="min-h-[38px] w-40 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1 text-[12px]"
                              />
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {!item.material_id && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container font-label text-[11px] font-semibold">
                              Otomatis masuk Master &amp; WMA
                            </span>
                          )}
                          {!manualMode && (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold tabular-nums ${
                                lowConf
                                  ? 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
                                  : 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
                              }`}
                            >
                              {lowConf
                                ? `Perlu Verifikasi (${item.confidence}% | OCR_LOW_CONFIDENCE)`
                                : `Keyakinan ${item.confidence}%`}
                            </span>
                          )}
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label={`Hapus baris item ${idx + 1}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded text-light-error dark:text-dark-error hover:bg-light-error-container dark:hover:bg-dark-error-container"
                            >
                              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[13px] tabular-nums">
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</span>
                          <input
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={item.qty}
                            onChange={(e) => updateItem(idx, { qty: Number(e.target.value) || 0 })}
                            className="min-h-[40px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Satuan</span>
                          <input
                            type="text"
                            value={item.satuan}
                            onChange={(e) => updateItem(idx, { satuan: e.target.value })}
                            className="min-h-[40px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Harga Satuan (Rp)</span>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={item.harga_satuan}
                            onChange={(e) =>
                              updateItem(idx, { harga_satuan: Number(e.target.value) || 0 })
                            }
                            className="min-h-[40px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1"
                          />
                        </label>
                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Subtotal</span>
                          <div className="min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-2.5 py-2 font-semibold">
                            {formatRupiah(Number(item.qty || 0) * Number(item.harga_satuan || 0))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container p-3 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
                  sync_alt
                </span>
                <p className="font-body text-[12px] leading-5">
                  Menyimpan nota ini otomatis menambahkan stok bahan baku terkait dan menghitung ulang <strong>Harga Rata-rata Tertimbang (WMA)</strong> pada tabel <code className="font-mono">material_prices</code>.
                </p>
              </div>

              {totalNota <= 0 && (
                <label className="rounded bg-warning-container text-on-warning-container dark:bg-amber-950/60 dark:text-amber-100 border border-sogan-gold px-3.5 py-2.5 flex items-start gap-2.5 text-[12.5px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowZeroTotal}
                    onChange={(e) => setAllowZeroTotal(e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0"
                  />
                  <span>
                    Total nota saat ini <strong>Rp 0</strong>. Isi harga satuan per item atau centang kotak ini jika memang ingin mencatat nota bernilai Rp 0.
                  </span>
                </label>
              )}

              {saveError && (
                <ErrorState code={saveError.code} message={saveError.message} step={saveError.step} />
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <div className="font-headline text-[18px] font-bold tabular-nums">
                  Total Nota: {formatRupiah(totalNota)}
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2.5 font-label text-[14px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check_circle
                  </span>
                  <span>{saving ? 'Menyimpan...' : 'Verifikasi & Simpan Pengeluaran'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Recent Expenses */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline text-[18px] font-semibold">
                Riwayat Pengeluaran Terakhir ({visibleExpenses.length})
              </h2>
              {visibleExpenses.length > 20 && (
                <button
                  type="button"
                  onClick={() => setShowAllExpenses((v) => !v)}
                  className="min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container px-3 py-1 font-label text-[12px] font-semibold"
                >
                  {showAllExpenses
                    ? 'Tampilkan 20 Teratas'
                    : `Tampilkan Semua (${visibleExpenses.length})`}
                </button>
              )}
            </div>

            <ExpenseHistoryFilters
              searchInput={searchInput}
              onSearchChange={setSearchInput}
              sumber={filterSumber}
              onSumberChange={(val) => {
                setShowAllExpenses(false);
                setFilterSumber(val);
              }}
              status={filterStatus}
              onStatusChange={(val) => {
                setShowAllExpenses(false);
                setFilterStatus(val);
              }}
              kategori={filterKategori}
              onKategoriChange={(val) => {
                setShowAllExpenses(false);
                setFilterKategori(val);
              }}
              categoryOptions={dynamicExpenseCategories}
              datePreset={filterDatePreset}
              onSelectDatePreset={applyHistoryDatePreset}
              startDate={filterStartDate}
              onStartDateChange={handleHistoryStartDateChange}
              endDate={filterEndDate}
              onEndDateChange={handleHistoryEndDateChange}
              hasActiveFilters={hasActiveFilters}
              onReset={resetHistoryFilters}
              filtering={filteringExpenses}
              summary={historySummary}
            />

            {historyError && (
              <ErrorState
                code={historyError.code}
                message={historyError.message}
                step={historyError.step}
                onRetry={() => fetchExpenses()}
              />
            )}

            {!historyError && visibleExpenses.length === 0 ? (
              <EmptyState
                title={
                  hasActiveFilters
                    ? 'Tidak ada pengeluaran yang sesuai filter'
                    : 'Belum ada catatan pengeluaran tersimpan'
                }
                description={
                  hasActiveFilters
                    ? 'Ubah kata kunci pencarian, sumber, status verifikasi, kategori, atau rentang tanggal kalender untuk melihat catatan lainnya.'
                    : 'Unggah foto nota atau catat pengeluaran manual pada panel di atas agar muncul dalam riwayat.'
                }
                actionLabel={hasActiveFilters ? 'Reset Filter' : undefined}
                onAction={hasActiveFilters ? resetHistoryFilters : undefined}
              />
            ) : (
              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Tanggal &amp; Kode</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Toko &amp; Kategori</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Sumber</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold">Verifikasi</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Total</th>
                      <th className="px-4 py-3 font-label text-[12px] font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-body text-[13px] tabular-nums">
                    {(showAllExpenses ? visibleExpenses : visibleExpenses.slice(0, 20)).map((exp) => {
                      const isRecent = recentSavedId === exp.id;
                      const itemCount = Array.isArray(exp.items) ? exp.items.length : 0;
                      return (
                        <tr
                          key={exp.id}
                          className={isRecent ? 'bg-light-primary-container/25 dark:bg-dark-primary-container/20' : ''}
                        >
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold">{formatDateId(exp.tanggal)}</span>
                              {isRecent && (
                                <span className="px-2 py-0.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[10px] font-semibold">
                                  Baru disimpan
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                              {exp.kode_pengeluaran}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold block">{exp.toko}</span>
                            <span className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {formatCategoryLabel(exp.kategori)}
                              {itemCount > 0 ? ` | ${itemCount} item` : ''}
                            </span>
                          </td>
                          <td className="px-4 py-3 uppercase text-[12px] font-semibold">{exp.sumber}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold ${
                                exp.status_verifikasi === 'terverifikasi'
                                  ? 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
                                  : 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
                              }`}
                            >
                              {exp.status_verifikasi === 'terverifikasi' ? 'Terverifikasi' : 'Perlu Verifikasi'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">{formatRupiah(exp.total)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailModal({ open: true, expense: exp })}
                                className="min-h-[40px] inline-flex items-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-2.5 py-1 font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                  visibility
                                </span>
                                <span>Detail</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditModal({ open: true, expense: exp })}
                                className="min-h-[40px] inline-flex items-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-2.5 py-1 font-label text-[12px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                  edit
                                </span>
                                <span>Edit</span>
                              </button>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteModal({
                                      open: true,
                                      expense: exp,
                                      deleting: false,
                                      errorInfo: null,
                                    })
                                  }
                                  className="min-h-[40px] inline-flex items-center gap-1 rounded border border-light-error/35 dark:border-dark-error/35 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container px-2.5 py-1 font-label text-[12px] font-semibold hover:opacity-90"
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    delete
                                  </span>
                                  <span>Hapus</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <ExpenseDetailModal
        open={detailModal.open}
        onClose={() => setDetailModal({ open: false, expense: null })}
        expense={detailModal.expense}
        formatCategoryLabel={formatCategoryLabel}
        isOwner={isOwner}
        onRequestEdit={(exp) => {
          setDetailModal({ open: false, expense: null });
          setEditModal({ open: true, expense: exp });
        }}
        onRequestDelete={(exp) => {
          setDetailModal({ open: false, expense: null });
          setDeleteModal({ open: true, expense: exp, deleting: false, errorInfo: null });
        }}
      />

      <EditExpenseModal
        open={editModal.open}
        onClose={() => setEditModal({ open: false, expense: null })}
        expense={editModal.expense}
        materials={materials}
        expenseCategories={dynamicExpenseCategories}
        materialCategories={dynamicMaterialCategories}
        onSaved={handleExpenseEdited}
      />

      <ConfirmDeleteExpenseModal
        open={deleteModal.open}
        onClose={() =>
          setDeleteModal((prev) =>
            prev.deleting ? prev : { open: false, expense: null, deleting: false, errorInfo: null },
          )
        }
        expense={deleteModal.expense}
        deleting={deleteModal.deleting}
        errorInfo={deleteModal.errorInfo}
        onConfirm={handleConfirmDeleteExpense}
      />
    </AppShell>
  );
}
