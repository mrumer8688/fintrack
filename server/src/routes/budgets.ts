import { Router } from 'express';
import { z } from 'zod';
import { Budget } from '../models/Budget';
import { requireAuth } from '../middleware/auth';
import {
  amountSchema,
  budgetWindow,
  budgetsWithProgress,
  expensesBetween,
  findOwned,
  handler,
  notFound,
  parseBody,
  serializeBudget,
} from '../lib/finance';

/**
 * Budgets (Step 4). `spent` is the current month's expenses in the
 * category (current week Mon-Sun for weekly budgets). A budget with
 * category "Overall" counts all expenses and is returned both in the
 * list and as `overall`. Status: safe <80%, warning 80-100%, over >100%.
 */
const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  category: z.string().trim().min(1, 'Please choose a category.').max(40),
  limit: amountSchema('budget limit'),
  period: z.enum(['monthly', 'weekly']).default('monthly'),
});

const updateSchema = z.object({
  category: z.string().trim().min(1, 'Please choose a category.').max(40).optional(),
  limit: amountSchema('budget limit').optional(),
  period: z.enum(['monthly', 'weekly']).optional(),
});

async function withProgress(budget: Record<string, any>, userId: string) {
  const { from, to } = budgetWindow(budget.period);
  const spent =
    budget.category === 'Overall'
      ? await expensesBetween(userId, from, to)
      : await expensesBetween(userId, from, to, budget.category);
  return serializeBudget(budget, spent);
}

router.get(
  '/',
  handler(async (req, res) => {
    const { budgets, overall } = await budgetsWithProgress(req.userId!);
    res.json({ budgets, overall });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(createSchema, req.body, res);
    if (!data) return;
    const budget = await Budget.create({ user: req.userId, ...data });
    res.status(201).json({ budget: await withProgress(budget, req.userId!) });
  }),
);

router.put(
  '/:id',
  handler(async (req, res) => {
    const data = parseBody(updateSchema, req.body, res);
    if (!data) return;
    const budget = await findOwned(Budget, req.params.id, req.userId!);
    if (!budget) return notFound(res, 'Budget');
    Object.assign(budget, data);
    await budget.save();
    res.json({ budget: await withProgress(budget, req.userId!) });
  }),
);

router.delete(
  '/:id',
  handler(async (req, res) => {
    const budget = await findOwned(Budget, req.params.id, req.userId!);
    if (!budget) return notFound(res, 'Budget');
    await budget.deleteOne();
    res.json({ message: 'Budget deleted.' });
  }),
);

export default router;
