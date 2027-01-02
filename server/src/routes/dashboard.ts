import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import { generateDueRecurring } from '../lib/recurring';
import {
  accountNameMap,
  budgetsWithProgress,
  categoryBreakdownBetween,
  computeHealth,
  handler,
  parseBody,
  PERIOD_IDS,
  periodRange,
  round2,
  serializeAccount,
  serializeBill,
  serializeGoal,
  serializeTransaction,
  totalsBetween,
} from '../lib/finance';

/** Dashboard summary for the home screen (Step 4). */
const router = Router();
router.use(requireAuth);

const querySchema = z.object({
  period: z.enum(PERIOD_IDS).default('this-month'),
});

router.get(
  '/',
  handler(async (req, res) => {
    const query = parseBody(querySchema, req.query, res);
    if (!query) return;
    const userId = req.userId!;
    const now = new Date();
    // Stats, donut and recent activity follow the topbar period;
    // budget progress and health score stay current-period by design.
    const range = periodRange(query.period, now);
    // App-open check: create any due recurring transactions first so
    // balances/totals below already include salary, rent, etc.
    await generateDueRecurring(userId, now).catch(() => ({ generated: 0, rulesChecked: 0 }));

    const [accounts, month, recent, budgetInfo, goals, upcomingBills, health, breakdown, names] =
      await Promise.all([
        Account.find({ user: userId }).sort({ createdAt: 1 }).lean(),
        totalsBetween(userId, range.from, range.to),
        Transaction.find({ user: userId, date: { $gte: range.from, $lt: range.to } })
          .sort({ date: -1, createdAt: -1 }).limit(5).lean(),
        budgetsWithProgress(userId, now),
        Goal.find({ user: userId }).sort({ createdAt: 1 }).lean(),
        // Unpaid bills soonest first (overdue ones naturally come first).
        Bill.find({ user: userId, paid: false }).sort({ dueDate: 1, createdAt: 1 }).limit(5).lean(),
        computeHealth(userId, now),
        categoryBreakdownBetween(userId, range.from, range.to),
        accountNameMap(userId),
      ]);

    const serializedAccounts = accounts.map(serializeAccount);
    res.json({
      period: {
        id: range.id, label: range.label,
        from: range.from.toISOString(), to: range.to.toISOString(),
        seriesMonths: range.seriesMonths,
      },
      totalBalance: round2(serializedAccounts.reduce((sum, a) => sum + a.balance, 0)),
      month,
      accounts: serializedAccounts,
      recentTransactions: recent.map((tx) => serializeTransaction(tx, names)),
      budget: budgetInfo.overall,
      goals: goals.map(serializeGoal),
      upcomingBills: upcomingBills.map((bill) => serializeBill(bill, now)),
      health: { score: health.score, state: health.state, label: health.label },
      categoryBreakdown: breakdown,
    });
  }),
);

export default router;
