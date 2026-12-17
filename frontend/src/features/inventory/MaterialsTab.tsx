import { useEffect, useMemo, useState } from 'react';
import { PackageSearch, Plus, RotateCcw, Search } from 'lucide-react';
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
  deleteMaterial,
  describeConflict,
  listMaterials,
  type ConflictInfo,
  type Material,
} from '../../services/masterDataService';
import { formatNumber, formatRupiah } from '../../utils/formatters';
import { ConflictDialog } from './ConflictDialog';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { MaterialFormDialog } from './MaterialFormDialog';
import { PaginationBar } from './PaginationBar';
import { emitDataSync } from './dataSync';
import { usePagedList } from './usePagedList';

const MATERIAL_CATEGORIES = [
  'kain_mori',
  'lilin_malam',
  'pewarna',
  'canting',
  'kemasan',
  'kemasan_eksklusif',
  'operasional',
  'tenaga_kerja',
];

interface MaterialsTabProps {
  canWrite: boolean;
}

export function MaterialsTab({ canWrite }: MaterialsTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [kategori, setKategori] = useState('');
  const [stok, setStok] = useState('');
  const [page, setPage] = useState(1);
  const [formTarget, setFormTarget] = useState<Material | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Material | null>(null);
  const [conflict, setConflict] = useState<ConflictInfo | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const params = useMemo(
    () => ({
      page,
      limit: 20,
      sort: 'nama',
      q: search.trim() || undefined,
      kategori_bahan: kategori || undefined,
      stok: stok || undefined,
    }),
    [page, search, kategori, stok]
  );

  const { items, pagination, isLoading, error, reload } = usePagedList<Material>(listMaterials, params);

  useEffect(() => {
    setPage(1);
  }, [search, kategori, stok]);

  const handleSaved = (material: Material, mode: 'create' | 'edit') => {
    setFormTarget(undefined);
    showToast(
      mode === 'create'
        ? `Bahan "${material.nama}" berhasil ditambahkan.`
        : `Bahan "${material.nama}" berhasil diperbarui.`,
      'success'
    );
    reload();
    emitDataSync(['materials', 'inventory']);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteMaterial(deleteTarget.id);
      showToast(`Bahan "${deleteTarget.nama}" berhasil dihapus.`, 'success');
      setDeleteTarget(null);
      reload();
      emitDataSync(['materials', 'inventory']);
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
          title="Master Bahan Baku"
          description="Kelola kode, kategori, stok, dan harga rata-rata tertimbang (WMA)."
          action={
            canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setFormTarget(null)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Bahan
              </Button>
            ) : null
          }
        />

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            id="inventory-material-search"
            label="Cari bahan"
            placeholder="Kode atau nama bahan"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            id="inventory-material-kategori"
            label="Kategori"
            value={kategori}
            onChange={(event) => setKategori(event.target.value)}
          >
            <option value="">Semua Kategori</option>
            {MATERIAL_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Select
            id="inventory-material-stok"
            label="Status stok"
            value={stok}
            onChange={(event) => setStok(event.target.value)}
          >
            <option value="">Semua Stok</option>
            <option value="habis">Habis</option>
            <option value="menipis">Menipis</option>
            <option value="aman">Aman</option>
          </Select>
          <div className="flex items-end gap-2">
            <Button variant="outline" size="sm" onClick={handleReset} disabled={!hasFilter}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset
            </Button>
            <Button variant="ghost" size="sm" onClick={reload} disabled={isLoading}>
              <Search className="h-4 w-4" aria-hidden="true" />
              Muat Ulang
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
          <h3 className="font-display mt-2 text-lg font-semibold text-forest-900">Belum ada bahan baku</h3>
          <p className="mt-1 text-sm text-forest-800/80">
            {hasFilter
              ? 'Tidak ada bahan yang cocok dengan filter saat ini.'
              : 'Tambahkan bahan pertama agar resep HPP dan OCR nota dapat menautkannya.'}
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
                Tambah Bahan
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}


      {!isLoading && !error && items.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Daftar bahan baku</caption>
              <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
                <tr>
                  <th scope="col" className="px-4 py-3">Kode</th>
                  <th scope="col" className="px-4 py-3">Nama</th>
                  <th scope="col" className="px-4 py-3">Kategori</th>
                  <th scope="col" className="px-4 py-3 text-right">Stok</th>
                  <th scope="col" className="px-4 py-3 text-right">WMA</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  {canWrite ? (
                    <th scope="col" className="px-4 py-3 text-right">
                      Aksi
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-200">
                {items.map((material) => {
                  const menipis = material.stok_saat_ini <= material.stok_minimum;
                  return (
                    <tr key={material.id}>
                      <td className="px-4 py-3 font-semibold text-forest-900">{material.kode_bahan}</td>
                      <td className="px-4 py-3">{material.nama}</td>
                      <td className="px-4 py-3 text-forest-800/85">{material.kategori_bahan}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatNumber(material.stok_saat_ini, 2)} {material.satuan}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatRupiah(material.harga_rata_rata_tertimbang)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={menipis ? 'warning' : 'sage'}>
                          {menipis ? 'Stok Menipis' : 'Aman'}
                        </Badge>
                      </td>
                      {canWrite ? (
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <Button variant="ghost" size="sm" onClick={() => setFormTarget(material)}>
                              Ubah
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-danger-700 hover:bg-danger-50"
                              onClick={() => setDeleteTarget(material)}
                            >
                              Hapus Bahan
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <PaginationBar pagination={pagination} onPageChange={setPage} isDisabled={isLoading} />
          </div>
        </Card>
      ) : null}

      {canWrite ? (
        <MaterialFormDialog
          isOpen={formTarget !== undefined}
          material={formTarget ?? null}
          onClose={() => setFormTarget(undefined)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDeleteDialog
        isOpen={Boolean(deleteTarget)}
        title="Hapus Bahan Baku"
        objectLabel="bahan baku"
        objectName={deleteTarget?.nama || ''}
        consequence="Riwayat harga bahan ikut terhapus. Bahan yang masih dipakai resep HPP akan ditolak sistem."
        confirmLabel="Ya, Hapus Bahan"
        isBusy={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <ConflictDialog
        isOpen={Boolean(conflict)}
        title="Bahan Masih Dipakai Resep HPP"
        message={conflict?.message || ''}
        recovery={conflict?.recovery || ''}
        items={conflict?.items}
        onClose={() => setConflict(null)}
      />
    </div>
  );
}

