import mongoose from 'mongoose';
import { env } from './env';

/**
 * Connects to MongoDB when MONGODB_URI is set (Step 2).
 *
 * - No URI (or the .env.example placeholder): warn and run without a
 *   database, so /health and the skeleton routes still work locally.
 * - URI set: connect with a bounded timeout. Logs only the host and
 *   database name — never the URI or password.
 * - Connection failure: log a sanitized error and rethrow so the
 *   caller (index.ts) can fail fast instead of serving a broken API.
 *
 * Returns true when connected, false when running without a database.
 */
export async function connectDb(uri: string = env.mongodbUri): Promise<boolean> {
  if (!uri || uri.includes('<db_password>') || uri.includes('<password>')) {
    console.warn(
      '[db] MONGODB_URI not set (or still the placeholder) — running without database. ' +
        'Copy server/.env.example to server/.env and add the real password to connect.',
    );
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    return true;
  }

  mongoose.connection.on('disconnected', () => {
    console.warn('[db] MongoDB disconnected');
  });
  mongoose.connection.on('error', (err: Error) => {
    // Sanitized: error name only, never the connection string.
    console.error(`[db] MongoDB connection error (${err.name})`);
  });

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
    console.log(
      `[db] MongoDB connected (host: ${mongoose.connection.host}, database: ${mongoose.connection.name})`,
    );
    return true;
  } catch (err) {
    const name = err instanceof Error ? err.name : 'UnknownError';
    console.error(
      `[db] MongoDB connection failed (${name}). ` +
        'Check MONGODB_URI in server/.env, the database user password, and Atlas Network Access.',
    );
    throw err;
  }
}

export async function disconnectDb(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
