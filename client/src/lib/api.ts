import { cacheClear } from './cache';

export const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');

/** Download a CSV export (authenticated fetch -> blob -> browser download). */
export async function downloadCsv(path = '/reports/export.csv', filename = 'fintrack-transactions.csv'): Promise<void> {
  const token = localStorage.getItem('fintrack_token');
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    const err = new Error('Could not reach the server. Please check your connection and try again.') as ApiError;
    err.status = 0;
    throw err;
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    const err = new Error(data.message ?? 'Export failed. Please try again.') as ApiError;
    err.status = res.status;
    throw err;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  code?: string;
  httpStatus?: number;
  providerStatus?: string;
}

export interface ApiOptions extends RequestInit {
  /** Abort the fetch after this many ms (status 0 error). Default: none. */
  timeoutMs?: number;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { timeoutMs, ...init } = options;
  const token = localStorage.getItem('fintrack_token');
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: init.signal ?? (timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    const err = new Error('Could not reach the server. Please check your connection and try again.') as ApiError;
    err.status = 0;
    err.code = 'NETWORK';
    throw err;
  }
  const data = (await res.json().catch(() => ({}))) as { message?: string; fields?: Record<string, string>; code?: string; httpStatus?: number; providerStatus?: string };
  if (!res.ok) {
    const err = new Error(data.message ?? 'Something went wrong. Please try again.') as ApiError;
    err.status = res.status;
    err.fields = data.fields;
    err.code = data.code;
    err.httpStatus = data.httpStatus;
    err.providerStatus = data.providerStatus;
    throw err;
  }
  // Any successful write invalidates cached GETs so the next screen
  // never shows pre-mutation numbers.
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET') cacheClear();
  return data as T;
}

/** Fetches an authenticated binary (receipt photo) as a Blob. */
export async function fetchBlob(path: string): Promise<Blob> {
  const token = localStorage.getItem('fintrack_token');
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    const err = new Error('Could not reach the server. Please check your connection and try again.') as ApiError;
    err.status = 0;
    throw err;
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    const err = new Error(data.message ?? 'Could not load the receipt photo.') as ApiError;
    err.status = res.status;
    throw err;
  }
  return res.blob();
}

/** Object URL for a transaction's receipt photo (caller revokes it). */
export async function receiptObjectUrl(transactionId: string): Promise<string> {
  const blob = await fetchBlob(`/transactions/${transactionId}/receipt`);
  return URL.createObjectURL(blob);
}
