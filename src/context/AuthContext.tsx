import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiRequest, setAuthToken } from '../api';
import type { AuthStatus, AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  adminConfigured: boolean;
  adminSource: 'ENV' | 'CLAIMED' | 'UNCONFIGURED';
  loading: boolean;
  refreshStatus: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  claimAdmin: (password: string) => Promise<AuthUser>;
  enterDemoUser: () => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [adminConfigured, setAdminConfigured] = useState(true);
  const [adminSource, setAdminSource] = useState<'ENV' | 'CLAIMED' | 'UNCONFIGURED'>('UNCONFIGURED');
  const [loading, setLoading] = useState(true);

  const refreshStatus = useCallback(async () => {
    try {
      const status = await apiRequest<AuthStatus>('/api/auth/status');
      setAdminConfigured(status.adminConfigured);
      setAdminSource(status.adminSource);
      setUser(status.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const claimAdmin = useCallback(async (password: string) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    setAdminConfigured(true);
    setAdminSource('CLAIMED');
    return res.user;
  }, []);

  const enterDemoUser = useCallback(async () => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-user', {
      method: 'POST',
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAuthToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        adminConfigured,
        adminSource,
        loading,
        refreshStatus,
        login,
        claimAdmin,
        enterDemoUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
