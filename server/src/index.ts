import { env } from './config/env';
import { connectDb } from './config/db';
import { createApp } from './app';

connectDb()
  .then(() => {
    createApp().listen(env.port, () =>
      console.log(`[api] FinTrack API listening on http://localhost:${env.port}`),
    );
  })
  .catch(() => {
    // connectDb already logged a sanitized reason. Fail fast rather
    // than serve an API whose database is unreachable.
    console.error('[api] Startup aborted: database connection failed.');
    process.exit(1);
  });
