import { useCallback, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileWarning,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input, NumberInput, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { SkeletonBox } from '../components/ui/Skeleton';
import { ExpenseHistorySection } from '../features/expenses/ExpenseHistorySection';
import { OcrScannerCard } from '../features/expenses/OcrScannerCard';
import { WebcamCaptureModal } from '../features/expenses/WebcamCaptureModal';
import { useExpensesFeature } from '../features/expenses/useExpensesFeature';
import { useAuth } from '../hooks/useAuth';
import { describeError, fieldErrorMessage } from '../lib/errors';
import type { Expense as ExpenseApi } from '../types/api';
import { cn } from '../utils/cn';
import { formatRupiah, formatTanggalId } from '../utils/formatters';

interface ExpensesOcrPageProps {
  embedded?: boolean;
}

interface ProofState {
  loading: boolean;
  error: string | null;
  url: string | null;
  expiresIn: number | null;
}

const EMPTY_PROOF: ProofState = { loading: false, error: null, url: null, expiresIn: null };

export function ExpensesOcrPage({ embedded = false }: ExpensesOcrPageProps) {
  const { user, role } = useAuth();
  const isOwner = role === 'owner';

  const {
    materials,
    expenses,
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
    isScanning,
    isSaving,
    isUploadingProof,
    aiStatus,
    ocrBanner,
    previewImageUrl,
    selectedFileName,
    saveSuccess,
    setSaveSuccess,
    pendingAction,
    pendingNavigation,
    confirmNavigation,
    cancelNavigation,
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
  } = useExpensesFeature();

  const [selectedExpense, setSelectedExpense] = useState<ExpenseApi | null>(null);
  const [proofState, setProofState] = useState<ProofState>(EMPTY_PROOF);
  const [approveTarget, setApproveTarget] = useState<ExpenseApi | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseApi | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ toko: '', tanggal: '', kategori: 'bahan' });
  const [editBusy, setEditBusy] = useState(false);
  const proofObjectUrlRef = useRef<string>('');

  const resetProof = useCallback(() => {
    if (proofObjectUrlRef.current) {
      URL.revokeObjectURL(proofObjectUrlRef.current);
      proofObjectUrlRef.current = '';
    }
    setProofState(EMPTY_PROOF);
  }, []);

  const openDetail = useCallback(
    (expense: ExpenseApi) => {
      resetProof();
      setSelectedExpense(expense);
      setIsEditing(false);
      setEditForm({
        toko: expense.toko,
        tanggal: String(expense.tanggal).slice(0, 10),
        kategori: expense.kategori,
      });
    },
    [resetProof]
  );

  const closeDetail = useCallback(() => {
    resetProof();
    setSelectedExpense(null);
    setIsEditing(false);
  }, [resetProof]);

  const fetchProof = useCallback(
    async (expense: ExpenseApi) => {
      resetProof();
      setProofState({ loading: true, error: null, url: null, expiresIn: null });
      try {
        const access = await loadProof(expense.id);
        if (access.object_url) proofObjectUrlRef.current = access.object_url;
        const url = access.receipt_url || access.object_url || '';
        if (!url) {
          setProofState({
            loading: false,
            error: describeError('NOT_FOUND').message,
            url: null,
            expiresIn: null,
          });
          return;
        }
        setProofState({
          loading: false,
          error: null,
          url,
          expiresIn: access.expires_in_seconds,
        });
      } catch (err) {
        const code = (err as { code?: string }).code || 'INTERNAL_ERROR';
        setProofState({
          loading: false,
          error: describeError(code).message,
          url: null,
          expiresIn: null,
        });
      }
    },
    [loadProof, resetProof]
  );

  const handleDetailUpload = useCallback(
    async (file: File | null) => {
      if (!file || !selectedExpense) return;
      const receipt = await handleUploadProof(selectedExpense.id, file);
      if (receipt) {
        await fetchProof(selectedExpense);
        refreshHistory();
      }
    },
    [fetchProof, handleUploadProof, refreshHistory, selectedExpense]
  );

  const handleConfirmApprove = useCallback(async () => {
    if (!approveTarget) return;
    const ok = await handleApprove(approveTarget);
    if (ok) {
      setSelectedExpense((prev) =>
        prev && prev.id === approveTarget.id
          ? { ...prev, status_verifikasi: 'terverifikasi' }
          : prev
      );
      setApproveTarget(null);
    }
  }, [approveTarget, handleApprove]);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    const ok = await handleDelete(deleteTarget);
    if (ok) {
      setDeleteTarget(null);
      if (selectedExpense?.id === deleteTarget.id) closeDetail();
    }
  }, [closeDetail, deleteTarget, handleDelete, selectedExpense?.id]);

  const handleEditSave = useCallback(async () => {
    if (!selectedExpense) return;
    setEditBusy(true);
    const ok = await handleUpdateExpense(selectedExpense.id, {
      toko: editForm.toko.trim(),
      tanggal: editForm.tanggal,
      kategori: editForm.kategori,
    });
    setEditBusy(false);
    if (ok) {
      setIsEditing(false);
      setSelectedExpense((prev) =>
        prev
          ? {
              ...prev,
              toko: editForm.toko.trim(),
              tanggal: editForm.tanggal,
              kategori: editForm.kategori,
            }
          : prev
      );
    }
  }, [editForm, handleUpdateExpense, selectedExpense]);

  const canEditSelected = Boolean(
    selectedExpense &&
      (isOwner ||
        (selectedExpense.created_by === user?.id &&
          Date.now() - new Date(selectedExpense.created_at).getTime() <= 24 * 60 * 60 * 1000))
  );

  const renderStatusBadge = () => {
    if (mode === 'manual') {
      return <Badge variant="neutral">Diisi manual</Badge>;
    }
    if (draft.needs_verification) {
      return (
        <Badge variant="warning">
          <FileWarning className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Perlu dicek</span>
        </Badge>
      );
    }
    return (
      <Badge variant="sage">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Terbaca jelas</span>
      </Badge>
    );
  };

  const HeadingTag = embedded ? 'h2' : 'h1';
  const tokoError = fieldErrorMessage(fieldErrors, 'toko');
  const kategoriError = fieldErrorMessage(fieldErrors, 'kategori');
  const totalError = fieldErrorMessage(fieldErrors, 'total');
  const itemsError = fieldErrorMessage(fieldErrors, 'items');
  const saveLocked = pendingVerificationCount > 0 || isSaving || isScanning;
  const saveTooltip =
    pendingVerificationCount > 0
      ? `Selesaikan verifikasi ${pendingVerificationCount} baris lagi`
      : undefined;

  return (
    <section className={cn(!embedded && 'mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8')}>
      <PageHeader
        as={HeadingTag}
        title="Nota Belanja"
        description="Ambil foto nota, periksa baris kuning, lalu simpan. Harga bahan dan HPP ikut diperbarui."
        action={!isOwner ? <Badge variant="neutral">Kasir • verifikasi Pemilik</Badge> : null}
      />

      {ocrBanner ? (
        <div
          role="alert"
          className="mb-5 flex flex-col gap-3 rounded-xl border border-warning-400 bg-warning-50 p-4 text-sm text-warning-950 sm:flex-row sm:items-start"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-700" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-semibold">{ocrBanner.title}</p>
            <p className="mt-0.5">{ocrBanner.message}</p>
            {ocrBanner.isFallback ? (
              <p className="mt-1 text-xs">
                Draf sudah diisi sebisa mungkin. Lengkapi angka atau lanjutkan dengan input manual.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => document.getElementById('ocr-camera-input')?.click()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Coba Lagi</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => requestModeSwitch('manual')}>
              <span>Input Manual</span>
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <OcrScannerCard
          previewImageUrl={previewImageUrl}
          selectedFileName={selectedFileName}
          aiStatus={aiStatus}
          isScanning={isScanning}
          onCameraChange={handleScanFile}
          onUploadChange={handleScanFile}
          onRequestWebcam={() => setWebcamOpen(true)}
          onSample={handleScanSample}
          onManual={() => requestModeSwitch('manual')}
        />

        <form onSubmit={handleSaveExpense} className="lg:col-span-7">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-canvas-200 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-forest-900">
                  {mode === 'manual' ? 'Isi nota manual' : 'Hasil baca nota'}
                </h2>
                <p className="text-xs text-forest-800/75">
                  {mode === 'manual' ? 'Diisi manual' : 'Dari foto nota'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {mode === 'manual' ? (
                  <button
                    type="button"
                    onClick={() => requestModeSwitch('ocr')}
                    className="text-xs font-semibold text-soga-900 hover:underline"
                  >
                    Kembali ke pemindaian
                  </button>
                ) : null}
                {renderStatusBadge()}
              </div>
            </div>

            {isScanning ? (
              <div className="mt-6 space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-soga-900">
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Memproses OCR...</span>
                </div>
                <SkeletonBox className="h-12 w-full" />
                <SkeletonBox className="h-32 w-full" />
              </div>
            ) : (
              <div className="mt-4 space-y-4">

                {mode === 'ocr' && lowConfidenceCount > 0 ? (
                  <div className="rounded-xl border border-warning-400 bg-warning-50 p-3.5 text-xs leading-relaxed text-warning-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>
                        {lowConfidenceCount} dari {draft.items.length} baris perlu diperiksa
                      </strong>
                      <span>
                        {lowConfidenceCount - pendingVerificationCount}/{lowConfidenceCount} sudah
                        dicentang
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-warning-200">
                      <div
                        className="h-full rounded-full bg-warning-600 transition-all"
                        style={{
                          width: `${
                            lowConfidenceCount
                              ? ((lowConfidenceCount - pendingVerificationCount) /
                                  lowConfidenceCount) *
                                100
                              : 100
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}

                {ocrBanner?.code === 'OCR_LOW_CONFIDENCE' ? (
                  <div className="rounded-xl border border-warning-400 bg-warning-50 p-3.5 text-xs leading-relaxed text-warning-950">
                    <strong>Perlu dicek:</strong> Baris bertanda kuning belum tentu benar. Centang
                    “Sudah diperiksa” setelah memastikan angka sesuai nota.
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Input
                      id="exp-toko"
                      label="Nama Toko / Suplier"
                      value={draft.toko}
                      onChange={(event) => handleUpdateDraftField('toko', event.target.value)}
                      onBlur={() => validateField('toko')}
                      placeholder="Contoh: Toko Bahan Batik Sumber Malam"
                      error={tokoError || undefined}
                      autoFocus={!draft.toko}
                      data-exp-field="toko"
                      maxLength={160}
                    />
                  </div>
                  <Input
                    id="exp-tanggal"
                    type="date"
                    label="Tanggal Transaksi"
                    value={draft.tanggal}
                    onChange={(event) => handleUpdateDraftField('tanggal', event.target.value)}
                    error={undefined}
                  />
                </div>

                <Select
                  id="exp-kategori"
                  label="Kategori Pengeluaran"
                  value={draft.kategori}
                  onChange={(event) => handleUpdateDraftField('kategori', event.target.value)}
                  onBlur={() => validateField('kategori')}
                  error={kategoriError || undefined}
                  data-exp-field="kategori"
                >
                  <option value="bahan">Bahan Baku (Kain Mori, Malam, Pewarna)</option>
                  <option value="alat">Alat Produksi (Canting, Wajan, Kompor)</option>
                  <option value="operasional">Operasional (Gas, Listrik, Kemasan)</option>
                </Select>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-forest-900">
                      Rincian barang (dicocokkan ke bahan HPP)
                    </p>
                    <button
                      type="button"
                      onClick={handleAddDraftItem}
                      className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-soga-900 hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tambah Baris</span>
                    </button>
                  </div>

                  {itemsError ? (
                    <p role="alert" className="text-xs font-medium text-danger-700">
                      {itemsError}
                    </p>
                  ) : null}

                  <div className="space-y-2.5">
                    {draft.items.map((item, idx) => {
                      const subtotal =
                        (Number(item.qty) || 0) * (Number(item.harga_satuan) || 0);
                      const needsCorrection = item.perlu_verifikasi && !item.checked;
                      const rowErrors = {
                        nama_bahan: fieldErrorMessage(fieldErrors, `items.${idx}.nama_bahan`),
                        qty: fieldErrorMessage(fieldErrors, `items.${idx}.qty`),
                        satuan: fieldErrorMessage(fieldErrors, `items.${idx}.satuan`),
                        harga_satuan: fieldErrorMessage(
                          fieldErrors,
                          `items.${idx}.harga_satuan`
                        ),
                      };
                      return (
                        <div
                          key={idx}
                          className={cn(
                            'grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-12 sm:items-center',
                            needsCorrection
                              ? 'border-warning-400 bg-warning-50/60'
                              : 'border-soga-400/50 bg-canvas-50/70'
                          )}
                        >
                          <div className="space-y-1 sm:col-span-5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-forest-900">
                                {item.nama_bahan || `Baris ${idx + 1}`}
                              </span>
                              {item.perlu_verifikasi ? (
                                <Badge variant={item.checked ? 'sage' : 'warning'}>
                                  {item.checked ? 'Sudah dicek' : 'Perlu dicek'}
                                </Badge>
                              ) : null}
                            </div>
                            <input
                              type="text"
                              aria-label={`Nama barang baris ${idx + 1}`}
                              value={item.nama_bahan}
                              onChange={(event) =>
                                handleUpdateItemField(idx, 'nama_bahan', event.target.value)
                              }
                              onBlur={() => validateField(`items.${idx}.nama_bahan`)}
                              data-exp-field={`items.${idx}.nama_bahan`}
                              maxLength={160}
                              className="min-h-10 w-full rounded-lg border border-soga-400/70 bg-white px-2.5 text-sm text-forest-900 focus:outline-none focus:ring-2 focus:ring-soga-700"
                            />
                            {rowErrors.nama_bahan ? (
                              <p role="alert" className="text-[11px] font-medium text-danger-700">
                                {rowErrors.nama_bahan}
                              </p>
                            ) : null}
                            <select
                              aria-label={`Cocokkan master bahan baris ${idx + 1}`}
                              value={item.material_id}
                              onChange={(event) =>
                                handleUpdateItemField(idx, 'material_id', event.target.value)
                              }
                              className="w-full rounded border border-soga-400/60 bg-white px-2 py-1 text-xs text-forest-800"
                            >
                              <option value="">Bahan baru / bukan bahan HPP</option>
                              {materials.map((mat) => (
                                <option key={mat.id} value={mat.id}>
                                  {mat.nama}
                                </option>
                              ))}
                            </select>
                            {item.perlu_verifikasi ? (
                              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-forest-800">
                                <input
                                  type="checkbox"
                                  checked={item.checked}
                                  onChange={(event) =>
                                    handleToggleItemChecked(idx, event.target.checked)
                                  }
                                  className="h-4 w-4 accent-soga-900"
                                />
                                <span>Sudah diperiksa</span>
                              </label>
                            ) : null}
                          </div>

                          <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                            <div className="space-y-1">
                              <NumberInput
                                allowDecimal
                                min="0"
                                step="0.5"
                                aria-label={`Jumlah baris ${idx + 1}`}
                                value={item.qty}
                                onChange={(event) =>
                                  handleUpdateItemField(idx, 'qty', event.target.value)
                                }
                                onBlur={() => validateField(`items.${idx}.qty`)}
                                data-exp-field={`items.${idx}.qty`}
                                className="min-h-10 w-full rounded-lg border border-soga-400/70 bg-white px-2.5 text-sm font-semibold text-forest-900"
                              />
                              {rowErrors.qty ? (
                                <p role="alert" className="text-[11px] font-medium text-danger-700">
                                  {rowErrors.qty}
                                </p>
                              ) : null}
                            </div>
                            <div className="space-y-1">
                              <NumberInput
                                min="0"
                                step="500"
                                aria-label={`Harga satuan baris ${idx + 1}`}
                                value={item.harga_satuan}
                                onChange={(event) =>
                                  handleUpdateItemField(idx, 'harga_satuan', event.target.value)
                                }
                                onBlur={() => validateField(`items.${idx}.harga_satuan`)}
                                data-exp-field={`items.${idx}.harga_satuan`}
                                className="min-h-10 w-full rounded-lg border border-soga-400/70 bg-white px-2.5 text-sm font-semibold text-forest-900"
                              />
                              {rowErrors.harga_satuan ? (
                                <p role="alert" className="text-[11px] font-medium text-danger-700">
                                  {rowErrors.harga_satuan}
                                </p>
                              ) : null}
                            </div>
                            <input
                              type="text"
                              aria-label={`Satuan baris ${idx + 1}`}
                              value={item.satuan}
                              onChange={(event) =>
                                handleUpdateItemField(idx, 'satuan', event.target.value)
                              }
                              onBlur={() => validateField(`items.${idx}.satuan`)}
                              data-exp-field={`items.${idx}.satuan`}
                              maxLength={30}
                              className="col-span-2 min-h-10 w-full rounded-lg border border-soga-400/70 bg-white px-2.5 text-xs text-forest-900 focus:outline-none focus:ring-2 focus:ring-soga-700"
                            />
                            {rowErrors.satuan ? (
                              <p
                                role="alert"
                                className="col-span-2 text-[11px] font-medium text-danger-700"
                              >
                                {rowErrors.satuan}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex items-center justify-between sm:col-span-3 sm:justify-end sm:gap-2">
                            <span className="font-sans text-sm font-bold tabular-nums text-forest-900">
                              {formatRupiah(subtotal)}
                            </span>
                            {draft.items.length > 1 ? (
                              <button
                                type="button"
                                aria-label={`Hapus baris item ${idx + 1}`}
                                onClick={() => handleRemoveDraftItem(idx)}
                                className="rounded p-1.5 text-danger-700 hover:bg-danger-50"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-canvas-200 pt-3">
                  <span className="text-sm font-semibold text-forest-900">Total nota:</span>
                  <span className="font-sans text-xl font-bold tabular-nums text-forest-900">
                    {formatRupiah(totalDraft)}
                  </span>
                </div>

                {totalDraft === 0 ? (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-warning-300 bg-warning-50/70 p-3 text-xs text-warning-950">
                    <input
                      type="checkbox"
                      checked={totalZeroConfirmed}
                      onChange={(event) => setTotalZeroConfirmed(event.target.checked)}
                      data-exp-field="total"
                      className="mt-0.5 h-4 w-4 accent-soga-900"
                    />
                    <span>
                      Saya mengizinkan penyimpanan pengeluaran dengan total Rp 0 (misalnya nota
                      gratis/retur). Centang untuk melanjutkan.
                    </span>
                  </label>
                ) : null}
                {totalError ? (
                  <p role="alert" className="text-xs font-medium text-danger-700">
                    {totalError}
                  </p>
                ) : null}

                <div className="rounded-lg bg-sage-200/35 px-3 py-2 text-xs text-forest-900">
                  Harga bahan yang terhubung ke HPP akan ikut diperbarui saat disimpan.
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCancelOpen(true)}
                    className="flex-1 sm:flex-none"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={isSaving}
                    disabled={saveLocked}
                    title={saveTooltip}
                    aria-describedby={pendingVerificationCount > 0 ? 'exp-save-hint' : undefined}
                    className="flex-1"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{isSaving ? 'Menyimpan & Hitung WMA...' : 'Simpan Nota'}</span>
                  </Button>
                </div>
                {pendingVerificationCount > 0 ? (
                  <p id="exp-save-hint" className="text-xs text-warning-900">
                    Selesaikan verifikasi {pendingVerificationCount} baris lagi sebelum menyimpan.
                  </p>
                ) : null}
              </div>
            )}
          </Card>
        </form>
      </div>

      {saveSuccess ? (
        <Card padding="sm" className="mt-6 space-y-3 border-sage-300 bg-sage-200/25">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-forest-900">
                Pengeluaran {saveSuccess.kode} tersimpan.
              </p>
              <p className="text-xs text-forest-800/80">
                {saveSuccess.wma_updates.length} harga bahan diperbarui
                {saveSuccess.created_materials.length > 0
                  ? ` • ${saveSuccess.created_materials.length} bahan baru didaftarkan`
                  : ''}
                .
              </p>
            </div>
            <Badge variant={saveSuccess.proofUploaded ? 'sage' : 'neutral'}>
              {saveSuccess.proofUploaded ? 'Bukti nota terunggah' : 'Bukti nota belum diunggah'}
            </Badge>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="saved-proof-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                event.target.value = '';
                if (file && saveSuccess) void handleUploadProof(saveSuccess.expenseId, file);
              }}
              className="sr-only h-0 w-0"
            />
            <label
              htmlFor="saved-proof-upload"
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-soga-600/60 bg-canvas-50 px-3.5 py-2 text-sm font-semibold text-soga-900 hover:bg-canvas-100"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{isUploadingProof ? 'Mengunggah bukti...' : 'Unggah Bukti Nota'}</span>
            </label>
            <Button variant="outline" size="sm" onClick={() => setSaveSuccess(null)}>
              Tutup Ringkasan
            </Button>
          </div>
          {saveSuccess.wma_updates.length > 0 ? (
            <ul className="space-y-1 text-xs text-forest-800">
              {saveSuccess.wma_updates.slice(0, 4).map((update) => (
                <li key={update.material_id}>
                  {update.nama}: WMA {formatRupiah(update.wma_baru)} • stok {update.stok_baru}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      {!embedded ? (
        <ExpenseHistorySection
          expenses={expenses}
          materials={materials}
          isLoading={isLoadingList}
          error={listError}
          filters={filters}
          summary={summary}
          pagination={pagination}
          availableCategories={availableCategories}
          canManage={isOwner}
          onUpdateFilter={updateFilter}
          onResetFilters={resetFilters}
          onPageChange={setPage}
          onRetry={refreshHistory}
          onOpenDetail={openDetail}
          onApprove={setApproveTarget}
          onDelete={setDeleteTarget}
        />
      ) : null}

      <Modal
        isOpen={Boolean(pendingAction)}
        onClose={cancelPendingAction}
        title="Buang draf saat ini?"
      >
        <p className="text-sm text-forest-800">
          Draf nota dan koreksi yang belum disimpan akan hilang. Lanjutkan hanya jika Anda sudah
          yakin.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={cancelPendingAction} autoFocus>
            Tetap di Sini
          </Button>
          <Button variant="danger" onClick={confirmPendingAction}>
            Buang &amp; Lanjut
          </Button>
        </div>
      </Modal>

      <Modal isOpen={cancelOpen} onClose={() => setCancelOpen(false)} title="Batalkan draf?">
        <p className="text-sm text-forest-800">
          Seluruh isian dan koreksi pada draf ini akan dikosongkan. Tindakan ini tidak dapat
          dibatalkan.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setCancelOpen(false)} autoFocus>
            Tetap di Sini
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setCancelOpen(false);
              handleCancelDraft();
            }}
          >
            Buang Draf
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(selectedExpense)}
        onClose={closeDetail}
        title={
          selectedExpense ? `Detail ${selectedExpense.kode_pengeluaran}` : 'Detail pengeluaran'
        }
        maxWidth="max-w-3xl"
      >
        {selectedExpense ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-forest-900">{selectedExpense.toko}</span>
              <Badge variant="neutral">
                {selectedExpense.sumber === 'ocr' ? 'Foto nota' : 'Manual'}
              </Badge>
              <Badge
                variant={
                  selectedExpense.status_verifikasi === 'perlu_verifikasi' ? 'warning' : 'sage'
                }
              >
                {selectedExpense.status_verifikasi === 'perlu_verifikasi'
                  ? 'Perlu verifikasi'
                  : 'Terverifikasi'}
              </Badge>
            </div>
            <p className="text-xs text-forest-800/75">
              {formatTanggalId(selectedExpense.tanggal)} • {selectedExpense.items?.length || 0}{' '}
              baris • total{' '}
              <strong className="tabular-nums text-forest-900">
                {formatRupiah(selectedExpense.total)}
              </strong>
            </p>

            {isEditing ? (
              <div className="space-y-3 rounded-xl border border-soga-400/50 bg-canvas-100/70 p-3">
                <Input
                  id="detail-edit-toko"
                  label="Nama Toko"
                  value={editForm.toko}
                  onChange={(event) =>
                    setEditForm((prev) => ({ ...prev, toko: event.target.value }))
                  }
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    id="detail-edit-tanggal"
                    type="date"
                    label="Tanggal"
                    value={editForm.tanggal}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, tanggal: event.target.value }))
                    }
                  />
                  <Select
                    id="detail-edit-kategori"
                    label="Kategori"
                    value={editForm.kategori}
                    onChange={(event) =>
                      setEditForm((prev) => ({ ...prev, kategori: event.target.value }))
                    }
                  >
                    <option value="bahan">Bahan Baku</option>
                    <option value="alat">Alat Produksi</option>
                    <option value="operasional">Operasional</option>
                  </Select>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setIsEditing(false)}>
                    Batal
                  </Button>
                  <Button variant="primary" isLoading={editBusy} onClick={handleEditSave}>
                    Simpan Perubahan
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-xs">
                    <thead className="text-forest-800/70">
                      <tr className="border-b border-canvas-200">
                        <th className="py-2 pr-2 font-semibold">Barang</th>
                        <th className="py-2 pr-2 font-semibold">Qty</th>
                        <th className="py-2 pr-2 font-semibold">Harga</th>
                        <th className="py-2 font-semibold text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedExpense.items || []).map((item, index) => (
                        <tr key={index} className="border-b border-canvas-100">
                          <td className="py-2 pr-2 text-forest-900">{item.nama_bahan}</td>
                          <td className="py-2 pr-2 tabular-nums">
                            {item.qty} {item.satuan}
                          </td>
                          <td className="py-2 pr-2 tabular-nums">
                            {formatRupiah(item.harga_satuan)}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {formatRupiah(item.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {canEditSelected ? (
                    <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                      Edit Pengeluaran
                    </Button>
                  ) : (
                    <p className="text-xs text-forest-800/75">
                      Data ini bukan milik Anda atau sudah lewat 24 jam. Perubahan memerlukan
                      Approve Pemilik.
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="space-y-2 rounded-xl border border-soga-400/50 bg-canvas-100/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-forest-900">Bukti nota privat</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchProof(selectedExpense)}
                  disabled={proofState.loading}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  <span>{proofState.loading ? 'Memuat bukti...' : 'Lihat Bukti Nota'}</span>
                </Button>
              </div>
              {proofState.loading ? <SkeletonBox className="h-40 w-full" /> : null}
              {!proofState.loading && proofState.error ? (
                <div role="alert" className="space-y-2">
                  <p className="text-xs text-danger-800">{proofState.error}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchProof(selectedExpense)}
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Coba Lagi</span>
                  </Button>
                </div>
              ) : null}
              {!proofState.loading && proofState.url ? (
                <>
                  <img
                    src={proofState.url}
                    alt="Bukti nota belanja"
                    className="max-h-72 w-full rounded-lg bg-white object-contain"
                    onError={() =>
                      setProofState({
                        loading: false,
                        error: describeError('NOT_FOUND').message,
                        url: null,
                        expiresIn: null,
                      })
                    }
                  />
                  {proofState.expiresIn ? (
                    <p className="text-[11px] text-forest-800/70">
                      URL berlaku ≤ {proofState.expiresIn} detik dan tidak disimpan di perangkat.
                    </p>
                  ) : null}
                </>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="detail-proof-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    event.target.value = '';
                    void handleDetailUpload(file);
                  }}
                  className="sr-only h-0 w-0"
                />
                <label
                  htmlFor="detail-proof-upload"
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-soga-600/60 bg-canvas-50 px-3.5 py-2 text-sm font-semibold text-soga-900 hover:bg-canvas-100"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isUploadingProof ? 'Mengunggah bukti...' : 'Unggah/Ganti Bukti Nota'}
                  </span>
                </label>
              </div>
            </div>

            {isOwner ? (
              <div className="flex flex-wrap justify-end gap-2 border-t border-canvas-200 pt-3">
                {selectedExpense.status_verifikasi === 'perlu_verifikasi' ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setApproveTarget(selectedExpense);
                    }}
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Tandai Terverifikasi</span>
                  </Button>
                ) : null}
                <Button
                  variant="danger"
                  onClick={() => {
                    setDeleteTarget(selectedExpense);
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Hapus Pengeluaran</span>
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Tandai pengeluaran terverifikasi?"
      >
        {approveTarget ? (
          <div className="space-y-3">
            <p className="text-sm text-forest-800">
              Pengeluaran <strong>{approveTarget.kode_pengeluaran}</strong> dari{' '}
              <strong>{approveTarget.toko}</strong> akan ditandai terverifikasi dan tidak lagi
              muncul pada filter “Perlu Verifikasi”.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApproveTarget(null)} autoFocus>
                Batal
              </Button>
              <Button variant="secondary" onClick={() => void handleConfirmApprove()}>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Tandai Terverifikasi</span>
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus pengeluaran?"
      >
        {deleteTarget ? (
          <div className="space-y-3">
            <p className="text-sm text-forest-800">
              Pengeluaran <strong>{deleteTarget.kode_pengeluaran}</strong> dari{' '}
              <strong>{deleteTarget.toko}</strong> akan dihapus permanen. Stok bahan akan
              dikembalikan dan WMA dihitung ulang dari riwayat tersisa.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)} autoFocus>
                Batal
              </Button>
              <Button variant="danger" onClick={() => void handleConfirmDelete()}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Hapus Pengeluaran</span>
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(pendingNavigation)}
        onClose={cancelNavigation}
        title="Tinggalkan halaman?"
      >
        <p className="text-sm text-forest-800">
          Draf nota dan koreksi yang belum disimpan akan hilang jika Anda pindah halaman sekarang.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={cancelNavigation} autoFocus>
            Tetap di Sini
          </Button>
          <Button variant="danger" onClick={confirmNavigation}>
            Tinggalkan Halaman
          </Button>
        </div>
      </Modal>

      <WebcamCaptureModal
        isOpen={webcamOpen}
        onClose={() => setWebcamOpen(false)}
        onCapture={(file) => {
          setWebcamOpen(false);
          handleSelectedFile(file);
        }}
        onFallback={() => {
          setWebcamOpen(false);
          document.getElementById('ocr-camera-input')?.click();
        }}
      />
    </section>
  );
}

export default ExpensesOcrPage;
