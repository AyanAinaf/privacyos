import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AuthGate } from './pages/AuthGate';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminConsents } from './pages/admin/AdminConsents';
import { AdminErasure } from './pages/admin/AdminErasure';
import { AdminRetention } from './pages/admin/AdminRetention';
import { AdminBreach } from './pages/admin/AdminBreach';
import { AdminAuditLogs } from './pages/admin/AdminAuditLogs';
import { UserPortal } from './pages/portal/UserPortal';

function RequireAuth({
  role,
  children,
}: {
  role?: 'ADMIN' | 'USER';
  children: ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3EEE8] text-xs font-medium text-[#5E645F]">
        Loading PrivacyOS...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  if (role === 'ADMIN' && user.role !== 'ADMIN') {
    return <Navigate to="/portal" replace />;
  }

  return <>{children}</>;
}

function HomeRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3EEE8] text-xs font-medium text-[#5E645F]">
        Loading PrivacyOS...
      </div>
    );
  }
  if (user) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/portal'} replace />;
  }
  return <AuthGate />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<HomeRoute />} />
              <Route
                path="/admin"
                element={
                  <RequireAuth role="ADMIN">
                    <AdminOverview />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/consents"
                element={
                  <RequireAuth role="ADMIN">
                    <AdminConsents />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/erasure"
                element={
                  <RequireAuth role="ADMIN">
                    <AdminErasure />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/retention"
                element={
                  <RequireAuth role="ADMIN">
                    <AdminRetention />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/breach"
                element={
                  <RequireAuth role="ADMIN">
                    <AdminBreach />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/audit"
                element={
                  <RequireAuth role="ADMIN">
                    <AdminAuditLogs />
                  </RequireAuth>
                }
              />
              <Route
                path="/portal"
                element={
                  <RequireAuth>
                    <UserPortal />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
