import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User';
import { requireAuth } from '../middleware/auth';
import { CURRENCIES, handler, parseBody } from '../lib/finance';

/** Profile + app settings (Step 4). Email is read-only here. */
const router = Router();
router.use(requireAuth);

const patchSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(80).optional(),
  currency: z.enum(CURRENCIES).optional(),
  theme: z.enum(['light', 'dark'], {
    errorMap: () => ({ message: 'Please choose light or dark.' }),
  }).optional(),
  notifications: z
    .object({
      billReminders: z.boolean().optional(),
      budgetAlerts: z.boolean().optional(),
      weeklySummary: z.boolean().optional(),
    })
    .optional(),
});

type SettingsUser = {
  name: string;
  email: string;
  currency: string;
  settings?: {
    theme?: string;
    notifications?: {
      billReminders?: boolean;
      budgetAlerts?: boolean;
      weeklySummary?: boolean;
    } | null;
  } | null;
};

function serializeSettings(user: SettingsUser) {
  // Fallbacks cover users created before settings existed.
  return {
    name: user.name,
    email: user.email,
    currency: user.currency,
    theme: user.settings?.theme ?? 'light',
    notifications: {
      billReminders: user.settings?.notifications?.billReminders ?? true,
      budgetAlerts: user.settings?.notifications?.budgetAlerts ?? true,
      weeklySummary: user.settings?.notifications?.weeklySummary ?? false,
    },
  };
}

router.get(
  '/',
  handler(async (req, res) => {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ message: 'Session expired. Please log in again.' });
    res.json({ settings: serializeSettings(user) });
  }),
);

router.patch(
  '/',
  handler(async (req, res) => {
    const data = parseBody(patchSchema, req.body, res);
    if (!data) return;
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ message: 'Session expired. Please log in again.' });

    if (data.name !== undefined) user.name = data.name;
    if (data.currency !== undefined) user.currency = data.currency;
    if (data.theme !== undefined) user.set('settings.theme', data.theme);
    if (data.notifications) {
      for (const [key, value] of Object.entries(data.notifications)) {
        if (value !== undefined) user.set(`settings.notifications.${key}`, value);
      }
    }
    await user.save();
    res.json({ settings: serializeSettings(user) });
  }),
);

export default router;
