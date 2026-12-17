import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../../hooks/useToast';
import { isRequestCanceled } from '../../services/apiClient';
import {
  createPosTransaction,
  listPosProducts,
  listPosTransactions,
  newIdempotencyKey,
  posErrorMessage,
  posFieldErrors,
  posStockShortage,
  type PosCreatePayload,
  type PosPaymentStatus,
  type PosProduct,
  type PosTransaction,
} from '../../services/posService';
import type { Pagination } from '../../types/api';
import { DATA_SYNC_EVENT, emitDataSync, type DataSyncEventDetail } from '../inventory/dataSync';

export type { HistoryStatusFilter, PosSort } from './usePosHistory';
export { HISTORY_PAGE_SIZE } from './usePosHistory';

export const POS_PREFS_KEY = 'azrya_pos_prefs';
export const CATALOG_PAGE_SIZE = 8;
export const UNDO_WINDOW_MS = 5000;
export const HPP_ESTIMATION_RATIO = 0.56;
export const SEGMENT_OPTIONS_POS = [
  { id: 'B2G', title: 'B2G', desc: 'Dinas / Instansi / ASN' },
  { id: 'B2B', title: 'B2B', desc: 'Sekolah / Perusahaan' },
  { id: 'B2C', title: 'B2C', desc: 'Kolektor / Galeri' },
] as const;

export interface PosCartLine {
  product: PosProduct;
  qty: number;
  harga: number;
}

export interface PosRemovedLine {
  line: PosCartLine;
  index: number;
}

interface PosPrefs {
  segmen: string;
  metode: string;
  status: PosPaymentStatus;
}

export type PosFieldErrors = Record<string, string>;

const DEFAULT_PREFS: PosPrefs = { segmen: 'B2G', metode: 'transfer', status: 'dp' };
const EMPTY_CATALOG_PAGINATION: Pagination = {
  page: 1,
  limit: CATALOG_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

const SEGMENT_DEFAULT_NAME: Record<string, string> = {
  B2G: 'Dinas / Instansi',
  B2B: 'Sekolah / Perusahaan',
  B2C: 'Kolektor / Galeri',
};

const NAV_GUARD_SELECTOR =
  'aside[aria-label^="Sidebar"] button, nav[aria-label="Navigasi utama aplikasi"] button, nav[aria-label="Navigasi cepat seluler"] button, header button, header a, nav[aria-label="Navigasi halaman"] button, [data-pos-nav-guard]';

export function readPosPrefs(): PosPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(POS_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<PosPrefs>;
    const status = parsed.status;
    return {
      segmen: typeof parsed.segmen === 'string' ? parsed.segmen : DEFAULT_PREFS.segmen,
      metode: typeof parsed.metode === 'string' ? parsed.metode : DEFAULT_PREFS.metode,
      status:
        status === 'lunas' || status === 'dp' || status === 'belum_bayar'
          ? status
          : DEFAULT_PREFS.status,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

// UX-R03: hanya preferensi non-sensitif yang dipersist (tanpa token/data pelanggan).
export function writePosPrefs(prefs: PosPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(POS_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // storage penuh/diblokir → abaikan
  }
}

export function todayIso(): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export function plusDaysIso(days: number): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000 + days * 86400000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export function productHpp(product: PosProduct): number {
  if (product.hpp_unit_snapshot !== null && product.hpp_unit_snapshot !== undefined) {
    return Number(product.hpp_unit_snapshot);
  }
  return Math.round(Number(product.harga_katalog || 0) * HPP_ESTIMATION_RATIO);
}

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function focusField(field: string | null): void {
  if (!field || typeof document === 'undefined') return;
  const known: Record<string, string> = {
    items: 'pos-product-search',
    'items.0.qty': 'pos-product-search',
    pelanggan_tipe: 'pos-segmen-B2G',
    nama_pelanggan_anonim: 'pos-customer-name',
    tanggal: 'pos-tanggal',
    metode_bayar: 'pos-metode',
    status_bayar: 'pos-status',
    nominal_dibayar: 'pos-nominal',
    tanggal_jatuh_tempo: 'pos-due-date',
    confirm_below_hpp: 'pos-confirm-below-hpp',
  };
  document.getElementById(known[field] || field)?.focus();
}

export interface UsePosFeatureOptions {
  onNavigate?: (path: string) => void;
}

/** Hook kokpit Kasir (UC-P01 & UX-R01..R04): katalog 4x2 berpaginasi, keranjang, checkout, & guard navigasi. */
export function usePosFeature(options?: UsePosFeatureOptions) {
  const { showToast } = useToast();
  const onNavigateRef = useRef(options?.onNavigate);
  onNavigateRef.current = options?.onNavigate;

  const [products, setProducts] = useState<PosProduct[]>([]);
  const [productQuery, setProductQueryState] = useState('');
  const [debouncedProductQuery, setDebouncedProductQuery] = useState('');
  const [productKategori, setProductKategoriState] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [productPagination, setProductPagination] = useState<Pagination>(EMPTY_CATALOG_PAGINATION);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<unknown>(null);
  const [reloadProductsKey, setReloadProductsKey] = useState(0);

  const [historyCount, setHistoryCount] = useState<number | null>(null);
  const [unpaidCount, setUnpaidCount] = useState<number>(0);
  const [historySummaryKey, setHistorySummaryKey] = useState(0);

  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [removed, setRemoved] = useState<PosRemovedLine | null>(null);

  const initialPrefs = useMemo(() => readPosPrefs(), []);
  const [segmen, setSegmen] = useState(initialPrefs.segmen);
  const [namaPelanggan, setNamaPelanggan] = useState(
    SEGMENT_DEFAULT_NAME[initialPrefs.segmen] || SEGMENT_DEFAULT_NAME.B2G,
  );
  const [tanggalTransaksi, setTanggalTransaksi] = useState(todayIso);
  const [metodeBayar, setMetodeBayar] = useState(initialPrefs.metode);
  const [statusBayar, setStatusBayar] = useState<PosPaymentStatus>(initialPrefs.status);
  const [nominalDibayar, setNominalDibayar] = useState('');
  const [tanggalJatuhTempo, setTanggalJatuhTempo] = useState(plusDaysIso(7));
  const [confirmBelowHpp, setConfirmBelowHpp] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<PosFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [lastSuccess, setLastSuccess] = useState<{
    kode: string;
    transaction: PosTransaction;
  } | null>(null);
  const [receiptTrx, setReceiptTrx] = useState<PosTransaction | null>(null);
  const [unsavedPrompt, setUnsavedPrompt] = useState(false);

  const nominalTouchedRef = useRef(false);
  const pendingNavRef = useRef<HTMLElement | null>(null);
  const pendingPathRef = useRef<string | null>(null);

  const setProductQuery = useCallback((value: string) => {
    setProductQueryState(value);
    setProductPage(1);
  }, []);

  const setProductKategori = useCallback((value: string) => {
    setProductKategoriState(value);
    setProductPage(1);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedProductQuery(productQuery.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [productQuery]);

  // Katalog 4x2: server-side pagination (8 produk/halaman) + pencarian/filter.
  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingProducts(true);
    setProductsError(null);
    listPosProducts(
      {
        q: debouncedProductQuery || undefined,
        kategori: productKategori || undefined,
        page: productPage,
        limit: CATALOG_PAGE_SIZE,
        sort: 'nama',
      },
      controller.signal,
    )
      .then((pageResult) => {
        if (controller.signal.aborted) return;
        if (pageResult.items.length === 0 && productPage > 1 && pageResult.pagination.total > 0) {
          setProductPage(1);
          return;
        }
        setProducts(pageResult.items);
        setProductPagination(pageResult.pagination);
      })
      .catch((error) => {
        if (controller.signal.aborted || isRequestCanceled(error)) return;
        setProductsError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingProducts(false);
      });

    return () => controller.abort();
  }, [debouncedProductQuery, productKategori, productPage, reloadProductsKey]);

  // Ringkasan badge jumlah transaksi & piutang untuk tombol "Riwayat Transaksi" di header Kasir.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listPosTransactions({ page: 1, limit: 1 }, controller.signal),
      listPosTransactions({ page: 1, limit: 1, status_bayar: 'dp' }, controller.signal),
      listPosTransactions({ page: 1, limit: 1, status_bayar: 'belum_bayar' }, controller.signal),
    ])
      .then(([allRes, dpRes, unpaidRes]) => {
        if (controller.signal.aborted) return;
        setHistoryCount(allRes.pagination.total);
        setUnpaidCount(dpRes.pagination.total + unpaidRes.pagination.total);
      })
      .catch(() => {
        // Badge ringkasan bersifat opsional; jangan ganggu layar kasir bila gagal.
      });
    return () => controller.abort();
  }, [historySummaryKey]);

  const reloadProducts = useCallback(() => setReloadProductsKey((key) => key + 1), []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<DataSyncEventDetail>).detail;
      if (detail?.domains?.some((d) => d === 'products' || d === 'inventory')) {
        reloadProducts();
      }
      if (detail?.domains?.includes('transactions')) {
        setHistorySummaryKey((key) => key + 1);
      }
    };
    window.addEventListener(DATA_SYNC_EVENT, onSync);
    return () => window.removeEventListener(DATA_SYNC_EVENT, onSync);
  }, [reloadProducts]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let totalHpp = 0;
    const belowHppLines: Array<{ index: number; nama: string; harga: number; hpp: number }> = [];
    cart.forEach((line, index) => {
      const hpp = productHpp(line.product);
      subtotal += line.qty * line.harga;
      totalHpp += line.qty * hpp;
      if (line.harga < hpp) {
        belowHppLines.push({ index, nama: line.product.nama, harga: line.harga, hpp });
      }
    });
    const margin = subtotal - totalHpp;
    const marginPersen = subtotal > 0 ? (margin / subtotal) * 100 : 0;
    return {
      subtotal: round2(subtotal),
      totalHpp: round2(totalHpp),
      margin: round2(margin),
      marginPersen,
      belowHppLines,
    };
  }, [cart]);

  const cartSignature = useMemo(
    () => cart.map((line) => `${line.product.id}:${line.qty}:${line.harga}`).join('|'),
    [cart],
  );

  // Idempotency-Key baru setiap kali isi keranjang berubah (satu key per sesi checkout).
  useEffect(() => {
    setIdempotencyKey(newIdempotencyKey());
  }, [cartSignature]);

  useEffect(() => {
    if (nominalTouchedRef.current) return;
    if (statusBayar === 'lunas') setNominalDibayar(String(totals.subtotal));
    else if (statusBayar === 'belum_bayar') setNominalDibayar('0');
    else setNominalDibayar(String(round2(totals.subtotal * 0.5)));
  }, [statusBayar, totals.subtotal]);

  const cartRef = useRef(cart);
  cartRef.current = cart;
  const isCartDirty = cart.length > 0;

  const addProduct = useCallback(
    (product: PosProduct) => {
      setLastSuccess(null);
      const current = cartRef.current;
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        if (existing.qty + 1 > Number(product.stok_tersedia)) {
          showToast(
            `Stok ${product.nama} tersedia ${product.stok_tersedia} ${product.satuan}.`,
            'warning',
            4000,
          );
          return;
        }
        setCart(
          current.map((line) =>
            line.product.id === product.id ? { ...line, qty: line.qty + 1 } : line,
          ),
        );
        return;
      }
      if (Number(product.stok_tersedia) <= 0) {
        showToast(`Stok ${product.nama} habis.`, 'warning', 4000);
        return;
      }
      setCart([...current, { product, qty: 1, harga: Number(product.harga_katalog) }]);
    },
    [showToast],
  );

  const setLineQty = useCallback((productId: string, rawQty: number | string) => {
    const nextQty = Math.max(1, Math.round(Number(rawQty) || 1));
    const current = cartRef.current;
    const index = current.findIndex((line) => line.product.id === productId);
    setCart((prev) =>
      prev.map((line) => (line.product.id === productId ? { ...line, qty: nextQty } : line)),
    );
    if (index >= 0) {
      const target = current[index];
      const available = Number(target.product.stok_tersedia);
      setFieldErrors((prev) => {
        const next = { ...prev };
        const key = `items.${index}.qty`;
        if (nextQty > available) {
          next[key] =
            `${target.product.nama}: tersedia ${available} ${target.product.satuan}, diminta ${nextQty}.`;
        } else {
          delete next[key];
        }
        return next;
      });
    }
  }, []);

  const stepLineQty = useCallback(
    (productId: string, delta: 1 | -1) => {
      const current = cartRef.current;
      const index = current.findIndex((line) => line.product.id === productId);
      if (index < 0) return;
      const target = current[index];
      const available = Number(target.product.stok_tersedia);
      const nextQty = Math.max(1, target.qty + delta);
      if (delta > 0 && nextQty > available) {
        showToast(
          `Stok ${target.product.nama} maksimal ${available} ${target.product.satuan}.`,
          'warning',
          4000,
        );
        setFieldErrors((prev) => ({
          ...prev,
          [`items.${index}.qty`]: `${target.product.nama}: tersedia ${available} ${target.product.satuan}.`,
        }));
        return;
      }
      setLineQty(productId, nextQty);
    },
    [setLineQty, showToast],
  );

  const setLinePrice = useCallback((productId: string, rawPrice: number | string) => {
    const nextPrice = Math.max(0, Number(rawPrice) || 0);
    setCart((prev) =>
      prev.map((line) => (line.product.id === productId ? { ...line, harga: nextPrice } : line)),
    );
  }, []);

  const undoRemove = useCallback(() => {
    setRemoved((current) => {
      if (!current) return null;
      setCart((prev) => {
        const next = [...prev];
        next.splice(Math.min(current.index, next.length), 0, current.line);
        return next;
      });
      return null;
    });
  }, []);

  const dismissRemoved = useCallback(() => {
    setRemoved(null);
  }, []);

  // Hapus baris keranjang + notifikasi Urungkan tanpa batas waktu hitung mundur.
  const removeLine = useCallback(
    (productId: string) => {
      const current = cartRef.current;
      const index = current.findIndex((line) => line.product.id === productId);
      if (index < 0) return;
      setRemoved({ line: current[index], index });
      setCart(current.filter((line) => line.product.id !== productId));
      showToast('Item dihapus', 'warning', UNDO_WINDOW_MS, {
        label: 'Urungkan',
        onClick: undoRemove,
      });
    },
    [showToast, undoRemove],
  );

  // UX-R03: simpan preferensi non-sensitif (segmen/metode/status).
  useEffect(() => {
    writePosPrefs({ segmen, metode: metodeBayar, status: statusBayar });
  }, [segmen, metodeBayar, statusBayar]);

  // UX-R04: peringatan tutup tab saat keranjang terisi.
  useEffect(() => {
    if (!isCartDirty) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isCartDirty]);

  // UX-R04: tahan klik navigasi selama keranjang terisi.
  useEffect(() => {
    if (!isCartDirty) return undefined;
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const navElement = target?.closest<HTMLElement>(NAV_GUARD_SELECTOR);
      if (!navElement || unsavedPrompt) return;
      event.preventDefault();
      event.stopPropagation();
      pendingNavRef.current = navElement;
      pendingPathRef.current = null;
      setUnsavedPrompt(true);
    };
    document.addEventListener('click', handler, true);
    return () => document.removeEventListener('click', handler, true);
  }, [isCartDirty, unsavedPrompt]);

  const requestNavigate = useCallback(
    (path: string) => {
      if (isCartDirty) {
        pendingNavRef.current = null;
        pendingPathRef.current = path;
        setUnsavedPrompt(true);
        return;
      }
      onNavigateRef.current?.(path);
    },
    [isCartDirty],
  );

  const stayOnPage = useCallback(() => {
    pendingNavRef.current = null;
    pendingPathRef.current = null;
    setUnsavedPrompt(false);
  }, []);

  const leavePage = useCallback(() => {
    const navElement = pendingNavRef.current;
    const targetPath = pendingPathRef.current;
    pendingNavRef.current = null;
    pendingPathRef.current = null;
    setUnsavedPrompt(false);
    setCart([]);
    setRemoved(null);
    if (targetPath) {
      onNavigateRef.current?.(targetPath);
    } else if (navElement) {
      window.setTimeout(() => navElement.click(), 0);
    }
  }, []);

  const handleSegmenChange = useCallback(
    (next: string) => {
      setSegmen(next);
      const currentName = namaPelanggan.trim();
      const defaultNames = Object.values(SEGMENT_DEFAULT_NAME);
      if (!currentName || defaultNames.includes(currentName)) {
        setNamaPelanggan(SEGMENT_DEFAULT_NAME[next] || '');
      }
    },
    [namaPelanggan],
  );

  const handleStatusChange = useCallback(
    (next: PosPaymentStatus) => {
      setStatusBayar(next);
      nominalTouchedRef.current = false;
      if ((next === 'dp' || next === 'belum_bayar') && !tanggalJatuhTempo) {
        setTanggalJatuhTempo(plusDaysIso(7));
      }
    },
    [tanggalJatuhTempo],
  );

  const handleNominalChange = useCallback((value: string) => {
    nominalTouchedRef.current = true;
    setNominalDibayar(value);
  }, []);

  const validateCheckout = useCallback((): { errors: PosFieldErrors; firstField: string | null } => {
    const errors: PosFieldErrors = {};
    if (cart.length === 0) {
      errors.items = 'Keranjang masih kosong. Pilih produk dari katalog.';
    }
    cart.forEach((line, index) => {
      if (line.qty <= 0) errors[`items.${index}.qty`] = 'Qty minimal 1.';
      else if (line.qty > Number(line.product.stok_tersedia)) {
        errors[`items.${index}.qty`] =
          `${line.product.nama}: tersedia ${line.product.stok_tersedia} ${line.product.satuan}, diminta ${line.qty}.`;
      }
      if (line.harga < 0) errors[`items.${index}.harga`] = 'Harga tidak boleh negatif.';
    });

    const segmenTrim = segmen.trim();
    if (segmenTrim.length < 2 || segmenTrim.length > 60) {
      errors.pelanggan_tipe = 'Segmen pelanggan 2–60 karakter.';
    }
    const nama = namaPelanggan.trim();
    if (nama.length < 2 || nama.length > 120) {
      errors.nama_pelanggan_anonim = 'Nama pelanggan 2–120 karakter (tanpa PII).';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalTransaksi)) {
      errors.tanggal = 'Tanggal transaksi wajib diisi (YYYY-MM-DD).';
    }
    if (metodeBayar.trim().length < 2 || metodeBayar.trim().length > 60) {
      errors.metode_bayar = 'Metode bayar 2–60 karakter.';
    }

    const total = totals.subtotal;
    const nominal = Number(nominalDibayar) || 0;
    if (total <= 0 && cart.length > 0) errors.items = 'Total transaksi harus lebih dari Rp 0.';
    if (statusBayar === 'dp') {
      if (nominal <= 0) errors.nominal_dibayar = 'Nominal DP harus lebih besar dari Rp 0.';
      else if (nominal >= total) {
        errors.nominal_dibayar =
          'Nominal DP harus lebih kecil dari total. Gunakan status Lunas bila sudah dibayar penuh.';
      }
    }
    if (statusBayar === 'dp' || statusBayar === 'belum_bayar') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalJatuhTempo)) {
        errors.tanggal_jatuh_tempo = 'Tanggal jatuh tempo wajib diisi (YYYY-MM-DD).';
      }
    }
    if (totals.belowHppLines.length > 0 && !confirmBelowHpp) {
      errors.confirm_below_hpp = 'Centang konfirmasi harga di bawah HPP sebelum menyimpan.';
    }

    return { errors, firstField: Object.keys(errors)[0] || null };
  }, [
    cart,
    segmen,
    namaPelanggan,
    tanggalTransaksi,
    metodeBayar,
    statusBayar,
    nominalDibayar,
    tanggalJatuhTempo,
    totals,
    confirmBelowHpp,
  ]);

  const buildPayload = useCallback((): PosCreatePayload => {
    const needsDueDate = statusBayar === 'dp' || statusBayar === 'belum_bayar';
    const isToday = tanggalTransaksi === todayIso();
    return {
      tanggal: tanggalTransaksi && !isToday ? `${tanggalTransaksi}T12:00:00+07:00` : undefined,
      pelanggan_tipe: segmen.trim(),
      nama_pelanggan_anonim: namaPelanggan.trim(),
      metode_bayar: metodeBayar.trim(),
      status_bayar: statusBayar,
      nominal_dibayar: statusBayar === 'lunas' ? totals.subtotal : Number(nominalDibayar) || 0,
      tanggal_jatuh_tempo: needsDueDate ? tanggalJatuhTempo : undefined,
      data_origin: 'ASLI',
      confirm_below_hpp: confirmBelowHpp,
      items: cart.map((line) => ({
        product_id: line.product.id,
        qty: line.qty,
        harga_satuan: line.harga,
      })),
    };
  }, [
    cart,
    segmen,
    namaPelanggan,
    tanggalTransaksi,
    metodeBayar,
    statusBayar,
    nominalDibayar,
    tanggalJatuhTempo,
    totals.subtotal,
    confirmBelowHpp,
  ]);

  const handleSubmit = useCallback(
    async (event?: { preventDefault: () => void }) => {
      event?.preventDefault();
      if (isSubmitting) return;
      const { errors, firstField } = validateCheckout();
      setFieldErrors(errors);
      if (firstField) {
        focusField(firstField);
        showToast(errors[firstField], 'error', 4500);
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await createPosTransaction(buildPayload(), idempotencyKey);
        setLastSuccess({
          kode: result.transaction.kode_transaksi,
          transaction: result.transaction,
        });
        showToast(
          `Transaksi berhasil tercatat (${result.transaction.kode_transaksi}).`,
          'success',
          5500,
        );
        setCart([]);
        setRemoved(null);
        setTanggalTransaksi(todayIso());
        setConfirmBelowHpp(false);
        setFieldErrors({});
        nominalTouchedRef.current = false;
        setIdempotencyKey(newIdempotencyKey());
        reloadProducts();
        setHistorySummaryKey((key) => key + 1);
        emitDataSync(['transactions', 'products']);
        window.setTimeout(() => document.getElementById('pos-product-search')?.focus(), 0);
      } catch (error) {
        const mapped: PosFieldErrors = {};
        for (const item of posFieldErrors(error)) mapped[item.field] = item.message;
        posStockShortage(error).forEach((row, index) => {
          mapped[`items.${index}.qty`] =
            `${row.nama}: tersedia ${row.tersedia}, diminta ${row.diminta}`;
        });
        setFieldErrors(mapped);
        if (Object.keys(mapped).length > 0) focusField(Object.keys(mapped)[0]);
        showToast(posErrorMessage(error), 'error', 6000);
      } finally {
        setIsSubmitting(false);
      }
    },
    [buildPayload, idempotencyKey, isSubmitting, reloadProducts, showToast, validateCheckout],
  );

  return {
    products,
    productPagination,
    productPage,
    setProductPage,
    productQuery,
    setProductQuery,
    productKategori,
    setProductKategori,
    isLoadingProducts,
    productsError,
    reloadProducts,
    historyCount,
    unpaidCount,
    cart,
    totals,
    removed,
    dismissRemoved,
    addProduct,
    setLineQty,
    stepLineQty,
    setLinePrice,
    removeLine,
    undoRemove,
    isCartDirty,
    segmen,
    handleSegmenChange,
    namaPelanggan,
    setNamaPelanggan,
    tanggalTransaksi,
    setTanggalTransaksi,
    metodeBayar,
    setMetodeBayar,
    statusBayar,
    handleStatusChange,
    nominalDibayar,
    handleNominalChange,
    tanggalJatuhTempo,
    setTanggalJatuhTempo,
    confirmBelowHpp,
    setConfirmBelowHpp,
    fieldErrors,
    isSubmitting,
    lastSuccess,
    setLastSuccess,
    receiptTrx,
    setReceiptTrx,
    handleSubmit,
    unsavedPrompt,
    requestNavigate,
    stayOnPage,
    leavePage,
  };
}
