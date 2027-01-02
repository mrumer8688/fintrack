import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import { generateDueRecurring } from '../lib/recurring';
import {
  buildInsightCards,
  budgetsWithProgress,
  categoryBreakdown,
  categoryBreakdownBetween,
  computeHealth,
  handler,
  monthlySeries,
  parseBody,
  PERIOD_IDS,
  periodRange,
  round2,
  serializeAccount,
  serializeBill,
  serializeGoal,
  serializeTransaction,
  spendingHeatmap,
  startOfDay,
  startOfNextMonth,
  totalsBetween,
} from '../lib/finance';

/**
 * Dashboard summary — ONE call for the whole home screen.
 * Previously the page fired /dashboard + /reports + /insights (plus
 * recurring-run, notifications, settings, auth/me), each paying
 * serverless + Mongo round-trips. Now series, heatmap and insight
 * cards ride along, computed in parallel from shared helpers, with
 * budget progress computed once and reused by the health score.
 */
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
    const range = periodRange(query.period, now);
    // Chart: one-month periods still show the 6-month trend.
    const chartMonths = Math.max(6, range.seriesMonths);
    const chartFrom = new Date(now.getFullYear(), now.getMonth() - (chartMonths - 1), 1);
    const chartTo = startOfNextMonth(now);

    // App-open check: due recurring first (cheap indexed lookup when
    // nothing is due) so balances/totals include salary, rent, etc.
    await generateDueRecurring(userId, now).catch(() => ({ generated: 0, rulesChecked: 0 }));

    const budgetInfoPromise = budgetsWithProgress(userId, now);
    const [accounts, month, recent, budgetInfo, goals, upcomingBills, health, breakdown, series, heatmap, currentBreakdown, overdueBills] =
      await Promise.all([
        Account.find({ user: userId }).sort({ createdAt: 1 }).select('name type balance currency color').lean(),
        totalsBetween(userId, range.from, range.to),
        Transaction.find({ user: userId, date: { $gte: range.from, $lt: range.to } })
          .sort({ date: -1, createdAt: -1 }).limit(5)
          .select('type amount category account toAccount note merchant date hasReceipt tags').lean(),
        budgetInfoPromise,
        Goal.find({ user: userId }).sort({ createdAt: 1 }).select('name target saved deadline color').lean(),
        Bill.find({ user: userId, paid: false }).sort({ dueDate: 1, createdAt: 1 }).limit(5)
          .select('name amount dueDate paid recurring category paidAt account').lean(),
        computeHealth(userId, now, budgetInfoPromise),
        categoryBreakdownBetween(userId, range.from, range.to),
        monthlySeries(userId, chartFrom, chartMonths, chartTo),
        spendingHeatmap(userId, now),
        query.period === 'this-month' ? Promise.resolve(null) : categoryBreakdown(userId, now),
        Bill.countDocuments({ user: userId, paid: false, dueDate: { $lt: startOfDay(now) } }),
      ]);

    const serializedAccounts = accounts.map(serializeAccount);
    const names = new Map(serializedAccounts.map((a) => [a.id, a.name]));
    const insightBreakdown = currentBreakdown ?? breakdown;
    res.setHeader('Cache-Control', 'private, no-cache');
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
      // Chart + heatmap + insight card: previously two extra calls.
      series,
      heatmap,
      insights: buildInsightCards(health, insightBreakdown, budgetInfo, overdueBills),
    });
  }),
);

export default router;
