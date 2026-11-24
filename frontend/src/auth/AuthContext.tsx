'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, refreshAccessToken, setAccessToken, setSessionExpiredHandler } from '../api/client';

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  totpEnabled?: boolean;
}

export type LoginResult =
  | { require2fa: false; user: User }
  | { require2fa: true; tempToken: string; user: User };

interface SessionResponse {
  accessToken: string;
  user: User;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, totpCode?: string) => Promise<LoginResult>;
  verify2fa: (tempToken: string, totpCode: string) => Promise<User>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  establishSession: (session: SessionResponse) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const applySession = (data: SessionResponse) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  };

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null));
    let active = true;

    (async () => {
      try {
        await refreshAccessToken();
        const { data } = await api.get<User>('/auth/me');
        if (active) setUser(data);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Idle-session auto-logout (30 minutes of inactivity)
  useEffect(() => {
    if (!user) return;

    const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
    let lastActivity = Date.now();

    const updateActivity = () => {
      lastActivity = Date.now();
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, updateActivity, { passive: true }));

    const checkInterval = setInterval(() => {
      if (Date.now() - lastActivity > IDLE_TIMEOUT_MS) {
        console.warn('Session expired due to 30 minutes of inactivity.');
        logout();
      }
    }, 20000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, updateActivity));
      clearInterval(checkInterval);
    };
  }, [user]);

  const login = async (email: string, password: string, totpCode?: string): Promise<LoginResult> => {
    const { data } = await api.post<any>('/auth/login', { email, password, totpCode });
    if (data.require2fa) {
      return { require2fa: true, tempToken: data.tempToken, user: data.user };
    }
    applySession(data);
    return { require2fa: false, user: data.user };
  };

  const verify2fa = async (tempToken: string, totpCode: string): Promise<User> => {
    const { data } = await api.post<SessionResponse>('/auth/2fa/verify-login', { tempToken, totpCode });
    applySession(data);
    return data.user;
  };

  const signup = async (name: string, email: string, password: string) => {
    const { data } = await api.post<SessionResponse>('/auth/signup', { name, email, password });
    applySession(data);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  const logoutAll = async () => {
    try {
      await api.post('/auth/logout-all');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const { data } = await api.post<SessionResponse>('/auth/change-password', {
      currentPassword,
      newPassword,
    });
    applySession(data);
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      login,
      verify2fa,
      signup,
      establishSession: applySession,
      logout,
      logoutAll,
      changePassword,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
