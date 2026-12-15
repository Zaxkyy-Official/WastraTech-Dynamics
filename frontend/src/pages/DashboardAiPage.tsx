import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  History,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { AiHistoryModal } from '../components/AiHistoryModal';
import { StreamlitAnalyticsModal } from '../components/StreamlitAnalyticsModal';
import { UploadDataModal } from '../components/UploadDataModal';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { AuditTrailPanel } from '../features/dashboard/AuditTrailPanel';
import { DashboardFilterCard } from '../features/dashboard/DashboardFilterCard';
import { KpiCardsGrid } from '../features/dashboard/KpiCardsGrid';
import { RagAssistantCard } from '../features/dashboard/RagAssistantCard';
import { RevenueHppComboChart } from '../features/dashboard/RevenueHppComboChart';
import { StockAlertsPanel } from '../features/dashboard/StockAlertsPanel';
import { StockForecastCard } from '../features/dashboard/StockForecastCard';
import { WeeklyInsightCard } from '../features/dashboard/WeeklyInsightCard';
import { useDashboardFeature } from '../features/dashboard/useDashboardFeature';
import {
  KATEGORI_OPTIONS,
  type DashboardTab,
} from '../features/dashboard/dashboardTypes';
import { checkStreamlitHealth } from '../services/dashboardService';
import { cn } from '../utils/cn';
import { formatRupiah } from '../utils/formatters';

interface DashboardAiPageProps {
  embedded?: boolean;
}

export function DashboardAiPage({ embedded = false }: DashboardAiPageProps) {
  const { role } = useAuth();
  const location = useLocation();
  const { showToast } = useToast();
  const {
    filters,
    resolvedPeriod,
    setFilter,
    setPeriodPreset,
    setPeriodState,
    removeChip,
    resetFilters,
    lastSyncedAt,
    isLoadingDash,
    dashData,
    forecasts,
    forecastTimedOut,
    isRunningForecast,
    insight,
    isInsightFallback,
    isLoadingInsight,
    chatInput,
    setChatInput,
    chatMessages,
    isChatLoading,
    isRagExpanded,
    refresh,
    handleRunForecast,
    handleToggleInsightMode,
    handleAskRag,
    handleExportCsv,
    handleImport,
    handleToggleRagExpand,
  } = useDashboardFeature();

  const [activeTab, setActiveTab] = useState<DashboardTab>('summary');
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isStreamlitOpen, setIsStreamlitOpen] = useState(false);

  const streamlitUrl =
    import.meta.env.VITE_STREAMLIT_URL || 'https://azrya-batik-analytics.streamlit.app';

  const handleOpenStreamlit = useCallback(async () => {
    const health = await checkStreamlitHealth();
    if (!health.reachable) {
      setIsStreamlitOpen(true);
      return;
    }
    const target = health.url || streamlitUrl;
    const opened = window.open(target, '_blank', 'noopener,noreferrer');
    if (!opened) {
      showToast('Popup diblokir browser. Buka analitik dari tautan: ' + target, 'warning', 8000);
    }
  }, [streamlitUrl, showToast]);

  const closeImport = useCallback(() => setIsImportOpen(false), []);
  const closeHistory = useCallback(() => setIsHistoryOpen(false), []);
  const closeStreamlit = useCallback(() => setIsStreamlitOpen(false), []);

  const HeadingTag = embedded ? 'h2' : 'h1';
  const isOwner = role === 'owner';

  useEffect(() => {
    if (!isOwner && activeTab === 'audit') {
      setActiveTab('summary');
    }
  }, [isOwner, activeTab]);

  useEffect(() => {
    if (!isOwner || location.hash !== '#stock-alerts-panel') return;
    setActiveTab('summary');
    const timer = window.setTimeout(() => {
      document.getElementById('stock-alerts-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOwner, location.hash]);

  const kategoriLabel =
    KATEGORI_OPTIONS.find((opt) => opt.value === filters.kategori)?.label || filters.kategori;

  const tabs: ReadonlyArray<{ id: DashboardTab; label: string }> = isOwner
    ? [
        { id: 'summary', label: 'Ringkasan & Grafik' },
        { id: 'ai', label: 'Prediksi & Asisten AI' },
        { id: 'audit', label: 'Audit Trail' },
      ]
    : [
        { id: 'summary', label: 'Ringkasan & Grafik' },
        { id: 'ai', label: 'Prediksi & Asisten AI' },
      ];

  return (
    <section
      className={cn(
        'mx-auto w-full max-w-7xl space-y-5',
        !embedded && 'px-4 py-8 sm:px-6 lg:px-8'
      )}
    >
      {/* Zona 1: Page Header Bersih (Kiri Identitas, Kanan Aksi Utama) */}
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0 max-w-2xl space-y-1.5">
          <HeadingTag className="font-display text-2xl font-bold text-forest-900 sm:text-3xl">
            Laporan Keuangan
          </HeadingTag>
          <p className="text-sm leading-relaxed text-forest-800/80 sm:text-base">
            Ringkasan laba rugi, stok bahan baku, dan asisten AI.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="min-h-9 px-3 py-1.5 text-xs"
            onClick={handleExportCsv}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Unduh Rekap CSV</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="min-h-9 px-3 py-1.5 text-xs"
            onClick={handleOpenStreamlit}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Analitik Lanjutan</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="min-h-9 px-3.5 py-1.5 text-xs"
            onClick={() => setIsImportOpen(true)}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Impor Data</span>
          </Button>
        </div>
      </header>

      {/* Zona 2: Navigasi Tab Horizontal (Underline Tabs) */}
      <div
        role="tablist"
        aria-label="Bagian laporan keuangan"
        className="flex items-center gap-1 overflow-x-auto border-b border-canvas-200 sm:gap-2"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`dashboard-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`dashboard-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                '-mb-px inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-4 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-soga-700',
                isActive
                  ? 'border-soga-900 font-semibold text-forest-900'
                  : 'border-transparent font-medium text-forest-800/70 hover:border-soga-400/60 hover:text-forest-900'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>


      {/* Zona 3 & Zona 4: Konten per Tab */}
      {activeTab === 'audit' && isOwner ? (
        <div
          role="tabpanel"
          id="dashboard-panel-audit"
          aria-labelledby="dashboard-tab-audit"
          className="space-y-6"
        >
          <AuditTrailPanel />
        </div>
      ) : activeTab === 'ai' ? (
        <div
          role="tabpanel"
          id="dashboard-panel-ai"
          aria-labelledby="dashboard-tab-ai"
          className="space-y-6"
        >
          {/* Sub-header ringkas konteks filter + tombol Riwayat AI */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-soga-600/25 bg-canvas-100/75 px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-forest-800">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-soga-700" aria-hidden="true" />
              <span className="tabular-nums">
                Konteks:{' '}
                <strong className="font-semibold text-forest-900">
                  {resolvedPeriod.chip_label} ({resolvedPeriod.range_label})
                </strong>
                {filters.kategori !== 'ALL' ? ` • ${kategoriLabel}` : ''}
                {filters.segmen !== 'ALL' ? ` • ${filters.segmen}` : ''}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className="font-semibold text-soga-900 underline decoration-soga-600/60 underline-offset-2 hover:text-soga-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
              >
                Ubah Filter
              </button>
            </div>

            <Button variant="outline" size="sm" onClick={() => setIsHistoryOpen(true)}>
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Riwayat AI</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <StockForecastCard
              forecasts={forecasts}
              forecastTimedOut={forecastTimedOut}
              isRunning={isRunningForecast}
              onRunForecast={handleRunForecast}
              onRetry={refresh}
            />

            <WeeklyInsightCard
              insight={insight}
              isFallback={isInsightFallback}
              isLoading={isLoadingInsight}
              onToggleMode={handleToggleInsightMode}
            />
          </div>

          <div className="w-full">
            <RagAssistantCard
              chatInput={chatInput}
              onChangeChatInput={setChatInput}
              chatMessages={chatMessages}
              isChatLoading={isChatLoading}
              isExpanded={isRagExpanded}
              onToggleExpand={handleToggleRagExpand}
              onSubmitQuestion={handleAskRag}
            />
          </div>
        </div>
      ) : (
        <div
          role="tabpanel"
          id="dashboard-panel-summary"
          aria-labelledby="dashboard-tab-summary"
          className="space-y-6"
        >
          {/* Zona 3: Unified Filter Card (4 kolom sejajar + chip filter + Reset Filter) */}
          <DashboardFilterCard
            filters={filters}
            resolvedPeriod={resolvedPeriod}
            onChangeFilter={setFilter}
            onChangePeriodPreset={setPeriodPreset}
            onChangePeriodState={setPeriodState}
            onRemoveChip={removeChip}
            onReset={resetFilters}
          />

          {/* Zona 4A: KPI Grid */}
          <KpiCardsGrid summary={dashData.summary} isLoading={isLoadingDash} />

          {/* Notifikasi Stok Menipis */}
          {isOwner ? <StockAlertsPanel /> : null}

          {/* Grid Analitik: Tren Omzet vs HPP + Produk Terlaris */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <RevenueHppComboChart
              trend={dashData.trend}
              isLoading={isLoadingDash}
              periodDescription={
                filters.period.preset === 'all'
                  ? undefined
                  : `${resolvedPeriod.chip_label} • ${resolvedPeriod.range_label}`
              }
            />

            <Card className="lg:col-span-5">
              <CardHeader title="Produk terlaris" action={<Badge variant="soga">Top Katalog</Badge>} />
              <div className="mt-4 space-y-3">
                {dashData.produk_terlaris.length === 0 ? (
                  <p className="rounded-xl bg-canvas-100 p-4 text-xs text-forest-800/85">
                    Belum ada penjualan produk pada filter yang dipilih.
                  </p>
                ) : (
                  dashData.produk_terlaris.map((prod, idx) => (
                    <div
                      key={prod.nama}
                      className="flex items-center justify-between gap-3 rounded-xl border border-canvas-200 bg-canvas-50/70 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-forest-900">
                          {idx + 1}. {prod.nama}
                        </p>
                        <p className="text-xs tabular-nums text-forest-800/80">
                          {prod.terjual} unit • Segmen {prod.segmen}
                        </p>
                      </div>
                      <span className="shrink-0 font-sans text-sm font-bold tabular-nums text-forest-900">
                        {formatRupiah(prod.omzet)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      )}


      <UploadDataModal
        isOpen={isImportOpen}
        onClose={closeImport}
        defaultOrigin={filters.dataOrigin}
        onImport={handleImport}
      />
      <AiHistoryModal
        isOpen={isHistoryOpen}
        onClose={closeHistory}
        onCreateInsight={() => {
          closeHistory();
          void handleToggleInsightMode(false);
        }}
      />
      <StreamlitAnalyticsModal
        isOpen={isStreamlitOpen}
        onClose={closeStreamlit}
        summary={dashData.summary}
        forecasts={forecasts}
        lastSyncedAt={lastSyncedAt}
      />
    </section>
  );
}

export default DashboardAiPage;
