import { PackageCheck, RefreshCw } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { formatNumber } from '../../utils/formatters';
import type { DashboardForecast } from './dashboardTypes';

interface StockForecastCardProps {
  forecasts: DashboardForecast[];
  forecastTimedOut: boolean;
  isRunning: boolean;
  onRunForecast: () => void;
  onRetry: () => void;
}

export function StockForecastCard({
  forecasts,
  forecastTimedOut,
  isRunning,
  onRunForecast,
  onRetry,
}: StockForecastCardProps) {
  return (
    <Card className="lg:col-span-5">
      <CardHeader
        icon={<PackageCheck className="h-5 w-5" aria-hidden="true" />}
        title="Rekomendasi beli stok"
        action={
          <Badge variant={forecastTimedOut ? 'warning' : 'neutral'}>
            {forecastTimedOut ? 'AI_TIMEOUT' : 'Estimasi'}
          </Badge>
        }
      />

      {forecastTimedOut ? (
        <div className="mt-3 rounded-xl border border-warning-400 bg-warning-50 p-3">
          <p className="text-xs font-semibold text-warning-900">
            Layanan AI timeout. Data forecast lama tetap ditampilkan.
          </p>
          <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            Coba Lagi
          </Button>
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {forecasts.length === 0 ? (
          <div className="rounded-xl border border-canvas-200 bg-canvas-50 p-5 text-center">
            <PackageCheck className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-forest-900">
              Belum ada data prediksi stok
            </p>
            <p className="mt-1 text-xs leading-relaxed text-forest-800/80">
              Jalankan model prediksi untuk menghitung saran belanja kain mori, lilin malam, dan
              target mingguan.
            </p>
            <div className="mt-4 flex justify-center">
              <Button
                variant="primary"
                size="sm"
                isLoading={isRunning}
                onClick={onRunForecast}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Jalankan Prediksi</span>
              </Button>
            </div>
          </div>
        ) : (
          <>
            {forecasts.map((fc) => (
              <div
                key={fc.id}
                className="rounded-xl border border-soga-400/50 bg-canvas-50 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-forest-900">{fc.label}</p>
                    <p className="text-xs text-forest-800/75">
                      {fc.periode} • {fc.model_version}
                    </p>
                  </div>
                  <Badge variant={fc.stok_saat_ini <= fc.stok_pengaman ? 'warning' : 'sage'}>
                    {fc.stok_saat_ini <= fc.stok_pengaman ? 'Stok Menipis' : 'Aman'}
                  </Badge>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-canvas-200 pt-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="block text-forest-800/70">Prediksi</span>
                    <span className="font-bold tabular-nums text-forest-900">
                      {formatNumber(fc.nilai_prediksi, 1)} {fc.satuan}
                    </span>
                  </div>
                  <div>
                    <span className="block text-forest-800/70">Safety stock</span>
                    <span className="font-bold tabular-nums text-forest-900">
                      {formatNumber(fc.stok_pengaman, 1)} {fc.satuan}
                    </span>
                  </div>
                  <div>
                    <span className="block text-forest-800/70">Saran beli</span>
                    <span className="font-bold tabular-nums text-success-700">
                      + {formatNumber(fc.rekomendasi_order, 1)} {fc.satuan}
                    </span>
                  </div>
                  <div>
                    <span className="block text-forest-800/70">Stok live</span>
                    <span className="font-bold tabular-nums text-forest-900">
                      {formatNumber(fc.stok_saat_ini, 1)} {fc.satuan}
                    </span>
                  </div>
                  <div>
                    <span className="block text-forest-800/70">MAE</span>
                    <span className="font-bold tabular-nums text-forest-900">
                      {formatNumber(fc.mae, 2)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-forest-800/70">RMSE</span>
                    <span className="font-bold tabular-nums text-forest-900">
                      {formatNumber(fc.rmse, 2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-200 pt-3">
              <p className="text-[11px] leading-relaxed text-forest-800/75">
                Saran beli = prediksi permintaan + safety stock − stok live.
              </p>
              <Button
                variant="outline"
                size="sm"
                isLoading={isRunning}
                onClick={onRunForecast}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hitung Ulang Prediksi</span>
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
