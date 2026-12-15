import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { NumberInput } from '../../components/ui/Input';
import type { HppCalculateResult } from '../../services/hppService';
import { formatNumber, formatRupiah } from '../../utils/formatters';

interface HppSummaryCardProps {
  result: HppCalculateResult | null;
  isCalculating: boolean;
  calcError: string;
  calcAt: string | null;
  isSaving: boolean;
  marginPct: string;
  recipeLabel: string;
  canDelete: boolean;
  onChangeMargin: (value: string) => void;
  onSave: () => void;
  onNew: () => void;
  onRequestDelete: () => void;
}

export function HppSummaryCard({
  result,
  isCalculating,
  calcError,
  calcAt,
  isSaving,
  marginPct,
  recipeLabel,
  canDelete,
  onChangeMargin,
  onSave,
  onNew,
  onRequestDelete,
}: HppSummaryCardProps) {
  const [hargaKustom, setHargaKustom] = useState<string>('');
  const breakdown = result?.breakdown || null;
  const hppUnit = result?.hpp_unit ?? 0;
  const hargaSaran = result?.harga_saran ?? 0;
  const kustomNominal = Number(hargaKustom) || 0;
  const labaPerUnit = breakdown?.laba_per_unit ?? Math.max(0, hargaSaran - hppUnit);

  const negotiationState: 'danger' | 'warning' | 'safe' | 'neutral' = !result
    ? 'neutral'
    : kustomNominal > 0 && kustomNominal < hppUnit
      ? 'danger'
      : kustomNominal > 0 && kustomNominal < hargaSaran
        ? 'warning'
        : kustomNominal >= hargaSaran && kustomNominal > 0
          ? 'safe'
          : 'neutral';

  const renderPriceSafetyAlert = () => {
    if (negotiationState === 'danger') {
      return (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger-400/80 bg-danger-900/85 p-4 text-xs leading-relaxed text-danger-100"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger-300" aria-hidden="true" />
          <div>
            <p className="font-bold text-danger-200">Bahaya: Harga di bawah HPP</p>
            <p className="mt-1 tabular-nums">
              Harga negosiasi ({formatRupiah(kustomNominal)}) lebih rendah dari modal HPP (
              {formatRupiah(hppUnit)}). Berisiko rugi{' '}
              <strong>{formatRupiah(Math.abs(kustomNominal - hppUnit))}</strong> per lembar.
            </p>
          </div>
        </div>
      );
    }
    if (negotiationState === 'warning') {
      return (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-warning-400/85 bg-warning-800/85 p-3.5 text-xs leading-relaxed text-warning-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-300" aria-hidden="true" />
          <div>
            <p className="font-bold text-warning-200">Hati-hati: Margin di bawah target</p>
            <p className="mt-1 tabular-nums">
              Masih untung <strong>{formatRupiah(kustomNominal - hppUnit)}</strong> per lembar, namun di
              bawah harga jual saran ({formatRupiah(hargaSaran)}).
            </p>
          </div>
        </div>
      );
    }
    if (negotiationState === 'safe') {
      return (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-success-400/85 bg-success-800/85 p-3.5 text-xs leading-relaxed text-success-100"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-300" aria-hidden="true" />
          <span className="tabular-nums">
            <strong>Aman:</strong> harga sesuai/di atas saran dengan estimasi laba{' '}
            <strong>{formatRupiah(kustomNominal - hppUnit)}</strong> per lembar.
          </span>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="lg:col-span-5">
      <div className="space-y-4 lg:sticky lg:top-24">
        <div className="rounded-2xl border border-soga-600/35 bg-forest-900 p-6 text-canvas-50 shadow-elevated">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-canvas-50">Ringkasan HPP</h2>
              <span className="rounded-full border border-soga-600/40 bg-forest-800/80 px-2.5 py-0.5 text-[11px] text-sage-200">
                {isCalculating ? 'Menghitung…' : calcAt ? `Server · ${calcAt}` : 'Menunggu parameter'}
              </span>
            </div>

            {calcError ? (
              <p role="alert" className="rounded-xl border border-danger-400/70 bg-danger-900/85 p-3 text-xs text-danger-100">
                {calcError}
              </p>
            ) : null}

            <div>
              <p className="text-xs font-medium text-sage-200/85">HPP per lembar</p>
              <p className="mt-1 font-sans text-4xl font-bold tabular-nums text-canvas-50">
                {result ? formatRupiah(hppUnit) : '—'}
              </p>
              {breakdown ? (
                <p className="mt-1.5 text-xs tabular-nums text-canvas-200">
                  Bahan {formatNumber(breakdown.bb_pct, 1)}% • Tenaga kerja{' '}
                  {formatNumber(breakdown.tkl_pct, 1)}% • Overhead {formatNumber(breakdown.bop_pct, 1)}%
                </p>
              ) : null}
            </div>

            <div className="space-y-2.5 rounded-xl border border-soga-600/35 bg-forest-800/80 p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="hpp-margin-pct" className="text-canvas-200">
                  Target margin (%)
                </label>
                <NumberInput
                  id="hpp-margin-pct"
                  min="0"
                  max="95"
                  value={marginPct}
                  onChange={(event) => onChangeMargin(event.target.value)}
                  className="w-20 rounded-md border border-soga-600/50 bg-forest-900 px-2 py-1 text-right font-sans font-bold tabular-nums text-canvas-50"
                />
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-canvas-200">
                <span>Margin per lembar</span>
                <span className="font-sans font-semibold tabular-nums text-success-300">
                  {result ? formatRupiah(labaPerUnit) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-soga-600/25 pt-2.5">
                <span className="font-semibold text-canvas-50">Harga jual saran</span>
                <span className="font-sans text-xl font-bold tabular-nums text-canvas-50">
                  {result ? formatRupiah(hargaSaran) : '—'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="hpp-harga-kustom" className="block text-xs font-medium text-canvas-200">
                Cek harga negosiasi
              </label>
              <div className="flex min-h-11 items-center rounded-xl border border-soga-600/50 bg-forest-800 px-3">
                <span className="mr-2 text-sm font-semibold text-canvas-200">Rp</span>
                <NumberInput
                  id="hpp-harga-kustom"
                  min="0"
                  step="5000"
                  value={hargaKustom}
                  onChange={(event) => setHargaKustom(event.target.value)}
                  className="w-full bg-transparent py-2 font-sans text-base font-bold tabular-nums text-canvas-50 focus:outline-none"
                />
              </div>
            </div>

            {renderPriceSafetyAlert()}
          </div>
        </div>

        <div className="space-y-2">
          <Button
            variant="primary"
            size="lg"
            isLoading={isSaving}
            disabled={isSaving || !result}
            onClick={onSave}
            className="w-full"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{canDelete ? 'Simpan Perubahan' : 'Simpan Resep'}</span>
          </Button>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button variant="outline" onClick={onNew} disabled={isSaving}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Resep Baru</span>
            </Button>
            {canDelete ? (
              <Button
                variant="ghost"
                onClick={onRequestDelete}
                disabled={isSaving}
                className="text-danger-700 hover:bg-danger-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Hapus Resep</span>
              </Button>
            ) : null}
          </div>
          <p className="text-center text-[11px] text-forest-800/70">
            {recipeLabel ? `Resep aktif: ${recipeLabel}` : 'Form resep baru'}
          </p>
        </div>
      </div>
    </div>
  );
}

export default HppSummaryCard;
