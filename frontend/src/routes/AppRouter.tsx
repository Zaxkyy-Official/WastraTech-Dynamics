import { lazy, Suspense, useCallback, useEffect, type ReactNode } from 'react';
import {
  BrowserRouter,
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { KpiSkeletonGrid, TableSkeleton } from '../components/ui/Skeleton';
import { ToastContainer } from '../components/ui/Toast';
import { STORAGE_KEYS } from '../constants';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { checkApiHealth } from '../services/dashboardService';
import { ProtectedRoute } from './ProtectedRoute';
import {
  resolveRouteId,
  ROUTE_ALLOWED_ROLES,
  ROUTES,
  VALID_ROUTES,
  type RouteId,
} from './routeConfig';

const PosPage = lazy(() => import('../pages/PosPage'));
const PosHistoryPage = lazy(() => import('../pages/PosHistoryPage'));
const ExpensesOcrPage = lazy(() => import('../pages/ExpensesOcrPage'));
const InventoryPage = lazy(() => import('../pages/InventoryPage'));
const HppCalculatorPage = lazy(() => import('../pages/HppCalculatorPage'));
const DashboardAiPage = lazy(() => import('../pages/DashboardAiPage'));
const UsersPage = lazy(() => import('../pages/UsersPage'));
const LoginPage = lazy(() => import('../pages/LoginPage'));
const GuidePage = lazy(() => import('../pages/GuidePage'));

function isStaticHtmlHost(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, port, pathname } = window.location;
  const numericPort = Number(port);
  return (
    protocol === 'file:' ||
    pathname.endsWith('.html') ||
    (numericPort >= 5500 && numericPort <= 5510)
  );
}

function getInitialRoutePath(): string {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEYS.LAST_ROUTE) as RouteId | null;
    if (
      saved &&
      VALID_ROUTES.includes(saved) &&
      saved !== ROUTES.LOGIN &&
      saved !== ROUTES.GUIDE
    ) {
      return `/${saved}`;
    }
  } catch {
    // Abaikan jika sessionStorage dibatasi
  }
  return `/${ROUTES.POS}`;
}

function PageSuspenseFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <KpiSkeletonGrid />
      <TableSkeleton rows={4} />
    </div>
  );
}

function RouterProviderWrapper({ children }: { children: ReactNode }) {
  const futureFlags = {
    v7_startTransition: true,
    v7_relativeSplatPath: true,
  };

  if (isStaticHtmlHost()) {
    return <HashRouter future={futureFlags}>{children}</HashRouter>;
  }

  return <BrowserRouter future={futureFlags}>{children}</BrowserRouter>;
}

function LoginRouteView() {
  const { user, isAuthenticated, isAuthLoading } = useAuth();

  if (!isAuthLoading && isAuthenticated && user) {
    const homePath = user.role === 'cashier' ? `/${ROUTES.POS}` : `/${ROUTES.DASHBOARD}`;
    return <Navigate to={homePath} replace />;
  }

  return <LoginPage />;
}

/**
 * `/guide` publik: pengguna login melihat panduan di dalam `AppShell`,
 * pengguna anonim mendapat kanvas bersih + tombol kembali ke `/login`.
 */
function GuideRouteView() {
  const { isAuthenticated, isAuthLoading } = useAuth();

  if (isAuthLoading) return <PageSuspenseFallback />;
  if (isAuthenticated) {
    return (
      <AppShell>
        <GuidePage />
      </AppShell>
    );
  }
  return <PublicGuideLayout />;
}

function PublicGuideLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas-50 text-forest-900">
      <header className="border-b border-soga-600/25 bg-canvas-100/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <p className="font-display text-sm font-semibold tracking-wide text-forest-900">
            AZRYA BATIK <span className="font-normal text-forest-800/70">· Panduan Pengguna</span>
          </p>
          <Link
            to={`/${ROUTES.LOGIN}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-soga-600/50 bg-white px-3 py-1.5 text-xs font-semibold text-forest-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali ke Masuk
          </Link>
        </div>
      </header>
      <main className="flex-1">
        <GuidePage />
      </main>
    </div>
  );
}

function AzryaRouterShell() {
  const location = useLocation();
  const routerNavigate = useNavigate();

  const matchedRoute = resolveRouteId(location.pathname);
  const defaultPath = getInitialRoutePath();

  const handleRequireLoginRedirect = useCallback(() => {
    routerNavigate(`/${ROUTES.LOGIN}`);
  }, [routerNavigate]);

  // Simpan rute aktif agar saat halaman di-refresh tetap sinkron
  useEffect(() => {
    if (!matchedRoute) return;
    try {
      sessionStorage.setItem(STORAGE_KEYS.LAST_ROUTE, matchedRoute);
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }
  }, [matchedRoute]);

  // Warm-up health check saat inisialisasi sesi untuk mitigasi cold start
  useEffect(() => {
    const controller = new AbortController();
    checkApiHealth(controller.signal);
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <AuthProvider onRequireLoginRedirect={handleRequireLoginRedirect}>
      <Suspense fallback={<PageSuspenseFallback />}>
        <Routes>
          {/* Route mandiri: tanpa Sidebar/Navbar/Footer workspace. */}
          <Route path={`/${ROUTES.LOGIN}`} element={<LoginRouteView />} />
          <Route path={`/${ROUTES.GUIDE}`} element={<GuideRouteView />} />

          <Route element={<AppShell />}>
            <Route path="/" element={<Navigate to={defaultPath} replace />} />
            <Route path="/index.html" element={<Navigate to={defaultPath} replace />} />

            <Route
              element={<ProtectedRoute allowedRoles={ROUTE_ALLOWED_ROLES[ROUTES.POS]} />}
            >
              <Route path={`/${ROUTES.POS}`} element={<PosPage />} />
              <Route path={`/${ROUTES.POS_HISTORY}`} element={<PosHistoryPage />} />
              <Route path={`/${ROUTES.EXPENSES}`} element={<ExpensesOcrPage />} />
              <Route path={`/${ROUTES.EXPENSES}/scan`} element={<ExpensesOcrPage />} />
            </Route>

            <Route
              element={<ProtectedRoute allowedRoles={ROUTE_ALLOWED_ROLES[ROUTES.INVENTORY]} />}
            >
              <Route path={`/${ROUTES.INVENTORY}`} element={<InventoryPage />} />
            </Route>

            <Route
              element={<ProtectedRoute allowedRoles={ROUTE_ALLOWED_ROLES[ROUTES.HPP]} />}
            >
              <Route path={`/${ROUTES.HPP}`} element={<HppCalculatorPage />} />
              <Route path={`/${ROUTES.DASHBOARD}`} element={<DashboardAiPage />} />
            </Route>

            <Route
              element={<ProtectedRoute allowedRoles={ROUTE_ALLOWED_ROLES[ROUTES.USERS]} />}
            >
              <Route path={`/${ROUTES.USERS}`} element={<UsersPage />} />
            </Route>

            <Route path="*" element={<Navigate to={`/${ROUTES.POS}`} replace />} />
          </Route>
        </Routes>
      </Suspense>
      <ToastContainer />
    </AuthProvider>
  );
}

export function AppRouter() {
  return (
    <RouterProviderWrapper>
      <ErrorBoundary>
        <AzryaRouterShell />
      </ErrorBoundary>
    </RouterProviderWrapper>
  );
}
