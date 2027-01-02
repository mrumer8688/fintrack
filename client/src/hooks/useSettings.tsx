import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from '../lib/api';
import { cacheGet, cacheSet } from '../lib/cache';
import { money } from '../lib/format';
import type { Settings } from '../lib/types';
import { useAuth } from './useAuth';

interface SettingsValue {
  settings: Settings | null;
  currency: string;
  fmt: (amount: number) => string;
  update: (patch: Partial<Settings>) => Promise<Settings>;
  reload: () => Promise<void>;
}
const Ctx = createContext<SettingsValue | null>(null);

function applyTheme(theme?: string) {
  if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('fintrack_theme', theme === 'dark' ? 'dark' : 'light'); } catch { /* private mode */ }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<Settings | null>(() => cacheGet<Settings>('/settings'));

  const reload = useCallback(async () => {
    try {
      const { settings: s } = await api<{ settings: Settings }>('/settings');
      cacheSet('/settings', s);
      setSettings(s);
      applyTheme(s.theme);
    } catch { /* shell still works with defaults */ }
  }, []);

  useEffect(() => {
    try { applyTheme(localStorage.getItem('fintrack_theme') ?? 'light'); } catch { /* ignore */ }
    void reload();
  }, [reload]);
  useEffect(() => () => applyTheme('light'), []);

  const update = useCallback(async (patch: Partial<Settings>) => {
    const { settings: s } = await api<{ settings: Settings }>('/settings', {
      method: 'PATCH', body: JSON.stringify(patch),
    });
    cacheSet('/settings', s);
    setSettings(s);
    applyTheme(s.theme);
    return s;
  }, []);

  const currency = settings?.currency ?? user?.currency ?? 'PKR';
  const fmt = useCallback((amount: number) => money(amount, currency), [currency]);
  return <Ctx.Provider value={{ settings, currency, fmt, update, reload }}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
