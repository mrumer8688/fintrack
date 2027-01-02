/**
 * Tiny stale-while-revalidate cache for GET responses.
 * Repeat opens render last data instantly, then refresh in the
 * background. Scoped to the signed-in user, kept in memory +
 * sessionStorage (tab session only), cleared on any mutation/logout.
 */
const memory = new Map<string, unknown>();
const PREFIX = 'fintrack_cache:';

function scope(): string {
  try {
    const raw = localStorage.getItem('fintrack_user');
    if (raw) return String((JSON.parse(raw) as { id?: string }).id ?? 'anon');
  } catch { /* ignore */ }
  return 'anon';
}

export function cacheGet<T>(path: string): T | null {
  const key = `${scope()}:${path}`;
  if (memory.has(key)) return memory.get(key) as T;
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (raw) {
      const value = JSON.parse(raw) as T;
      memory.set(key, value);
      return value;
    }
  } catch { /* private mode / quota */ }
  return null;
}

export function cacheSet(path: string, value: unknown): void {
  const key = `${scope()}:${path}`;
  memory.set(key, value);
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch { /* too large / private mode — memory cache still works */ }
}

export function cacheClear(): void {
  memory.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => sessionStorage.removeItem(k));
  } catch { /* ignore */ }
}
