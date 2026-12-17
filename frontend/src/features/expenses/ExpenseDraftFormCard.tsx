import type { FormEvent } from 'react';
import {
  CheckCircle2,
  FileWarning,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, NumberInput, Select } from '../../components/ui/Input';
import { SkeletonBox } from '../../components/ui/Skeleton';
import { fieldErrorMessage } from '../../lib/errors';
import type { FieldError } from '../../types/api';
import type { Material } from '../../types';
import { cn } from '../../utils/cn';
import { formatRupiah } from '../../utils/formatters';
import type {
  ExpenseDraftState,
  ExpenseSourceValue,
  OcrBannerState,
  SaveSuccessInfo,
} from './expenseDraftUtils';

interface ExpenseDraftFormCardProps {
  mode: ExpenseSourceValue;
  draft: ExpenseDraftState;
  materials: Material[];
  totalDraft: number;
  lowConfidenceCount: number;
  pendingVerificationCount: number;
  totalZeroConfirmed: boolean;
  onChangeTotalZeroConfirmed: (checked: boolean) => void;
  fieldErrors: FieldError[];
  validateField: (field: string) => void;
  isScanning: boolean;
  isSaving: boolean;
  ocrBanner: OcrBannerState | null;
  onSwitchMode: (next: ExpenseSourceValue) => void;
  onUpdateDraftField: <K extends 'toko' | 'tanggal' | 'kategori'>(
    field: K,
    value: ExpenseDraftState[K],
  ) => void;
  onUpdateItemField: (
    index: number,
    field: 'nama_bahan' | 'kategori_bahan' | 'material_id' | 'qty' | 'satuan' | 'harga_satuan',
    value: string,
  ) => void;
  onToggleItemChecked: (index: number, checked: boolean) => void;
  onAddItem: () => void;
  onRemoveItem: (index: number) => void;
  onRequestCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function ExpenseDraftFormCard({
  mode,
  draft,
  materials,
  totalDraft,
  lowConfidenceCount,
  pendingVerificationCount,
  totalZeroConfirmed,
  onChangeTotalZeroConfirmed,
  fieldErrors,
  validateField,
  isScanning,
  isSaving,
  ocrBanner,
  onSwitchMode,
  onUpdateDraftField,
  onUpdateItemField,
  onToggleItemChecked,
  onAddItem,
  onRemoveItem,
  onRequestCancel,
  onSubmit,
}: ExpenseDraftFormCardProps) {
  const tokoError = fieldErrorMessage(fieldErrors, 'toko');
  const kategoriError = fieldErrorMessage(fieldErrors, 'kategori');
  const totalError = fieldErrorMessage(fieldErrors, 'total');
  const itemsError = fieldErrorMessage(fieldErrors, 'items');
  const saveLocked = pendingVerificationCount > 0 || isSaving || isScanning;
  const saveTooltip =
    pendingVerificationCount > 0
      ? `Selesaikan verifikasi ${pendingVerificationCount} baris lagi`
      : undefined;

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

  return (
    <form onSubmit={onSubmit} className="lg:col-span-7">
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
                onClick={() => onSwitchMode('ocr')}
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
                          ? ((lowConfidenceCount - pendingVerificationCount) / lowConfidenceCount) *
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
                  onChange={(event) => onUpdateDraftField('toko', event.target.value)}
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
                onChange={(event) => onUpdateDraftField('tanggal', event.target.value)}
                error={undefined}
              />
            </div>

            <Select
              id="exp-kategori"
              label="Kategori Pengeluaran"
              value={draft.kategori}
              onChange={(event) => onUpdateDraftField('kategori', event.target.value)}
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
                  onClick={onAddItem}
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
                  const subtotal = (Number(item.qty) || 0) * (Number(item.harga_satuan) || 0);
                  const needsCorrection = item.perlu_verifikasi && !item.checked;
                  const rowErrors = {
                    nama_bahan: fieldErrorMessage(fieldErrors, `items.${idx}.nama_bahan`),
                    qty: fieldErrorMessage(fieldErrors, `items.${idx}.qty`),
                    satuan: fieldErrorMessage(fieldErrors, `items.${idx}.satuan`),
                    harga_satuan: fieldErrorMessage(fieldErrors, `items.${idx}.harga_satuan`),
                  };
                  return (
                    <div
                      key={idx}
                      className={cn(
                        'grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-12 sm:items-center',
                        needsCorrection
                          ? 'border-warning-400 bg-warning-50/60'
                          : 'border-soga-400/50 bg-canvas-50/70',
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
                            onUpdateItemField(idx, 'nama_bahan', event.target.value)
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
                            onUpdateItemField(idx, 'material_id', event.target.value)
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
                                onToggleItemChecked(idx, event.target.checked)
                              }
                              className="h-4 w-4 accent-soga-900"
                            />
                            <span>Sudah diperiksa</span>
                          </label>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                        <div className="col-span-2 space-y-1">
                          <NumberInput
                            min="0"
                            step="500"
                            aria-label={`Harga satuan baris ${idx + 1}`}
                            value={item.harga_satuan}
                            onChange={(event) =>
                              onUpdateItemField(idx, 'harga_satuan', event.target.value)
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
                        <div className="space-y-1">
                          <NumberInput
                            allowDecimal
                            min="0"
                            step="0.5"
                            aria-label={`Jumlah baris ${idx + 1}`}
                            value={item.qty}
                            onChange={(event) => onUpdateItemField(idx, 'qty', event.target.value)}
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
                          <input
                            type="text"
                            aria-label={`Satuan baris ${idx + 1}`}
                            value={item.satuan}
                            onChange={(event) =>
                              onUpdateItemField(idx, 'satuan', event.target.value)
                            }
                            onBlur={() => validateField(`items.${idx}.satuan`)}
                            data-exp-field={`items.${idx}.satuan`}
                            maxLength={30}
                            className="min-h-10 w-full rounded-lg border border-soga-400/70 bg-white px-2.5 text-sm text-forest-900 focus:outline-none focus:ring-2 focus:ring-soga-700"
                          />
                          {rowErrors.satuan ? (
                            <p role="alert" className="text-[11px] font-medium text-danger-700">
                              {rowErrors.satuan}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:col-span-3 sm:justify-end sm:gap-2">
                        <span className="font-sans text-sm font-bold tabular-nums text-forest-900">
                          {formatRupiah(subtotal)}
                        </span>
                        {draft.items.length > 1 ? (
                          <button
                            type="button"
                            aria-label={`Hapus baris item ${idx + 1}`}
                            onClick={() => onRemoveItem(idx)}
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
                  onChange={(event) => onChangeTotalZeroConfirmed(event.target.checked)}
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
                onClick={onRequestCancel}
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
  );
}

interface ExpenseSaveSuccessCardProps {
  saveSuccess: SaveSuccessInfo;
  isUploadingProof: boolean;
  onUploadProof: (expenseId: string, file: File) => void;
  onDismiss: () => void;
}

export function ExpenseSaveSuccessCard({
  saveSuccess,
  isUploadingProof,
  onUploadProof,
  onDismiss,
}: ExpenseSaveSuccessCardProps) {
  return (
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
            if (file) onUploadProof(saveSuccess.expenseId, file);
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
        <Button variant="outline" size="sm" onClick={onDismiss}>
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
  );
}
