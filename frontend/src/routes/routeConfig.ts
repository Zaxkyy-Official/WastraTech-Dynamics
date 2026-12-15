import type { UserRole } from '../types';

export const ROUTES = {
  POS: 'pos',
  POS_HISTORY: 'pos/history',
  EXPENSES: 'expenses',
  INVENTORY: 'inventory',
  HPP: 'hpp',
  DASHBOARD: 'dashboard',
  USERS: 'users',
  GUIDE: 'guide',
  LOGIN: 'login',
} as const;

export type RouteId = (typeof ROUTES)[keyof typeof ROUTES];

export const VALID_ROUTES: readonly RouteId[] = Object.values(ROUTES);

export const PAGE_TITLES: Record<RouteId, string> = {
  [ROUTES.LOGIN]: 'Masuk',
  [ROUTES.POS]: 'Kasir',
  [ROUTES.POS_HISTORY]: 'Riwayat Transaksi',
  [ROUTES.EXPENSES]: 'Nota Belanja',
  [ROUTES.INVENTORY]: 'Master & Kamus Data',
  [ROUTES.HPP]: 'Kalkulator HPP',
  [ROUTES.DASHBOARD]: 'Laporan',
  [ROUTES.USERS]: 'Kelola Pengguna',
  [ROUTES.GUIDE]: 'Panduan Pengguna',
};

export const ROUTE_ALLOWED_ROLES: Record<RouteId, readonly UserRole[]> = {
  [ROUTES.POS]: ['owner', 'cashier'],
  [ROUTES.POS_HISTORY]: ['owner', 'cashier'],
  [ROUTES.EXPENSES]: ['owner', 'cashier'],
  [ROUTES.INVENTORY]: ['owner', 'cashier'],
  [ROUTES.HPP]: ['owner'],
  [ROUTES.DASHBOARD]: ['owner'],
  [ROUTES.USERS]: ['owner'],
  [ROUTES.GUIDE]: ['owner', 'cashier', 'guest'],
  [ROUTES.LOGIN]: ['owner', 'cashier', 'guest'],
};

export function resolveRouteId(pathname: string): RouteId | null {
  const cleaned = pathname.replace(/^\/+|\/+$/g, '');
  if (!cleaned) return null;
  if (cleaned === ROUTES.POS_HISTORY || cleaned.startsWith(`${ROUTES.POS_HISTORY}/`)) {
    return ROUTES.POS_HISTORY;
  }
  const first = cleaned.split('/')[0] as RouteId;
  return VALID_ROUTES.includes(first) ? first : null;
}
