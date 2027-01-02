import { Router, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'crypto';
import { jwtSecret } from '../config/env';
import { User } from '../models/User';
import { Account } from '../models/Account';
import { seedDefaultCategories } from '../lib/defaultCategories';
import { sendPasswordResetEmail } from '../lib/mailer';
import { generateDueRecurring } from '../lib/recurring';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';

/**
 * Real authentication (Step 3).
 *
 * Approach: stateless JWT sent as `Authorization: Bearer <token>`.
 * The client stores the token and sends it on every API call.
 * Passwords are bcrypt-hashed; reset tokens are stored SHA-256-hashed.
 * Login/forgot responses never reveal whether an email exists.
 */
const router = Router();
router.use(rateLimit(30, 15 * 60 * 1000));

const CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'] as const;

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(80),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  currency: z.enum(CURRENCIES).default('PKR'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Please enter your password.'),
});

const forgotSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.'),
});

const resetSchema = z.object({
  token: z.string().min(10, 'This reset link is invalid or has expired.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const DEFAULT_ACCOUNTS = [
  { name: 'Bank', type: 'bank', color: '#33373f' },
  { name: 'Cash', type: 'cash', color: '#2fbf9b' },
  { name: 'JazzCash', type: 'jazzcash', color: '#e85d04' },
  { name: 'EasyPaisa', type: 'easypaisa', color: '#12805c' },
] as const;

function validationError(res: Response, error: z.ZodError): void {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!fields[key]) fields[key] = issue.message;
  }
  res.status(400).json({ message: 'Please check the highlighted fields.', fields });
}

function publicUser(user: { _id: unknown; name: string; email: string; currency: string }) {
  return { id: String(user._id), name: user.name, email: user.email, currency: user.currency };
}

function issueToken(userId: string): string {
  return jwt.sign({ sub: userId }, jwtSecret(), { expiresIn: '7d' });
}

router.post('/signup', async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);
    const { name, email, password, currency } = parsed.data;

    if (await User.exists({ email })) {
      return res.status(409).json({
        message: 'An account with this email already exists. Please log in instead.',
        fields: { email: 'This email is already registered.' },
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, passwordHash, currency });

    // Every new user starts with the four everyday wallets at zero,
    // and the shared default categories are ensured to exist.
    await Account.insertMany(
      DEFAULT_ACCOUNTS.map((a) => ({ ...a, user: user._id, balance: 0, currency })),
    );
    await seedDefaultCategories();

    return res.status(201).json({ token: issueToken(String(user._id)), user: publicUser(user) });
  } catch (err) {
    // Unique-index race: two signups with the same email at once.
    if ((err as { code?: number }).code === 11000) {
      return res.status(409).json({
        message: 'An account with this email already exists. Please log in instead.',
        fields: { email: 'This email is already registered.' },
      });
    }
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);
    const { email, password } = parsed.data;

    const user = await User.findOne({ email }).select('+passwordHash');
    // Same message (and a bcrypt compare either way) whether the email
    // exists or not, so accounts cannot be enumerated.
    const hash = user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva';
    const ok = await bcrypt.compare(password, hash).catch(() => false);
    if (!user || !ok) {
      return res.status(401).json({ message: 'Email or password is incorrect.' });
    }
    // App-open check: due recurring transactions appear right away.
    await generateDueRecurring(String(user._id)).catch(() => ({ generated: 0, rulesChecked: 0 }));
    return res.json({ token: issueToken(String(user._id)), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (_req, res) => {
  // Stateless JWT: the client discards its token. Endpoint exists so
  // the client has one clear call and future server-side revocation
  // has a home.
  res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ message: 'Session expired. Please log in again.' });
    return res.json({ user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const parsed = forgotSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);

    const user = await User.findOne({ email: parsed.data.email });
    if (user) {
      const token = randomBytes(32).toString('hex');
      user.set('resetTokenHash', createHash('sha256').update(token).digest('hex'));
      user.set('resetTokenExpires', new Date(Date.now() + 60 * 60 * 1000)); // 1 hour
      await user.save();
      await sendPasswordResetEmail(user.email, token).catch(() => 'failed');
    }
    // Identical response whether or not the account exists.
    return res.json({
      message: 'If an account exists for this email, a password reset link has been sent.',
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);

    const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex');
    const user = await User.findOne({
      resetTokenHash: tokenHash,
      resetTokenExpires: { $gt: new Date() },
    }).select('+resetTokenHash +resetTokenExpires');
    if (!user) {
      return res.status(400).json({ message: 'This reset link is invalid or has expired.' });
    }
    user.set('passwordHash', await bcrypt.hash(parsed.data.password, 12));
    user.set('resetTokenHash', null);
    user.set('resetTokenExpires', null);
    await user.save();
    return res.json({ message: 'Password updated successfully. Please log in.' });
  } catch (err) {
    return next(err);
  }
});

export default router;
