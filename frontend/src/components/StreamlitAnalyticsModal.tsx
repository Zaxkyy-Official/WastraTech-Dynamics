import { BarChart3 } from 'lucide-react';
import type { DashboardSummaryMetrics } from '../types';
import type { DashboardForecast } from '../features/dashboard/dashboardTypes';
import { formatWibDateTime } from '../features/dashboard/dashboardTypes';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardHeader } from './ui/Card';
import { Modal } from './ui/Modal';
import { formatNumber, formatRupiah } from '../utils/formatters';

interface StreamlitAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: DashboardSummaryMetrics;
  forecasts: DashboardForecast[];
  lastSyncedAt: string | null;
}

export function StreamlitAnalyticsModal({
  isOpen,
  onClose,
  summary,
  forecasts,
  lastSyncedAt,
}: StreamlitAnalyticsModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Analitik Lanjutan (In-App)" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="rounded-xl border border-warning-400 bg-warning-50 p-3.5">
          <p className="text-sm font-semibold text-warning-900">
            Dasbor Streamlit belum berjalan
          </p>
          <p className="mt-1 text-xs text-warning-950">
            Ringkasan analitik in-app ditampilkan dari data yang sama tanpa membuka tab eksternal.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Card padding="sm">
            <p className="text-xs font-medium text-forest-800/75">Omzet</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-forest-900">
              {formatRupiah(summary.omzet)}
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs font-medium text-forest-800/75">Laba kotor</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-forest-900">
              {formatRupiah(summary.laba_kotor)}
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs font-medium text-forest-800/75">Laba bersih</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-forest-900">
              {formatRupiah(summary.laba_bersih)}
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs font-medium text-forest-800/75">Margin kotor</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-forest-900">
              {formatNumber(summary.margin_kotor_persen, 1)}%
            </p>
          </Card>
        </div>

        <Card>
          <CardHeader
            icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
            title="Forecast stok"
            action={<Badge variant="neutral">Ridge</Badge>}
          />
          <ul className="mt-3 space-y-2">
            {forecasts.slice(0, 5).map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-canvas-200 px-3 py-2"
              >
                <span className="text-xs font-semibold text-forest-900">{item.label}</span>
                <span className="text-xs tabular-nums text-forest-800">
                  {formatNumber(item.nilai_prediksi, 1)} {item.satuan} • saran +{' '}
                  {formatNumber(item.rekomendasi_order, 1)} {item.satuan}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <p className="text-[11px] text-forest-800/70">
          Terakhir disinkronkan: {lastSyncedAt ? formatWibDateTime(lastSyncedAt) : '-'}
        </p>
        <div className="flex justify-end border-t border-canvas-200 pt-3">
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
