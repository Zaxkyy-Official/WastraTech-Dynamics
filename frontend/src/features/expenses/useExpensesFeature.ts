import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { emitDataSync } from '../inventory/dataSync';
import { useToast } from '../../hooks/useToast';
import { isApiError, isRequestCanceled } from '../../services/apiClient';
import { describeError, extractFieldErrors } from '../../lib/errors';
import {
  approveExpense,
  createExpense,
  deleteExpense,
  getExpenseReceipt,
  getExpensesPage,
  getMaterials,
  getOcrServiceStatus,
  scanReceiptOcr,
  updateExpense,
  uploadExpenseReceipt,
  type CreateExpensePayload,
  type ExpenseListFilters,
  type ExpenseSummary,
  type OcrScanData,
  type ReceiptAccess,
  type ReceiptUploadResult,
} from '../../services/expenseService';
import {
  blankDraft,
  blankItem,
  createIdempotencyKey,
  DEFAULT_FILTERS,
  getExpenseCategoryMeta,
  isAllowedImage,
  LOW_CONFIDENCE_THRESHOLD,
  MAX_RECEIPT_BYTES,
  normalizeExpenseCategory,
  todayIso,
  validateExpenseDraft,
  type AiStatus,
  type ExpenseCategoryKey,
  type ExpenseDraftItemState,
  type ExpenseDraftState,
  type ExpenseSourceValue,
  type OcrBannerState,
  type PendingAction,
  type SaveSuccessInfo,
} from './expenseDraftUtils';
import type { Expense as ExpenseApi, FieldError, Pagination } from '../../types/api';
import type { Material } from '../../types';

export { getExpenseCategoryMeta, normalizeExpenseCategory };
export type {
  AiStatus,
  ExpenseCategoryKey,
  ExpenseDraftItemState,
  ExpenseDraftState,
  ExpenseSourceValue,
  OcrBannerState,
  PendingAction,
  SaveSuccessInfo,
};

function emitExpenseSync(): void {
  emitDataSync(['expenses', 'materials', 'inventory', 'hpp']);
}

export function useExpensesFeature() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const appliedQueryRef = useRef<string>('');

  const [materials, setMaterials] = useState<Material[]>([]);
  const [expenses, setExpenses] = useState<ExpenseApi[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary>({
    total_count: 0,
    total_nominal: 0,
    perlu_verifikasi_count: 0,
    terverifikasi_count: 0,
  });
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 50,
    total: 0,
    total_pages: 0,
  });
  const [filters, setFilters] = useState<ExpenseListFilters>(DEFAULT_FILTERS);
  const [refreshTick, setRefreshTick] = useState(0);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [mode, setMode] = useState<ExpenseSourceValue>('ocr');
  const [draft, setDraft] = useState<ExpenseDraftState>(() => blankDraft('ocr'));
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([]);
  const [totalZeroConfirmed, setTotalZeroConfirmed] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus>('checking');
  const [ocrBanner, setOcrBanner] = useState<OcrBannerState | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const previewUrlRef = useRef<string>('');
  const scanFileRef = useRef<File | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<SaveSuccessInfo | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const pendingFileRef = useRef<File | null>(null);
  const pendingPreviewRef = useRef<string>('');

  const setPreview = useCallback((url: string) => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = url;
    setPreviewImageUrl(url);
  }, []);

  const loadMaterials = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const rows = await getMaterials(signal);
        if (!signal?.aborted) setMaterials(rows);
      } catch (err) {
        if (signal?.aborted || isRequestCanceled(err)) return;
        showToast(describeError(isApiError(err) ? err.code : 'NETWORK_ERROR').message, 'error');
      }
    },
    [showToast]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadMaterials(controller.signal);
    return () => controller.abort();
  }, [loadMaterials]);

  const filterKey = JSON.stringify(filters);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLoadingList(true);
      setListError(null);
      getExpensesPage(filters, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setExpenses(result.expenses);
          setSummary(result.summary);
          setAvailableCategories(result.available_categories);
          setPagination(result.pagination);
        })
        .catch((err) => {
          if (controller.signal.aborted || isRequestCanceled(err)) return;
          setListError(describeError(isApiError(err) ? err.code : 'INTERNAL_ERROR').message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsLoadingList(false);
        });
    }, 250);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, refreshTick]);

  const refreshHistory = useCallback(() => setRefreshTick((tick) => tick + 1), []);

  const updateFilter = useCallback((patch: Partial<ExpenseListFilters>) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (patch.page === undefined) next.page = 1;
      return next;
    });
  }, []);

  const resetFilters = useCallback(() => setFilters({ ...DEFAULT_FILTERS }), []);
  const setPage = useCallback((page: number) => {
    setFilters((prev) => ({ ...prev, page: Math.max(1, page) }));
  }, []);

  const totalDraft = useMemo(
    () =>
      draft.items.reduce(
        (sum, item) => sum + (Number(item.qty) || 0) * (Number(item.harga_satuan) || 0),
        0
      ),
    [draft.items]
  );

  const lowConfidenceCount = useMemo(
    () => draft.items.filter((item) => item.perlu_verifikasi).length,
    [draft.items]
  );
  const pendingVerificationCount = useMemo(
    () => draft.items.filter((item) => item.perlu_verifikasi && !item.checked).length,
    [draft.items]
  );
  const sortedExpenses = expenses;

  const refreshAiStatus = useCallback(() => {
    setAiStatus('checking');
    getOcrServiceStatus()
      .then((reachable) => setAiStatus(reachable ? 'online' : 'offline'))
      .catch(() => setAiStatus('offline'));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getOcrServiceStatus(controller.signal)
      .then((reachable) => {
        if (!controller.signal.aborted) setAiStatus(reachable ? 'online' : 'offline');
      })
      .catch(() => {
        if (!controller.signal.aborted) setAiStatus('offline');
      });
    return () => controller.abort();
  }, []);

  const applyMode = useCallback(
    (next: ExpenseSourceValue) => {
      setMode(next);
      setOcrBanner(null);
      setFieldErrors([]);
      setTotalZeroConfirmed(false);
      setDraft(blankDraft(next));
      setIsDirty(false);
      setSaveSuccess(null);
      idempotencyKeyRef.current = null;
      scanFileRef.current = null;
      setScanFile(null);
      setSelectedFileName('');
      setPreview('');
    },
    [setPreview]
  );

  // UC-F05 / UX-3: CTA "Catat Pembelian" (?mode=manual&material_id=...) langsung membuka mode manual
  // dan memilih bahan target pada baris pertama nota tanpa dead-end.
  const queryMode = searchParams.get('mode');
  const queryMaterialId = searchParams.get('material_id');
  useEffect(() => {
    if (queryMode !== 'manual' && !queryMaterialId) {
      appliedQueryRef.current = '';
      return;
    }

    if (!queryMaterialId) {
      const key = 'mode:manual';
      if (appliedQueryRef.current === key) return;
      appliedQueryRef.current = key;
      applyMode('manual');
      return;
    }

    if (materials.length === 0) {
      if (mode !== 'manual') setMode('manual');
      return;
    }

    const key = `material:${queryMaterialId}`;
    if (appliedQueryRef.current === key) return;
    const matched = materials.find((mat) => mat.id === queryMaterialId);
    appliedQueryRef.current = key;

    if (!matched) {
      applyMode('manual');
      return;
    }

    const deficit = Math.ceil(matched.stok_minimum - matched.stok_saat_ini);
    const suggestedQty = Math.max(1, deficit > 0 ? deficit : 1);
    setMode('manual');
    setOcrBanner(null);
    setFieldErrors([]);
    setTotalZeroConfirmed(false);
    setSaveSuccess(null);
    setIsDirty(false);
    idempotencyKeyRef.current = null;
    scanFileRef.current = null;
    setScanFile(null);
    setSelectedFileName('');
    setPreview('');
    setDraft({
      ...blankDraft('manual'),
      kategori: normalizeExpenseCategory(matched.kategori_bahan || 'bahan'),
      items: [
        blankItem({
          material_id: matched.id,
          nama_bahan: matched.nama,
          kategori_bahan: matched.kategori_bahan || 'bahan',
          qty: String(suggestedQty),
          satuan: matched.satuan,
          harga_satuan: String(matched.harga_per_satuan || 0),
        }),
      ],
    });
  }, [applyMode, materials, mode, queryMaterialId, queryMode, setPreview]);

  const requestModeSwitch = useCallback(
    (next: ExpenseSourceValue) => {
      if (next === mode) return;
      if (isDirty) {
        setPendingAction(next);
        return;
      }
      applyMode(next);
    },
    [applyMode, isDirty, mode]
  );

  const validateReceiptFile = useCallback(
    (file: File): boolean => {
      if (!isAllowedImage(file)) {
        showToast(describeError('UNSUPPORTED_MEDIA_TYPE').message, 'error');
        return false;
      }
      if (file.size > MAX_RECEIPT_BYTES) {
        showToast(describeError('FILE_TOO_LARGE').message, 'error');
        return false;
      }
      return true;
    },
    [showToast]
  );

  const mapOcrItems = useCallback((data: OcrScanData): ExpenseDraftItemState[] => {
    const topConfidence = Number(data.confidence ?? 0);
    return (data.items || []).map((item) => {
      const confidence = Math.min(100, Math.max(0, Number(item.confidence ?? topConfidence) || 0));
      const low = Boolean(item.perlu_verifikasi) || confidence < LOW_CONFIDENCE_THRESHOLD;
      return {
        nama_bahan: String(item.nama_bahan || item.nama_item || '').trim(),
        kategori_bahan: String(item.kategori_bahan || 'operasional'),
        material_id: '',
        qty: String(item.qty ?? 1),
        satuan: String(item.satuan || 'pcs'),
        harga_satuan: String(item.harga_satuan ?? 0),
        confidence,
        perlu_verifikasi: low,
        checked: !low,
      };
    });
  }, []);

  const runScan = useCallback(
    async (file: File) => {
      setIsScanning(true);
      setOcrBanner(null);
      setFieldErrors([]);
      setSaveSuccess(null);
      try {
        const data = await scanReceiptOcr(file);
        const needsVerification =
          Boolean(data.perlu_verifikasi) || data.code === 'OCR_LOW_CONFIDENCE';
        setDraft({
          toko: String(data.toko || '').trim(),
          tanggal: /^\d{4}-\d{2}-\d{2}$/.test(String(data.tanggal || ''))
            ? String(data.tanggal)
            : todayIso(),
          kategori: normalizeExpenseCategory(String(data.kategori || 'bahan')),
          sumber: 'ocr',
          confidence: Math.min(100, Math.max(0, Number(data.confidence ?? 0))),
          needs_verification: needsVerification,
          is_fallback: Boolean(data.is_fallback),
          ocr_log_id: data.ocr_log_id || null,
          items: mapOcrItems(data),
        });
        setMode('ocr');
        setIsDirty(true);
        setTotalZeroConfirmed(false);
        scanFileRef.current = file;
        setScanFile(file);

        if (data.is_fallback) {
          const descriptor = describeError('AI_UNAVAILABLE');
          setOcrBanner({
            code: 'AI_UNAVAILABLE',
            title: descriptor.title,
            message: descriptor.message,
            isFallback: true,
          });
        } else if (needsVerification) {
          const descriptor = describeError('OCR_LOW_CONFIDENCE');
          setOcrBanner({
            code: 'OCR_LOW_CONFIDENCE',
            title: descriptor.title,
            message: descriptor.message,
            isFallback: false,
          });
        } else {
          showToast('Pembacaan nota OCR selesai dengan akurat.', 'success');
        }
      } catch (err) {
        if (isRequestCanceled(err)) return;
        const code = isApiError(err) ? err.code : 'AI_UNAVAILABLE';
        const descriptor = describeError(
          code === 'AI_TIMEOUT' || code === 'AI_QUOTA_EXCEEDED' ? code : 'AI_UNAVAILABLE'
        );
        setOcrBanner({
          code:
            code === 'AI_TIMEOUT' || code === 'AI_QUOTA_EXCEEDED' ? code : 'AI_UNAVAILABLE',
          title: descriptor.title,
          message: descriptor.message,
          isFallback: true,
        });
      } finally {
        setIsScanning(false);
        refreshAiStatus();
      }
    },
    [mapOcrItems, refreshAiStatus, showToast]
  );

  const startScanWithFile = useCallback(
    (file: File, previewUrl: string) => {
      void runScan(file);
      setPreview(previewUrl);
      setSelectedFileName(file.name);
    },
    [runScan, setPreview]
  );

  const handleSelectedFile = useCallback(
    (file: File) => {
      if (!validateReceiptFile(file)) return;
      const previewUrl = URL.createObjectURL(file);
      if (isDirty) {
        pendingFileRef.current = file;
        pendingPreviewRef.current = previewUrl;
        setPendingAction('scan');
        return;
      }
      startScanWithFile(file, previewUrl);
    },
    [isDirty, startScanWithFile, validateReceiptFile]
  );

  const handleScanFile = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      handleSelectedFile(file);
    },
    [handleSelectedFile]
  );

  const handleScanSample = useCallback(async () => {
    try {
      const response = await fetch('/assets/corak_batikHitam.jpg');
      if (!response.ok) throw new Error('sample-fetch');
      const blob = await response.blob();
      const sample = new File([blob], 'nota-contoh-sumber-rejeki.jpg', { type: 'image/jpeg' });
      handleSelectedFile(sample);
    } catch {
      showToast(describeError('NETWORK_ERROR').message, 'error');
    }
  }, [handleSelectedFile, showToast]);

  const confirmPendingAction = useCallback(() => {
    const action = pendingAction;
    setPendingAction(null);
    if (action === 'manual') {
      applyMode('manual');
      return;
    }
    if (action === 'ocr') {
      applyMode('ocr');
      return;
    }
    if (action === 'scan' && pendingFileRef.current) {
      const file = pendingFileRef.current;
      const preview = pendingPreviewRef.current;
      pendingFileRef.current = null;
      pendingPreviewRef.current = '';
      applyMode('ocr');
      setPreview(preview);
      setSelectedFileName(file.name);
      void runScan(file);
    }
  }, [applyMode, pendingAction, runScan, setPreview]);

  const cancelPendingAction = useCallback(() => {
    setPendingAction(null);
    if (pendingPreviewRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(pendingPreviewRef.current);
    }
    pendingFileRef.current = null;
    pendingPreviewRef.current = '';
  }, []);

  const clearFieldError = useCallback((field: string) => {
    setFieldErrors((prev) => prev.filter((item) => item.field !== field));
  }, []);

  const handleUpdateDraftField = useCallback(
    <K extends 'toko' | 'tanggal' | 'kategori'>(field: K, value: ExpenseDraftState[K]) => {
      setDraft((prev) => ({ ...prev, [field]: value }));
      setIsDirty(true);
      clearFieldError(field);
    },
    [clearFieldError]
  );

  const handleUpdateItemField = useCallback(
    (
      index: number,
      field: 'nama_bahan' | 'kategori_bahan' | 'material_id' | 'qty' | 'satuan' | 'harga_satuan',
      value: string
    ) => {
      setDraft((prev) => ({
        ...prev,
        items: prev.items.map((item, i) => {
          if (i !== index) return item;
          const updated = { ...item, [field]: value };
          if (field === 'material_id') {
            const matched = materials.find((mat) => mat.id === value);
            if (matched) {
              updated.nama_bahan = matched.nama;
              updated.satuan = matched.satuan;
            }
          }
          if (
            item.perlu_verifikasi &&
            ['nama_bahan', 'material_id', 'qty', 'satuan', 'harga_satuan'].includes(field)
          ) {
            updated.checked = true;
          }
          return updated;
        }),
      }));
      setIsDirty(true);
      clearFieldError(`items.${index}.${field}`);
    },
    [clearFieldError, materials]
  );

  const handleToggleItemChecked = useCallback((index: number, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === index ? { ...item, checked } : item)),
    }));
    setIsDirty(true);
  }, []);

  const handleAddDraftItem = useCallback(() => {
    setDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        blankItem({
          kategori_bahan: prev.kategori,
          confidence: 100,
          perlu_verifikasi: false,
          checked: true,
        }),
      ],
    }));
    setIsDirty(true);
  }, []);

  const handleRemoveDraftItem = useCallback((index: number) => {
    setDraft((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
    setIsDirty(true);
  }, []);

  const handleCancelDraft = useCallback(() => {
    applyMode(mode);
  }, [applyMode, mode]);

  const validateDraft = useCallback(
    (): FieldError[] => validateExpenseDraft(draft, totalDraft, totalZeroConfirmed),
    [draft, totalDraft, totalZeroConfirmed],
  );

  // Validasi field-level saat blur: pertahankan pesan lain, perbarui field yang disentuh.
  const validateField = useCallback(
    (field: string) => {
      const all = validateDraft();
      const matched = all.filter(
        (item) => item.field === field || item.field.startsWith(`${field}.`)
      );
      setFieldErrors((prev) => [
        ...prev.filter((item) => item.field !== field && !item.field.startsWith(`${field}.`)),
        ...matched,
      ]);
      return matched;
    },
    [validateDraft]
  );

  const focusFirstInvalid = useCallback((field: string | undefined) => {
    if (!field) return;
    const target =
      document.querySelector<HTMLElement>(`[data-exp-field="${field}"]`) ||
      document.querySelector<HTMLElement>(
        `[data-exp-field="${field.split('.').slice(0, 2).join('.')}"]`
      ) ||
      document.getElementById('exp-toko');
    target?.focus();
  }, []);

  const applyFieldErrors = useCallback(
    (errors: FieldError[]) => {
      setFieldErrors(errors);
      focusFirstInvalid(errors[0]?.field);
    },
    [focusFirstInvalid]
  );

  useEffect(() => {
    if (!isDirty) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // UX-9: cegah pindah halaman SPA tanpa konfirmasi saat draf terisi.
  useEffect(() => {
    if (!isDirty) return undefined;
    const handler = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      event.preventDefault();
      setPendingNavigation(`${url.pathname}${url.search}`);
    };
    document.addEventListener('click', handler, true);
    return () => document.removeEventListener('click', handler, true);
  }, [isDirty]);

  const confirmNavigation = useCallback(() => {
    const target = pendingNavigation;
    setPendingNavigation(null);
    if (target) window.location.assign(target);
  }, [pendingNavigation]);

  const cancelNavigation = useCallback(() => setPendingNavigation(null), []);

  const handleUploadProof = useCallback(
    async (expenseId: string, file: File): Promise<ReceiptUploadResult | null> => {
      if (!validateReceiptFile(file)) return null;
      setIsUploadingProof(true);
      try {
        const { receipt, message } = await uploadExpenseReceipt(expenseId, file);
        setSaveSuccess((prev) =>
          prev && prev.expenseId === expenseId ? { ...prev, proofUploaded: true } : prev
        );
        showToast(message || 'Bukti nota berhasil diunggah.', 'success');
        return receipt;
      } catch (err) {
        const code = isApiError(err) ? err.code : 'STORAGE_ERROR';
        showToast(describeError(code).message, 'error');
        return null;
      } finally {
        setIsUploadingProof(false);
      }
    },
    [showToast, validateReceiptFile]
  );

  const loadProof = useCallback(
    (expenseId: string, signal?: AbortSignal): Promise<ReceiptAccess> =>
      getExpenseReceipt(expenseId, signal),
    []
  );

  const handleApprove = useCallback(
    async (expense: ExpenseApi): Promise<boolean> => {
      try {
        const { message } = await approveExpense(expense.id);
        refreshHistory();
        emitExpenseSync();
        showToast(message || 'Pengeluaran ditandai terverifikasi.', 'success');
        return true;
      } catch (err) {
        const code = isApiError(err) ? err.code : 'INTERNAL_ERROR';
        showToast(describeError(code).message, 'error');
        return false;
      }
    },
    [refreshHistory, showToast]
  );

  const handleDelete = useCallback(
    async (expense: ExpenseApi): Promise<boolean> => {
      try {
        const { message } = await deleteExpense(expense.id);
        refreshHistory();
        emitExpenseSync();
        showToast(message || 'Pengeluaran berhasil dihapus.', 'success');
        return true;
      } catch (err) {
        const code = isApiError(err) ? err.code : 'INTERNAL_ERROR';
        showToast(describeError(code).message, 'error');
        return false;
      }
    },
    [refreshHistory, showToast]
  );

  const handleUpdateExpense = useCallback(
    async (id: string, payload: Partial<CreateExpensePayload>): Promise<boolean> => {
      try {
        const { message } = await updateExpense(id, payload);
        refreshHistory();
        void loadMaterials();
        emitExpenseSync();
        showToast(message || 'Pengeluaran berhasil diperbarui.', 'success');
        return true;
      } catch (err) {
        const fieldErrorsFromServer = extractFieldErrors(err as unknown);
        if (fieldErrorsFromServer.length > 0) {
          applyFieldErrors(fieldErrorsFromServer);
        }
        const code = isApiError(err) ? err.code : 'INTERNAL_ERROR';
        showToast(describeError(code).message, 'error');
        return false;
      }
    },
    [applyFieldErrors, loadMaterials, refreshHistory, showToast]
  );

  const handleSaveExpense = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (isSaving) return;

      if (pendingVerificationCount > 0) {
        showToast(
          `Selesaikan verifikasi ${pendingVerificationCount} baris lagi sebelum menyimpan.`,
          'warning'
        );
        return;
      }
      const errors = validateDraft();
      if (errors.length > 0) {
        applyFieldErrors(errors);
        return;
      }

      const payloadItems = draft.items.map((item) => ({
        material_id: item.material_id || undefined,
        nama_bahan: item.nama_bahan.trim(),
        kategori_bahan: item.kategori_bahan || undefined,
        qty: Number(item.qty) || 0,
        satuan: item.satuan.trim(),
        harga_satuan: Number(item.harga_satuan) || 0,
        auto_register_material: true,
      }));

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = createIdempotencyKey();
      }
      const idempotencyKey = idempotencyKeyRef.current;

      const payload: CreateExpensePayload = {
        tanggal: draft.tanggal,
        toko: draft.toko.trim(),
        kategori: draft.kategori,
        total: totalDraft,
        sumber: mode,
        status_verifikasi: 'terverifikasi',
        bukti_url: null,
        konfirmasi_total_nol: totalZeroConfirmed,
        ocr_log_id: mode === 'ocr' ? draft.ocr_log_id : null,
        koreksi_pengguna:
          mode === 'ocr' && draft.ocr_log_id ? { items: payloadItems } : undefined,
        items: payloadItems,
      };

      setIsSaving(true);
      try {
        const { result, message } = await createExpense(payload, idempotencyKey);
        setSaveSuccess({
          expenseId: result.expense.id,
          kode: result.expense.kode_pengeluaran,
          wma_updates: result.wma_updates || [],
          created_materials: result.created_materials || [],
          proofUploaded: false,
        });
        showToast(
          message || 'Pengeluaran berhasil dicatat dan harga bahan HPP diperbarui.',
          'success'
        );

        const fileForProof = scanFileRef.current;
        scanFileRef.current = null;
        setScanFile(null);
        setDraft(blankDraft('ocr'));
        setMode('ocr');
        setPreview('');
        setSelectedFileName('');
        setIsDirty(false);
        setFieldErrors([]);
        setOcrBanner(null);
        setTotalZeroConfirmed(false);
        idempotencyKeyRef.current = null;

        void refreshHistory();
        void loadMaterials();
        emitExpenseSync();
        if (searchParams.has('material_id') || searchParams.has('mode')) {
          appliedQueryRef.current = '';
          setSearchParams({}, { replace: true });
        }

        if (fileForProof) {
          void handleUploadProof(result.expense.id, fileForProof);
        }
      } catch (err) {
        if (isRequestCanceled(err)) return;
        const fieldErrorsFromServer = extractFieldErrors(err as unknown);
        if (fieldErrorsFromServer.length > 0) {
          applyFieldErrors(fieldErrorsFromServer);
        }
        const code = isApiError(err) ? err.code : 'NETWORK_ERROR';
        const retryAfterSeconds = (err as { retryAfterSeconds?: number }).retryAfterSeconds;
        showToast(describeError(code, { retryAfterSeconds }).message, 'error');
      } finally {
        setIsSaving(false);
      }
    },
    [
      applyFieldErrors,
      draft,
      handleUploadProof,
      isSaving,
      loadMaterials,
      mode,
      pendingVerificationCount,
      refreshHistory,
      searchParams,
      setPreview,
      setSearchParams,
      showToast,
      totalDraft,
      totalZeroConfirmed,
      validateDraft,
    ]
  );

  return {
    materials,
    expenses: sortedExpenses,
    summary,
    availableCategories,
    pagination,
    filters,
    isLoadingList,
    listError,
    updateFilter,
    resetFilters,
    setPage,
    refreshHistory,
    mode,
    draft,
    totalDraft,
    lowConfidenceCount,
    pendingVerificationCount,
    totalZeroConfirmed,
    setTotalZeroConfirmed,
    fieldErrors,
    validateField,
    isDirty,
    isScanning,
    isSaving,
    isUploadingProof,
    aiStatus,
    ocrBanner,
    previewImageUrl,
    selectedFileName,
    scanFile,
    saveSuccess,
    setSaveSuccess,
    pendingAction,
    pendingNavigation,
    confirmNavigation,
    cancelNavigation,
    refreshAiStatus,
    handleScanFile,
    handleSelectedFile,
    handleScanSample,
    requestModeSwitch,
    confirmPendingAction,
    cancelPendingAction,
    handleUpdateDraftField,
    handleUpdateItemField,
    handleToggleItemChecked,
    handleAddDraftItem,
    handleRemoveDraftItem,
    handleCancelDraft,
    handleSaveExpense,
    handleUploadProof,
    handleApprove,
    handleDelete,
    handleUpdateExpense,
    loadProof,
  };
}

