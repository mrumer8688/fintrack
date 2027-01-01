import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

export function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      const res = await api<T>(path);
      if (seq.current === my) { setData(res); setError(null); }
    } catch (e) {
      if (seq.current === my) setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      if (seq.current === my) setLoading(false);
    }
  }, [path]);

  useEffect(() => { void reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}
