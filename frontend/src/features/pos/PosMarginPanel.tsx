import { AlertTriangle, CheckCircle2, FileText, History, Save, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, NumberInput, Select } from '../../components/ui/Input';
import type { PosPaymentStatus, PosTransaction } from '../../services/posService';
import { SEGMENT_OPTIONS_POS, type PosFieldErrors } from './usePosFeature';
import { cn } from '../../utils/cn';
import { formatPercent, formatRupiah } from '../../utils/formatters';

const STATUS_LABEL: Record<PosPaymentStatus, string> = {
  lunas: 'Lunas',
  dp: 'DP',
  belum_bayar: 'Belum Bayar',
};

const STATUS_BADGE: Record<PosPaymentStatus, 'sage' | 'warning' | 'danger'> = {
  lunas: 'sage',
  dp: 'warning',
  belum_bayar: 'danger',
};

interface PosMarginPanelProps {
  totals: {
    subtotal: number;
    totalHpp: number;
    margin: number;
    marginPersen: number;
    belowHppLines: Array<{ index: number; nama: string }>;
  };
  fieldErrors: PosFieldErrors;
  segmen: string;
  onSegmenChange: (value: string) => void;
  namaPelanggan: string;
  onNamaChange: (value: string) => void;
  tanggalTransaksi: string;
  onTanggalChange: (value: string) => void;
  metodeBayar: string;
  onMetodeChange: (value: string) => void;
  statusBayar: PosPaymentStatus;
  onStatusChange: (value: PosPaymentStatus) => void;
  nominalDibayar: string;
  onNominalChange: (value: string) => void;
  tanggalJatuhTempo: string;
  onDueDateChange: (value: string) => void;
  confirmBelowHpp: boolean;
  onConfirmBelowHpp: (value: boolean) => void;
  isSubmitting: boolean;
  isCartEmpty: boolean;
  lastSuccess: { kode: string; transaction: PosTransaction } | null;
  onDismissSuccess: () => void;
  onPrintReceipt: (transaction: PosTransaction) => void;
  onOpenHistory: () => void;
  onSubmit: () => void;
}

export function PosMarginPanel({
  totals,
  fieldErrors,
  segmen,
  onSegmenChange,
  namaPelanggan,
  onNamaChange,
  tanggalTransaksi,
  onTanggalChange,
  metodeBayar,
  onMetodeChange,
  statusBayar,
  onStatusChange,
  nominalDibayar,
  onNominalChange,
  tanggalJatuhTempo,
  onDueDateChange,
  confirmBelowHpp,
  onConfirmBelowHpp,
  isSubmitting,
  isCartEmpty,
  lastSuccess,
  onDismissSuccess,
  onPrintReceipt,
  onOpenHistory,
  onSubmit,
}: PosMarginPanelProps) {
  const isLoss = totals.margin < 0;
  const isHealthy = totals.subtotal > 0 && totals.marginPersen >= 20;
  let badgeVariant: 'sage' | 'warning' | 'danger' = 'warning';
  if (isLoss) badgeVariant = 'danger';
  else if (isHealthy) badgeVariant = 'sage';

  const needsDueDate = statusBayar === 'dp' || statusBayar === 'belum_bayar';
  const nominal = Number(nominalDibayar) || 0;
  const sisa =
    statusBayar === 'belum_bayar'
      ? totals.subtotal
      : Math.max(0, Math.round((totals.subtotal - nominal) * 100) / 100);

  return (
    <aside aria-label="Ringkasan dan pembayaran" className="space-y-3 lg:sticky lg:top-20">
      {lastSuccess ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-success-300 bg-success-50 p-3.5 shadow-soft"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success-700" aria-hidden="true" />
              <p className="text-sm font-bold text-forest-900">Transaksi berhasil tercatat</p>
            </div>
            <button
              type="button"
              onClick={onDismissSuccess}
              aria-label="Tutup pemberitahuan transaksi"
              className="flex h-11 w-11 -mr-2 -mt-2 shrink-0 items-center justify-center rounded-lg text-forest-800 hover:bg-success-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-2 space-y-1 rounded-xl border border-success-200 bg-white px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold tabular-nums text-forest-900">{lastSuccess.kode}</span>
              <Badge variant={STATUS_BADGE[lastSuccess.transaction.status_bayar] || 'neutral'}>
                {STATUS_LABEL[lastSuccess.transaction.status_bayar] ||
                  lastSuccess.transaction.status_bayar}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-forest-800/75">Total</span>
              <span className="font-sans font-bold tabular-nums text-forest-900">
                {formatRupiah(lastSuccess.transaction.total)}
              </span>
            </div>
            {Number(lastSuccess.transaction.sisa_tagihan) > 0 ||
            lastSuccess.transaction.status_bayar === 'dp' ? (
              <p className="tabular-nums text-[11px] text-forest-800/80">
                Dibayar {formatRupiah(lastSuccess.transaction.nominal_dibayar)} · Sisa{' '}
                <strong className="text-danger-700">
                  {formatRupiah(lastSuccess.transaction.sisa_tagihan)}
                </strong>
              </p>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onPrintReceipt(lastSuccess.transaction)}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Cetak Struk
            </Button>
            <Button variant="outline" size="sm" onClick={onOpenHistory}>
              <History className="h-4 w-4" aria-hidden="true" />
              Lihat Riwayat
            </Button>
          </div>
        </div>
      ) : null}

      <Card padding="sm" className="space-y-3">
        <div className="rounded-xl border border-soga-600/25 bg-canvas-100/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-forest-900">Ringkasan</h2>
            <Badge variant={badgeVariant}>
              {isLoss
                ? `Rugi ${formatPercent(totals.marginPersen)}`
                : `Margin ${isHealthy ? 'Sehat' : 'Tipis'} ${formatPercent(totals.marginPersen, true)}`}
            </Badge>
          </div>

          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-forest-800/80">Total Penjualan</span>
            <span className="font-sans text-lg font-bold tabular-nums text-forest-900">
              {formatRupiah(totals.subtotal)}
            </span>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-canvas-200 pt-1.5 text-xs">
            <span className="tabular-nums text-forest-800/80">
              HPP: <strong className="text-forest-900">{formatRupiah(totals.totalHpp)}</strong>
            </span>
            <span
              className={cn(
                'font-sans font-bold tabular-nums',
                isLoss ? 'text-danger-800' : 'text-success-800',
              )}
            >
              Laba: {formatRupiah(totals.margin)}
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="space-y-1">
            <p className="text-xs font-medium text-forest-900">Segmen pelanggan</p>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Segmen pelanggan">
              {SEGMENT_OPTIONS_POS.map((seg) => {
                const isSelected = segmen === seg.id;
                return (
                  <button
                    key={seg.id}
                    id={`pos-segmen-${seg.id}`}
                    type="button"
                    onClick={() => onSegmenChange(seg.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'min-h-11 rounded-lg border px-2 py-1.5 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700',
                      isSelected
                        ? 'border-soga-900 bg-soga-900 text-canvas-50'
                        : 'border-soga-400/70 bg-canvas-50 text-forest-900 hover:bg-canvas-100',
                    )}
                  >
                    {seg.title}
                  </button>
                );
              })}
            </div>
            {fieldErrors.pelanggan_tipe ? (
              <p role="alert" className="text-xs font-medium text-danger-700">
                {fieldErrors.pelanggan_tipe}
              </p>
            ) : null}
          </div>

          <Input
            id="pos-customer-name"
            label="Nama pelanggan (anonim)"
            placeholder="Contoh: Dinas Pendidikan (tanpa no. HP/NIK)"
            value={namaPelanggan}
            onChange={(event) => onNamaChange(event.target.value)}
            error={fieldErrors.nama_pelanggan_anonim}
          />

          <div className="grid grid-cols-2 gap-2">
            <Input
              id="pos-tanggal"
              type="date"
              label="Tanggal"
              value={tanggalTransaksi}
              onChange={(event) => onTanggalChange(event.target.value)}
              error={fieldErrors.tanggal}
            />
            <Select
              id="pos-metode"
              label="Metode bayar"
              value={metodeBayar}
              onChange={(event) => onMetodeChange(event.target.value)}
              error={fieldErrors.metode_bayar}
            >
              <option value="transfer">Transfer Bank</option>
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
            </Select>
          </div>

          <Select
            id="pos-status"
            label="Status bayar"
            value={statusBayar}
            onChange={(event) => onStatusChange(event.target.value as PosPaymentStatus)}
            error={fieldErrors.status_bayar}
          >
            <option value="lunas">Lunas (100%)</option>
            <option value="dp">DP (Uang Muka)</option>
            <option value="belum_bayar">Belum Bayar</option>
          </Select>

          {needsDueDate ? (
            <div className="space-y-2 rounded-xl border border-soga-400/50 bg-canvas-50 p-2.5">
              {statusBayar === 'dp' ? (
                <div className="space-y-1">
                  <label htmlFor="pos-nominal" className="block text-xs font-medium text-forest-900">
                    Nominal DP (Rp)
                  </label>
                  <div
                    className={cn(
                      'flex min-h-11 items-center rounded-lg border bg-white px-3 focus-within:ring-2 focus-within:ring-soga-700',
                      fieldErrors.nominal_dibayar ? 'border-danger-600' : 'border-soga-400/70',
                    )}
                  >
                    <NumberInput
                      id="pos-nominal"
                      min={0}
                      step={5000}
                      value={nominalDibayar}
                      onChange={(event) => onNominalChange(event.target.value)}
                      className="w-full bg-transparent py-2 text-sm tabular-nums text-forest-900 focus:outline-none"
                    />
                  </div>
                  {fieldErrors.nominal_dibayar ? (
                    <p role="alert" className="text-xs font-medium text-danger-700">
                      {fieldErrors.nominal_dibayar}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-between text-xs">
                <span className="text-forest-800/80">Sisa tagihan</span>
                <span className="font-sans font-bold tabular-nums text-danger-700">
                  {formatRupiah(sisa)}
                </span>
              </div>

              <Input
                id="pos-due-date"
                type="date"
                label="Tanggal jatuh tempo"
                value={tanggalJatuhTempo}
                onChange={(event) => onDueDateChange(event.target.value)}
                error={fieldErrors.tanggal_jatuh_tempo}
              />
            </div>
          ) : null}

          {totals.belowHppLines.length > 0 ? (
            <label
              htmlFor="pos-confirm-below-hpp"
              className="flex items-start gap-2 rounded-xl border border-danger-300 bg-danger-50 p-2.5 text-xs text-danger-900"
            >
              <input
                id="pos-confirm-below-hpp"
                type="checkbox"
                checked={confirmBelowHpp}
                onChange={(event) => onConfirmBelowHpp(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                <strong className="font-semibold">
                  {totals.belowHppLines.length} item di bawah HPP
                </strong>
                : {totals.belowHppLines.map((row) => row.nama).join(', ')}. Centang untuk tetap
                menyimpan.
              </span>
            </label>
          ) : null}

          {fieldErrors.confirm_below_hpp ? (
            <p role="alert" className="text-xs font-medium text-danger-700">
              {fieldErrors.confirm_below_hpp}
            </p>
          ) : null}

          {fieldErrors.items ? (
            <p
              role="alert"
              className="rounded-lg border border-danger-300 bg-danger-50 p-2 text-xs text-danger-800"
            >
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              {fieldErrors.items}
            </p>
          ) : null}

          <Button
            variant="primary"
            size="md"
            className="w-full"
            isLoading={isSubmitting}
            disabled={isSubmitting || isCartEmpty}
            onClick={onSubmit}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Transaksi'}</span>
          </Button>
        </div>
      </Card>
    </aside>
  );
}
