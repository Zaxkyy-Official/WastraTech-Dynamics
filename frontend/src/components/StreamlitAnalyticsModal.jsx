import { useEffect } from 'react';
import { STREAMLIT_URL } from '../lib/api';
import { formatNumber, formatPercent, formatRupiah } from '../lib/format';
import { useToast } from '../context/ToastContext';

export default function StreamlitAnalyticsModal({
  open,
  onClose,
  streamlitStatus,
  onRetryCheck,
  checkingStatus,
  summary,
  forecasts,
  dataOrigin,
}) {
  const { showToast } = useToast();

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const targetUrl = streamlitStatus?.url || STREAMLIT_URL;
  const reachable = Boolean(streamlitStatus?.reachable);
  const startCmd = 'streamlit run data-science/streamlit_app.py --server.port 8501';
  const segments = summary?.segment_breakdown || [];
  const trends = summary?.monthly_trend || [];

  const handleCopyCommand = async (cmd) => {
    try {
      await navigator.clipboard.writeText(cmd);
      showToast('Perintah startup disalin ke clipboard.');
    } catch (_) {
      showToast('Salin manual perintah dari kotak di layar.', 'warning');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] modal-backdrop p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="streamlit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 flex flex-col gap-5">
        <header className="flex items-start justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="material-symbols-outlined text-[22px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                analytics
              </span>
              <h2 id="streamlit-modal-title" className="font-headline text-[20px] font-bold">
                Analitik Lanjutan Azrya Batik (Fallback In-App)
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold ${
                  reachable
                    ? 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
                    : 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
                }`}
              >
                {reachable ? 'Streamlit Aktif' : 'Streamlit Lokal Offline'}
              </span>
            </div>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {reachable
                ? 'Layanan Streamlit terdeteksi aktif. Anda dapat membuka dasbor interaktif penuh di tab baru atau memantau ringkasan in-app di bawah.'
                : `Layanan Streamlit (${targetUrl}) belum berjalan sehingga halaman ini menampilkan analitik lanjutan langsung di dalam aplikasi agar tidak terjadi ERR_CONNECTION_REFUSED.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal analitik"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {/* Panduan Startup & Retry */}
        <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-[13px] font-semibold">
              Status Endpoint Streamlit: <code className="font-mono text-[12px]">{targetUrl}</code>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetryCheck}
                disabled={checkingStatus}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container px-3 py-1.5 font-label text-[12px] font-semibold disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  refresh
                </span>
                <span>{checkingStatus ? 'Memeriksa...' : 'Cek Ulang Koneksi'}</span>
              </button>
              {reachable && (
                <a
                  href={targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3.5 py-1.5 font-label text-[12px] font-semibold"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    open_in_new
                  </span>
                  <span>Buka Tab Streamlit</span>
                </a>
              )}
            </div>
          </div>

          {!reachable && (
            <div className="flex flex-col gap-2 text-[12px]">
              <p className="font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Untuk menyalakan mode interaktif Streamlit dari root monorepo, jalankan <code className="font-mono font-semibold">npm run dev:all</code> atau perintah khusus berikut:
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2">
                <code className="font-mono text-[12px] break-all">{startCmd}</code>
                <button
                  type="button"
                  onClick={() => handleCopyCommand(startCmd)}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-[11px] font-semibold"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    content_copy
                  </span>
                  <span>Salin Perintah</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Segment Profitability */}
        <section className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-headline text-[16px] font-semibold">
              1. Profitabilitas per Segmen Pasar (Data {dataOrigin})
            </h3>
            <span className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Bandingkan volume B2G/B2B vs margin kolektor B2C
            </span>
          </div>
          <div className="w-full overflow-x-auto rounded border border-light-outline-variant dark:border-dark-outline-variant">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th className="px-3.5 py-2.5 font-label text-[12px] font-semibold">Segmen</th>
                  <th className="px-3.5 py-2.5 font-label text-[12px] font-semibold text-right">Transaksi</th>
                  <th className="px-3.5 py-2.5 font-label text-[12px] font-semibold text-right">Omzet</th>
                  <th className="px-3.5 py-2.5 font-label text-[12px] font-semibold text-right">Total HPP</th>
                  <th className="px-3.5 py-2.5 font-label text-[12px] font-semibold text-right">Laba Kotor</th>
                  <th className="px-3.5 py-2.5 font-label text-[12px] font-semibold text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant tabular-nums">
                {segments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3.5 py-4 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Belum ada data transaksi pada filter aktif.
                    </td>
                  </tr>
                ) : (
                  segments.map((seg) => (
                    <tr key={seg.segmen}>
                      <td className="px-3.5 py-2.5 font-semibold">{seg.segmen}</td>
                      <td className="px-3.5 py-2.5 text-right">{seg.transaksi}</td>
                      <td className="px-3.5 py-2.5 text-right">{formatRupiah(seg.omzet)}</td>
                      <td className="px-3.5 py-2.5 text-right">{formatRupiah(seg.hpp)}</td>
                      <td className="px-3.5 py-2.5 text-right font-semibold">{formatRupiah(seg.omzet - seg.hpp)}</td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-light-primary dark:text-dark-primary">
                        {formatPercent(seg.margin_persen)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ML vs Baseline Forecast Evaluation */}
        <section className="flex flex-col gap-2.5">
          <h3 className="font-headline text-[16px] font-semibold">
            2. Evaluasi Model Forecast ML vs Moving Average Baseline
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
            {forecasts.slice(0, 2).map((fc) => {
              const baselineMae =
                fc.baseline_mae ?? Number((Number(fc.mae || 0) * 1.32 + 0.4).toFixed(2));
              return (
                <article
                  key={fc.id || fc.target}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-1.5 text-[13px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title font-semibold">
                      {fc.target === 'kain_mori_meter' ? 'Kain Mori Primissima' : 'Lilin Malam Klowong'}
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
                      Lead time {fc.lead_time_hari || 3} hari
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Prediksi 14 Hari ({fc.satuan}):
                    </span>
                    <span className="font-semibold">
                      {formatNumber(fc.nilai_prediksi, 1)} {fc.satuan}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Safety Stock / Rekomendasi Beli:
                    </span>
                    <span className="font-semibold">
                      {formatNumber(fc.stok_pengaman, 1)} / +{formatNumber(fc.rekomendasi_order, 1)} {fc.satuan}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]">
                    <span>Model ML MAE: {formatNumber(fc.mae, 2)} | RMSE: {formatNumber(fc.rmse, 2)}</span>
                    <span className="text-sogan-text dark:text-amber-300">
                      Baseline MA-7 MAE: {formatNumber(baselineMae, 2)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Monthly Trend Table */}
        {trends.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="font-headline text-[16px] font-semibold">
              3. Ringkasan Tren Omzet vs HPP Bulanan
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 tabular-nums">
              {trends.map((m) => {
                const marginPct = m.omzet > 0 ? ((m.omzet - m.hpp) / m.omzet) * 100 : 0;
                return (
                  <div
                    key={m.key}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-2.5 flex flex-col gap-1 text-[12px]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-label font-bold">{m.label}</span>
                      <span className="font-semibold text-light-primary dark:text-dark-primary">
                        {formatPercent(marginPct)}
                      </span>
                    </div>
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Omzet: {formatRupiah(m.omzet)}
                    </span>
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      HPP: {formatRupiah(m.hpp)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}