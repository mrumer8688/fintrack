import { Request, Response, NextFunction } from 'express';

/**
 * Simple in-memory rate limiter for auth routes: max `limit` requests
 * per IP per window. Good enough for a single-instance deployment;
 * move to a shared store if the API ever scales horizontally.
 */
export function rateLimit(limit = 20, windowMs = 15 * 60 * 1000) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > limit) {
      res.status(429).json({ message: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }
    next();
  };
}
