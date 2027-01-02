import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Category } from '../models/Category';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap,
  escapeRegExp,
  handler,
  parseBody,
  serializeAccount,
  serializeCategory,
  serializeGoal,
  serializeTransaction,
} from '../lib/finance';

/**
 * Topbar global search: transactions, accounts, goals and categories
 * matching one query. Strictly user-scoped (categories include the
 * shared defaults plus the user's own). Short queries return empty
 * groups instead of scanning everything.
 */
const router = Router();
router.use(requireAuth);

const querySchema = z.object({
  q: z.string().trim().max(80).default(''),
});

router.get(
  '/',
  handler(async (req, res) => {
    const query = parseBody(querySchema, req.query, res);
    if (!query) return;
    const userId = req.userId!;
    if (query.q.length < 2) {
      return res.json({ transactions: [], accounts: [], goals: [], categories: [] });
    }
    const rx = new RegExp(escapeRegExp(query.q), 'i');

    const [txs, accounts, goals, categories, names] = await Promise.all([
      Transaction.find({
        user: userId,
        $or: [{ merchant: rx }, { note: rx }, { category: rx }, { tags: rx }],
      })
        .sort({ date: -1, createdAt: -1 })
        .limit(6)
        .lean(),
      Account.find({ user: userId, $or: [{ name: rx }, { type: rx }] })
        .sort({ createdAt: 1 })
        .limit(4)
        .lean(),
      Goal.find({ user: userId, name: rx }).sort({ createdAt: 1 }).limit(4).lean(),
      Category.find({ $or: [{ user: null }, { user: userId }], name: rx })
        .sort({ isDefault: -1, name: 1 })
        .limit(8)
        .lean(),
      accountNameMap(userId),
    ]);

    // A default and a custom category can share a name; keep the
    // user's own version, one row per name+kind.
    const seen = new Set<string>();
    const dedupedCategories = [...categories]
      .sort((a: any, b: any) => Number(Boolean(b.user)) - Number(Boolean(a.user)))
      .filter((c: any) => {
        const key = `${String(c.name).toLowerCase()}|${c.kind}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 4);

    res.json({
      transactions: txs.map((tx) => serializeTransaction(tx, names)),
      accounts: accounts.map(serializeAccount),
      goals: goals.map(serializeGoal),
      categories: dedupedCategories.map(serializeCategory),
    });
  }),
);

export default router;
