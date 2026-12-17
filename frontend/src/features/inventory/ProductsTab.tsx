import { useEffect, useMemo, useState } from 'react';
import { ImageOff, PackageSearch, Plus, RotateCcw } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input, Select } from '../../components/ui/Input';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../hooks/useToast';
import type { ExtendedErrorCode } from '../../lib/errors';
import {
  apiErrorCode,
  apiErrorMessage,
  deleteProduct,
  describeConflict,
  listProducts,
  type ConflictInfo,
} from '../../services/masterDataService';
import { resolveProductImageUrl } from '../../services/posService';
import type { Product } from '../../types/api';
import { formatNumber, formatRupiah } from '../../utils/formatters';
import { ConflictDialog } from './ConflictDialog';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { PRODUCT_CATEGORIES, ProductFormDialog } from './ProductFormDialog';
import { PaginationBar } from './PaginationBar';
import { emitDataSync } from './dataSync';
import { usePagedList } from './usePagedList';

function ProductThumb({ product }: { product: Product }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [product.image_url]);

  const resolvedSrc = resolveProductImageUrl(product.image_url);
  if (!resolvedSrc || failed) {
    return (
      <div className="flex aspect-[4/3] w-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-canvas-200 bg-canvas-100 px-1 text-center">
        <ImageOff className="h-3.5 w-3.5 text-soga-600/80" aria-hidden="true" />
        <span className="text-[9px] font-medium leading-tight text-forest-800/75">
          Belum ada foto
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={`Foto ${product.nama}`}
      loading="lazy"
      className="aspect-[4/3] w-16 rounded-lg border border-soga-400/50 object-cover"
      onError={() => setFailed(true)}
    />
  );
}

interface ProductsTabProps {
  canWrite: boolean;
}

export function ProductsTab({ canWrite }: ProductsTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [kategori, setKategori] = useState('');
  const [stok, setStok] = useState('');
  const [page, setPage] = useState(1);
  const [formTarget, setFormTarget] = useState<Product | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [conflict, setConflict] = useState<ConflictInfo | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const params = useMemo(
    () => ({
      page,
      limit: 20,
      sort: 'nama',
      q: search.trim() || undefined,
      kategori: kategori || undefined,
      stok: stok || undefined,
    }),
    [page, search, kategori, stok]
  );

  const { items, pagination, isLoading, error, reload } = usePagedList<Product>(listProducts, params);

  useEffect(() => {
    setPage(1);
  }, [search, kategori, stok]);

  const handleSaved = (product: Product, mode: 'create' | 'edit') => {
    setFormTarget(undefined);
    showToast(
      mode === 'create'
        ? `Produk "${product.nama}" berhasil ditambahkan ke katalog.`
        : `Produk "${product.nama}" berhasil diperbarui.`,
      'success'
    );
    reload();
    emitDataSync(['products', 'inventory']);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteProduct(deleteTarget.id);
      showToast(`Produk "${deleteTarget.nama}" berhasil dihapus.`, 'success');
      setDeleteTarget(null);
      reload();
      emitDataSync(['products', 'inventory']);
    } catch (err) {
      setDeleteTarget(null);
      if (apiErrorCode(err) === 'CONFLICT') {
        setConflict(describeConflict(err));
      } else {
        showToast(apiErrorMessage(err), 'error', 6000);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleReset = () => {
    setSearch('');
    setKategori('');
    setStok('');
    setPage(1);
  };

  const hasFilter = Boolean(search.trim() || kategori || stok);

  return (
    <div className="space-y-4">
      <Card padding="md">
        <CardHeader
          title="Master Produk Katalog"
          description="Kategori tetap, harga katalog, dan foto produk untuk katalog POS."
          action={
            canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setFormTarget(null)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Produk
              </Button>
            ) : null
          }
        />

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            id="inventory-product-search"
            label="Cari produk"
            placeholder="Kode atau nama produk"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            id="inventory-product-kategori"
            label="Kategori"
            value={kategori}
            onChange={(event) => setKategori(event.target.value)}
          >
            <option value="">Semua Kategori</option>
            {PRODUCT_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Select
            id="inventory-product-stok"
            label="Ketersediaan"
            value={stok}
            onChange={(event) => setStok(event.target.value)}
          >
            <option value="">Semua Stok</option>
            <option value="tersedia">Tersedia</option>
            <option value="habis">Habis</option>
          </Select>
          <div className="flex items-end">
            <Button variant="outline" size="sm" onClick={handleReset} disabled={!hasFilter}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset
            </Button>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState code={apiErrorCode(error) as ExtendedErrorCode} onRetry={reload} compact />
      ) : items.length === 0 ? (
        <Card className="text-center">
          <PackageSearch className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
          <h3 className="font-display mt-2 text-lg font-semibold text-forest-900">Belum ada produk</h3>
          <p className="mt-1 text-sm text-forest-800/80">
            {hasFilter
              ? 'Tidak ada produk yang cocok dengan filter saat ini.'
              : 'Tambahkan produk pertama agar katalog POS dapat menjualnya.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {hasFilter ? (
              <Button variant="outline" size="sm" onClick={handleReset}>
                Reset Filter
              </Button>
            ) : null}
            {canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setFormTarget(null)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Produk
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}


      {!isLoading && !error && items.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Daftar produk katalog</caption>
              <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
                <tr>
                  <th scope="col" className="px-4 py-3">Foto</th>
                  <th scope="col" className="px-4 py-3">Produk</th>
                  <th scope="col" className="px-4 py-3">Kategori</th>
                  <th scope="col" className="px-4 py-3 text-right">Harga</th>
                  <th scope="col" className="px-4 py-3 text-right">Stok</th>
                  <th scope="col" className="px-4 py-3">HPP</th>
                  {canWrite ? (
                    <th scope="col" className="px-4 py-3 text-right">
                      Aksi
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-200">
                {items.map((product) => (
                  <tr key={product.id}>
                    <td className="px-4 py-2">
                      <ProductThumb product={product} />
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-forest-900">{product.nama}</p>
                      <p className="text-xs text-forest-800/70">{product.kode_produk}</p>
                    </td>
                    <td className="px-4 py-3 text-forest-800/85">{product.kategori}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatRupiah(product.harga_katalog)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatNumber(product.stok_tersedia, 2)} {product.satuan}
                    </td>
                    <td className="px-4 py-3">
                      {product.hpp_unit_snapshot === null ? (
                        <Badge variant="warning">HPP estimasi</Badge>
                      ) : (
                        <Badge variant="sage">{formatRupiah(product.hpp_unit_snapshot)}</Badge>
                      )}
                    </td>
                    {canWrite ? (
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Button variant="ghost" size="sm" onClick={() => setFormTarget(product)}>
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger-700 hover:bg-danger-50"
                            onClick={() => setDeleteTarget(product)}
                          >
                            Hapus Produk
                          </Button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <PaginationBar pagination={pagination} onPageChange={setPage} isDisabled={isLoading} />
          </div>
        </Card>
      ) : null}

      {canWrite ? (
        <ProductFormDialog
          isOpen={formTarget !== undefined}
          product={formTarget ?? null}
          onClose={() => setFormTarget(undefined)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDeleteDialog
        isOpen={Boolean(deleteTarget)}
        title="Hapus Produk Katalog"
        objectLabel="produk"
        objectName={deleteTarget?.nama || ''}
        consequence="Resep HPP terkait ikut terhapus dan foto produk dilepas dari penyimpanan. Produk yang sudah dipakai transaksi akan ditolak sistem."
        confirmLabel="Ya, Hapus Produk"
        isBusy={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <ConflictDialog
        isOpen={Boolean(conflict)}
        title="Produk Masih Dipakai Transaksi"
        message={conflict?.message || ''}
        recovery={conflict?.recovery || ''}
        items={conflict?.items}
        onClose={() => setConflict(null)}
      />
    </div>
  );
}

