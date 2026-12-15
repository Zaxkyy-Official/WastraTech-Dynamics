import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  ShoppingCart,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { SkeletonBox } from '../../components/ui/Skeleton';
import { useAuth } from '../../hooks/useAuth';
import { useStockAlerts } from '../../hooks/useStockAlerts';
import { ROUTES } from '../../routes/routeConfig';
import { cn } from '../../utils/cn';
import { formatNumber } from '../../utils/formatters';

/**
 * UC-F05 Notifikasi Stok Menipis (khusus Pemilik).
 * Sumber data tunggal: GET /api/v1/materials/alerts (view SQL v_material_stock_alerts).
 */
export function StockAlertsPanel() {
  const { role, isAuthenticated, mustChangePassword } = useAuth();
  const navigate = useNavigate();
  const isOwner = isAuthenticated && role === 'owner' && !mustChangePassword;

  const { data, isLoading, isRefreshing, errorCode, reload } = useStockAlerts(isOwner);

  if (!isOwner) return null;

  const items = data?.items ?? [];
  const totalAlerts = data?.total_alerts ?? 0;
  const criticalCount = data?.critical_count ?? 0;
  const lowCount = data?.low_count ?? 0;

  const handleRecordPurchase = (materialId: string) => {
    navigate(`/${ROUTES.EXPENSES}/scan?mode=manual&material_id=${encodeURIComponent(materialId)}`);
  };

  return (
    <Card id="stock-alerts-panel" padding="sm">
      <CardHeader
        icon={
          totalAlerts > 0 ? (
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          ) : (
            <PackageCheck className="h-5 w-5" aria-hidden="true" />
          )
        }
        title="Notifikasi Stok Menipis"
        description="Bahan baku dengan stok saat ini ≤ stok minimum dari master bahan."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {!isLoading && data ? (
              totalAlerts > 0 ? (
                <>
                  {criticalCount > 0 ? (
                    <Badge variant="danger">{criticalCount} Habis</Badge>
                  ) : null}
                  {lowCount > 0 ? (
                    <Badge variant="warning">{lowCount} Stok Menipis</Badge>
                  ) : null}
                </>
              ) : (
                <Badge variant="sage">Aman</Badge>
              )
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={reload}
              disabled={isLoading || isRefreshing}
              aria-label="Muat ulang notifikasi stok"
            >
              <RefreshCw
                className={cn('h-4 w-4', isRefreshing && 'animate-spin')}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </Button>
          </div>
        }
      />

      {isLoading && !data ? (
        <div className="mt-3 space-y-2" aria-busy="true" aria-live="polite">
          <p className="text-xs font-medium text-forest-800/80">
            Memuat notifikasi stok bahan...
          </p>
          <SkeletonBox className="h-14 w-full" />
          <SkeletonBox className="h-14 w-full" />
          <SkeletonBox className="h-14 w-full" />
        </div>
      ) : errorCode && !data ? (
        <div className="mt-3">
          <ErrorState code={errorCode} onRetry={reload} compact />
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {errorCode ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-400 bg-warning-50 px-3.5 py-2.5 text-xs text-warning-900"
            >
              <span>Gagal memperbarui status stok terbaru. Menampilkan data terakhir.</span>
              <Button variant="outline" size="sm" onClick={reload}>
                Coba Lagi
              </Button>
            </div>
          ) : null}

          {totalAlerts === 0 ? (
            <div className="flex flex-col gap-3 rounded-xl border border-success-300 bg-success-100/50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success-100 text-success-800">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold text-forest-900">Semua stok aman</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-forest-800">
                    Seluruh bahan baku berada di atas batas stok minimum. Tidak ada pembelian
                    mendesak saat ini.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/${ROUTES.INVENTORY}?tab=bahan`)}
                className="shrink-0"
              >
                Lihat Master Bahan
              </Button>
            </div>
          ) : (
            <ul className="space-y-2" aria-label="Daftar bahan baku menipis atau habis">
              {items.map((item) => {
                const isOut = item.status_stok === 'Habis';
                return (
                  <li
                    key={item.material_id}
                    className={cn(
                      'flex flex-col gap-2.5 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between',
                      isOut
                        ? 'border-danger-300 bg-danger-50/50'
                        : 'border-warning-400/70 bg-warning-50/50'
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-forest-900">
                          {item.nama}
                        </p>
                        <Badge variant={isOut ? 'danger' : 'warning'}>{item.status_stok}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-forest-800">
                        <span className="font-medium text-soga-900">{item.kode_bahan}</span>
                        <span aria-hidden="true">•</span>
                        <span className="tabular-nums">
                          Stok:{' '}
                          <strong
                            className={cn(
                              'font-bold',
                              isOut ? 'text-danger-800' : 'text-warning-900'
                            )}
                          >
                            {formatNumber(item.stok_saat_ini, 2)} {item.satuan}
                          </strong>
                        </span>
                        <span aria-hidden="true">•</span>
                        <span className="tabular-nums">
                          Minimum:{' '}
                          <strong className="font-semibold text-forest-900">
                            {formatNumber(item.stok_minimum, 2)} {item.satuan}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleRecordPurchase(item.material_id)}
                      aria-label={`Catat pembelian ${item.nama}`}
                      className="shrink-0"
                    >
                      <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                      <span>Catat Pembelian</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
