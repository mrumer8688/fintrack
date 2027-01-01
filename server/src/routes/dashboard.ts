import { Router } from 'express';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap,
  budgetsWithProgress,
  categoryBreakdown,
  computeHealth,
  currentMonthTotals,
  handler,
  round2,
  serializeAccount,
  serializeBill,
  serializeGoal,
  serializeTransaction,
} from '../lib/finance';

/** Dashboard summary for the home screen (Step 4). */
const router = Router();
router.use(requireAuth);

router.get(
  '/',
  handler(async (req, res) => {
    const userId = req.userId!;
    const now = new Date();

    const [accounts, month, recent, budgetInfo, goals, upcomingBills, health, breakdown, names] =
      await Promise.all([
        Account.find({ user: userId }).sort({ createdAt: 1 }).lean(),
        currentMonthTotals(userId, now),
        Transaction.find({ user: userId }).sort({ date: -1, createdAt: -1 }).limit(5).lean(),
        budgetsWithProgress(userId, now),
        Goal.find({ user: userId }).sort({ createdAt: 1 }).lean(),
        // Unpaid bills soonest first (overdue ones naturally come first).
        Bill.find({ user: userId, paid: false }).sort({ dueDate: 1, createdAt: 1 }).limit(5).lean(),
        computeHealth(userId, now),
        categoryBreakdown(userId, now),
        accountNameMap(userId),
      ]);

    const serializedAccounts = accounts.map(serializeAccount);
    res.json({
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
