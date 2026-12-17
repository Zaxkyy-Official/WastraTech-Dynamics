import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { SkeletonBox } from '../../components/ui/Skeleton';
import { describeError } from '../../lib/errors';
import type { CreateExpensePayload, ReceiptAccess, ReceiptUploadResult } from '../../services/expenseService';
import type { Expense as ExpenseApi } from '../../types/api';
import { formatRupiah, formatTanggalId } from '../../utils/formatters';

interface ProofState {
  loading: boolean;
  error: string | null;
  url: string | null;
  expiresIn: number | null;
}

const EMPTY_PROOF: ProofState = { loading: false, error: null, url: null, expiresIn: null };

interface ExpenseDetailModalProps {
  expense: ExpenseApi | null;
  currentUserId?: string;
  isOwner: boolean;
  isUploadingProof: boolean;
  onClose: () => void;
  onUpdateExpense: (id: string, payload: Partial<CreateExpensePayload>) => Promise<boolean>;
  onUploadProof: (expenseId: string, file: File) => Promise<ReceiptUploadResult | null>;
  onLoadProof: (expenseId: string, signal?: AbortSignal) => Promise<ReceiptAccess>;
  onRefreshHistory: () => void;
  onUpdatedExpense: (next: ExpenseApi) => void;
  onRequestApprove: (expense: ExpenseApi) => void;
  onRequestDelete: (expense: ExpenseApi) => void;
}

export function ExpenseDetailModal({
  expense,
  currentUserId,
  isOwner,
  isUploadingProof,
  onClose,
  onUpdateExpense,
  onUploadProof,
  onLoadProof,
  onRefreshHistory,
  onUpdatedExpense,
  onRequestApprove,
  onRequestDelete,
}: ExpenseDetailModalProps) {
  const [proofState, setProofState] = useState<ProofState>(EMPTY_PROOF);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ toko: '', tanggal: '', kategori: 'bahan' });
  const [editBusy, setEditBusy] = useState(false);
  const proofObjectUrlRef = useRef<string>('');

  const revokeProofObjectUrl = useCallback(() => {
    if (proofObjectUrlRef.current) {
      URL.revokeObjectURL(proofObjectUrlRef.current);
      proofObjectUrlRef.current = '';
    }
  }, []);

  const resetProof = useCallback(() => {
    revokeProofObjectUrl();
    setProofState(EMPTY_PROOF);
  }, [revokeProofObjectUrl]);

  useEffect(() => {
    return () => {
      revokeProofObjectUrl();
    };
  }, [revokeProofObjectUrl]);

  const expenseId = expense?.id ?? null;
  useEffect(() => {
    resetProof();
    setIsEditing(false);
    if (expense) {
      setEditForm({
        toko: expense.toko,
        tanggal: String(expense.tanggal).slice(0, 10),
        kategori: expense.kategori,
      });
    }
    // Reset proof & edit form hanya saat membuka expense berbeda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenseId, resetProof]);

  const handleClose = useCallback(() => {
    resetProof();
    setIsEditing(false);
    onClose();
  }, [onClose, resetProof]);

  const fetchProof = useCallback(
    async (target: ExpenseApi) => {
      resetProof();
      setProofState({ loading: true, error: null, url: null, expiresIn: null });
      try {
        const access = await onLoadProof(target.id);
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
    [onLoadProof, resetProof],
  );

  const handleDetailUpload = useCallback(
    async (file: File | null) => {
      if (!file || !expense) return;
      const receipt = await onUploadProof(expense.id, file);
      if (receipt) {
        await fetchProof(expense);
        onRefreshHistory();
      }
    },
    [expense, fetchProof, onRefreshHistory, onUploadProof],
  );

  const handleEditSave = useCallback(async () => {
    if (!expense) return;
    setEditBusy(true);
    const ok = await onUpdateExpense(expense.id, {
      toko: editForm.toko.trim(),
      tanggal: editForm.tanggal,
      kategori: editForm.kategori,
    });
    setEditBusy(false);
    if (ok) {
      setIsEditing(false);
      onUpdatedExpense({
        ...expense,
        toko: editForm.toko.trim(),
        tanggal: editForm.tanggal,
        kategori: editForm.kategori,
      });
    }
  }, [editForm, expense, onUpdateExpense, onUpdatedExpense]);

  const canEditSelected = Boolean(
    expense &&
      (isOwner ||
        (expense.created_by === currentUserId &&
          Date.now() - new Date(expense.created_at).getTime() <= 24 * 60 * 60 * 1000)),
  );

  return (
    <Modal
      isOpen={Boolean(expense)}
      onClose={handleClose}
      title={expense ? `Detail ${expense.kode_pengeluaran}` : 'Detail pengeluaran'}
      maxWidth="max-w-3xl"
    >
      {expense ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-forest-900">{expense.toko}</span>
            <Badge variant="neutral">{expense.sumber === 'ocr' ? 'Foto nota' : 'Manual'}</Badge>
            <Badge variant={expense.status_verifikasi === 'perlu_verifikasi' ? 'warning' : 'sage'}>
              {expense.status_verifikasi === 'perlu_verifikasi'
                ? 'Perlu verifikasi'
                : 'Terverifikasi'}
            </Badge>
          </div>
          <p className="text-xs text-forest-800/75">
            {formatTanggalId(expense.tanggal)} • {expense.items?.length || 0} baris • total{' '}
            <strong className="tabular-nums text-forest-900">
              {formatRupiah(expense.total)}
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
                <Button variant="primary" isLoading={editBusy} onClick={() => void handleEditSave()}>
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
                      <th className="py-2 text-right font-semibold">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(expense.items || []).map((item, index) => (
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
                    Data ini bukan milik Anda atau sudah lewat 24 jam. Perubahan memerlukan Approve
                    Pemilik.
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
                onClick={() => void fetchProof(expense)}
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
                <Button variant="outline" size="sm" onClick={() => void fetchProof(expense)}>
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
              {expense.status_verifikasi === 'perlu_verifikasi' ? (
                <Button variant="secondary" onClick={() => onRequestApprove(expense)}>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Tandai Terverifikasi</span>
                </Button>
              ) : null}
              <Button variant="danger" onClick={() => onRequestDelete(expense)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Hapus Pengeluaran</span>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
