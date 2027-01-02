import { Router } from 'express';
import { Bill } from '../models/Bill';
import { requireAuth } from '../middleware/auth';
import {
  buildInsightCards,
  budgetsWithProgress,
  categoryBreakdown,
  computeHealth,
  handler,
  spendingHeatmap,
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
    const budgetInfoPromise = budgetsWithProgress(userId, now);
    const [health, heatmap, breakdown, budgetInfo, overdueBills] = await Promise.all([
      computeHealth(userId, now, budgetInfoPromise),
      spendingHeatmap(userId, now),
      categoryBreakdown(userId, now),
      budgetInfoPromise,
      Bill.countDocuments({ user: userId, paid: false, dueDate: { $lt: startOfDay(now) } }),
    ]);

    const insights = buildInsightCards(health, breakdown, budgetInfo, overdueBills);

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
