import { Router } from 'express';
import { Types } from 'mongoose';
import { Bill } from '../models/Bill';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import {
  addDays,
  budgetsWithProgress,
  categoryBreakdown,
  computeHealth,
  dayKey,
  handler,
  round2,
  startOfDay,
} from '../lib/finance';

/**
 * Insights (Step 4): explainable health score (see computeHealth in
 * lib/finance.ts for the exact formula), an 84-day spending heatmap,
 * and plain-language insight cards. `totals` covers the same last-90-
 * days window as the health score. Transfers never count as spending.
 */
const router = Router();
router.use(requireAuth);

router.get(
  '/',
  handler(async (req, res) => {
    const userId = req.userId!;
    const now = new Date();
    const heatmapStart = addDays(startOfDay(now), -83);
    const heatmapEnd = addDays(startOfDay(now), 1);

    const [health, heatmapRows, breakdown, budgetInfo, overdueBills] = await Promise.all([
      computeHealth(userId, now),
      Transaction.aggregate([
        {
          $match: {
            user: new Types.ObjectId(userId),
            type: 'expense',
            date: { $gte: heatmapStart, $lt: heatmapEnd },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: '$date' },
              month: { $month: '$date' },
              day: { $dayOfMonth: '$date' },
            },
            total: { $sum: '$amount' },
          },
        },
      ]),
      categoryBreakdown(userId, now),
      budgetsWithProgress(userId, now),
      Bill.countDocuments({ user: userId, paid: false, dueDate: { $lt: startOfDay(now) } }),
    ]);

    const byDay = new Map<string, number>();
    for (const row of heatmapRows) {
      const key = dayKey(new Date(row._id.year, row._id.month - 1, row._id.day));
      byDay.set(key, round2(row.total ?? 0));
    }
    const heatmap = Array.from({ length: 84 }, (_, i) => {
      const date = addDays(heatmapStart, i);
      const key = dayKey(date);
      return { date: key, total: byDay.get(key) ?? 0 };
    });

    const insights: Array<{ title: string; body: string; tone: 'good' | 'warn' | 'info' }> = [];
    if (health.state === 'not-enough-data') {
      insights.push({
        title: 'Add a few transactions',
        body: 'Once you have at least 5 income and expense transactions, your health score and personal insights will appear here.',
        tone: 'info',
      });
    } else {
      const { savingsRate, impulseSpending } = health.components;
      if (health.totals.saved > 0) {
        insights.push({
          title: 'You are saving money',
          body: savingsRate.detail,
          tone: savingsRate.score >= 50 ? 'good' : 'info',
        });
      } else {
        insights.push({
          title: 'Spending is above income',
          body: savingsRate.detail,
          tone: 'warn',
        });
      }
      if (breakdown.length > 0) {
        const top = breakdown[0];
        insights.push({
          title: `${top.category} is your biggest expense`,
          body: `${top.category} is ${top.percent}% of this month's spending so far.`,
          tone: top.percent >= 50 ? 'warn' : 'info',
        });
      }
      const overBudgets = budgetInfo.budgets.filter((b) => b.status === 'over');
      const warningBudgets = budgetInfo.budgets.filter((b) => b.status === 'warning');
      if (overBudgets.length > 0) {
        insights.push({
          title: 'A budget is over its limit',
          body: `${overBudgets.map((b) => b.category).join(', ')} ${overBudgets.length === 1 ? 'has' : 'have'} gone over the limit for this period.`,
          tone: 'warn',
        });
      } else if (warningBudgets.length > 0) {
        insights.push({
          title: 'A budget is close to its limit',
          body: `${warningBudgets.map((b) => b.category).join(', ')} ${warningBudgets.length === 1 ? 'has' : 'have'} used at least 80% of the limit.`,
          tone: 'warn',
        });
      } else if (budgetInfo.budgets.length > 0) {
        insights.push({
          title: 'Budgets are under control',
          body: 'Every budget is still within its limit for this period.',
          tone: 'good',
        });
      }
      if (impulseSpending.score < 50) {
        insights.push({
          title: 'Small purchases add up',
          body: impulseSpending.detail,
          tone: 'warn',
        });
      }
    }
    if (overdueBills > 0) {
      insights.push({
        title: overdueBills === 1 ? 'A bill is overdue' : `${overdueBills} bills are overdue`,
        body: 'Pay overdue bills soon to avoid late fees and protect your health score.',
        tone: 'warn',
      });
    }

    res.json({
      health: {
        score: health.score,
        state: health.state,
        label: health.label,
        components: health.components,
      },
      heatmap,
      insights,
      totals: health.totals,
    });
  }),
);

export default router;
