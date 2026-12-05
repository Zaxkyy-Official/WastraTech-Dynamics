import { useEffect, useRef } from 'react';

const SYNC_EVENT = 'azrya:data-updated';
const STORAGE_KEY = 'azrya_last_sync';

// Memicu sinkronisasi otomatis antar-halaman maupun antar-tab browser setelah mutasi database
export function emitDataUpdated(domain, detail = {}) {
  const payload = { domain, ts: Date.now(), ...detail };
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: payload }));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (_) {
    // Abaikan kuota/mode privat storage agar alur simpan utama tidak terganggu
  }
}

export function useDataSync(domains, onRefresh) {
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;
  const domainKey = Array.isArray(domains) ? domains.join('|') : '';

  useEffect(() => {
    const allowed = new Set(domainKey.split('|').filter(Boolean));
    let debounceTimer = null;

    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (callbackRef.current) callbackRef.current();
      }, 250);
    };

    const handleCustom = (event) => {
      const dom = event?.detail?.domain;
      if (allowed.size === 0 || !dom || allowed.has(dom)) {
        triggerRefresh();
      }
    };

    const handleStorage = (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue);
        if (allowed.size === 0 || !parsed?.domain || allowed.has(parsed.domain)) {
          triggerRefresh();
        }
      } catch (_) {
        triggerRefresh();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };

    window.addEventListener(SYNC_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener(SYNC_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [domainKey]);
}
