import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { cacheGet, cacheSet } from '../lib/cache';

/**
 * Fetch with stale-while-revalidate: cached data (same tab session)
 * renders instantly on repeat opens, fresh data replaces it in the
 * background. First-ever load behaves exactly as before.
 */
export function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(() => (path ? cacheGet<T>(path) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path && !data);
  const seq = useRef(0);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    const current = pathRef.current;
    if (!current) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      const res = await api<T>(current);
      cacheSet(current, res);
      if (seq.current === my) { setData(res); setError(null); }
    } catch (e) {
      if (seq.current === my) setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      if (seq.current === my) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Path changed (e.g. period/filter): show its cache instantly if any.
    if (path) {
      const cached = cacheGet<T>(path);
      if (cached) { setData(cached); setError(null); }
    }
    void reload();
  }, [path, reload]);

  return { data, error, loading, reload, setData };
}
