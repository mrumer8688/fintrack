import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from '../lib/api';
import { cacheClear } from '../lib/cache';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  currency: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string, currency: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const TOKEN_KEY = 'fintrack_token';
const USER_KEY = 'fintrack_user';

function cachedUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch { return null; }
}
function storeUser(user: AuthUser | null) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch { /* private mode */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Cached user (same device) renders the shell instantly on repeat
  // opens; /auth/me still validates the session in the background.
  const [user, setUser] = useState<AuthUser | null>(() =>
    typeof localStorage !== 'undefined' && localStorage.getItem(TOKEN_KEY) ? cachedUser() : null);
  const [loading, setLoading] = useState(() => !user);

  // Restore the session on page load if a token is stored.
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setLoading(false);
      return;
    }
    api<{ user: AuthUser }>('/auth/me')
      .then(({ user }) => { setUser(user); storeUser(user); })
      .catch(() => { localStorage.removeItem(TOKEN_KEY); storeUser(null); cacheClear(); setUser(null); })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { token, user } = await api<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem(TOKEN_KEY, token);
    storeUser(user);
    setUser(user);
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string, currency: string) => {
    const { token, user } = await api<{ token: string; user: AuthUser }>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, currency }),
    });
    localStorage.setItem(TOKEN_KEY, token);
    storeUser(user);
    setUser(user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Token is discarded locally either way.
    }
    localStorage.removeItem(TOKEN_KEY);
    storeUser(null);
    cacheClear();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
