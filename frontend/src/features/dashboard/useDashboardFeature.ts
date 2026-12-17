import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { SAMPLE_RAG_QUESTIONS } from '../../constants';
import { useToast } from '../../hooks/useToast';
import { describeError } from '../../lib/errors';
import { dedupeForecasts } from '../../lib/forecastFormat';
import { isApiError, isRequestCanceled } from '../../services/apiClient';
import {
  askRagAssistant,
  getDashboardSummary,
  getForecasts,
  getWeeklyInsight,
  importTransactions,
  runForecast,
} from '../../services/dashboardService';
import { dummyDashboardData } from '../../services/mockData';
import type { ApiError, DashboardData, RagChatMessage, WeeklyInsight } from '../../types';
import { emitDataSync } from '../inventory/dataSync';
import {
  createPeriodState,
  DEFAULT_PERIOD_STATE,
  getPeriodApiLabel,
  resolvePeriodRange,
  type PeriodFilterState,
  type PeriodPresetKey,
} from '../../lib/periodFilter';
import {
  DEFAULT_FILTERS,
  loadFilters,
  saveFilters,
  type DashboardFilters,
  type DashboardForecast,
  type DataOrigin,
  type ImportResult,
} from './dashboardTypes';

const INITIAL_CHAT_MESSAGES: RagChatMessage[] = [
  {
    sender: 'assistant',
    intent: 'info',
    text: 'Halo, saya Asisten Finansial Azrya Batik. Tanyakan seputar HPP produk, rekap laba rugi, stok kain mori/lilin malam, atau cara penggunaan aplikasi.',
    sources: ['Konteks Usaha Azrya Batik'],
  },
];

export const RAG_MIN_CHARS = 2;
export const RAG_MAX_CHARS = 1000;

export function useDashboardFeature() {
  const { showToast } = useToast();

  const [filters, setFilters] = useState<DashboardFilters>(() => loadFilters());
  const [reloadToken, setReloadToken] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [isLoadingDash, setIsLoadingDash] = useState(true);
  const [dashData, setDashData] = useState<DashboardData>({
    data_label: dummyDashboardData.data_label,
    summary: dummyDashboardData.summary,
    trend: dummyDashboardData.trend,
    produk_terlaris: dummyDashboardData.produk_terlaris,
  });
  const [forecasts, setForecasts] = useState<DashboardForecast[]>([]);
  const [forecastTimedOut, setForecastTimedOut] = useState(false);
  const [isRunningForecast, setIsRunningForecast] = useState(false);
  const [forecastCalculatedAt, setForecastCalculatedAt] = useState<string | null>(null);

  const [insight, setInsight] = useState<WeeklyInsight>(
    dummyDashboardData.weekly_insight_ai
  );
  const [isInsightFallback, setIsInsightFallback] = useState(false);
  const [isLoadingInsight, setIsLoadingInsight] = useState(false);

  const [chatInput, setChatInput] = useState<string>(SAMPLE_RAG_QUESTIONS[0]);
  const [chatMessages, setChatMessages] = useState<RagChatMessage[]>(
    INITIAL_CHAT_MESSAGES
  );
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isRagExpanded, setIsRagExpanded] = useState(false);

  const resolvedPeriod = useMemo(
    () => resolvePeriodRange(filters.period),
    [filters.period]
  );

  // UX-R11: simpan hanya preferensi filter non-sensitif (kunci preset periode, asal data, kategori, segmen).
  useEffect(() => {
    saveFilters(filters);
  }, [filters]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingDash(true);
    setForecastTimedOut(false);

    Promise.allSettled([
      getDashboardSummary(
        {
          start_date: resolvedPeriod.start_date,
          end_date: resolvedPeriod.end_date,
          kategori: filters.kategori,
          segmen: filters.segmen,
          data_origin: filters.dataOrigin,
        },
        controller.signal
      ),
      getForecasts(controller.signal),
    ])
      .then(([dashOutcome, forecastOutcome]) => {
        if (controller.signal.aborted) return;

        if (dashOutcome.status === 'fulfilled') {
          if (dashOutcome.value?.data) setDashData(dashOutcome.value.data);
          setLastSyncedAt(new Date().toISOString());
        } else if (!isRequestCanceled(dashOutcome.reason)) {
          showToast(
            dashOutcome.reason instanceof Error
              ? dashOutcome.reason.message
              : describeError('NETWORK_ERROR').message,
            'error'
          );
        }

        if (forecastOutcome.status === 'fulfilled') {
          const loaded = dedupeForecasts(forecastOutcome.value?.data || []);
          setForecasts(loaded);
          if (loaded.length > 0) {
            setForecastCalculatedAt(new Date().toISOString());
          }
        } else if (!isRequestCanceled(forecastOutcome.reason)) {
          const apiErr = forecastOutcome.reason as ApiError;
          if (isApiError(forecastOutcome.reason)) {
            setForecastTimedOut(apiErr.code === 'AI_TIMEOUT' || apiErr.status >= 500);
          }
          if (apiErr?.status !== 404) {
            showToast(describeError(apiErr?.code || 'NETWORK_ERROR').message, 'warning');
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingDash(false);
      });

    return () => controller.abort();
  }, [
    resolvedPeriod.start_date,
    resolvedPeriod.end_date,
    filters.kategori,
    filters.segmen,
    filters.dataOrigin,
    reloadToken,
    showToast,
  ]);

  const maxTrendValue = useMemo(() => {
    const vals = (dashData.trend || []).map((t) => t.pendapatan || 0);
    return Math.max(1, ...vals);
  }, [dashData.trend]);

  const refresh = useCallback(() => setReloadToken((token) => token + 1), []);

  const setFilter = useCallback(
    <K extends keyof DashboardFilters>(key: K, value: DashboardFilters[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const setPeriodPreset = useCallback((preset: PeriodPresetKey) => {
    setFilters((prev) => ({
      ...prev,
      period: createPeriodState(preset, new Date(), prev.period),
    }));
  }, []);

  const setPeriodState = useCallback((period: PeriodFilterState) => {
    setFilters((prev) => ({ ...prev, period }));
  }, []);

  const removeChip = useCallback((key: keyof DashboardFilters) => {
    setFilters((prev) => ({
      ...prev,
      [key]: key === 'period' ? { ...DEFAULT_PERIOD_STATE } : DEFAULT_FILTERS[key],
    }));
  }, []);

  const resetFilters = useCallback(
    () => setFilters({ ...DEFAULT_FILTERS, period: { ...DEFAULT_PERIOD_STATE } }),
    []
  );

  const handleToggleInsightMode = useCallback(
    async (simulateFallback: boolean) => {
      setIsLoadingInsight(true);
      try {
        const res = await getWeeklyInsight({
          simulateFallback,
          periode: getPeriodApiLabel(resolvedPeriod),
          dataOrigin: filters.dataOrigin,
        });
        if (res?.data) {
          setInsight(res.data);
          const fallbackActive = res.data.status === 'fallback_template';
          setIsInsightFallback(fallbackActive);
          if (fallbackActive) {
            showToast(
              'Kuota AI penuh/timeout. Menampilkan Ringkasan otomatis tanpa AI.',
              'warning'
            );
          } else {
            showToast('Ringkasan mingguan AI diperbarui.', 'success', 2500);
          }
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal memuat insight mingguan.',
          'error'
        );
      } finally {
        setIsLoadingInsight(false);
      }
    },
    [resolvedPeriod, filters.dataOrigin, showToast]
  );

  const handleAskRag = useCallback(
    async (e?: FormEvent | KeyboardEvent) => {
      e?.preventDefault();
      const question = chatInput.trim();
      if (question.length < RAG_MIN_CHARS) {
        showToast(`Pertanyaan minimal ${RAG_MIN_CHARS} karakter.`, 'warning');
        return;
      }
      if (question.length > RAG_MAX_CHARS) {
        showToast(`Pertanyaan maksimal ${RAG_MAX_CHARS} karakter.`, 'warning');
        return;
      }
      if (isChatLoading) return;

      setChatMessages((prev) => [...prev, { sender: 'user', text: question }]);
      setIsChatLoading(true);
      try {
        const res = await askRagAssistant({
          question,
          periode: getPeriodApiLabel(resolvedPeriod),
        });
        const ans = res.data;
        setChatMessages((prev) => [
          ...prev,
          {
            sender: 'assistant',
            intent: ans.intent,
            text: ans.answer,
            sources: ans.sources || [],
          },
        ]);
        // Teks input baru dikosongkan setelah jawaban sukses; error/timeout mempertahankan teks.
        setChatInput('');
        if (ans.rejected) {
          showToast('Pertanyaan di luar konteks ditolak dengan sopan.', 'warning', 3000);
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi asisten. Teks pertanyaan tetap tersimpan untuk dicoba lagi.',
          'error'
        );
      } finally {
        setIsChatLoading(false);
      }
    },
    [chatInput, isChatLoading, resolvedPeriod, showToast]
  );

  const handleExportCsv = useCallback(() => {
    const rows = [
      ['Periode', 'Pendapatan', 'HPP', 'Pengeluaran Operasional'],
      ...dashData.trend.map((t) => [t.periode, t.pendapatan, t.hpp, t.pengeluaran_op]),
    ];
    const csvContent = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = resolvedPeriod.start_date
      ? `${resolvedPeriod.start_date}_${resolvedPeriod.end_date || resolvedPeriod.start_date}`
      : 'semua-periode';
    link.download = `laporan-azrya-batik-${slug}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('File CSV rekap keuangan berhasil diunduh.', 'success');
  }, [dashData.trend, resolvedPeriod, showToast]);

  const handleImport = useCallback(
    async (file: File, origin: DataOrigin): Promise<ImportResult> => {
      const res = await importTransactions(file, origin);
      // Sinkronkan halaman lain (POS/HPP) tanpa reload penuh.
      emitDataSync(['transactions']);
      setReloadToken((token) => token + 1);
      return res.data;
    },
    []
  );

  const handleToggleRagExpand = useCallback(() => {
    setIsRagExpanded((prev) => !prev);
  }, []);

  const handleRunForecast = useCallback(async () => {
    if (isRunningForecast) return;
    setIsRunningForecast(true);
    setForecastTimedOut(false);
    try {
      const res = await runForecast({
        periode: getPeriodApiLabel(resolvedPeriod),
        dataOrigin: filters.dataOrigin,
      });
      // Ganti total (bukan digabung) + dedup defensif: kartu tidak boleh menumpuk.
      setForecasts(dedupeForecasts(res.data || []));
      setForecastCalculatedAt(new Date().toISOString());
      showToast('Prediksi berhasil diperbarui.', 'success');
    } catch (err) {
      const apiErr = err as ApiError;
      if (isApiError(err)) {
        setForecastTimedOut(apiErr.code === 'AI_TIMEOUT' || apiErr.status >= 500);
      }
      showToast(describeError(apiErr?.code || 'NETWORK_ERROR').message, 'error');
    } finally {
      setIsRunningForecast(false);
    }
  }, [isRunningForecast, resolvedPeriod, filters.dataOrigin, showToast]);

  return {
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
    forecastCalculatedAt,
    maxTrendValue,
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
  };
}

