import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Calculator,
  CreditCard,
  LayoutDashboard,
  Receipt,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStockAlerts } from '../../hooks/useStockAlerts';
import { ChangePasswordDialog } from '../ChangePasswordDialog';
import { ChangePasswordGate } from '../ChangePasswordGate';
import {
  PAGE_TITLES,
  resolveRouteId,
  ROUTE_ALLOWED_ROLES,
  ROUTES,
  type RouteId,
} from '../../routes/routeConfig';
import { cn } from '../../utils/cn';
import { Footer } from './Footer';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';

const MOBILE_BAR_ITEMS: ReadonlyArray<{
  id: RouteId;
  label: string;
  icon: LucideIcon;
}> = [
  { id: ROUTES.POS, label: 'Kasir', icon: CreditCard },
  { id: ROUTES.EXPENSES, label: 'Nota', icon: Receipt },
  { id: ROUTES.HPP, label: 'HPP', icon: Calculator },
  { id: ROUTES.DASHBOARD, label: 'Laporan', icon: LayoutDashboard },
];

const LOGOUT_MESSAGE = 'Anda sudah keluar dari Azrya Batik.';

interface AppShellProps {
  /** Konten eksplisit (mis. `/guide` untuk pengguna login); default memakai `<Outlet />`. */
  children?: ReactNode;
}

export function AppShell({ children }: AppShellProps = {}) {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const { user, role, isAuthenticated, mustChangePassword, logout, lockSession, switchDemoRole } =
    useAuth();
  const { data: stockAlerts } = useStockAlerts(
    isAuthenticated && role === 'owner' && !mustChangePassword
  );
  const ownerAlertCount = role === 'owner' ? stockAlerts?.total_alerts ?? 0 : 0;
  const hasCriticalStockAlert = role === 'owner' ? (stockAlerts?.critical_count ?? 0) > 0 : false;
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isBottomBarVisible, setIsBottomBarVisible] = useState(true);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsChangePasswordOpen(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    setIsBottomBarVisible(true);
    lastScrollYRef.current = window.scrollY;
  }, [location.pathname]);

  // L-04: idle timeout — owner 30 menit, cashier 2 jam; auto-lock + prompt login ulang.
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const idleMs = role === 'owner' ? 30 * 60 * 1000 : 2 * 60 * 60 * 1000;
    let timer: number | undefined;
    const reset = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void lockSession('Sesi terkunci karena tidak ada aktivitas. Silakan masuk kembali.');
      }, idleMs);
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'visibilitychange'];
    events.forEach((eventName) => window.addEventListener(eventName, reset, { passive: true }));
    reset();
    return () => {
      if (timer) window.clearTimeout(timer);
      events.forEach((eventName) => window.removeEventListener(eventName, reset));
    };
  }, [isAuthenticated, role, lockSession]);

  useEffect(() => {
    lastScrollYRef.current = window.scrollY;

    const handleScroll = () => {
      const currentY = Math.max(0, window.scrollY);
      const lastY = lastScrollYRef.current;

      if (currentY <= 40 || currentY < lastY - 8) {
        setIsBottomBarVisible(true);
        lastScrollYRef.current = currentY;
      } else if (currentY > 40 && currentY > lastY + 8) {
        setIsBottomBarVisible(false);
        lastScrollYRef.current = currentY;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const activeRoute: RouteId = resolveRouteId(location.pathname) ?? ROUTES.POS;

  const visibleMobileItems = isAuthenticated
    ? MOBILE_BAR_ITEMS.filter((item) => ROUTE_ALLOWED_ROLES[item.id].includes(role))
    : [];

  const handleNavigate = useCallback(
    (route: RouteId) => {
      routerNavigate(`/${route}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [routerNavigate]
  );

  const handleCloseMobile = useCallback(() => setIsMobileOpen(false), []);
  const handleOpenMobile = useCallback(() => setIsMobileOpen(true), []);
  const handleLogout = useCallback(() => logout(LOGOUT_MESSAGE), [logout]);
  const handleOpenStockAlerts = useCallback(() => {
    if (activeRoute === ROUTES.DASHBOARD) {
      document
        .getElementById('stock-alerts-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    routerNavigate(`/${ROUTES.DASHBOARD}#stock-alerts-panel`);
  }, [activeRoute, routerNavigate]);

  return (
    <div className="flex min-h-screen bg-canvas-50 text-forest-900">
      <ChangePasswordGate />
      <ChangePasswordDialog
        isOpen={isChangePasswordOpen && !mustChangePassword}
        onClose={() => setIsChangePasswordOpen(false)}
      />
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        isMobileOpen={isMobileOpen}
        onCloseMobile={handleCloseMobile}
        user={user}
        isAuthenticated={isAuthenticated}
        stockAlertCount={ownerAlertCount}
        hasCriticalStockAlert={hasCriticalStockAlert}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar
          activeTitle={PAGE_TITLES[activeRoute] || 'Azrya Batik'}
          onOpenMobileSidebar={handleOpenMobile}
          user={user}
          stockAlertCount={ownerAlertCount}
          hasCriticalStockAlert={hasCriticalStockAlert}
          onOpenStockAlerts={handleOpenStockAlerts}
          onSwitchRole={switchDemoRole}
          onNavigate={handleNavigate}
          onChangePassword={() => setIsChangePasswordOpen(true)}
          onLogout={handleLogout}
        />

        <main className={cn('flex-1', visibleMobileItems.length > 0 ? 'pb-20 lg:pb-8' : 'pb-8')}>
          {children ?? <Outlet />}
        </main>

        <Footer className={visibleMobileItems.length > 0 ? 'mb-16 lg:mb-0' : ''} />

        {visibleMobileItems.length > 0 ? (
          <nav
            aria-label="Navigasi cepat seluler"
            className={cn(
              'fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-soga-600/30 bg-canvas-50/95 px-2 py-1.5 backdrop-blur transition-transform duration-300 ease-out lg:hidden',
              isBottomBarVisible ? 'translate-y-0' : 'pointer-events-none translate-y-full'
            )}
          >
            {visibleMobileItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeRoute === item.id ||
                (item.id === ROUTES.POS && activeRoute === ROUTES.POS_HISTORY);
              const showMobileAlert =
                role === 'owner' && item.id === ROUTES.DASHBOARD && ownerAlertCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative flex min-h-11 min-w-16 flex-col items-center justify-center rounded-xl px-2 py-1 text-[11px] font-semibold transition-colors',
                    isActive
                      ? 'bg-forest-900 text-canvas-50'
                      : 'text-forest-800 hover:bg-canvas-100'
                  )}
                >
                  <Icon className="mb-0.5 h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                  {showMobileAlert ? (
                    <span
                      aria-label={`${ownerAlertCount} bahan stok menipis atau habis`}
                      className={cn(
                        'absolute right-1.5 top-1 flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-4 tabular-nums',
                        hasCriticalStockAlert
                          ? 'bg-danger-600 text-white'
                          : 'bg-warning-400 text-forest-900'
                      )}
                    >
                      {ownerAlertCount > 99 ? '99+' : ownerAlertCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
