import { useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight, Eye, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { ScrollspyBar } from '../../components/ui/ScrollspyBar';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { EXPENSE_CATEGORY_GROUPS } from '../../constants';
import { useScrollspyGroups } from '../../hooks/useScrollspyGroups';
import type { Expense as ExpenseApi, Pagination } from '../../types/api';
import type { Material } from '../../types';
import type { ExpenseListFilters, ExpenseSummary } from '../../services/expenseService';
import { cn } from '../../utils/cn';
import { formatRupiah, formatTanggalShort } from '../../utils/formatters';
import { getExpenseCategoryMeta, normalizeExpenseCategory } from './useExpensesFeature';

interface ExpenseHistorySectionProps {
  expenses: ExpenseApi[];
  materials: Material[];
  isLoading: boolean;
  error: string | null;
  filters: ExpenseListFilters;
  summary: ExpenseSummary;
  pagination: Pagination;
  availableCategories: string[];
  canManage: boolean;
  onUpdateFilter: (patch: Partial<ExpenseListFilters>) => void;
  onResetFilters: () => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onOpenDetail: (expense: ExpenseApi) => void;
  onApprove: (expense: ExpenseApi) => void;
  onDelete: (expense: ExpenseApi) => void;
}

export function ExpenseHistorySection({
  expenses,
  materials,
  isLoading,
  error,
  filters,
  summary,
  pagination,
  availableCategories,
  canManage,
  onUpdateFilter,
  onResetFilters,
  onPageChange,
  onRetry,
  onOpenDetail,
  onApprove,
  onDelete,
}: ExpenseHistorySectionProps) {
  const expenseScrollRef = useRef<HTMLDivElement | null>(null);
  const expenseItemRefs = useRef<(HTMLDivElement | null)[]>([]);

  const handleResetContainer = useCallback(() => {
    if (expenseScrollRef.current) expenseScrollRef.current.scrollTop = 0;
  }, []);

  const {
    isScrollspyActive,
    activeRowIndex,
    scrollProgress,
    scrollspyGroups,
    activeGroupKey,
    clearProgrammaticSpy,
    handleContainerScroll,
    scrollToRow,
  } = useScrollspyGroups({
    items: expenses,
    groups: EXPENSE_CATEGORY_GROUPS,
    getItemGroup: useCallback((exp: ExpenseApi) => normalizeExpenseCategory(exp.kategori), []),
    onResetContainers: handleResetContainer,
  });

  const handleJumpToGroup = (startIdx: number) => {
    scrollToRow(startIdx, expenseScrollRef.current, expenseItemRefs.current[startIdx], 0);
  };

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.sumber ||
      filters.status_verifikasi ||
      filters.kategori ||
      filters.start_date ||
      filters.end_date
  );

  const page = pagination.page || 1;
  const totalPages = pagination.total_pages || 0;

  return (
    <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-3 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-forest-900">
            Riwayat pengeluaran
          </h2>
          {hasActiveFilters ? (
            <Button variant="outline" size="sm" onClick={onResetFilters}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset Filter</span>
            </Button>
          ) : null}
        </div>

        <Card padding="sm" className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              id="expense-filter-q"
              label="Cari kode / toko / barang"
              value={filters.q || ''}
              onChange={(event) => onUpdateFilter({ q: event.target.value })}
              placeholder="Contoh: Sumber Malam atau EXP-2026"
              maxLength={120}
            />
            <div className="grid grid-cols-2 gap-2">
              <Select
                id="expense-filter-sumber"
                label="Sumber"
                value={filters.sumber || ''}
                onChange={(event) =>
                  onUpdateFilter({ sumber: event.target.value as ExpenseListFilters['sumber'] })
                }
              >
                <option value="">Semua</option>
                <option value="ocr">Foto nota (OCR)</option>
                <option value="manual">Manual</option>
              </Select>
              <Select
                id="expense-filter-status"
                label="Status"
                value={filters.status_verifikasi || ''}
                onChange={(event) =>
                  onUpdateFilter({
                    status_verifikasi: event.target
                      .value as ExpenseListFilters['status_verifikasi'],
                  })
                }
              >
                <option value="">Semua</option>
                <option value="terverifikasi">Terverifikasi</option>
                <option value="perlu_verifikasi">Perlu Verifikasi</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Select
              id="expense-filter-kategori"
              label="Kategori"
              value={filters.kategori || ''}
              onChange={(event) => onUpdateFilter({ kategori: event.target.value })}
            >
              <option value="">Semua kategori</option>
              {availableCategories.map((kategori) => (
                <option key={kategori} value={kategori}>
                  {kategori.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
            <Input
              id="expense-filter-start"
              type="date"
              label="Dari tanggal"
              value={filters.start_date || ''}
              onChange={(event) => onUpdateFilter({ start_date: event.target.value })}
            />
            <Input
              id="expense-filter-end"
              type="date"
              label="Sampai tanggal"
              value={filters.end_date || ''}
              onChange={(event) => onUpdateFilter({ end_date: event.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-canvas-200 pt-3 sm:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-forest-800/70">Jumlah</p>
              <p className="font-sans text-sm font-bold tabular-nums text-forest-900">
                {summary.total_count}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-forest-800/70">Nominal</p>
              <p className="font-sans text-sm font-bold tabular-nums text-forest-900">
                {formatRupiah(summary.total_nominal)}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-forest-800/70">
                Perlu verifikasi
              </p>
              <p className="font-sans text-sm font-bold tabular-nums text-warning-900">
                {summary.perlu_verifikasi_count}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-forest-800/70">
                Terverifikasi
              </p>
              <p className="font-sans text-sm font-bold tabular-nums text-success-800">
                {summary.terverifikasi_count}
              </p>
            </div>
          </div>
        </Card>

        {isLoading ? <TableSkeleton rows={3} /> : null}

        {!isLoading && error ? (
          <Card
            padding="sm"
            className="flex flex-col items-start gap-2 border-danger-300 bg-danger-50/60"
          >
            <p role="alert" className="text-sm text-danger-800">
              {error}
            </p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Coba Lagi</span>
            </Button>
          </Card>
        ) : null}

        {!isLoading && !error && expenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-soga-600/40 bg-white p-8 text-center">
            <p className="text-sm font-medium text-forest-800">
              Tidak ada pengeluaran yang cocok dengan filter.
            </p>
            {hasActiveFilters ? (
              <Button variant="outline" size="sm" className="mt-3" onClick={onResetFilters}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Reset Filter</span>
              </Button>
            ) : null}
          </div>
        ) : null}

        {!isLoading && !error && expenses.length > 0 ? (
          <div className="space-y-3">
            {isScrollspyActive ? (
              <ScrollspyBar
                activeRowIndex={activeRowIndex}
                totalRows={expenses.length}
                activeItemId={expenses[activeRowIndex]?.id}
                scrollProgress={scrollProgress}
                groups={scrollspyGroups}
                activeGroupKey={activeGroupKey}
                ariaLabel="Lompat ke kategori pengeluaran"
                onSelectGroup={handleJumpToGroup}
              />
            ) : null}

            <div
              ref={expenseScrollRef}
              onScroll={(e) => handleContainerScroll(e, expenseItemRefs.current, 24)}
              onWheel={clearProgrammaticSpy}
              onTouchMove={clearProgrammaticSpy}
              onPointerDown={clearProgrammaticSpy}
              className={cn(
                'space-y-3',
                isScrollspyActive && 'max-h-[480px] overflow-y-auto pr-1 scroll-smooth'
              )}
            >
              {expenses.map((exp, idx) => {
                const isSpyRow = isScrollspyActive && idx === activeRowIndex;
                const categoryMeta = getExpenseCategoryMeta(exp.kategori);
                const needsVerification = exp.status_verifikasi === 'perlu_verifikasi';
                return (
                  <div
                    key={exp.id}
                    ref={(el) => {
                      expenseItemRefs.current[idx] = el;
                    }}
                    className={cn(
                      'flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-soft transition-colors sm:flex-row sm:items-center',
                      needsVerification ? 'border-warning-400 border-l-4 border-l-warning-500' : '',
                      isSpyRow
                        ? 'border-soga-600/50 border-l-4 border-l-soga-700 bg-canvas-50/70'
                        : 'border-soga-600/30'
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-forest-900">{exp.toko}</span>
                        <Badge variant="soga">{categoryMeta.label}</Badge>
                        <Badge variant="neutral">
                          {exp.sumber === 'ocr' ? 'Foto nota' : 'Manual'}
                        </Badge>
                        <Badge variant={needsVerification ? 'warning' : 'sage'}>
                          {needsVerification ? 'Perlu verifikasi' : 'Terverifikasi'}
                        </Badge>
                      </div>
                      <p className="text-xs text-forest-800/75">
                        {exp.kode_pengeluaran} • {formatTanggalShort(exp.tanggal)} •{' '}
                        {exp.items?.length || 0} baris
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                      <span className="font-sans text-base font-bold tabular-nums text-forest-900">
                        {formatRupiah(exp.total)}
                      </span>
                      <Button variant="outline" size="sm" onClick={() => onOpenDetail(exp)}>
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        <span>Detail</span>
                      </Button>
                      {canManage && needsVerification ? (
                        <Button variant="secondary" size="sm" onClick={() => onApprove(exp)}>
                          <span>Tandai Terverifikasi</span>
                        </Button>
                      ) : null}
                      {canManage ? (
                        <Button variant="danger" size="sm" onClick={() => onDelete(exp)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <span>Hapus</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-200 pt-3">
              <p className="text-xs text-forest-800/75">
                Halaman {page} dari {Math.max(1, totalPages)} • {pagination.total} pengeluaran
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Sebelumnya</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => onPageChange(page + 1)}
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-3 lg:col-span-4">
        <h2 className="font-display text-xl font-bold text-forest-900">
          Harga bahan saat ini
        </h2>
        <Card padding="sm" className="divide-y divide-canvas-200">
          {materials.length === 0 ? (
            <p className="py-3 text-xs text-forest-800/70">Belum ada data bahan baku.</p>
          ) : null}
          {materials.map((mat) => (
            <div key={mat.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-forest-900">{mat.nama}</p>
                <Badge variant="neutral">
                  {mat.stok_saat_ini} {mat.satuan}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-forest-800/80">
                Harga rata-rata:{' '}
                <strong className="tabular-nums text-forest-900">
                  {formatRupiah(mat.harga_per_satuan)}
                </strong>{' '}
                / {mat.satuan}
              </p>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
