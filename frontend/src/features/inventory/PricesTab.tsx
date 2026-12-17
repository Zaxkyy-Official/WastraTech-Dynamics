import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Plus, RotateCcw } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Select } from '../../components/ui/Input';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../hooks/useToast';
import type { ExtendedErrorCode } from '../../lib/errors';
import {
  apiErrorCode,
  apiErrorMessage,
  deleteMaterialPrice,
  listMaterialPrices,
  listMaterials,
  type ListParams,
  type Material,
  type MaterialPrice,
  type Paged,
  type PriceMutationResult,
} from '../../services/masterDataService';
import type { Pagination } from '../../types/api';
import { formatNumber, formatRupiah, formatTanggalId } from '../../utils/formatters';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { PaginationBar } from './PaginationBar';
import { PriceFormDialog } from './PriceFormDialog';
import { emitDataSync } from './dataSync';
import { usePagedList } from './usePagedList';

const EMPTY_PAGINATION: Pagination = { page: 1, limit: 10, total: 0, total_pages: 0 };
const MATERIAL_OPTIONS_PARAMS: ListParams = { limit: 200, sort: 'nama' };

interface PricesTabProps {
  canWrite: boolean;
  initialMaterialId?: string;
}

export function PricesTab({ canWrite, initialMaterialId }: PricesTabProps) {
  const { showToast } = useToast();
  const [materialId, setMaterialId] = useState('');
  const appliedInitialMaterialRef = useRef<string>('');
  const [page, setPage] = useState(1);
  const [formState, setFormState] = useState<{ open: boolean; price: MaterialPrice | null }>({
    open: false,
    price: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<MaterialPrice | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const { items: materials } = usePagedList<Material>(listMaterials, MATERIAL_OPTIONS_PARAMS);

  useEffect(() => {
    if (materials.length === 0) return;
    if (initialMaterialId && appliedInitialMaterialRef.current !== initialMaterialId) {
      const matched = materials.find((item) => item.id === initialMaterialId);
      appliedInitialMaterialRef.current = initialMaterialId;
      if (matched) {
        setMaterialId(matched.id);
        setPage(1);
        if (canWrite) {
          setFormState({ open: true, price: null });
        }
        return;
      }
    }
    if (!materialId) setMaterialId(materials[0].id);
  }, [canWrite, initialMaterialId, materialId, materials]);

  const priceFetcher = useCallback(
    (params: ListParams, signal: AbortSignal): Promise<Paged<MaterialPrice>> => {
      if (!materialId) return Promise.resolve({ items: [], pagination: EMPTY_PAGINATION });
      return listMaterialPrices(materialId, params, signal);
    },
    [materialId]
  );

  const params = useMemo(() => ({ page, limit: 10, sort: '-tanggal' }), [page]);
  const { items, pagination, isLoading, error, reload } = usePagedList<MaterialPrice>(priceFetcher, params);

  const selectedMaterial = materials.find((material) => material.id === materialId) || null;

  const handleSaved = (result: PriceMutationResult, mode: 'create' | 'edit') => {
    setFormState({ open: false, price: null });
    showToast(
      `${mode === 'create' ? 'Harga beli tersimpan' : 'Riwayat harga diperbarui'}. WMA ${result.material_nama}: ${formatRupiah(
        selectedMaterial?.harga_rata_rata_tertimbang ?? result.wma_baru
      )} → ${formatRupiah(result.wma_baru)}`,
      'success',
      6500
    );
    reload();
    emitDataSync(['materials', 'inventory']);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const result = await deleteMaterialPrice(deleteTarget.id);
      showToast(
        result.wma_recalculated
          ? `Riwayat harga dihapus. WMA "${result.material_nama}" menjadi ${formatRupiah(result.wma_baru)}.`
          : `Riwayat harga terakhir dihapus. WMA "${result.material_nama}" tetap ${formatRupiah(result.wma_baru)}.`,
        result.wma_recalculated ? 'success' : 'warning',
        6000
      );
      setDeleteTarget(null);
      reload();
      emitDataSync(['materials', 'inventory']);
    } catch (err) {
      setDeleteTarget(null);
      showToast(apiErrorMessage(err), 'error', 6000);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card padding="md">
        <CardHeader
          title="Riwayat Harga Beli & WMA"
          description="Catat harga beli aktual; WMA dan snapshot HPP diperbarui otomatis."
          action={
            canWrite && selectedMaterial ? (
              <Button variant="primary" size="sm" onClick={() => setFormState({ open: true, price: null })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Catat Harga
              </Button>
            ) : null
          }
        />
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select
            id="inventory-price-material"
            label="Bahan baku"
            value={materialId}
            onChange={(event) => {
              setMaterialId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Pilih bahan</option>
            {materials.map((material) => (
              <option key={material.id} value={material.id}>
                {material.kode_bahan} — {material.nama}
              </option>
            ))}
          </Select>
          <div className="rounded-xl border border-soga-400/50 bg-canvas-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-soga-800">WMA aktif</p>
            <p className="text-sm font-semibold tabular-nums text-forest-900">
              {selectedMaterial ? formatRupiah(selectedMaterial.harga_rata_rata_tertimbang) : '—'}
            </p>
          </div>
          <div className="flex items-end">
            <Button variant="outline" size="sm" onClick={reload} disabled={isLoading || !materialId}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Muat Ulang
            </Button>
          </div>
        </div>
      </Card>

      {!materialId ? (
        <Card className="text-center">
          <History className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
          <p className="mt-2 text-sm text-forest-800/85">
            Pilih bahan baku untuk melihat riwayat harga beli dan nilai WMA-nya.
          </p>
        </Card>
      ) : isLoading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState code={apiErrorCode(error) as ExtendedErrorCode} onRetry={reload} compact />
      ) : items.length === 0 ? (
        <Card className="text-center">
          <History className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
          <h3 className="font-display mt-2 text-lg font-semibold text-forest-900">Belum ada riwayat harga</h3>
          <p className="mt-1 text-sm text-forest-800/80">
            Catat pembelian pertama agar WMA bahan dan HPP resep terisi.
          </p>
          {canWrite ? (
            <Button variant="primary" size="sm" className="mt-4" onClick={() => setFormState({ open: true, price: null })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat Harga
            </Button>
          ) : null}
        </Card>
      ) : null}


      {materialId && !isLoading && !error && items.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Riwayat harga beli bahan</caption>
              <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
                <tr>
                  <th scope="col" className="px-4 py-3">Tanggal</th>
                  <th scope="col" className="px-4 py-3 text-right">Harga / Satuan</th>
                  <th scope="col" className="px-4 py-3 text-right">Qty Beli</th>
                  <th scope="col" className="px-4 py-3">Sumber</th>
                  {canWrite ? (
                    <th scope="col" className="px-4 py-3 text-right">
                      Aksi
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-200">
                {items.map((price) => (
                  <tr key={price.id}>
                    <td className="px-4 py-3">{formatTanggalId(price.tanggal)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatRupiah(price.harga_per_satuan)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatNumber(price.qty_beli, 2)} {price.satuan}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">{price.sumber.toUpperCase()}</Badge>
                    </td>
                    {canWrite ? (
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Button variant="ghost" size="sm" onClick={() => setFormState({ open: true, price })}>
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger-700 hover:bg-danger-50"
                            onClick={() => setDeleteTarget(price)}
                          >
                            Hapus Harga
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
        <PriceFormDialog
          isOpen={formState.open}
          material={selectedMaterial}
          price={formState.price}
          onClose={() => setFormState({ open: false, price: null })}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDeleteDialog
        isOpen={Boolean(deleteTarget)}
        title="Hapus Riwayat Harga"
        objectLabel="entri harga"
        objectName={
          deleteTarget
            ? `${formatRupiah(deleteTarget.harga_per_satuan)} · ${formatTanggalId(deleteTarget.tanggal)}`
            : ''
        }
        consequence="WMA dihitung ulang dari riwayat yang tersisa. Jika ini entri terakhir, WMA tetap memakai nilai sah terakhir (tidak direset ke 0)."
        confirmLabel="Ya, Hapus Harga"
        isBusy={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

