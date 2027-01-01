import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../config/env';

export interface AuthedRequest extends Request {
  userId?: string;
}

/**
 * Verifies the `Authorization: Bearer <token>` JWT issued by
 * /api/auth/login and /api/auth/signup (Step 3).
 */
export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ message: 'Please log in first.' });
    return;
  }
  try {
    const payload = jwt.verify(token, jwtSecret()) as { sub: string };
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ message: 'Session expired. Please log in again.' });
  }
}
