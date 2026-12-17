import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoginBrandPanel } from '../features/auth/LoginBrandPanel';
import { LoginFooter } from '../features/auth/LoginFooter';
import { LoginFormCard } from '../features/auth/LoginFormCard';
import { BatikOrnamentStrip } from '../features/auth/BatikOrnamentStrip';
import { ROUTES } from '../routes/routeConfig';
import { consumeSessionExpired } from '../services/apiClient';

/**
 * Halaman `/login` mandiri: kanvas penuh tanpa Sidebar/Navbar/Footer workspace.
 * Seluruh logika sesi (cookie + CSRF, 429, 401) tetap di `useAuth` & `LoginFormCard`.
 */
export function LoginPage() {
  const navigate = useNavigate();
  const [showSessionExpired, setShowSessionExpired] = useState(false);

  // Banner `E-SESSION` sekali pakai setelah redirect dari interceptor 401 (UC-A03).
  useEffect(() => {
    if (consumeSessionExpired()) setShowSessionExpired(true);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-canvas-50 text-forest-900">
      <BatikOrnamentStrip />

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-soga-600/40 bg-white shadow-elevated">
          <div className="grid grid-cols-1 md:grid-cols-12">
            <LoginBrandPanel />
            <LoginFormCard
              showSessionExpired={showSessionExpired}
              onDismissSessionExpired={() => setShowSessionExpired(false)}
              onLoggedIn={(role) =>
                navigate(role === 'cashier' ? `/${ROUTES.POS}` : `/${ROUTES.DASHBOARD}`)
              }
            />
          </div>
        </div>
      </main>

      <LoginFooter />
    </div>
  );
}

export default LoginPage;
