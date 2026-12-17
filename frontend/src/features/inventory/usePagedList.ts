import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRequestCanceled } from '../../services/apiClient';
import type { ListParams, Paged } from '../../services/masterDataService';
import type { Pagination } from '../../types/api';

export type PagedFetcher<T> = (params: ListParams, signal: AbortSignal) => Promise<Paged<T>>;

const EMPTY_PAGINATION: Pagination = { page: 1, limit: 50, total: 0, total_pages: 0 };

/** Fetch list berpaginasi + status loading/error + reload (11 states §7.1). */
export function usePagedList<T>(fetcher: PagedFetcher<T>, params: ListParams) {
  const [items, setItems] = useState<T[]>([]);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const paramsKey = useMemo(() => JSON.stringify(params), [params]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    fetcherRef
      .current(paramsRef.current, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems(result.items);
        setPagination(result.pagination);
      })
      .catch((err) => {
        if (controller.signal.aborted || isRequestCanceled(err)) return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [paramsKey, reloadKey]);

  return { items, pagination, isLoading, error, reload, setItems };
}
