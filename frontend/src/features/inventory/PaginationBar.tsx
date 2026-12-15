import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import type { Pagination } from '../../types/api';

interface PaginationBarProps {
  pagination: Pagination;
  onPageChange: (page: number) => void;
  isDisabled?: boolean;
}

export function PaginationBar({ pagination, onPageChange, isDisabled = false }: PaginationBarProps) {
  const { page, total_pages: totalPages, total } = pagination;
  if (total === 0) return null;

  return (
    <nav
      aria-label="Navigasi halaman data master"
      className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-200 pt-3 text-xs text-forest-800"
    >
      <p>
        Halaman <strong className="tabular-nums">{page}</strong> dari{' '}
        <strong className="tabular-nums">{Math.max(1, totalPages)}</strong> ·{' '}
        <span className="tabular-nums">{total}</span> baris
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={isDisabled || page <= 1}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Sebelumnya
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={isDisabled || page >= totalPages}
        >
          Berikutnya
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
