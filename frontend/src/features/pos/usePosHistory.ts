import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { isRequestCanceled } from '../../services/apiClient';
import {
  createTransactionPayment,
  createTransactionReturn,
  deletePosTransaction,
  getPosTransactionDetail,
  listPosTransactions,
  newIdempotencyKey,
  posErrorMessage,
  updatePosTransaction,
  updatePosTransactionStatus,
  type PosCreatePayload,
  type PosPaymentStatus,
  type PosStatusPayload,
  type PosTransaction,
} from '../../services/posService';
import type { Pagination } from '../../types/api';
import {
  DATA_SYNC_EVENT,
  emitDataSync,
  type DataSyncDomain,
  type DataSyncEventDetail,
} from '../inventory/dataSync';

export const HISTORY_PAGE_SIZE = 30;

export type PosSort = '-tanggal' | 'tanggal' | '-total';
export type HistoryStatusFilter = 'SEMUA' | PosPaymentStatus;

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  limit: HISTORY_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

/** Hook halaman Riwayat Transaksi POS: filter, urutkan, pagination, detail, edit, status, retur, cicilan, hapus & struk. */
export function usePosHistory() {
  const { role, user } = useAuth();
  const { showToast } = useToast();
  const isOwner = role === 'owner';

  const [items, setItems] = useState<PosTransaction[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [status, setStatus] = useState<HistoryStatusFilter>('SEMUA');
  const [sort, setSort] = useState<PosSort>('-tanggal');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const requestRef = useRef(0);

  const [detailTrx, setDetailTrx] = useState<PosTransaction | null>(null);
  const [editTrx, setEditTrx] = useState<PosTransaction | null>(null);
  const [statusTrx, setStatusTrx] = useState<PosTransaction | null>(null);
  const [deleteTrx, setDeleteTrx] = useState<PosTransaction | null>(null);
  const [receiptTrx, setReceiptTrx] = useState<PosTransaction | null>(null);
  const [returnTrx, setReturnTrx] = useState<PosTransaction | null>(null);
  const [paymentTrx, setPaymentTrx] = useState<PosTransaction | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadHistory = useCallback(
    async (targetPage: number, mode: 'reset' | 'append', signal?: AbortSignal) => {
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      setIsLoading(true);
      setError(null);
      try {
        const result = await listPosTransactions(
          {
            page: targetPage,
            limit: HISTORY_PAGE_SIZE,
            sort,
            status_bayar: status === 'SEMUA' ? undefined : status,
            q: debouncedQuery || undefined,
          },
          signal,
        );
        if (signal?.aborted || requestRef.current !== requestId) return;
        setItems((prev) => (mode === 'append' ? [...prev, ...result.items] : result.items));
        setPagination(result.pagination);
        setPage(targetPage);
      } catch (err) {
        if (signal?.aborted || isRequestCanceled(err)) return;
        setError(err);
      } finally {
        if (!signal?.aborted && requestRef.current === requestId) setIsLoading(false);
      }
    },
    [debouncedQuery, sort, status],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(1, 'reset', controller.signal);
    return () => controller.abort();
  }, [loadHistory]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<DataSyncEventDetail>).detail;
      if (detail?.domains?.includes('transactions')) {
        void loadHistory(1, 'reset');
      }
    };
    window.addEventListener(DATA_SYNC_EVENT, onSync);
    return () => window.removeEventListener(DATA_SYNC_EVENT, onSync);
  }, [loadHistory]);

  const loadMore = useCallback(() => {
    if (isLoading) return;
    if (page >= pagination.total_pages) return;
    void loadHistory(page + 1, 'append');
  }, [isLoading, loadHistory, page, pagination.total_pages]);

  const resetFilters = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setStatus('SEMUA');
    setSort('-tanggal');
  }, []);

  const retry = useCallback(() => {
    void loadHistory(1, 'reset');
  }, [loadHistory]);

  const refreshAfterMutation = useCallback(
    (extraDomains: DataSyncDomain[] = []) => {
      void loadHistory(1, 'reset');
      emitDataSync(['transactions', 'products', ...extraDomains]);
    },
    [loadHistory],
  );

  const canModifyTransaction = useCallback(
    (trx: PosTransaction | null): { allowed: boolean; reason?: string } => {
      if (!trx) return { allowed: false };
      if (isOwner) return { allowed: true };
      const createdBySelf = Boolean(trx.created_by) && trx.created_by === user?.id;
      const ageMs = trx.created_at
        ? Date.now() - new Date(trx.created_at).getTime()
        : Number.POSITIVE_INFINITY;
      if (!createdBySelf || ageMs > 24 * 60 * 60 * 1000) {
        return {
          allowed: false,
          reason:
            'Perubahan transaksi ini memerlukan Approve Pemilik (bukan milik Anda atau > 24 jam).',
        };
      }
      return { allowed: true };
    },
    [isOwner, user?.id],
  );

  const openDetail = useCallback((trx: PosTransaction) => {
    setDetailTrx(trx);
    getPosTransactionDetail(trx.id)
      .then((full) =>
        setDetailTrx((current) => (current && current.id === full.id ? full : current)),
      )
      .catch(() => {
        // Detail ringkas dari list tetap ditampilkan bila fetch detail gagal.
      });
  }, []);

  const handleUpdateTransaction = useCallback(
    async (id: string, payload: Partial<PosCreatePayload>): Promise<{ ok: boolean; error?: string }> => {
      setIsSubmitting(true);
      try {
        const updated = await updatePosTransaction(id, payload);
        setEditTrx(null);
        setDetailTrx((current) => (current && current.id === id ? updated : current));
        showToast(`Transaksi ${updated.kode_transaksi} berhasil diperbarui.`, 'success');
        refreshAfterMutation();
        return { ok: true };
      } catch (err) {
        const message = posErrorMessage(err);
        showToast(message, 'error', 6000);
        return { ok: false, error: message };
      } finally {
        setIsSubmitting(false);
      }
    },
    [refreshAfterMutation, showToast],
  );

  const handleUpdateStatus = useCallback(
    async (id: string, payload: PosStatusPayload): Promise<{ ok: boolean; error?: string }> => {
      setIsSubmitting(true);
      try {
        const updated = await updatePosTransactionStatus(id, payload);
        setStatusTrx(null);
        setDetailTrx((current) => (current && current.id === id ? updated : current));
        showToast(`Status pembayaran ${updated.kode_transaksi} diperbarui.`, 'success');
        refreshAfterMutation();
        return { ok: true };
      } catch (err) {
        const message = posErrorMessage(err);
        showToast(message, 'error', 6000);
        return { ok: false, error: message };
      } finally {
        setIsSubmitting(false);
      }
    },
    [refreshAfterMutation, showToast],
  );

  const handleDeleteTransaction = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      setIsSubmitting(true);
      try {
        const result = await deletePosTransaction(id);
        setDeleteTrx(null);
        setDetailTrx(null);
        setReturnTrx(null);
        setReceiptTrx(null);
        showToast(`Transaksi ${result.kode_transaksi} dihapus dan stok dikembalikan.`, 'success');
        refreshAfterMutation(['dashboard']);
        return { ok: true };
      } catch (err) {
        const message = posErrorMessage(err);
        showToast(message, 'error', 6000);
        return { ok: false, error: message };
      } finally {
        setIsSubmitting(false);
      }
    },
    [refreshAfterMutation, showToast],
  );

  const handleCreateReturn = useCallback(
    async (
      id: string,
      payload: { alasan: string; items: Array<{ transaction_item_id: string; qty_retur: number }> },
    ): Promise<{ ok: boolean; error?: string; kodeRetur?: string }> => {
      setIsSubmittingReturn(true);
      try {
        const result = await createTransactionReturn(id, payload);
        setReturnTrx(null);
        setDetailTrx(null);
        showToast(`Retur ${result.kode_retur} tersimpan. Stok produk dikembalikan.`, 'success');
        refreshAfterMutation(['dashboard']);
        return { ok: true, kodeRetur: result.kode_retur };
      } catch (err) {
        const message = posErrorMessage(err);
        showToast(message, 'error', 6000);
        return { ok: false, error: message };
      } finally {
        setIsSubmittingReturn(false);
      }
    },
    [refreshAfterMutation, showToast],
  );

  const handleCreatePayment = useCallback(
    async (
      id: string,
      payload: { nominal: number; metode_bayar: string; tanggal_bayar?: string; catatan?: string },
    ): Promise<{ ok: boolean; error?: string }> => {
      setIsSubmittingPayment(true);
      try {
        const result = await createTransactionPayment(id, payload, newIdempotencyKey());
        setPaymentTrx(null);
        setDetailTrx((current) => (current && current.id === id ? result.transaction : current));
        showToast(
          `Pembayaran ${result.payment.nominal} dicatat. Sisa tagihan ${result.transaction.sisa_tagihan}.`,
          'success',
        );
        refreshAfterMutation(['dashboard']);
        return { ok: true };
      } catch (err) {
        const message = posErrorMessage(err);
        showToast(message, 'error', 6000);
        return { ok: false, error: message };
      } finally {
        setIsSubmittingPayment(false);
      }
    },
    [refreshAfterMutation, showToast],
  );

  return {
    isOwner,
    items,
    pagination,
    isLoading,
    error,
    query,
    setQuery,
    status,
    setStatus,
    sort,
    setSort,
    loadMore,
    resetFilters,
    retry,
    detailTrx,
    setDetailTrx,
    openDetail,
    editTrx,
    setEditTrx,
    statusTrx,
    setStatusTrx,
    deleteTrx,
    setDeleteTrx,
    receiptTrx,
    setReceiptTrx,
    returnTrx,
    setReturnTrx,
    isSubmittingReturn,
    handleCreateReturn,
    paymentTrx,
    setPaymentTrx,
    isSubmittingPayment,
    handleCreatePayment,
    isSubmitting,
    canModifyTransaction,
    handleUpdateTransaction,
    handleUpdateStatus,
    handleDeleteTransaction,
  };
}
