import { useCallback, useEffect, useState } from 'react';
import { isRequestCanceled } from '../../services/apiClient';
import { getDictionary, type DictionaryPayload } from '../../services/masterDataService';

export function useDictionary() {
  const [data, setData] = useState<DictionaryPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    getDictionary(controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) setData(payload);
      })
      .catch((err) => {
        if (controller.signal.aborted || isRequestCanceled(err)) return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  return { data, isLoading, error, reload };
}
