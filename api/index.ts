import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/src/app';
import { connectDb } from '../server/src/config/db';

// Vercel serverless entry: the same Express API, no separate server host.
// vercel.json rewrites /api/<path> here with __path=<path>; restore the
// original URL so Express routing sees /api/auth/login etc.
const app = createApp();
let dbReady: Promise<boolean> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.searchParams.get('__path');
  if (path !== null) {
    url.searchParams.delete('__path');
    const query = url.searchParams.toString();
    req.url = `/api/${path}${query ? `?${query}` : ''}`;
  }
  if (!dbReady) {
    dbReady = connectDb().catch((err) => { dbReady = null; throw err; });
  }
  // Health checks answer instantly (and warm the DB connection in
  // the background) instead of waiting on Atlas.
  if (req.url !== '/api/health') await dbReady;
  else void dbReady.catch(() => {});
  return (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
