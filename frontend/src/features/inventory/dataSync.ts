export type DataSyncDomain =
  | 'products'
  | 'materials'
  | 'inventory'
  | 'expenses'
  | 'hpp'
  | 'transactions'
  | 'dashboard';

export interface DataSyncEventDetail {
  domains: DataSyncDomain[];
  at: number;
}

export const DATA_SYNC_EVENT = 'azrya:data-sync';

/** Sinkronisasi lintas halaman tanpa reload (USE_CASE §7.3 butir 2). */
export function emitDataSync(domains: DataSyncDomain[]): void {
  if (typeof window === 'undefined') return;
  const detail: DataSyncEventDetail = { domains, at: Date.now() };
  window.dispatchEvent(new CustomEvent<DataSyncEventDetail>(DATA_SYNC_EVENT, { detail }));
}
