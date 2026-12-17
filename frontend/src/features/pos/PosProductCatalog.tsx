import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input, Select } from '../../components/ui/Input';
import { SkeletonBox } from '../../components/ui/Skeleton';
import {
  posErrorCode,
  resolveProductImageUrl,
  type PosProduct,
} from '../../services/posService';
import type { Pagination } from '../../types/api';
import { cn } from '../../utils/cn';
import { formatNumber, formatRupiah } from '../../utils/formatters';

const CATALOG_CATEGORIES = [
  'Kain Batik Tulis',
  'Seragam Instansi / ASN',
  'Selendang',
  'Tas Etnik',
];

interface PosProductCardProps {
  product: PosProduct;
  inCart: number;
  onAdd: (product: PosProduct) => void;
}

function PosProductCard({ product, inCart, onAdd }: PosProductCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [product.image_url]);

  const stok = Number(product.stok_tersedia) || 0;
  const outOfStock = stok <= 0;
  const estimated = product.hpp_unit_snapshot === null;
  const resolvedSrc = resolveProductImageUrl(product.image_url);
  const showImage = Boolean(resolvedSrc) && !imgFailed;

  return (
    <li className="h-full">
      <div
        className={cn(
          'flex h-full flex-col overflow-hidden rounded-xl border transition-colors',
          outOfStock
            ? 'border-canvas-200 bg-canvas-100/70 opacity-85'
            : 'border-soga-400/60 bg-white hover:border-soga-700',
        )}
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-canvas-200 bg-canvas-100">
          {showImage && resolvedSrc ? (
            <img
              src={resolvedSrc}
              alt={`Foto ${product.nama}`}
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-canvas-100 px-2 text-center">
              <ImageOff className="h-5 w-5 text-soga-600/80" aria-hidden="true" />
              <span className="text-[11px] font-medium text-forest-800/75">Belum ada foto</span>
            </div>
          )}

          {outOfStock ? (
            <div className="absolute left-2 top-2">
              <Badge variant="danger">Habis</Badge>
            </div>
          ) : null}
          {inCart > 0 ? (
            <div className="absolute right-2 top-2">
              <Badge variant="forest" className="tabular-nums">
                {inCart} di keranjang
              </Badge>
            </div>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col gap-1.5 p-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-medium text-forest-800/70">
              {product.kode_produk}
            </span>
            {estimated ? (
              <Badge variant="warning" className="shrink-0 px-1.5 py-0 text-[10px]">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                HPP estimasi
              </Badge>
            ) : null}
          </div>

          <p
            title={product.nama}
            className="line-clamp-2 min-h-[2.25rem] text-xs font-semibold leading-snug text-forest-900 sm:text-sm"
          >
            {product.nama}
          </p>

          <div className="mt-auto flex items-baseline justify-between gap-2 pt-1">
            <span className="font-sans text-sm font-bold tabular-nums text-soga-900">
              {formatRupiah(product.harga_katalog)}
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-forest-800/75">
              {formatNumber(stok, 2)} {product.satuan}
            </span>
          </div>

          <Button
            variant={outOfStock ? 'outline' : 'secondary'}
            size="sm"
            disabled={outOfStock}
            onClick={() => onAdd(product)}
            className="mt-1 w-full px-2.5 text-xs"
            aria-label={`Tambah ${product.nama} ke keranjang`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {outOfStock ? 'Stok Habis' : inCart > 0 ? 'Tambah Lagi' : 'Tambah'}
          </Button>
        </div>
      </div>
    </li>
  );
}

interface PosProductCatalogProps {
  products: PosProduct[];
  pagination: Pagination;
  isLoading: boolean;
  error: unknown;
  query: string;
  kategori: string;
  cartQtyById: Record<string, number>;
  onQueryChange: (value: string) => void;
  onKategoriChange: (value: string) => void;
  onPageChange: (nextPage: number) => void;
  onAdd: (product: PosProduct) => void;
  onRetry: () => void;
}

export function PosProductCatalog({
  products,
  pagination,
  isLoading,
  error,
  query,
  kategori,
  cartQtyById,
  onQueryChange,
  onKategoriChange,
  onPageChange,
  onAdd,
  onRetry,
}: PosProductCatalogProps) {
  const hasFilter = Boolean(query.trim() || kategori);
  const totalPages = Math.max(1, pagination.total_pages);

  return (
    <Card padding="sm" className="space-y-3">
      <CardHeader
        title="Katalog Produk"
        description="Klik tambah untuk memasukkan produk ke keranjang (maksimal 8 kartu per tampilan)."
        action={
          <div className="flex items-center gap-2">
            <Badge variant="neutral" className="tabular-nums">
              {pagination.total} produk
            </Badge>
            <Button variant="ghost" size="sm" onClick={onRetry} disabled={isLoading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Muat Ulang</span>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end">
        <div className="space-y-1.5 sm:col-span-7">
          <label htmlFor="pos-product-search" className="block text-sm font-medium text-forest-900">
            Cari produk
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-soga-700"
              aria-hidden="true"
            />
            <Input
              id="pos-product-search"
              placeholder="Kode atau nama produk..."
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={(event) => {
                // Enter di kolom cari tidak boleh men-submit form checkout.
                if (event.key === 'Enter') event.preventDefault();
              }}
              inputClassName="pl-7"
            />
          </div>
        </div>

        <Select
          id="pos-product-kategori"
          label="Kategori"
          value={kategori}
          onChange={(event) => onKategoriChange(event.target.value)}
          className="sm:col-span-5"
        >
          <option value="">Semua Kategori</option>
          {CATALOG_CATEGORIES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="overflow-hidden rounded-xl border border-canvas-200 bg-white">
              <SkeletonBox className="aspect-[4/3] w-full rounded-none" />
              <div className="space-y-2 p-2.5">
                <SkeletonBox className="h-3 w-1/2" />
                <SkeletonBox className="h-4 w-full" />
                <SkeletonBox className="h-4 w-2/3" />
                <SkeletonBox className="h-9 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState code={posErrorCode(error)} onRetry={onRetry} compact />
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-soga-600/40 bg-canvas-50 p-6 text-center">
          <Search className="mx-auto h-6 w-6 text-soga-700" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-forest-900">
            {hasFilter ? 'Produk tidak ditemukan' : 'Katalog masih kosong'}
          </p>
          <p className="mt-1 text-xs text-forest-800/75">
            {hasFilter
              ? 'Ubah kata kunci/kategori, atau tambahkan produk di Master & Kamus Data.'
              : 'Tambahkan produk katalog terlebih dahulu melalui menu Master & Kamus Data.'}
          </p>
          {hasFilter ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                onQueryChange('');
                onKategoriChange('');
              }}
            >
              Reset Filter
            </Button>
          ) : null}
        </div>
      ) : null}

      {!isLoading && !error && products.length > 0 ? (
        <>
          <ul
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
            aria-label="Daftar produk katalog"
          >
            {products.map((product) => (
              <PosProductCard
                key={product.id}
                product={product}
                inCart={cartQtyById[product.id] || 0}
                onAdd={onAdd}
              />
            ))}
          </ul>

          <nav
            aria-label="Paginasi katalog produk"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-200 pt-3 text-xs text-forest-800"
          >
            <span className="tabular-nums">
              Halaman <strong className="text-forest-900">{pagination.page}</strong> dari{' '}
              <strong className="text-forest-900">{totalPages}</strong> ·{' '}
              <strong className="text-forest-900">{pagination.total}</strong> produk cocok
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= totalPages}
                onClick={() => onPageChange(pagination.page + 1)}
              >
                Berikutnya
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </nav>
        </>
      ) : null}
    </Card>
  );
}
