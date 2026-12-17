import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DATA_SYNC_EVENT,
  type DataSyncDomain,
  type DataSyncEventDetail,
} from '../features/inventory/dataSync';
import type { ExtendedErrorCode } from '../lib/errors';
import { isApiError, isRequestCanceled } from '../services/apiClient';
import { fetchStockAlerts, type StockAlertsResponse } from '../services/materialAlertsService';

const RELEVANT_DOMAINS: ReadonlySet<DataSyncDomain> = new Set([
  'materials',
  'expenses',
  'inventory',
  'dashboard',
]);
const SYNC_DEBOUNCE_MS = 250;

export interface UseStockAlertsResult {
  data: StockAlertsResponse | null;
  isLoading: boolean;
  isRefreshing: boolean;
  errorCode: ExtendedErrorCode | null;
  reload: () => void;
}

/**
 * UC-F05: memuat notifikasi stok bahan menipis/habis khusus Pemilik (`enabled=true`),
 * dan otomatis ter-refresh lewat event `azrya:data-sync` (`materials`, `expenses`, `inventory`)
 * serta saat tab aktif kembali (USE_CASE §7.3).
 */
export function useStockAlerts(enabled: boolean): UseStockAlertsResult {
  const [data, setData] = useState<StockAlertsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorCode, setErrorCode] = useState<ExtendedErrorCode | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);
  const hasLoadedRef = useRef<boolean>(false);

  const reload = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      hasLoadedRef.current = false;
      setData(null);
      setIsLoading(false);
      setIsRefreshing(false);
      setErrorCode(null);
      return undefined;
    }

    const controller = new AbortController();
    if (!hasLoadedRef.current) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setErrorCode(null);

    fetchStockAlerts(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        hasLoadedRef.current = true;
        setData(result);
        setErrorCode(null);
      })
      .catch((err) => {
        if (controller.signal.aborted || isRequestCanceled(err)) return;
        const code: ExtendedErrorCode = isApiError(err)
          ? (err.code as ExtendedErrorCode)
          : 'NETWORK_ERROR';
        setErrorCode(code);
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setIsLoading(false);
        setIsRefreshing(false);
      });

    return () => controller.abort();
  }, [enabled, reloadToken]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    let timer: number | undefined;
    const scheduleRefresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setReloadToken((prev) => prev + 1);
      }, SYNC_DEBOUNCE_MS);
    };

    const handleDataSync = (event: Event) => {
      const detail = (event as CustomEvent<DataSyncEventDetail>).detail;
      const domains = Array.isArray(detail?.domains) ? detail.domains : [];
      if (domains.some((domain) => RELEVANT_DOMAINS.has(domain))) {
        scheduleRefresh();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh();
      }
    };

    window.addEventListener(DATA_SYNC_EVENT, handleDataSync);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(DATA_SYNC_EVENT, handleDataSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled]);

  return { data, isLoading, isRefreshing, errorCode, reload };
}
