import { useCallback, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { ExpenseConfirmModals } from '../features/expenses/ExpenseConfirmModals';
import { ExpenseDetailModal } from '../features/expenses/ExpenseDetailModal';
import {
  ExpenseDraftFormCard,
  ExpenseSaveSuccessCard,
} from '../features/expenses/ExpenseDraftFormCard';
import { ExpenseHistorySection } from '../features/expenses/ExpenseHistorySection';
import { OcrScannerCard } from '../features/expenses/OcrScannerCard';
import { WebcamCaptureModal } from '../features/expenses/WebcamCaptureModal';
import { useExpensesFeature } from '../features/expenses/useExpensesFeature';
import { useAuth } from '../hooks/useAuth';
import type { Expense as ExpenseApi } from '../types/api';
import { cn } from '../utils/cn';

interface ExpensesOcrPageProps {
  embedded?: boolean;
}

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
  const [approveTarget, setApproveTarget] = useState<ExpenseApi | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseApi | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);

  const handleConfirmApprove = useCallback(async () => {
    if (!approveTarget) return;
    const ok = await handleApprove(approveTarget);
    if (ok) {
      setSelectedExpense((prev) =>
        prev && prev.id === approveTarget.id
          ? { ...prev, status_verifikasi: 'terverifikasi' }
          : prev,
      );
      setApproveTarget(null);
    }
  }, [approveTarget, handleApprove]);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    const ok = await handleDelete(deleteTarget);
    if (ok) {
      if (selectedExpense?.id === deleteTarget.id) setSelectedExpense(null);
      setDeleteTarget(null);
    }
  }, [deleteTarget, handleDelete, selectedExpense?.id]);

  const HeadingTag = embedded ? 'h2' : 'h1';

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

        <ExpenseDraftFormCard
          mode={mode}
          draft={draft}
          materials={materials}
          totalDraft={totalDraft}
          lowConfidenceCount={lowConfidenceCount}
          pendingVerificationCount={pendingVerificationCount}
          totalZeroConfirmed={totalZeroConfirmed}
          onChangeTotalZeroConfirmed={setTotalZeroConfirmed}
          fieldErrors={fieldErrors}
          validateField={validateField}
          isScanning={isScanning}
          isSaving={isSaving}
          ocrBanner={ocrBanner}
          onSwitchMode={requestModeSwitch}
          onUpdateDraftField={handleUpdateDraftField}
          onUpdateItemField={handleUpdateItemField}
          onToggleItemChecked={handleToggleItemChecked}
          onAddItem={handleAddDraftItem}
          onRemoveItem={handleRemoveDraftItem}
          onRequestCancel={() => setCancelOpen(true)}
          onSubmit={handleSaveExpense}
        />
      </div>

      {saveSuccess ? (
        <ExpenseSaveSuccessCard
          saveSuccess={saveSuccess}
          isUploadingProof={isUploadingProof}
          onUploadProof={(expenseId, file) => void handleUploadProof(expenseId, file)}
          onDismiss={() => setSaveSuccess(null)}
        />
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
          onOpenDetail={setSelectedExpense}
          onApprove={setApproveTarget}
          onDelete={setDeleteTarget}
        />
      ) : null}

      <ExpenseDetailModal
        expense={selectedExpense}
        currentUserId={user?.id}
        isOwner={isOwner}
        isUploadingProof={isUploadingProof}
        onClose={() => setSelectedExpense(null)}
        onUpdateExpense={handleUpdateExpense}
        onUploadProof={handleUploadProof}
        onLoadProof={loadProof}
        onRefreshHistory={refreshHistory}
        onUpdatedExpense={setSelectedExpense}
        onRequestApprove={setApproveTarget}
        onRequestDelete={setDeleteTarget}
      />

      <ExpenseConfirmModals
        pendingAction={pendingAction}
        onCancelPendingAction={cancelPendingAction}
        onConfirmPendingAction={confirmPendingAction}
        cancelOpen={cancelOpen}
        onCloseCancelDraft={() => setCancelOpen(false)}
        onConfirmCancelDraft={handleCancelDraft}
        approveTarget={approveTarget}
        onCloseApprove={() => setApproveTarget(null)}
        onConfirmApprove={() => void handleConfirmApprove()}
        deleteTarget={deleteTarget}
        onCloseDelete={() => setDeleteTarget(null)}
        onConfirmDelete={() => void handleConfirmDelete()}
        pendingNavigation={pendingNavigation}
        onCancelNavigation={cancelNavigation}
        onConfirmNavigation={confirmNavigation}
      />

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
