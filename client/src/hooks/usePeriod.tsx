import { createContext, useCallback, useContext, useState, ReactNode } from 'react';
import { DEFAULT_PERIOD, isPeriodId, periodLabel, PeriodId } from '../lib/period';

interface PeriodValue {
  period: PeriodId;
  label: string;
  setPeriod: (id: PeriodId) => void;
}

const Ctx = createContext<PeriodValue | null>(null);
const STORAGE_KEY = 'fintrack_period';

function initialPeriod(): PeriodId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isPeriodId(saved)) return saved;
  } catch { /* private mode */ }
  return DEFAULT_PERIOD;
}

/** One period for the whole app shell: topbar pill, dashboard, reports. */
export function PeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriodState] = useState<PeriodId>(initialPeriod);

  const setPeriod = useCallback((id: PeriodId) => {
    setPeriodState(id);
    try { localStorage.setItem(STORAGE_KEY, id); } catch { /* private mode */ }
  }, []);

  return (
    <Ctx.Provider value={{ period, label: periodLabel(period), setPeriod }}>
      {children}
    </Ctx.Provider>
  );
}

export function usePeriod(): PeriodValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePeriod must be used inside PeriodProvider');
  return ctx;
}
