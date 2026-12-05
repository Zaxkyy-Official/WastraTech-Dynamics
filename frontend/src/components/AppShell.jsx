import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import api from '../lib/api';
import LogoMark from './LogoMark';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard & AI', icon: 'dashboard', roles: ['owner'] },
  { to: '/pos', label: 'POS Penjualan', icon: 'point_of_sale', roles: ['owner', 'cashier'] },
  { to: '/expenses/scan', label: 'OCR Nota Belanja', icon: 'receipt_long', roles: ['owner', 'cashier'] },
  { to: '/hpp-calculator', label: 'Kalkulator HPP', icon: 'calculate', roles: ['owner'] },
  { to: '/inventory', label: 'Master & Kamus Data', icon: 'inventory_2', roles: ['owner', 'cashier'] },
  { to: '/guide', label: 'Panduan Pengguna', icon: 'menu_book', roles: ['owner', 'cashier'] },
];

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dbLabel, setDbLabel] = useState('Memeriksa DB...');

  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(user?.role || 'cashier'));

  useEffect(() => {
    let active = true;
    api
      .get('/health')
      .then((res) => {
        if (active) {
          setDbLabel(`${res.data?.data?.engine || 'Database'} | Tersinkron`);
        }
      })
      .catch(() => {
        if (active) setDbLabel('Koneksi DB terputus');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Mobile Top Bar */}
      <header className="lg:hidden bg-deep-forest text-on-deep-forest px-4 py-3 flex items-center justify-between sticky top-0 z-30 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <LogoMark size="sm" />
          <div className="flex flex-col min-w-0">
            <span className="font-headline text-[15px] font-semibold leading-tight truncate">
              AZRYA BATIK
            </span>
            <span className="font-body text-[12px] text-white/70 truncate">
              {user?.nama || 'Azrya Batik'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="min-h-[44px] min-w-[44px] rounded bg-deep-emerald/90 border border-white/10 text-on-deep-emerald flex items-center justify-center hover:bg-deep-emerald transition-colors duration-state-change ease-azrya"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="min-h-[44px] px-3 rounded bg-deep-emerald/90 border border-white/10 text-on-deep-emerald inline-flex items-center gap-1.5 font-label text-[13px] font-medium hover:bg-deep-emerald transition-colors duration-state-change ease-azrya"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
            <span>Menu</span>
          </button>
        </div>
      </header>

      {/* Mobile Collapsible Drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Navigasi Mobile"
          className="lg:hidden sticky top-[69px] z-20 shadow-lg bg-deep-forest text-on-deep-forest px-4 py-3 border-b border-white/10 flex flex-col gap-1 animate-tab-panel"
        >
          {allowedNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded font-label text-[13.5px] font-medium transition-colors duration-state-change ease-azrya ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-white/75 hover:bg-deep-emerald/80 hover:text-on-deep-emerald'
                }`
              }
            >
              <span className="material-symbols-outlined text-[18px] w-5 text-center shrink-0" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
          <div className="mt-2 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-[12px] text-white/70">
            <span className="truncate">{dbLabel}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded bg-deep-emerald border border-white/10 text-on-deep-emerald font-medium"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">logout</span>
              <span>Keluar</span>
            </button>
          </div>
        </nav>
      )}

      {/* Desktop Fixed Sidebar (selalu 100vh menempel di kiri; hanya area konten kanan yang scroll) */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:w-64 lg:h-screen bg-deep-forest text-on-deep-forest p-4 border-r border-white/10 overflow-y-auto">
        <div className="flex flex-col gap-5 shrink-0">
          <div className="flex items-center gap-3 px-1 pb-3 border-b border-white/10">
            <LogoMark size="sm" />
            <div className="flex flex-col">
              <span className="font-headline text-[16px] font-semibold tracking-tight text-on-deep-forest">
                AZRYA BATIK
              </span>
              <span className="font-mono text-[11.5px] text-white/70">
                Keuangan &amp; HPP ERP
              </span>
            </div>
          </div>

          <nav className="flex flex-col gap-1" aria-label="Navigasi Utama">
            {allowedNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded font-label text-[13.5px] font-medium transition-colors duration-state-change ease-azrya ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                      : 'text-white/75 hover:bg-deep-emerald/70 hover:text-on-deep-emerald'
                  }`
                }
              >
                <span className="material-symbols-outlined text-[18px] w-5 text-center shrink-0" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3 pt-4 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="min-h-[44px] w-full flex items-center justify-between px-3 py-2 rounded bg-deep-emerald/60 hover:bg-deep-emerald text-on-deep-emerald font-label text-[13px] font-medium border border-white/10 transition-colors duration-state-change ease-azrya"
          >
            <span>{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          <div className="rounded-md bg-deep-emerald/75 p-3.5 flex flex-col gap-2.5 border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-[13px] font-semibold text-on-deep-emerald truncate">
                {user?.nama || 'Pengguna'}
              </span>
              <span className="px-2 py-0.5 rounded bg-light-primary/80 border border-white/15 text-light-on-primary font-mono text-[11px] font-medium shrink-0">
                {user?.role === 'owner' ? 'Pemilik' : 'Kasir'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-white/70">
              <span className="material-symbols-outlined text-[15px] shrink-0" aria-hidden="true">
                cloud_done
              </span>
              <span className="font-body text-[12px] truncate">{dbLabel}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[44px] -mx-1 px-2 rounded inline-flex items-center gap-2 font-label text-[13px] font-medium text-white/75 hover:bg-white/5 hover:text-on-deep-forest border-t border-white/10 text-left transition-colors duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">logout</span>
              <span>Keluar Sesi</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area offset kanan sidebar tetap; hanya area konten terang yang scroll */}
      <div className="lg:pl-64 min-h-screen flex flex-col">
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 flex flex-col gap-6 max-w-[1440px] mx-auto w-full animate-page-enter">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Quick Nav */}
      <nav
        aria-label="Navigasi Cepat Bawah"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-deep-forest text-on-deep-forest border-t border-white/10 grid grid-cols-4 gap-1 px-2 py-1.5"
      >
        {allowedNav.slice(0, 4).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `min-h-[44px] flex flex-col items-center justify-center rounded px-1 py-1 text-[11.5px] font-medium transition-colors duration-state-change ease-azrya ${
                isActive ? 'bg-light-primary text-light-on-primary' : 'text-white/75 hover:text-on-deep-forest'
              }`
            }
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {item.icon}
            </span>
            <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
