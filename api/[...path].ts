import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/src/app';
import { connectDb } from '../server/src/config/db';

// Vercel serverless entry: the same Express API, no separate server host.
// The database connection is cached across warm invocations.
const app = createApp();
let dbReady: Promise<boolean> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!dbReady) dbReady = connectDb();
  await dbReady;
  return (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
