import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import ToastContainer from './components/ToastContainer';

import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PosPage from './pages/PosPage';
import OcrExpensesPage from './pages/OcrExpensesPage';
import HppCalculatorPage from './pages/HppCalculatorPage';
import InventoryPage from './pages/InventoryPage';
import GuidePage from './pages/GuidePage';

function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
        <span className="font-label text-[14px] font-semibold">Memeriksa sesi login...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/pos" replace />;
  }

  return children;
}

function DefaultRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'owner' ? '/dashboard' : '/pos'} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pos"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'cashier']}>
                    <PosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/expenses/scan"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'cashier']}>
                    <OcrExpensesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/hpp-calculator"
                element={
                  <ProtectedRoute allowedRoles={['owner']}>
                    <HppCalculatorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/inventory"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'cashier']}>
                    <InventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/guide" element={<GuidePage />} />
              <Route path="*" element={<DefaultRedirect />} />
            </Routes>
            <ToastContainer />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
