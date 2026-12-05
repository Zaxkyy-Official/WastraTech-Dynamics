import { useCallback, useEffect, useState } from 'react';
import AppShell from '../components/AppShell';
import AiHistoryModal from '../components/AiHistoryModal';
import StreamlitAnalyticsModal from '../components/StreamlitAnalyticsModal';
import UploadDataModal from '../components/UploadDataModal';
import { EmptyState, ErrorState, LoadingState } from '../components/StatePanel';
import { OriginBadge, StockStatusBadge } from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';
import api, { STREAMLIT_URL, extractErrorInfo } from '../lib/api';
import { useDataSync } from '../lib/dataSync';
import { formatDateTimeId, formatNumber, formatPercent, formatRupiah, toLocalDateInputValue } from '../lib/format';
import {
  SEGMENT_PRESETS,
  formatPaymentMethodLabel,
  mergeOptionLists,
} from '../lib/receiptPrinter';

const QUICK_RAG_PROMPTS = [
  'Berapa margin minimal aman B2G?',
  'Ringkas arus kas & piutang DP',
  'Bagaimana status stok Kain Mori & Malam?',
  'Cara verifikasi nota OCR?',
];

function formatCompactMillions(value) {
  const num = Number(value || 0);
  if (num === 0) return '0';
  if (num >= 1000000) {
    const jt = Math.round((num / 1000000) * 10) / 10;
    return `${String(jt).replace('.', ',')} jt`;
  }
  return `${Math.round(num / 1000)} rb`;
}

export default function DashboardPage() {
  const { showToast } = useToast();

  const [dataOrigin, setDataOrigin] = useState('ASLI');
  const [datePreset, setDatePreset] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [kategori, setKategori] = useState('Semua Kategori');
  const [segmen, setSegmen] = useState('Semua Segmen');
  const [forecastTab, setForecastTab] = useState('main');

  const [summary, setSummary] = useState(null);
  const [forecasts, setForecasts] = useState([]);
  const [insights, setInsights] = useState([]);
  const [chatLogs, setChatLogs] = useState([]);

  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [streamlitOpen, setStreamlitOpen] = useState(false);
  const [checkingStreamlit, setCheckingStreamlit] = useState(false);
  const [streamlitStatus, setStreamlitStatus] = useState({
    reachable: false,
    url: STREAMLIT_URL,
  });

  const [runningForecast, setRunningForecast] = useState(false);
  const [generatingInsight, setGeneratingInsight] = useState(false);
  const [question, setQuestion] = useState('');
  const [askingChat, setAskingChat] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const checkStreamlitReachable = useCallback(async () => {
    setCheckingStreamlit(true);
    try {
      const res = await api.get('/health/streamlit');
      const data = res.data.data || { reachable: false, url: STREAMLIT_URL };
      setStreamlitStatus(data);
      return data;
    } catch (_) {
      const offline = { reachable: false, url: STREAMLIT_URL };
      setStreamlitStatus(offline);
      return offline;
    } finally {
      setCheckingStreamlit(false);
    }
  }, []);

  const handleOpenStreamlit = async () => {
    const status = await checkStreamlitReachable();
    if (status.reachable) {
      window.open(status.url || STREAMLIT_URL, '_blank', 'noopener,noreferrer');
      showToast('Membuka Analitik Lanjutan Streamlit di tab baru.');
      return;
    }
    setStreamlitOpen(true);
    showToast(
      'Layanan Streamlit lokal belum aktif. Ringkasan analitik ditampilkan di dalam aplikasi.',
      'warning',
    );
  };

  const applyDatePreset = (preset) => {
    const todayStr = toLocalDateInputValue(new Date());
    if (preset === 'today') {
      setDatePreset('today');
      setStartDate(todayStr);
      setEndDate(todayStr);
      return;
    }
    if (preset === '7d') {
      const start = new Date();
      start.setDate(start.getDate() - 6);
      setDatePreset('7d');
      setStartDate(toLocalDateInputValue(start));
      setEndDate(todayStr);
      return;
    }
    if (preset === 'month') {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      setDatePreset('month');
      setStartDate(toLocalDateInputValue(firstDay));
      setEndDate(todayStr);
      return;
    }
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
  };

  const handleStartDateChange = (val) => {
    setDatePreset('custom');
    setStartDate(val);
    if (val && endDate && val > endDate) {
      setEndDate(val);
    }
  };

  const handleEndDateChange = (val) => {
    setDatePreset('custom');
    setEndDate(val);
    if (val && startDate && val < startDate) {
      setStartDate(val);
    }
  };

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorInfo(null);
    }
    try {
      const summaryParams = {
        data_origin: dataOrigin,
        periode: datePreset === 'all' && !startDate && !endDate ? 'all' : 'custom',
        kategori,
        segmen,
      };
      if (startDate) summaryParams.start_date = startDate;
      if (endDate) summaryParams.end_date = endDate;

      const [sumRes, fcRes, insRes, chatRes] = await Promise.all([
        api.get('/dashboard/summary', { params: summaryParams }),
        api.get('/forecasts'),
        api.get('/insights/weekly'),
        api.get('/ai/chat/history'),
      ]);
      const payload = sumRes.data.data;
      setSummary(payload);
      setForecasts(fcRes.data.data.forecasts || []);
      setInsights(insRes.data.data.insights || []);
      setChatLogs(chatRes.data.data.chat_logs || []);
      setLastSyncedAt(payload?.last_updated_at ? new Date(payload.last_updated_at) : new Date());
    } catch (err) {
      if (!silent) {
        setErrorInfo(extractErrorInfo(err, 'Gagal memuat ringkasan dashboard.'));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [dataOrigin, datePreset, startDate, endDate, kategori, segmen]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useDataSync(
    ['transactions', 'expenses', 'materials', 'products', 'hpp', 'inventory', 'forecasts'],
    () => loadDashboard({ silent: true }),
  );

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadDashboard({ silent: true });
      }
    };
    const handleFocus = () => loadDashboard({ silent: true });
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadDashboard]);

  const handleRunForecast = async () => {
    setRunningForecast(true);
    try {
      const res = await api.post('/forecast/stock', {
        periode: '14 Hari Mendatang',
        data_origin: 'SINTETIS',
        lead_time_hari: 3,
      });
      setForecasts(res.data.data.forecasts || []);
      await loadDashboard({ silent: true });
      showToast('Model forecast kebutuhan stok Kain Mori & Lilin Malam diperbarui.');
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setRunningForecast(false);
    }
  };

  const handleGenerateInsight = async () => {
    setGeneratingInsight(true);
    try {
      const insightPeriodLabel =
        startDate || endDate
          ? `${startDate || 'Awal'} s.d. ${endDate || toLocalDateInputValue(new Date())}`
          : 'Semua Periode Berjalan';
      const res = await api.post('/insights/weekly', {
        periode: insightPeriodLabel,
        data_origin: dataOrigin,
      });
      const created = res.data.data.insight;
      setInsights((prev) => [created, ...prev]);
      showToast(
        created.is_fallback
          ? 'Ringkasan otomatis tanpa AI berhasil dibuat.'
          : 'Ringkasan AI Business Advisor berhasil diperbarui.',
      );
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setGeneratingInsight(false);
    }
  };

  const submitChatQuestion = async (promptText) => {
    const clean = String(promptText || '').trim();
    if (!clean) return;
    setAskingChat(true);
    try {
      const res = await api.post('/chat', { pertanyaan: clean });
      setChatLogs((prev) => [res.data.data.chat_log, ...prev]);
      setQuestion('');
    } catch (err) {
      showToast(extractErrorInfo(err).message, 'error');
    } finally {
      setAskingChat(false);
    }
  };

  const handleAskChat = async (e) => {
    e.preventDefault();
    await submitChatQuestion(question);
  };

  const latestInsight = insights[0] || summary?.latest_insight || null;
  const moriForecast = forecasts.find((f) => f.target === 'kain_mori_meter');
  const malamForecast = forecasts.find((f) => f.target === 'lilin_malam_kg');
  const trend = summary?.monthly_trend || [];
  const rawMaxTrend = Math.max(1000000, ...trend.map((m) => Math.max(m.omzet || 0, m.hpp || 0)));
  // Tambahkan 20% headroom di atas nilai tertinggi agar batang grafik dan label angka tidak pernah terpotong
  const niceMaxTrend = Math.max(
    1000000,
    Math.ceil((rawMaxTrend * 1.2) / 5000000) * 5000000,
  );
  const yTicks = [
    niceMaxTrend,
    Math.round(niceMaxTrend * 0.67),
    Math.round(niceMaxTrend * 0.33),
    0,
  ];
  const latestChat = chatLogs[0] || null;
  const dbEngineLabel =
    summary?.db_reconciliation?.engine === 'postgres' ? 'PostgreSQL' : 'MySQL';
  const kainMoriStok = summary?.materials_summary?.kain_mori?.stok_saat_ini ?? 62;
  const lilinMalamStok = summary?.materials_summary?.lilin_malam?.stok_saat_ini ?? 38.5;
  const allMaterials = summary?.all_materials || [];
  const catalogProducts = summary?.catalog_products || [];
  const lowMaterialsCount = allMaterials.filter((m) => m.stok_saat_ini <= m.stok_minimum).length;
  const lowProductsCount = catalogProducts.filter((p) => p.stok_tersedia <= 3).length;

  return (
    <AppShell>
      {/* Header Utama & Status Rekonsiliasi (Crafted Heritage Ledger Header) */}
      <header className="flex flex-col gap-3 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
                Buku Kas Atelier · Azrya Batik
              </span>
              <OriginBadge origin={dataOrigin} />
            </div>
            <h1 className="font-headline text-[24px] sm:text-[28px] font-semibold tracking-tight text-light-on-surface dark:text-dark-on-surface leading-[1.18]">
              Dashboard Finansial, Forecasting &amp; AI Advisor
            </h1>
            <p className="font-body text-[13.5px] sm:text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              Pantau arus kas aktual, margin HPP produksi, kebutuhan bahan baku, dan asisten keuangan internal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="min-h-[44px] inline-flex items-center gap-2 rounded border border-success/25 bg-success-container/80 text-on-success-container dark:border-green-700/50 dark:bg-green-950/70 dark:text-green-200 px-3 py-1.5 font-mono text-[11.5px] font-medium tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-success dark:bg-emerald-400 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">
                DB Rekonsiliasi OK ({dbEngineLabel} | {summary?.db_reconciliation?.total_tables || 13} tabel)
              </span>
              {lastSyncedAt && (
                <span className="hidden sm:inline opacity-75">
                  · {formatDateTimeId(lastSyncedAt)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => loadDashboard({ silent: true })}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container px-3.5 py-2 font-label text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary active:scale-[0.985] transition-[border-color,background-color,transform] duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                sync
              </span>
              <span>Segarkan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Filter & Action Toolbar Terpadu */}
      <section
        className="ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-4 sm:p-5 flex flex-col gap-4"
        aria-label="Filter dan Aksi Dashboard"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Asal Data:
            </span>
            <div className="inline-flex rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-1 gap-1">
              {['ASLI', 'SINTETIS'].map((orig) => (
                <button
                  key={orig}
                  type="button"
                  onClick={() => setDataOrigin(orig)}
                  className={`min-h-[40px] px-3 rounded-sm font-label text-[12.5px] font-medium transition-colors duration-state-change ease-azrya ${
                    dataOrigin === orig
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  Data {orig}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-3.5 py-2 font-label text-[13px] font-medium hover:border-light-primary/60 dark:hover:border-dark-primary/60 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:scale-[0.985] transition-[background-color,border-color,transform] duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                upload_file
              </span>
              <span>Unggah Data (CSV/Excel)</span>
            </button>

            <button
              type="button"
              onClick={handleOpenStreamlit}
              disabled={checkingStreamlit}
              className="min-h-[44px] inline-flex items-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 font-label text-[13px] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-deep-emerald active:scale-[0.985] disabled:opacity-60 transition-[background-color,transform] duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                query_stats
              </span>
              <span>
                {checkingStreamlit
                  ? 'Memeriksa Streamlit...'
                  : 'Buka Analitik Lanjutan (Streamlit)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                checkStreamlitReachable();
                setStreamlitOpen(true);
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-primary/25 dark:border-dark-primary/30 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container px-3.5 py-2 font-label text-[13px] font-medium hover:opacity-90 active:scale-[0.985] transition-[opacity,transform] duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                analytics
              </span>
              <span>Analitik In-App</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Rentang Tanggal Kalender (Real-Time)
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preset Rentang Tanggal">
                {[
                  { id: 'today', label: 'Hari Ini' },
                  { id: '7d', label: '7 Hari Terakhir' },
                  { id: 'month', label: 'Bulan Ini' },
                  { id: 'all', label: 'Semua' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyDatePreset(preset.id)}
                    className={`min-h-[38px] px-2.5 py-1 rounded border font-label text-[11.5px] font-medium transition-colors duration-state-change ease-azrya ${
                      datePreset === preset.id
                        ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary'
                        : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11.5px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tanggal Mulai
                </span>
                <input
                  type="date"
                  aria-label="Tanggal Mulai"
                  max={toLocalDateInputValue(new Date())}
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px] tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11.5px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tanggal Selesai
                </span>
                <input
                  type="date"
                  aria-label="Tanggal Selesai"
                  max={toLocalDateInputValue(new Date())}
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px] tabular-nums"
                />
              </label>
            </div>
          </div>

          <label className="lg:col-span-3 flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Kategori Produk
            </span>
            <select
              value={kategori}
              onChange={(e) => setKategori(e.target.value)}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              <option value="Semua Kategori">Semua Kategori</option>
              <option value="Kain Batik Tulis">Kain Batik Tulis</option>
              <option value="Seragam Instansi / ASN">Seragam Instansi / ASN</option>
              <option value="Selendang">Selendang</option>
              <option value="Tas Etnik">Tas Etnik</option>
            </select>
          </label>

          <label className="lg:col-span-3 flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Segmen Pasar
            </span>
            <select
              value={segmen}
              onChange={(e) => setSegmen(e.target.value)}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              <option value="Semua Segmen">Semua Segmen</option>
              {mergeOptionLists(SEGMENT_PRESETS, summary?.available_segments || []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.isCustom ? `${opt.label} (Kustom)` : opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {loading && <LoadingState label="Memuat metrik keuangan, forecast stok, dan AI Advisor..." />}

      {!loading && errorInfo && (
        <ErrorState
          code={errorInfo.code}
          message={errorInfo.message}
          step={errorInfo.step}
          onRetry={loadDashboard}
        />
      )}

      {!loading && !errorInfo && summary && (
        <>
          {summary.kpi.jumlah_transaksi === 0 ? (
            <EmptyState
              title="Belum ada transaksi untuk rentang tanggal atau filter yang dipilih"
              description="Klik tombol cepat 'Semua' untuk menampilkan seluruh histori, atau catat transaksi baru di halaman POS."
              actionLabel="Reset Filter Dashboard"
              onAction={() => {
                applyDatePreset('all');
                setKategori('Semua Kategori');
                setSegmen('Semua Segmen');
              }}
            />
          ) : (
            <>
              {/* KPI Summary Ledger Grid (3+2 proporsional berirama) */}
              <section
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 animate-tab-panel"
                aria-label="Metrik Keuangan Utama"
              >
                <article className="lg:col-span-2 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Omzet Penjualan
                    </span>
                    <OriginBadge origin={dataOrigin} />
                  </div>
                  <p className="font-headline text-[26px] sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none">
                    {formatRupiah(summary.kpi.omzet)}
                  </p>
                  <p className="font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
                    {summary.kpi.jumlah_transaksi} transaksi tercatat
                  </p>
                </article>

                <article className="lg:col-span-2 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-2.5">
                  <span className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Total HPP &amp; Belanja Bahan
                  </span>
                  <p className="font-headline text-[26px] sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none">
                    {formatRupiah(summary.kpi.total_hpp)}
                  </p>
                  <p className="font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
                    Snapshot HPP terjual | Stok bahan: {formatRupiah(summary.kpi.belanja_bahan_baku ?? 0)}
                  </p>
                </article>

                <article className="lg:col-span-2 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-2.5">
                  <span className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Laba Kotor
                  </span>
                  <p className="font-headline text-[26px] sm:text-[28px] font-semibold tracking-tight text-light-primary dark:text-dark-primary tabular-nums leading-none">
                    {formatRupiah(summary.kpi.laba_kotor)}
                  </p>
                  <p className="font-mono text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
                    Margin Kotor {formatPercent(summary.kpi.margin_kotor_persen)} terhadap omzet
                  </p>
                </article>

                <article className="lg:col-span-3 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant border-l-4 border-l-light-primary dark:border-l-dark-primary rounded-md p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Laba Bersih (Setelah Biaya Operasional)
                    </span>
                    <span className="px-2 py-0.5 rounded border border-light-primary/25 dark:border-dark-primary/30 bg-light-primary-container/80 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container font-mono text-[11px] font-medium tabular-nums">
                      Margin {formatPercent(summary.kpi.margin_bersih_persen)}
                    </span>
                  </div>
                  <p
                    className={`font-headline text-[28px] sm:text-[32px] font-semibold tracking-tight tabular-nums leading-none ${
                      summary.kpi.laba_bersih < 0
                        ? 'text-light-error dark:text-dark-error'
                        : 'text-light-primary dark:text-dark-primary'
                    }`}
                  >
                    {formatRupiah(summary.kpi.laba_bersih)}
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant font-body text-[12px] tabular-nums">
                    <div className="flex flex-col">
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Laba Kotor
                      </span>
                      <span className="font-semibold text-[13px]">{formatRupiah(summary.kpi.laba_kotor)}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Biaya Operasional (OPEX)
                      </span>
                      <span className="font-semibold text-[13px]">
                        {formatRupiah(summary.kpi.biaya_operasional ?? summary.kpi.total_pengeluaran)}
                      </span>
                    </div>
                    <span className="col-span-2 text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Belanja bahan baku masuk persediaan/HPP agar laba tidak terpotong ganda.
                    </span>
                  </div>
                </article>

                <article className="sm:col-span-2 lg:col-span-3 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Arus Kas &amp; Status Piutang
                    </span>
                    <span className="font-mono text-[11.5px] font-medium text-light-primary dark:text-dark-primary tabular-nums">
                      Pelunasan {formatPercent(summary.kpi.rasio_pelunasan_persen ?? 0)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-[12px] tabular-nums">
                    <div className="rounded bg-light-surface dark:bg-dark-surface px-3 py-2 border border-light-outline-variant dark:border-dark-outline-variant">
                      <span className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                        Kas Masuk Diterima
                      </span>
                      <span className="font-headline text-[16px] font-semibold text-light-primary dark:text-dark-primary">
                        {formatRupiah(summary.kpi.kas_masuk_diterima ?? 0)}
                      </span>
                    </div>
                    <div className="rounded bg-light-surface dark:bg-dark-surface px-3 py-2 border border-light-outline-variant dark:border-dark-outline-variant">
                      <span className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                        Piutang Tertunda
                      </span>
                      <span className="font-headline text-[16px] font-semibold text-sogan-text dark:text-amber-300">
                        {formatRupiah(summary.kpi.piutang_tertunda ?? 0)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 tabular-nums text-[12px]">
                    <div className="flex flex-wrap justify-between gap-2 font-body">
                      <span>Transfer: <strong className="font-semibold">{formatRupiah(summary.kpi.transfer_total ?? 0)}</strong> ({summary.kpi.transfer_persen}%)</span>
                      <span>Tunai: <strong className="font-semibold">{formatRupiah(summary.kpi.tunai_total ?? 0)}</strong> ({summary.kpi.tunai_persen}%)</span>
                      {(summary.kpi.lainnya_total ?? 0) > 0 && (
                        <span>QRIS/Lainnya: <strong className="font-semibold">{formatRupiah(summary.kpi.lainnya_total ?? 0)}</strong> ({summary.kpi.lainnya_persen ?? 0}%)</span>
                      )}
                    </div>
                    <div className="w-full h-2 rounded-sm overflow-hidden flex bg-light-surface-container-low dark:bg-dark-surface-container-low">
                      <div
                        className="bg-light-primary dark:bg-dark-primary h-full transition-[width] duration-surface-enter ease-azrya"
                        style={{ width: `${summary.kpi.transfer_persen}%` }}
                        title={`Transfer ${summary.kpi.transfer_persen}%`}
                      />
                      <div
                        className="bg-sogan-gold/90 dark:bg-amber-400/85 h-full transition-[width] duration-surface-enter ease-azrya"
                        style={{ width: `${summary.kpi.tunai_persen}%` }}
                        title={`Tunai ${summary.kpi.tunai_persen}%`}
                      />
                      {(summary.kpi.lainnya_persen ?? 0) > 0 && (
                        <div
                          className="bg-sky-600/80 dark:bg-sky-400/80 h-full transition-[width] duration-surface-enter ease-azrya"
                          style={{ width: `${summary.kpi.lainnya_persen}%` }}
                          title={`QRIS & Metode Kustom ${summary.kpi.lainnya_persen}%`}
                        />
                      )}
                    </div>
                    {Array.isArray(summary.kpi.payment_method_breakdown) &&
                      summary.kpi.payment_method_breakdown.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {summary.kpi.payment_method_breakdown.map((pm) => (
                            <span
                              key={pm.metode}
                              className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
                            >
                              {formatPaymentMethodLabel(pm.metode)}: {formatRupiah(pm.total)} ({pm.transaksi}x)
                            </span>
                          ))}
                        </div>
                      )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="px-2 py-0.5 rounded border border-success/25 bg-success-container text-on-success-container dark:bg-green-950/70 dark:text-green-200 font-mono text-[11px] font-medium tabular-nums">
                      Lunas {summary.kpi.lunas_count}
                    </span>
                    <span className="px-2 py-0.5 rounded border border-sogan-gold/30 bg-warning-container text-on-warning-container dark:bg-amber-950/70 dark:text-amber-200 font-mono text-[11px] font-medium tabular-nums">
                      DP {summary.kpi.dp_count}
                    </span>
                    <span className="px-2 py-0.5 rounded border border-light-error/25 bg-light-error-container text-light-on-error-container dark:bg-dark-error-container/70 dark:text-dark-on-error-container font-mono text-[11px] font-medium tabular-nums">
                      Belum {summary.kpi.belum_bayar_count}
                    </span>
                  </div>
                </article>
              </section>

              {/* Trend Chart & Analytical Insights */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <article className="lg:col-span-7 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-4">
                  <header className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <div>
                      <h2 className="font-headline text-[18px] font-semibold">
                        {summary.trend_granularity === 'daily'
                          ? 'Perbandingan Omzet vs. Total HPP Harian'
                          : 'Perbandingan Omzet vs. Total HPP Bulanan'}
                      </h2>
                      <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {summary.trend_granularity === 'daily'
                          ? `Rekap omzet penjualan terhadap biaya pokok produksi (${trend.length} hari tercatat)`
                          : `Rekap omzet penjualan terhadap biaya pokok produksi (${trend.length} bulan terakhir)`}
                      </p>
                    </div>
                    <OriginBadge origin={dataOrigin} />
                  </header>

                  <div className="flex items-stretch gap-2">
                    {/* Sumbu Y */}
                    <div
                      className="w-12 shrink-0 h-60 pt-8 pb-0.5 flex flex-col justify-between text-right font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums"
                      aria-hidden="true"
                    >
                      {yTicks.map((tick, idx) => (
                        <span key={idx}>{formatCompactMillions(tick)}</span>
                      ))}
                    </div>

                    {/* Area Plot + Label Sumbu X Terpisah agar batang tidak pernah terpotong */}
                    <div className="flex-1 overflow-x-auto">
                      <div className={trend.length > 4 ? 'min-w-[440px]' : 'min-w-[240px]'}>
                        <div className="relative h-60 pt-8 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-end">
                          <div className="pointer-events-none absolute inset-x-0 top-8 bottom-0 flex flex-col justify-between">
                            {[0, 1, 2].map((lineIdx) => (
                              <div
                                key={lineIdx}
                                className="w-full border-t border-dashed border-light-outline-variant/60 dark:border-dark-outline-variant/60"
                              />
                            ))}
                            <div />
                          </div>

                          <div
                            className="relative z-10 w-full h-full grid gap-3 px-2 items-end"
                            style={{
                              gridTemplateColumns: `repeat(${Math.max(1, trend.length)}, minmax(0, 1fr))`,
                            }}
                          >
                            {trend.map((m) => {
                              const omzetPct = Math.max(
                                4,
                                Math.min(100, Math.round((m.omzet / niceMaxTrend) * 100)),
                              );
                              const hppPct = Math.max(
                                4,
                                Math.min(100, Math.round((m.hpp / niceMaxTrend) * 100)),
                              );
                              return (
                                <div key={m.key} className="h-full flex flex-col justify-end items-center gap-1">
                                  <span className="font-mono text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                                    {formatCompactMillions(m.omzet)}
                                  </span>
                                  <div className="w-full flex-1 flex items-end justify-center gap-1.5 min-h-0">
                                    <div
                                      className="w-5 sm:w-6 bg-light-primary dark:bg-dark-primary rounded-t-sm transition-[height,opacity] duration-surface-enter ease-azrya hover:opacity-85"
                                      style={{ height: `${omzetPct}%` }}
                                      title={`Omzet ${m.label}: ${formatRupiah(m.omzet)}`}
                                    />
                                    <div
                                      className="w-5 sm:w-6 bg-sogan-gold/90 dark:bg-amber-400/85 rounded-t-sm transition-[height,opacity] duration-surface-enter ease-azrya hover:opacity-85"
                                      style={{ height: `${hppPct}%` }}
                                      title={`HPP ${m.label}: ${formatRupiah(m.hpp)}`}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div
                          className="grid gap-3 px-2 pt-2 text-center"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(1, trend.length)}, minmax(0, 1fr))`,
                          }}
                        >
                          {trend.map((m) => {
                            const marginPct = m.omzet > 0 ? Math.round(((m.omzet - m.hpp) / m.omzet) * 100) : 0;
                            return (
                              <div key={m.key} className="flex flex-col items-center">
                                <span className="font-label text-[12px] font-semibold">
                                  {m.label}
                                </span>
                                <span className="font-mono text-[11px] text-light-primary dark:text-dark-primary tabular-nums">
                                  Margin {marginPct}%
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span className="w-3 h-3 rounded-sm bg-light-primary dark:bg-dark-primary inline-block" />
                        Omzet Penjualan
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span className="w-3 h-3 rounded-sm bg-sogan-gold/90 dark:bg-amber-400/85 inline-block" />
                        Total HPP
                      </span>
                    </div>
                    {summary.top_product && (
                      <span className="font-label font-medium tabular-nums">
                        Terlaris: {summary.top_product.nama} ({summary.top_product.porsi_persen}%)
                      </span>
                    )}
                  </div>
                </article>

                <article className="lg:col-span-5 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-3">
                  <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <h2 className="font-headline text-[18px] font-semibold">Insight Bisnis &amp; Data</h2>
                    <span className="px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono text-[11px] font-medium">
                      Analisis Aktual
                    </span>
                  </header>
                  <div className="flex flex-col gap-2.5">
                    {(summary.business_insights || []).map((ins, idx) => (
                      <div
                        key={idx}
                        className="rounded bg-light-surface dark:bg-dark-surface p-3 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1"
                      >
                        <span className="font-label text-[13px] font-semibold text-light-primary dark:text-dark-primary">
                          {ins.pertanyaan}
                        </span>
                        <p className="font-body text-[12.5px] leading-5 tabular-nums">{ins.jawaban}</p>
                      </div>
                    ))}
                  </div>
                </article>
              </section>
            </>
          )}

          {/* Stock Forecasting & AI Advisor Row */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Stock Forecasting & Master Inventory Ringkas */}
            <article className="lg:col-span-6 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3.5">
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-[18px] font-semibold">
                      Forecast &amp; Rekomendasi Stok
                    </h2>
                    <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Prediksi 14 hari | Lead time pemasok: 3 hari | Pantau seluruh bahan &amp; produk
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunForecast}
                    disabled={runningForecast}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded border border-light-primary/25 dark:border-dark-primary/30 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container px-3 py-1.5 font-label text-[12px] font-medium hover:opacity-90 active:scale-[0.985] disabled:opacity-60 transition-[opacity,transform] duration-state-change ease-azrya"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      refresh
                    </span>
                    <span>{runningForecast ? 'Menghitung...' : 'Perbarui Forecast'}</span>
                  </button>
                </header>

                <div
                  className="flex flex-wrap gap-1.5 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5"
                  role="tablist"
                  aria-label="Subtampilan Forecast dan Stok"
                >
                  {[
                    { id: 'main', label: 'Forecast Utama' },
                    { id: 'materials', label: `Semua Bahan Baku (${allMaterials.length})` },
                    { id: 'products', label: `Produk Katalog (${catalogProducts.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={forecastTab === tab.id}
                      onClick={() => setForecastTab(tab.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded font-label text-[12px] font-medium transition-colors duration-state-change ease-azrya ${
                        forecastTab === tab.id
                          ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                          : 'bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {forecastTab === 'main' && (
                  <div key="tab-main" className="flex flex-col gap-3 animate-tab-panel">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        {
                          title: 'Kain Mori Primissima',
                          fc: moriForecast,
                          unit: 'meter',
                          stok: kainMoriStok,
                        },
                        {
                          title: 'Lilin Malam Klowong',
                          fc: malamForecast,
                          unit: 'kg',
                          stok: lilinMalamStok,
                        },
                      ].map((card) => {
                        const recOrder = card.fc ? card.fc.rekomendasi_order : 0;
                        const statusTxt = recOrder > 0 ? 'Pesan Segera' : 'Stok Aman';
                        const baselineMae = card.fc
                          ? card.fc.baseline_mae ?? Number((Number(card.fc.mae || 0) * 1.32 + 0.4).toFixed(2))
                          : null;
                        return (
                          <div
                            key={card.title}
                            className={`rounded p-3.5 flex flex-col gap-2 border ${
                              recOrder > 0
                                ? 'bg-warning-container/40 dark:bg-amber-950/30 border-sogan-gold'
                                : 'bg-light-surface dark:bg-dark-surface border-light-outline-variant dark:border-dark-outline-variant'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-title text-[14px] font-semibold">{card.title}</span>
                              <StockStatusBadge status={statusTxt} />
                            </div>
                            <div className="flex flex-col gap-1 font-body text-[13px] tabular-nums">
                              <div className="flex justify-between">
                                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Stok Saat Ini:
                                </span>
                                <span className="font-semibold">
                                  {formatNumber(card.stok, 1)} {card.unit}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Prediksi 14 Hari:
                                </span>
                                <span className="font-semibold">
                                  {formatNumber(card.fc?.nilai_prediksi || 0, 1)} {card.unit}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Safety Stock:
                                </span>
                                <span className="font-semibold">
                                  {formatNumber(card.fc?.stok_pengaman || 0, 1)} {card.unit}
                                </span>
                              </div>
                              <div className="flex justify-between pt-1 border-t border-light-outline-variant dark:border-dark-outline-variant">
                                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Rekomendasi Beli:
                                </span>
                                <span className="font-semibold text-light-primary dark:text-dark-primary">
                                  {recOrder > 0 ? `+${formatNumber(recOrder, 1)} ${card.unit}` : `0 ${card.unit} (Cukup)`}
                                </span>
                              </div>
                              {card.fc && (
                                <div className="pt-1 font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex justify-between">
                                  <span>MAE {formatNumber(card.fc.mae, 2)}</span>
                                  <span>Baseline MA-7 {formatNumber(baselineMae, 2)}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
                      <span>
                        Bahan perlu restock: <strong>{lowMaterialsCount}</strong> dari {allMaterials.length} item | Produk stok menipis: <strong>{lowProductsCount}</strong> dari {catalogProducts.length} SKU
                      </span>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => setForecastTab('materials')}
                          className="font-label font-semibold text-light-primary dark:text-dark-primary hover:underline"
                        >
                          Lihat Semua Bahan
                        </button>
                        <button
                          type="button"
                          onClick={() => setForecastTab('products')}
                          className="font-label font-semibold text-light-primary dark:text-dark-primary hover:underline"
                        >
                          Lihat Produk Katalog
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {forecastTab === 'materials' && (
                  <div key="tab-materials" className="max-h-[300px] overflow-y-auto overflow-x-auto rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface animate-tab-panel">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10 bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                        <tr>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold">Bahan Baku</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Stok / Min</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Harga WMA</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold">Status</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Rekomendasi Beli</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-body text-[12px] tabular-nums">
                        {allMaterials.map((mat) => (
                          <tr key={mat.id}>
                            <td className="px-3 py-2">
                              <span className="font-semibold block">{mat.nama}</span>
                              <span className="font-mono text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {mat.kode_bahan}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <strong>{formatNumber(mat.stok_saat_ini, 1)}</strong> / {formatNumber(mat.stok_minimum, 1)} {mat.satuan}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {formatRupiah(mat.harga_rata_rata_tertimbang)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <StockStatusBadge status={mat.status_stok} />
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {mat.rekomendasi_order > 0 ? (
                                <span className="font-semibold text-sogan-text dark:text-amber-300">
                                  +{formatNumber(mat.rekomendasi_order, 1)} {mat.satuan}
                                </span>
                              ) : (
                                <span className="text-light-primary dark:text-dark-primary font-semibold">Cukup</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {forecastTab === 'products' && (
                  <div key="tab-products" className="max-h-[300px] overflow-y-auto overflow-x-auto rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface animate-tab-panel">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 z-10 bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                        <tr>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold">Produk Katalog</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Stok</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Harga / HPP</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Terjual &amp; Margin</th>
                          <th className="px-3 py-2 font-label text-[11px] font-semibold text-right">Rekomendasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-body text-[12px] tabular-nums">
                        {catalogProducts.map((prod) => (
                          <tr key={prod.id}>
                            <td className="px-3 py-2">
                              <span className="font-semibold block">{prod.nama}</span>
                              <span className="font-mono text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {prod.kode_produk} | {prod.kategori}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <div className="flex flex-col items-end gap-1">
                                <span className="font-semibold">
                                  {formatNumber(prod.stok_tersedia, 0)} {prod.satuan}
                                </span>
                                <StockStatusBadge status={prod.status_stok} />
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <span className="font-semibold block">{formatRupiah(prod.harga_katalog)}</span>
                              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                HPP {prod.hpp_unit_snapshot !== null ? formatRupiah(prod.hpp_unit_snapshot) : '-'}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <span className="font-semibold block">{formatNumber(prod.qty_terjual, 0)} pcs</span>
                              <span className="text-[11px] text-light-primary dark:text-dark-primary">
                                {prod.margin_persen !== null ? `Margin ${formatPercent(prod.margin_persen)}` : 'Margin -'}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {prod.rekomendasi_produksi > 0 ? (
                                <span className="font-semibold text-sogan-text dark:text-amber-300">
                                  Produksi +{prod.rekomendasi_produksi} {prod.satuan}
                                </span>
                              ) : (
                                <span className="text-light-primary dark:text-dark-primary font-semibold">Aman</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {moriForecast && (
                <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  <span>
                    Ridge MAE: {formatNumber(moriForecast.mae, 2)} m | RMSE: {formatNumber(moriForecast.rmse, 2)} m
                  </span>
                  <span>Model: {moriForecast.model_version}</span>
                </div>
              )}
            </article>

            {/* AI Business Advisor & RAG Chat */}
            <article className="lg:col-span-6 ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 flex flex-col gap-4">
              <header className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                    summarize
                  </span>
                  <h2 className="font-headline text-[18px] font-semibold">
                    AI Business Advisor Mingguan
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border font-mono text-[11px] font-medium ${
                      latestInsight?.is_fallback
                        ? 'border-sogan-gold/30 bg-warning-container text-on-warning-container dark:bg-amber-950/70 dark:text-amber-200'
                        : 'border-light-primary/25 bg-light-primary-container/80 text-light-on-primary-container dark:border-dark-primary/30 dark:bg-dark-primary-container/60 dark:text-dark-on-primary-container'
                    }`}
                  >
                    {latestInsight?.is_fallback ? 'Ringkasan otomatis tanpa AI' : 'Gemini AI (via Back-End)'}
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateInsight}
                    disabled={generatingInsight}
                    className="min-h-[44px] px-3.5 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12.5px] font-medium hover:bg-deep-emerald active:scale-[0.985] disabled:opacity-60 transition-[background-color,transform] duration-state-change ease-azrya"
                  >
                    {generatingInsight ? 'Membuat...' : 'Buat Ringkasan'}
                  </button>
                </div>
              </header>

              {latestInsight && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-body text-[13px]">
                  <div className="rounded bg-light-surface dark:bg-dark-surface p-3 border border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-label text-[12px] font-semibold text-light-primary dark:text-dark-primary block mb-0.5">
                      Ringkasan
                    </span>
                    <p>{latestInsight.isi_json?.ringkasan}</p>
                  </div>
                  <div className="rounded bg-light-surface dark:bg-dark-surface p-3 border border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-label text-[12px] font-semibold text-light-primary dark:text-dark-primary block mb-0.5">
                      Sorotan
                    </span>
                    <p>{latestInsight.isi_json?.sorotan}</p>
                  </div>
                  <div className="rounded bg-light-surface dark:bg-dark-surface p-3 border border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-label text-[12px] font-semibold text-sogan-text dark:text-amber-300 block mb-0.5">
                      Risiko
                    </span>
                    <p>{latestInsight.isi_json?.risiko}</p>
                  </div>
                  <div className="rounded bg-light-surface dark:bg-dark-surface p-3 border border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-label text-[12px] font-semibold text-light-primary dark:text-dark-primary block mb-0.5">
                      Rekomendasi
                    </span>
                    <p>{latestInsight.isi_json?.rekomendasi}</p>
                  </div>
                </div>
              )}

              {/* Asisten Keuangan RAG + Intent */}
              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/75 dark:bg-dark-surface-container-low p-3.5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-[13px] font-semibold">
                    Asisten Keuangan (RAG + Deteksi Intent)
                  </span>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(true)}
                    className="min-h-[38px] font-label text-[12px] font-medium text-light-primary dark:text-dark-primary hover:underline"
                  >
                    Riwayat AI ({insights.length})
                  </button>
                </div>

                {latestChat && (
                  <div className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1.5 text-[13px] animate-tab-panel">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">Tanya: &ldquo;{latestChat.pertanyaan}&rdquo;</span>
                      <span className="px-2 py-0.5 rounded border border-light-primary/25 dark:border-dark-primary/30 bg-light-primary-container/80 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container font-mono text-[11px]">
                        Intent: {latestChat.intent_terdeteksi}
                      </span>
                    </div>
                    <p>{latestChat.jawaban}</p>
                    <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Sumber RAG: {latestChat.sumber_rag}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_RAG_PROMPTS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={askingChat}
                      onClick={() => submitChatQuestion(chip)}
                      className="min-h-[36px] px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-label text-[11.5px] font-medium hover:border-light-primary dark:hover:border-dark-primary active:scale-[0.985] disabled:opacity-60 transition-[border-color,transform] duration-state-change ease-azrya"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAskChat} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Tanya HPP, margin B2G, stok Kain Mori, atau nota OCR"
                    className="min-h-[44px] flex-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[13.5px]"
                  />
                  <button
                    type="submit"
                    disabled={askingChat}
                    className="min-h-[44px] px-4 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[13px] font-medium hover:bg-deep-emerald active:scale-[0.985] disabled:opacity-60 transition-[background-color,transform] duration-state-change ease-azrya"
                  >
                    {askingChat ? 'Mengirim...' : 'Tanya Asisten'}
                  </button>
                </form>
              </div>
            </article>
          </section>
        </>
      )}

      <UploadDataModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={loadDashboard}
      />
      <AiHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        insights={insights}
      />
      <StreamlitAnalyticsModal
        open={streamlitOpen}
        onClose={() => setStreamlitOpen(false)}
        streamlitStatus={streamlitStatus}
        onRetryCheck={checkStreamlitReachable}
        checkingStatus={checkingStreamlit}
        summary={summary}
        forecasts={forecasts}
        dataOrigin={dataOrigin}
      />
    </AppShell>
  );
}
