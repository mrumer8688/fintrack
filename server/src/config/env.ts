import dotenv from 'dotenv';
dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 5000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  mongodbUri: process.env.MONGODB_URI ?? '',
  clientUrl: process.env.CLIENT_URL ?? 'http://localhost:5173',
  // CLIENT_URL may hold several comma-separated origins (local + Vercel).
  clientOrigins: (process.env.CLIENT_URL ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};

const DEV_FALLBACK_SECRET = 'fintrack-dev-only-secret-do-not-use-in-production';
let warned = false;

/**
 * JWT signing secret from JWT_SECRET env. In production a missing or
 * placeholder secret is a hard error; locally we fall back to a clearly
 * labelled dev secret so the app runs out of the box.
 */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET ?? '';
  const usable = secret.length >= 16 && !secret.includes('<');
  if (usable) return secret;
  if (env.nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set to a long random string in production.');
  }
  if (!warned) {
    warned = true;
    console.warn(
      '[auth] JWT_SECRET not set — using a dev-only fallback secret. ' +
        'Set JWT_SECRET in server/.env (and on Render) before going live.',
    );
  }
  return DEV_FALLBACK_SECRET;
}
