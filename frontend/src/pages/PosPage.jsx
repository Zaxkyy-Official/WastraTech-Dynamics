import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppShell from '../components/AppShell';
import CustomOptionSelect from '../components/CustomOptionSelect';
import ReceiptPrintModal from '../components/ReceiptPrintModal';
import { EmptyState, ErrorState, LoadingState } from '../components/StatePanel';
import { OriginBadge, PaymentStatusBadge } from '../components/StatusBadge';
import {
  ConfirmDeleteTransactionModal,
  EditTransactionModal,
  QuickPaymentStatusModal,
  TransactionDetailModal,
} from '../components/TransactionModals';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api, { extractErrorInfo, resolveImageUrl } from '../lib/api';
import { emitDataUpdated, useDataSync } from '../lib/dataSync';
import { formatDateId, formatPercent, formatRupiah, toLocalDateInputValue } from '../lib/format';
import {
  PAYMENT_METHOD_PRESETS,
  SEGMENT_PRESETS,
  computeTransactionPaymentSummary,
  formatPaymentMethodLabel,
  formatSegmentLabel,
  mergeOptionLists,
  readStoredCustomOptions,
  saveStoredCustomOption,
} from '../lib/receiptPrinter';

const CATEGORIES = [
  'Semua Produk',
  'Kain Batik Tulis',
  'Seragam Instansi / ASN',
  'Selendang',
  'Tas Etnik',
];

export default function PosPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isOwner = user?.role === 'owner';

  const [products, setProducts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [serverSegments, setServerSegments] = useState([]);
  const [serverPaymentMethods, setServerPaymentMethods] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('Semua Produk');
  const [searchQuery, setSearchQuery] = useState('');

  // Form checkout POS
  const [cart, setCart] = useState([]);
  const [pelangganTipe, setPelangganTipe] = useState('B2G');
  const [namaPelanggan, setNamaPelanggan] = useState('Dinas Daerah Probolinggo');
  const [metodeBayar, setMetodeBayar] = useState('transfer');
  const [statusBayar, setStatusBayar] = useState('dp');
  const [nominalDp, setNominalDp] = useState('');
  const [dpManuallyEdited, setDpManuallyEdited] = useState(false);
  const [tanggalTransaksi, setTanggalTransaksi] = useState(() => toLocalDateInputValue(new Date()));
  const [tanggalBayar, setTanggalBayar] = useState(() => toLocalDateInputValue(new Date()));
  const [tanggalJatuhTempo, setTanggalJatuhTempo] = useState('');
  const [confirmBelowHpp, setConfirmBelowHpp] = useState(false);

  // Filter Riwayat Transaksi Terbaru
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('SEMUA');

  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);
  const [saving, setSaving] = useState(false);
  const [lastSavedTrx, setLastSavedTrx] = useState(null);

  const [detailTrxModal, setDetailTrxModal] = useState({ open: false, transaction: null });
  const [editTrxModal, setEditTrxModal] = useState({ open: false, transaction: null });
  const [quickStatusModal, setQuickStatusModal] = useState({ open: false, transaction: null });
  const [receiptModal, setReceiptModal] = useState({ open: false, transaction: null });
  const [deleteTrxModal, setDeleteTrxModal] = useState({
    open: false,
    transaction: null,
    deleting: false,
    errorInfo: null,
  });
  const cartInitializedRef = useRef(false);
  const catalogTrackRef = useRef(null);

  const scrollCatalogBy = (direction) => {
    if (!catalogTrackRef.current) return;
    const step = Math.max(260, Math.round(catalogTrackRef.current.clientWidth * 0.92));
    catalogTrackRef.current.scrollBy({
      left: direction * step,
      behavior: 'smooth',
    });
  };

  const segmentOptions = useMemo(() => {
    const stored = readStoredCustomOptions();
    return mergeOptionLists(SEGMENT_PRESETS, serverSegments, stored.segments);
  }, [serverSegments]);

  const paymentMethodOptions = useMemo(() => {
    const stored = readStoredCustomOptions();
    return mergeOptionLists(PAYMENT_METHOD_PRESETS, serverPaymentMethods, stored.paymentMethods);
  }, [serverPaymentMethods]);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorInfo(null);
    }
    try {
      const [prodRes, trxRes] = await Promise.all([
        api.get('/products'),
        api.get('/transactions', { params: { limit: 60 } }),
      ]);
      const prodList = prodRes.data.data.products || [];
      setProducts(prodList);
      setTransactions(trxRes.data.data.transactions || []);
      setServerSegments(trxRes.data.data.available_segments || []);
      setServerPaymentMethods(trxRes.data.data.available_payment_methods || []);

      if (prodList.length > 0 && !cartInitializedRef.current) {
        cartInitializedRef.current = true;
        const p = prodList[0];
        setCart([
          {
            product: p,
            qty: 1,
            harga_satuan: Number(p.harga_katalog),
            hpp_unit: Number(p.hpp_unit_snapshot ?? Math.round(p.harga_katalog * 0.56)),
          },
        ]);
      }
    } catch (err) {
      if (!silent) {
        setErrorInfo(extractErrorInfo(err, 'Gagal memuat katalog produk dan transaksi POS.'));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useDataSync(['products', 'hpp', 'inventory', 'transactions'], () => loadData({ silent: true }));

  const totalPenjualan = cart.reduce((acc, it) => acc + Number(it.qty) * Number(it.harga_satuan), 0);
  const totalHpp = cart.reduce((acc, it) => acc + Number(it.qty) * Number(it.hpp_unit), 0);
  const totalCartQty = cart.reduce((acc, it) => acc + Number(it.qty || 0), 0);
  const estimasiMargin = totalPenjualan - totalHpp;
  const marginPct = totalPenjualan > 0 ? (estimasiMargin / totalPenjualan) * 100 : 0;

  const clearCart = () => {
    setCart([]);
    setConfirmBelowHpp(false);
  };

  useEffect(() => {
    if (statusBayar !== 'dp' || dpManuallyEdited) return;
    if (totalPenjualan > 0) {
      setNominalDp(String(Math.round(totalPenjualan * 0.5)));
    } else {
      setNominalDp('0');
    }
  }, [totalPenjualan, statusBayar, dpManuallyEdited]);

  const parsedDpAmount = Math.max(0, Number(nominalDp) || 0);
  const checkoutPaidAmount =
    statusBayar === 'lunas' ? totalPenjualan : statusBayar === 'dp' ? parsedDpAmount : 0;
  const checkoutRemainingAmount = Math.max(0, Math.round(totalPenjualan - checkoutPaidAmount));

  const addToCart = (product) => {
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.product.id === product.id);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, qty: item.qty + 1 } : item));
      }
      return [
        ...prev,
        {
          product,
          qty: 1,
          harga_satuan: Number(product.harga_katalog),
          hpp_unit: Number(product.hpp_unit_snapshot ?? Math.round(product.harga_katalog * 0.56)),
        },
      ];
    });
    setConfirmBelowHpp(false);
  };

  const updateCartItem = (productId, patch) => {
    setCart((prev) =>
      prev
        .map((item) => (item.product.id === productId ? { ...item, ...patch } : item))
        .filter((item) => item.qty > 0),
    );
    setConfirmBelowHpp(false);
  };

  const filteredProducts = products.filter((p) => {
    const matchCat = selectedCategory === 'Semua Produk' || p.kategori === selectedCategory;
    const matchSearch =
      !searchQuery.trim() ||
      p.nama.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.kode_produk.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  const filteredTransactions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return transactions.filter((trx) => {
      if (historyStatusFilter !== 'SEMUA' && trx.status_bayar !== historyStatusFilter) {
        return false;
      }
      if (!q) return true;
      const itemNames = (trx.items || []).map((it) => it.product_nama || '').join(' ');
      const target = `${trx.kode_transaksi} ${trx.nama_pelanggan_anonim} ${trx.pelanggan_tipe} ${trx.metode_bayar} ${itemNames}`.toLowerCase();
      return target.includes(q);
    });
  }, [transactions, historySearch, historyStatusFilter]);

  const belowHppItems = cart.filter((it) => Number(it.harga_satuan) < Number(it.hpp_unit));
  const hasBelowHpp = belowHppItems.length > 0;

  const handleSaveTransaction = async (e) => {
    e.preventDefault();
    if (cart.length === 0) {
      showToast('Tambahkan minimal 1 produk batik ke keranjang.', 'warning');
      return;
    }
    if (pelangganTipe.trim().length < 2) {
      showToast('Segmen pelanggan minimal 2 karakter.', 'warning');
      return;
    }
    if (metodeBayar.trim().length < 2) {
      showToast('Metode pembayaran minimal 2 karakter.', 'warning');
      return;
    }
    if (hasBelowHpp && !confirmBelowHpp) {
      showToast('Centang konfirmasi harga di bawah HPP atau naikkan harga jual.', 'error');
      return;
    }
    if (statusBayar === 'dp' && (parsedDpAmount <= 0 || parsedDpAmount >= totalPenjualan)) {
      showToast('Nominal DP harus lebih besar dari Rp 0 dan lebih kecil dari total penjualan.', 'error');
      return;
    }

    setSaving(true);
    try {
      const segClean = pelangganTipe.trim();
      const methodClean = metodeBayar.trim();
      const res = await api.post('/transactions', {
        tanggal: tanggalTransaksi,
        pelanggan_tipe: segClean,
        nama_pelanggan_anonim: namaPelanggan.trim() || `Pelanggan ${segClean}`,
        metode_bayar: methodClean,
        status_bayar: statusBayar,
        nominal_dibayar:
          statusBayar === 'dp' ? parsedDpAmount : statusBayar === 'lunas' ? totalPenjualan : 0,
        tanggal_bayar: statusBayar === 'belum_bayar' ? null : tanggalBayar || tanggalTransaksi,
        tanggal_jatuh_tempo: statusBayar === 'lunas' ? null : tanggalJatuhTempo || null,
        data_origin: 'ASLI',
        confirm_below_hpp: confirmBelowHpp,
        items: cart.map((it) => ({
          product_id: it.product.id,
          qty: Number(it.qty),
          harga_satuan: Number(it.harga_satuan),
        })),
      });
      const savedTrx = res.data.data.transaction;
      saveStoredCustomOption('segment', segClean);
      saveStoredCustomOption('method', methodClean);
      setLastSavedTrx(savedTrx);
      showToast(`Transaksi ${savedTrx.kode_transaksi} berhasil dicatat.`);
      setConfirmBelowHpp(false);
      setDpManuallyEdited(false);
      setCart([]);
      emitDataUpdated('transactions', { action: 'create' });
      emitDataUpdated('products', { action: 'sale' });
      await loadData({ silent: true });
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTransactionSaved = async (updatedTrx, label = 'diperbarui') => {
    setEditTrxModal({ open: false, transaction: null });
    setQuickStatusModal({ open: false, transaction: null });
    showToast(`Transaksi "${updatedTrx.kode_transaksi}" berhasil ${label}.`);
    emitDataUpdated('transactions', { action: 'update' });
    emitDataUpdated('products', { action: 'transaction_update' });
    emitDataUpdated('inventory', { action: 'transaction_update' });
    await loadData({ silent: true });
  };

  const handleConfirmDeleteTransaction = async () => {
    const trx = deleteTrxModal.transaction;
    if (!trx) return;
    setDeleteTrxModal((prev) => ({ ...prev, deleting: true, errorInfo: null }));
    try {
      await api.delete(`/transactions/${trx.id}`);
      showToast(`Transaksi "${trx.kode_transaksi}" dihapus dan stok produk dikembalikan.`);
      setDeleteTrxModal({ open: false, transaction: null, deleting: false, errorInfo: null });
      emitDataUpdated('transactions', { action: 'delete' });
      emitDataUpdated('products', { action: 'stock_restore' });
      emitDataUpdated('inventory', { action: 'stock_restore' });
      await loadData({ silent: true });
    } catch (err) {
      const info = extractErrorInfo(err, 'Gagal menghapus transaksi POS.');
      setDeleteTrxModal((prev) => ({ ...prev, deleting: false, errorInfo: info }));
      showToast(info.message, 'error');
    }
  };

  return (
    <AppShell>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div>
          <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
            Kasir &amp; Pesanan Instansi · Azrya Batik
          </span>
          <h1 className="font-headline text-[24px] sm:text-[28px] font-semibold tracking-tight">
            POS Penjualan
          </h1>
          <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Pencatatan penjualan galeri &amp; pesanan instansi dengan segmen/metode kustom, pelacakan DP/piutang, dan cetak struk instan.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 px-3 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container font-mono text-[12px] font-medium">
          <span className="material-symbols-outlined text-[16px] text-light-primary dark:text-dark-primary" aria-hidden="true">receipt</span>
          <span>Mode Pencatatan Galeri</span>
        </span>
      </header>

      {lastSavedTrx && (
        <section
          role="status"
          className="rounded-md bg-success-container text-on-success-container dark:bg-green-950/70 dark:text-green-100 border border-emerald-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-col gap-0.5 text-[13px] tabular-nums">
            <strong className="font-title text-[14px]">
              Transaksi {lastSavedTrx.kode_transaksi} berhasil disimpan ({formatRupiah(lastSavedTrx.total)})
            </strong>
            <span>
              Dibayar: {formatRupiah(lastSavedTrx.nominal_dibayar)} | Sisa Tagihan:{' '}
              {formatRupiah(lastSavedTrx.sisa_tagihan)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReceiptModal({ open: true, transaction: lastSavedTrx })}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded bg-light-primary text-light-on-primary px-3.5 py-1.5 font-label text-[12.5px] font-semibold hover:bg-deep-emerald"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">print</span>
              <span>Cetak Struk</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTrxModal({ open: true, transaction: lastSavedTrx })}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded border border-current px-3 py-1.5 font-label text-[12.5px] font-semibold"
            >
              <span>Lihat Detail</span>
            </button>
            <button
              type="button"
              onClick={() => setLastSavedTrx(null)}
              aria-label="Tutup notifikasi transaksi tersimpan"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        </section>
      )}

      {loading && <LoadingState label="Memuat katalog motif batik dan riwayat transaksi..." />}

      {!loading && errorInfo && (
        <ErrorState
          code={errorInfo.code}
          message={errorInfo.message}
          step={errorInfo.step}
          onRetry={loadData}
        />
      )}

      {!loading && !errorInfo && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Horizontal Snap Product Catalog */}
            <section className="lg:col-span-7 min-w-0 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari motif atau kode produk"
                  aria-label="Cari produk batik"
                  className="min-h-[44px] flex-1 min-w-0 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
                />
                {filteredProducts.length > 1 && (
                  <div className="flex items-center gap-1.5 shrink-0" aria-label="Navigasi geser katalog">
                    <button
                      type="button"
                      onClick={() => scrollCatalogBy(-1)}
                      aria-label="Geser katalog ke kiri"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary active:scale-[0.985] transition-[border-color,transform] duration-state-change ease-azrya"
                    >
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_left</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollCatalogBy(1)}
                      aria-label="Geser katalog ke kanan"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary active:scale-[0.985] transition-[border-color,transform] duration-state-change ease-azrya"
                    >
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[40px] px-3 py-1.5 rounded font-label text-[12px] font-medium transition-colors duration-state-change ease-azrya ${
                        selectedCategory === cat
                          ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                          : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {filteredProducts.length} motif{filteredProducts.length > 3 ? ' | geser samping' : ''}
                </span>
              </div>

              {filteredProducts.length === 0 ? (
                <EmptyState
                  title="Produk tidak ditemukan"
                  description="Ubah kata kunci pencarian atau pilih kategori 'Semua Produk'."
                  actionLabel="Tampilkan Semua"
                  onAction={() => {
                    setSelectedCategory('Semua Produk');
                    setSearchQuery('');
                  }}
                />
              ) : (
                <div
                  ref={catalogTrackRef}
                  tabIndex={0}
                  aria-label="Daftar katalog produk batik geser horizontal"
                  className={`catalog-scroll-track gap-3 pb-2 focus:outline-none ${
                    filteredProducts.length <= 3
                      ? 'flex overflow-x-auto snap-x snap-mandatory sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible'
                      : filteredProducts.length <= 6
                        ? 'flex overflow-x-auto snap-x snap-mandatory'
                        : 'grid grid-flow-col grid-rows-1 sm:grid-rows-2 auto-cols-[78%] sm:auto-cols-[calc((100%-12px)/2)] lg:auto-cols-[calc((100%-24px)/3)] overflow-x-auto snap-x snap-mandatory'
                  }`}
                >
                  {filteredProducts.map((product) => {
                    const cartItem = cart.find((c) => c.product.id === product.id);
                    const inCart = Boolean(cartItem);
                    const hppSnap = product.hpp_unit_snapshot ?? Math.round(product.harga_katalog * 0.56);
                    const cardWidthCls =
                      filteredProducts.length <= 3
                        ? 'shrink-0 w-[78%] sm:w-auto'
                        : filteredProducts.length <= 6
                          ? 'shrink-0 w-[78%] sm:w-[calc((100%-12px)/2)] lg:w-[calc((100%-24px)/3)]'
                          : '';
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => addToCart(product)}
                        className={`${cardWidthCls} snap-start h-full text-left rounded-md ledger-card bg-light-surface-container dark:bg-dark-surface-container p-2.5 flex flex-col justify-between gap-2 active:scale-[0.985] transition-[border-color,background-color,transform] duration-state-change ease-azrya ${
                          inCart
                            ? 'border-2 border-light-primary dark:border-dark-primary'
                            : 'border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary'
                        }`}
                      >
                        <div className="flex flex-col gap-2 w-full">
                          <img
                            src={resolveImageUrl(product.image_url)}
                            alt={product.nama}
                            onError={(e) => {
                              e.currentTarget.src = '/products/sekar-jagad.svg';
                            }}
                            className="h-36 sm:h-40 w-full rounded object-cover bg-light-surface-container-low dark:bg-dark-surface-container-low"
                          />
                          <div className="flex flex-col gap-0.5 w-full">
                            <span className="font-label text-[11.5px] font-semibold text-light-primary dark:text-dark-primary line-clamp-1">
                              {product.kategori}
                            </span>
                            <h2 className="font-title text-[14.5px] font-semibold leading-snug line-clamp-2 min-h-[2.45rem]">
                              {product.nama}
                            </h2>
                            <p className="font-body text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums line-clamp-1">
                              Stok: {product.stok_tersedia} {product.satuan} | HPP: {formatRupiah(hppSnap)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 w-full pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                          <span className="font-label text-[13px] font-semibold tabular-nums whitespace-nowrap">
                            {formatRupiah(product.harga_katalog)}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${
                              inCart
                                ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                                : 'text-light-primary dark:text-dark-primary'
                            }`}
                          >
                            {inCart ? `${cartItem.qty} di Keranjang` : '+ Tambah'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right: Cart & Checkout (3 Zona Terstruktur, Rapat & Scroll Internal Saat Item > 2) */}
            <aside className="lg:col-span-5 min-w-0 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-3.5 sm:p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
                <div className="min-w-0">
                  <h2 className="font-headline text-[17.5px] font-semibold leading-tight">Keranjang &amp; Checkout</h2>
                  <p className="font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {cart.length} SKU | {totalCartQty} pcs
                  </p>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="min-h-[44px] px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[12px] font-medium text-light-error dark:text-dark-error hover:bg-light-error-container/60 dark:hover:bg-dark-error-container/40 active:scale-[0.985] transition-[background-color,transform] duration-state-change ease-azrya whitespace-nowrap"
                  >
                    Kosongkan
                  </button>
                )}
              </header>

              <form onSubmit={handleSaveTransaction} className="flex flex-col gap-3">
                {/* Zona 1: Daftar Item Keranjang Kompak */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      1. Daftar item keranjang
                    </span>
                    {cart.length > 2 && (
                      <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Gulir internal
                      </span>
                    )}
                  </div>

                  {cart.length === 0 ? (
                    <div className="rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-3 text-center">
                      <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Pilih kartu produk batik di katalog untuk menambahkan ke keranjang.
                      </p>
                    </div>
                  ) : (
                    <div
                      aria-label="Daftar item keranjang"
                      className={`flex flex-col gap-2 ${
                        cart.length > 2 ? 'cart-scroll-track max-h-[240px] overflow-y-auto pr-1' : ''
                      }`}
                    >
                      {cart.map((item) => {
                        const isBelow = Number(item.harga_satuan) < Number(item.hpp_unit);
                        const lineSubtotal = Number(item.qty || 0) * Number(item.harga_satuan || 0);
                        return (
                          <div
                            key={item.product.id}
                            className={`rounded p-2.5 border flex flex-col gap-1.5 transition-[border-color,background-color] duration-surface-enter ease-azrya ${
                              isBelow
                                ? 'border-light-error/70 bg-light-error-container/25 dark:bg-dark-error-container/20'
                                : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <img
                                src={resolveImageUrl(item.product.image_url)}
                                alt={item.product.nama}
                                onError={(e) => {
                                  e.currentTarget.src = '/products/sekar-jagad.svg';
                                }}
                                className="w-9 h-9 rounded object-cover shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-low"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="font-title text-[13.5px] font-semibold truncate">
                                    {item.product.nama}
                                  </p>
                                  {isBelow && (
                                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-[10.5px] font-semibold whitespace-nowrap">
                                      &lt; HPP
                                    </span>
                                  )}
                                </div>
                                <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate">
                                  {item.product.kode_produk} | HPP: {formatRupiah(item.hpp_unit)}
                                </p>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <span className="block font-label text-[13px] font-semibold">
                                  {formatRupiah(lineSubtotal)}
                                </span>
                                <span className="block font-mono text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  {item.qty} {item.product.satuan}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => updateCartItem(item.product.id, { qty: 0 })}
                                aria-label={`Hapus ${item.product.nama}`}
                                className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded hover:bg-light-error-container dark:hover:bg-dark-error-container text-light-error dark:text-dark-error transition-colors duration-150 ease-out"
                              >
                                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                  delete
                                </span>
                              </button>
                            </div>

                            <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
                              <div className="flex flex-col gap-0.5">
                                <span className="font-label text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Qty ({item.product.satuan})
                                </span>
                                <div className="inline-flex items-center rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => updateCartItem(item.product.id, { qty: Number(item.qty) - 1 })}
                                    aria-label={`Kurangi qty ${item.product.nama}`}
                                    className="min-h-[44px] w-10 flex items-center justify-center font-label text-[16px] font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors duration-150"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min="1"
                                    value={item.qty}
                                    aria-label={`Jumlah ${item.product.nama}`}
                                    onChange={(e) =>
                                      updateCartItem(item.product.id, {
                                        qty: Math.max(1, Number(e.target.value) || 1),
                                      })
                                    }
                                    className="min-h-[44px] w-11 text-center bg-transparent text-[13.5px] font-semibold tabular-nums border-x border-light-outline-variant dark:border-dark-outline-variant focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateCartItem(item.product.id, { qty: Number(item.qty) + 1 })}
                                    aria-label={`Tambah qty ${item.product.nama}`}
                                    className="min-h-[44px] w-10 flex items-center justify-center font-label text-[16px] font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors duration-150"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              <label className="flex-1 min-w-[135px] flex flex-col gap-0.5">
                                <span className="font-label text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Harga Jual / Unit (Rp)
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  step="1000"
                                  value={item.harga_satuan}
                                  onChange={(e) =>
                                    updateCartItem(item.product.id, {
                                      harga_satuan: Number(e.target.value) || 0,
                                    })
                                  }
                                  className={`min-h-[44px] w-full rounded border px-2.5 py-1.5 text-[13.5px] text-right font-semibold tabular-nums bg-light-surface-container dark:bg-dark-surface transition-colors duration-150 ${
                                    isBelow
                                      ? 'border-light-error dark:border-dark-error'
                                      : 'border-light-outline dark:border-dark-outline'
                                  }`}
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Zona 2: Detail Transaksi & Pembayaran */}
                <div className="pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
                  <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    2. Detail transaksi &amp; pembayaran
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[12px] font-semibold">Pelanggan Anonim (Zero PII)</span>
                      <input
                        type="text"
                        value={namaPelanggan}
                        onChange={(e) => setNamaPelanggan(e.target.value)}
                        required
                        placeholder="Contoh: Dinas Pendidikan Probolinggo"
                        className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[12px] font-semibold">Tanggal Transaksi</span>
                      <input
                        type="date"
                        value={tanggalTransaksi}
                        onChange={(e) => setTanggalTransaksi(e.target.value)}
                        required
                        className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <CustomOptionSelect
                      id="pos-segmen-pelanggan"
                      label="Segmen Pelanggan"
                      value={pelangganTipe}
                      onChange={setPelangganTipe}
                      options={segmentOptions}
                      customPlaceholder="Contoh: Komunitas Wastra Probolinggo"
                    />
                    <CustomOptionSelect
                      id="pos-metode-bayar"
                      label="Metode Pembayaran"
                      value={metodeBayar}
                      onChange={setMetodeBayar}
                      options={paymentMethodOptions}
                      customPlaceholder="Contoh: VA Bank Jatim / Giro"
                    />
                  </div>

                  <div className="flex flex-col gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-2.5 transition-[border-color,background-color] duration-surface-enter ease-azrya">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-[12px] font-semibold">Status Pembayaran</span>
                      <select
                        value={statusBayar}
                        onChange={(e) => {
                          const next = e.target.value;
                          setStatusBayar(next);
                          if (next === 'dp') setDpManuallyEdited(false);
                        }}
                        className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
                      >
                        <option value="lunas">Lunas (Dibayar Penuh)</option>
                        <option value="dp">DP (Uang Muka)</option>
                        <option value="belum_bayar">Belum Bayar (Piutang Penuh)</option>
                      </select>
                    </label>

                    {statusBayar === 'dp' && (
                      <div className="flex flex-col gap-2 animate-tab-panel">
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[12px] font-semibold">Nominal Uang DP Diterima (Rp)</span>
                          <input
                            type="number"
                            min="1"
                            max={Math.max(1, totalPenjualan - 1)}
                            step="1000"
                            required
                            value={nominalDp}
                            onChange={(e) => {
                              setDpManuallyEdited(true);
                              setNominalDp(e.target.value);
                            }}
                            className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px] tabular-nums"
                          />
                        </label>
                        {totalPenjualan > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {[0.3, 0.5, 0.7].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => {
                                  setDpManuallyEdited(true);
                                  setNominalDp(String(Math.round(totalPenjualan * pct)));
                                }}
                                className="min-h-[44px] px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-semibold tabular-nums hover:border-light-primary transition-colors duration-150 ease-out"
                              >
                                {Math.round(pct * 100)}% ({formatRupiah(Math.round(totalPenjualan * pct))})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {statusBayar !== 'belum_bayar' && (
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[12px] font-semibold">
                            {statusBayar === 'dp' ? 'Tanggal Pembayaran DP' : 'Tanggal Pelunasan'}
                          </span>
                          <input
                            type="date"
                            value={tanggalBayar}
                            onChange={(e) => setTanggalBayar(e.target.value)}
                            required
                            className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13.5px] tabular-nums"
                          />
                        </label>
                      )}

                      {statusBayar !== 'lunas' && (
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[12px] font-semibold">
                            {statusBayar === 'belum_bayar' ? 'Tenggat Tagihan (Opsional)' : 'Jatuh Tempo Pelunasan'}
                          </span>
                          <input
                            type="date"
                            value={tanggalJatuhTempo}
                            onChange={(e) => setTanggalJatuhTempo(e.target.value)}
                            className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-2.5 py-1.5 text-[13.5px] tabular-nums"
                          />
                        </label>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-[12.5px] tabular-nums transition-colors duration-200 ease-out">
                      <div>
                        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                          Nominal Terbayar
                        </span>
                        <strong className="text-light-primary dark:text-dark-primary">
                          {formatRupiah(checkoutPaidAmount)}
                        </strong>
                      </div>
                      <div className="text-right sm:text-left">
                        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                          Sisa Kekurangan
                        </span>
                        <strong className={checkoutRemainingAmount > 0 ? 'text-light-error dark:text-dark-error' : ''}>
                          {formatRupiah(checkoutRemainingAmount)}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Zona 3: Ringkasan Total, Peringatan & Simpan */}
                <div className="pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
                  <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    3. Ringkasan bayar &amp; simpan
                  </span>

                  {/* Below HPP Alert */}
                  {hasBelowHpp && (
                    <div
                      className="rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container p-3 flex flex-col gap-2 animate-tab-panel"
                      role="alert"
                    >
                      <div className="flex items-start gap-2">
                        <span className="material-symbols-outlined text-[19px] mt-0.5 shrink-0" aria-hidden="true">
                          warning
                        </span>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-label text-[12.5px] font-semibold">
                            Peringatan: Harga Jual di Bawah HPP Unit
                          </span>
                          <p className="font-body text-[11.5px] tabular-nums">
                            {belowHppItems
                              .map(
                                (it) =>
                                  `${it.product.nama}: jual ${formatRupiah(it.harga_satuan)} < HPP ${formatRupiah(it.hpp_unit)}`,
                              )
                              .join('; ')}
                            . Estimasi margin: {formatRupiah(estimasiMargin)} ({formatPercent(marginPct)}).
                          </p>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 font-label text-[12px] font-semibold pt-0.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmBelowHpp}
                          onChange={(e) => setConfirmBelowHpp(e.target.checked)}
                          className="rounded border-light-error min-w-[18px] min-h-[18px]"
                        />
                        <span>Saya mengetahui transaksi ini di bawah HPP dan tetap menyimpannya</span>
                      </label>
                    </div>
                  )}

                  <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-2.5 flex flex-col gap-1 font-body text-[13px] tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Total Penjualan
                      </span>
                      <span className="font-semibold">{formatRupiah(totalPenjualan)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Total Snapshot HPP
                      </span>
                      <span className="font-semibold">{formatRupiah(totalHpp)}</span>
                    </div>
                    <div
                      className={`flex justify-between items-center pt-1.5 mt-1 border-t border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1.5 rounded font-semibold transition-colors duration-200 ease-out ${
                        estimasiMargin < 0
                          ? 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container'
                          : 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
                      }`}
                    >
                      <span>Estimasi Margin</span>
                      <span>
                        {formatRupiah(estimasiMargin)} ({formatPercent(marginPct)})
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={saving || cart.length === 0}
                    className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2.5 font-label text-[14px] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-deep-emerald active:scale-[0.985] disabled:opacity-60 transition-[background-color,transform] duration-state-change ease-azrya"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
                    <span>{saving ? 'Menyimpan...' : 'Simpan Transaksi POS'}</span>
                  </button>
                </div>
              </form>
            </aside>
          </div>

          {/* Recent Transactions Table */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-[18px] font-semibold">Riwayat Transaksi Terbaru</h2>
                <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Pantau nominal DP, sisa kekurangan, tanggal pelunasan, ubah status, edit item, dan cetak struk pelanggan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari kode, pelanggan, segmen, metode..."
                  aria-label="Cari riwayat transaksi"
                  className="min-h-[40px] flex-1 sm:w-64 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-1.5 text-[13px]"
                />
                <select
                  value={historyStatusFilter}
                  onChange={(e) => setHistoryStatusFilter(e.target.value)}
                  aria-label="Filter status pembayaran riwayat"
                  className="min-h-[40px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-1.5 text-[13px]"
                >
                  <option value="SEMUA">Semua Status</option>
                  <option value="lunas">Lunas</option>
                  <option value="dp">DP</option>
                  <option value="belum_bayar">Belum Bayar</option>
                </select>
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <EmptyState
                title="Belum ada transaksi yang sesuai filter"
                description="Sesuaikan kata kunci pencarian atau pilih 'Semua Status'."
                actionLabel="Reset Pencarian"
                onAction={() => {
                  setHistorySearch('');
                  setHistoryStatusFilter('SEMUA');
                }}
              />
            ) : (
              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-label text-[12px] font-semibold">Transaksi &amp; Produk</th>
                      <th scope="col" className="px-4 py-3 font-label text-[12px] font-semibold">Segmen &amp; Metode</th>
                      <th scope="col" className="px-4 py-3 font-label text-[12px] font-semibold text-right">Total &amp; Margin</th>
                      <th scope="col" className="px-4 py-3 font-label text-[12px] font-semibold">Pembayaran, DP &amp; Sisa</th>
                      <th scope="col" className="px-4 py-3 font-label text-[12px] font-semibold">Asal</th>
                      <th scope="col" className="px-4 py-3 font-label text-[12px] font-semibold text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-body text-[13px]">
                    {filteredTransactions.slice(0, 20).map((trx) => {
                      const firstItem = trx.items?.[0];
                      const extraCount = Math.max(0, (trx.items?.length || 0) - 1);
                      const { paid, remaining } = computeTransactionPaymentSummary(trx);
                      return (
                        <tr key={trx.id} className="align-middle">
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center gap-3">
                              <img
                                src={resolveImageUrl(firstItem?.image_url)}
                                alt={firstItem?.product_nama || trx.kode_transaksi}
                                onError={(e) => {
                                  e.currentTarget.src = '/products/sekar-jagad.svg';
                                }}
                                className="w-10 h-10 rounded object-cover shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-low"
                              />
                              <div>
                                <p className="font-title text-[14px] font-semibold">
                                  {firstItem
                                    ? `${firstItem.product_nama} (${firstItem.qty} pcs)${extraCount > 0 ? ` +${extraCount} item` : ''}`
                                    : trx.nama_pelanggan_anonim}
                                </p>
                                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                                  {formatDateId(trx.tanggal)} | {trx.kode_transaksi} | {trx.nama_pelanggan_anonim}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="font-semibold">{formatSegmentLabel(trx.pelanggan_tipe)}</div>
                            <div className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {formatPaymentMethodLabel(trx.metode_bayar)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-middle tabular-nums whitespace-nowrap">
                            <div className="font-semibold">{formatRupiah(trx.total)}</div>
                            <div
                              className={`text-[12px] font-semibold ${
                                trx.margin_persen < 0
                                  ? 'text-light-error dark:text-dark-error'
                                  : 'text-light-primary dark:text-dark-primary'
                              }`}
                            >
                              Margin {formatPercent(trx.margin_persen)}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle tabular-nums">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <PaymentStatusBadge status={trx.status_bayar} />
                              <button
                                type="button"
                                onClick={() => setQuickStatusModal({ open: true, transaction: trx })}
                                className="text-[11.5px] font-semibold text-light-primary dark:text-dark-primary underline underline-offset-2 whitespace-nowrap"
                              >
                                Ubah Status
                              </button>
                            </div>
                            <div className="text-[12px] mt-1">
                              <span>Bayar: <strong>{formatRupiah(paid)}</strong></span>
                              {' | '}
                              <span className={remaining > 0 ? 'text-light-error dark:text-dark-error font-semibold' : ''}>
                                Sisa: {formatRupiah(remaining)}
                              </span>
                            </div>
                            <div className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {trx.tanggal_bayar
                                ? `${trx.status_bayar === 'dp' ? 'Tgl DP' : 'Tgl Bayar'}: ${formatDateId(trx.tanggal_bayar)}`
                                : 'Belum ada pembayaran'}
                              {trx.tanggal_jatuh_tempo && trx.status_bayar !== 'lunas'
                                ? ` | Tempo: ${formatDateId(trx.tanggal_jatuh_tempo)}`
                                : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle whitespace-nowrap">
                            <OriginBadge origin={trx.data_origin} />
                          </td>
                          <td className="px-4 py-3 text-right align-middle whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                              <button
                                type="button"
                                onClick={() => setDetailTrxModal({ open: true, transaction: trx })}
                                className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-2.5 py-1.5 font-label text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors hover:border-light-primary dark:hover:border-dark-primary"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">visibility</span>
                                <span>Detail</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setReceiptModal({ open: true, transaction: trx })}
                                className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-2.5 py-1.5 font-label text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors hover:border-light-primary dark:hover:border-dark-primary"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">print</span>
                                <span>Struk</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditTrxModal({ open: true, transaction: trx })}
                                className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-2.5 py-1.5 font-label text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors hover:border-light-primary dark:hover:border-dark-primary"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">edit</span>
                                <span>Edit</span>
                              </button>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTrxModal({
                                      open: true,
                                      transaction: trx,
                                      deleting: false,
                                      errorInfo: null,
                                    })
                                  }
                                  className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded border border-light-error/35 dark:border-dark-error/35 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container px-2.5 py-1.5 font-label text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors hover:opacity-90"
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">delete</span>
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

      <TransactionDetailModal
        open={detailTrxModal.open}
        onClose={() => setDetailTrxModal({ open: false, transaction: null })}
        transaction={detailTrxModal.transaction}
        isOwner={isOwner}
        onPrintReceipt={(trx) => setReceiptModal({ open: true, transaction: trx })}
        onEdit={(trx) => setEditTrxModal({ open: true, transaction: trx })}
        onDelete={(trx) =>
          setDeleteTrxModal({ open: true, transaction: trx, deleting: false, errorInfo: null })
        }
      />

      <QuickPaymentStatusModal
        open={quickStatusModal.open}
        onClose={() => setQuickStatusModal({ open: false, transaction: null })}
        transaction={quickStatusModal.transaction}
        onSaved={(trx) => handleTransactionSaved(trx, 'diperbarui status pembayarannya')}
      />

      <EditTransactionModal
        open={editTrxModal.open}
        onClose={() => setEditTrxModal({ open: false, transaction: null })}
        transaction={editTrxModal.transaction}
        products={products}
        segmentOptions={segmentOptions}
        paymentMethodOptions={paymentMethodOptions}
        onSaved={(trx) => handleTransactionSaved(trx, 'diperbarui')}
      />

      <ReceiptPrintModal
        open={receiptModal.open}
        onClose={() => setReceiptModal({ open: false, transaction: null })}
        transaction={receiptModal.transaction}
      />

      <ConfirmDeleteTransactionModal
        open={deleteTrxModal.open}
        onClose={() =>
          setDeleteTrxModal((prev) =>
            prev.deleting
              ? prev
              : { open: false, transaction: null, deleting: false, errorInfo: null },
          )
        }
        transaction={deleteTrxModal.transaction}
        deleting={deleteTrxModal.deleting}
        errorInfo={deleteTrxModal.errorInfo}
        onConfirm={handleConfirmDeleteTransaction}
      />
    </AppShell>
  );
}
