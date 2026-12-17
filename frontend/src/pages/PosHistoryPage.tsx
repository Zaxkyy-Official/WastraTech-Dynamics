import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { PosReceiptModal } from '../features/pos/PosReceiptModal';
import { PosTransactionHistory } from '../features/pos/PosTransactionHistory';
import {
  PosDeleteModal,
  PosDetailModal,
  PosEditModal,
  PosPaymentModal,
  PosReturnModal,
  PosStatusModal,
} from '../features/pos/PosTransactionModals';
import { usePosHistory } from '../features/pos/usePosHistory';
import { ROUTES } from '../routes/routeConfig';

export function PosHistoryPage() {
  const navigate = useNavigate();
  const history = usePosHistory();

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader
        title="Riwayat Transaksi"
        description="Cari transaksi penjualan, cetak struk, catat cicilan piutang, atau kelola koreksi & retur."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/${ROUTES.POS}`)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke Kasir
          </Button>
        }
      />

      <PosTransactionHistory
        items={history.items}
        pagination={history.pagination}
        isLoading={history.isLoading}
        error={history.error}
        query={history.query}
        status={history.status}
        sort={history.sort}
        onQueryChange={history.setQuery}
        onStatusChange={history.setStatus}
        onSortChange={history.setSort}
        onLoadMore={history.loadMore}
        onResetFilters={history.resetFilters}
        onRetry={history.retry}
        onCreateNew={() => navigate(`/${ROUTES.POS}`)}
        onDetail={history.openDetail}
        onReceipt={history.setReceiptTrx}
        onEdit={history.setEditTrx}
        onStatus={history.setStatusTrx}
        onDelete={history.setDeleteTrx}
        canModify={history.canModifyTransaction}
        isOwner={history.isOwner}
      />

      <PosDetailModal
        transaction={history.detailTrx}
        canModify={history.canModifyTransaction}
        isOwner={history.isOwner}
        onClose={() => history.setDetailTrx(null)}
        onEdit={history.setEditTrx}
        onStatus={history.setStatusTrx}
        onDelete={history.setDeleteTrx}
        onReceipt={history.setReceiptTrx}
        onReturn={history.setReturnTrx}
        onPayment={history.setPaymentTrx}
      />

      <PosReturnModal
        transaction={history.returnTrx}
        isSaving={history.isSubmittingReturn}
        onClose={() => history.setReturnTrx(null)}
        onSave={history.handleCreateReturn}
      />

      <PosPaymentModal
        transaction={history.paymentTrx}
        isSaving={history.isSubmittingPayment}
        onClose={() => history.setPaymentTrx(null)}
        onSave={history.handleCreatePayment}
      />

      <PosEditModal
        transaction={history.editTrx}
        isSaving={history.isSubmitting}
        onClose={() => history.setEditTrx(null)}
        onSave={history.handleUpdateTransaction}
      />

      <PosStatusModal
        transaction={history.statusTrx}
        isSaving={history.isSubmitting}
        onClose={() => history.setStatusTrx(null)}
        onSave={history.handleUpdateStatus}
      />

      <PosDeleteModal
        transaction={history.deleteTrx}
        isSaving={history.isSubmitting}
        onClose={() => history.setDeleteTrx(null)}
        onConfirm={(trx) => void history.handleDeleteTransaction(trx.id)}
      />

      <PosReceiptModal
        transaction={history.receiptTrx}
        onClose={() => history.setReceiptTrx(null)}
      />
    </div>
  );
}

export default PosHistoryPage;
