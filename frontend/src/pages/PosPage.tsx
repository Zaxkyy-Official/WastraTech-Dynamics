import { useEffect, useMemo } from 'react';
import { History } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { PosCartList } from '../features/pos/PosCartList';
import { PosMarginPanel } from '../features/pos/PosMarginPanel';
import { PosProductCatalog } from '../features/pos/PosProductCatalog';
import { PosReceiptModal } from '../features/pos/PosReceiptModal';
import { usePosFeature } from '../features/pos/usePosFeature';
import { ROUTES } from '../routes/routeConfig';
import { formatRupiah } from '../utils/formatters';

export function PosPage() {
  const navigate = useNavigate();
  const pos = usePosFeature({
    onNavigate: (path) => navigate(path),
  });

  const cartQtyById = useMemo(() => {
    const map: Record<string, number> = {};
    pos.cart.forEach((line) => {
      map[line.product.id] = line.qty;
    });
    return map;
  }, [pos.cart]);

  useEffect(() => {
    if (!pos.lastSuccess) return undefined;
    const timer = window.setTimeout(() => {
      document.getElementById('pos-product-search')?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [pos.lastSuccess]);

  useEffect(() => {
    if (!pos.unsavedPrompt) return undefined;
    const timer = window.setTimeout(() => {
      document.getElementById('pos-unsaved-stay')?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [pos.unsavedPrompt]);

  const pickCatalog = () => {
    document.getElementById('pos-product-search')?.focus();
    document.getElementById('pos-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader
        title="Kasir (Point of Sale)"
        description="Pilih produk katalog, atur kuantitas & skema pembayaran, lalu simpan transaksi."
        className="mb-2"
        action={
          <Button
            variant="outline"
            size="sm"
            data-pos-nav-guard="true"
            onClick={() => pos.requestNavigate(`/${ROUTES.POS_HISTORY}`)}
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Riwayat Transaksi</span>
            {pos.historyCount !== null ? (
              <Badge variant="neutral" className="tabular-nums">
                {pos.historyCount}
              </Badge>
            ) : null}
            {pos.unpaidCount > 0 ? (
              <Badge variant="warning" className="tabular-nums">
                {pos.unpaidCount} piutang
              </Badge>
            ) : null}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div id="pos-catalog" className="space-y-4 lg:col-span-8">
          <PosProductCatalog
            products={pos.products}
            pagination={pos.productPagination}
            isLoading={pos.isLoadingProducts}
            error={pos.productsError}
            query={pos.productQuery}
            kategori={pos.productKategori}
            cartQtyById={cartQtyById}
            onQueryChange={pos.setProductQuery}
            onKategoriChange={pos.setProductKategori}
            onPageChange={pos.setProductPage}
            onAdd={pos.addProduct}
            onRetry={pos.reloadProducts}
          />

          <PosCartList
            cart={pos.cart}
            totals={pos.totals}
            fieldErrors={pos.fieldErrors}
            removed={pos.removed}
            onQty={pos.setLineQty}
            onStepQty={pos.stepLineQty}
            onPrice={pos.setLinePrice}
            onRemove={pos.removeLine}
            onUndoRemove={pos.undoRemove}
            onDismissRemoved={pos.dismissRemoved}
            onPickCatalog={pickCatalog}
          />
        </div>

        <div className="lg:col-span-4">
          <PosMarginPanel
            totals={pos.totals}
            fieldErrors={pos.fieldErrors}
            segmen={pos.segmen}
            onSegmenChange={pos.handleSegmenChange}
            namaPelanggan={pos.namaPelanggan}
            onNamaChange={pos.setNamaPelanggan}
            tanggalTransaksi={pos.tanggalTransaksi}
            onTanggalChange={pos.setTanggalTransaksi}
            metodeBayar={pos.metodeBayar}
            onMetodeChange={pos.setMetodeBayar}
            statusBayar={pos.statusBayar}
            onStatusChange={pos.handleStatusChange}
            nominalDibayar={pos.nominalDibayar}
            onNominalChange={pos.handleNominalChange}
            tanggalJatuhTempo={pos.tanggalJatuhTempo}
            onDueDateChange={pos.setTanggalJatuhTempo}
            confirmBelowHpp={pos.confirmBelowHpp}
            onConfirmBelowHpp={pos.setConfirmBelowHpp}
            isSubmitting={pos.isSubmitting}
            isCartEmpty={pos.cart.length === 0}
            lastSuccess={pos.lastSuccess}
            onDismissSuccess={() => pos.setLastSuccess(null)}
            onPrintReceipt={pos.setReceiptTrx}
            onOpenHistory={() => pos.requestNavigate(`/${ROUTES.POS_HISTORY}`)}
            onSubmit={pos.handleSubmit}
          />
        </div>
      </div>

      <PosReceiptModal transaction={pos.receiptTrx} onClose={() => pos.setReceiptTrx(null)} />

      <Modal
        isOpen={pos.unsavedPrompt}
        onClose={pos.stayOnPage}
        title="Tinggalkan halaman?"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p className="text-forest-900">Tinggalkan halaman? Item di keranjang akan hilang.</p>
          <p className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-xs text-warning-900">
            Total keranjang saat ini{' '}
            <strong className="tabular-nums">{formatRupiah(pos.totals.subtotal)}</strong> dan belum
            disimpan.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button id="pos-unsaved-stay" variant="outline" onClick={pos.stayOnPage}>
              Tetap di Sini
            </Button>
            <Button variant="danger" onClick={pos.leavePage}>
              Tinggalkan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default PosPage;
