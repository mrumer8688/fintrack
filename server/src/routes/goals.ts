import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap,
  adjustBalance,
  amountSchema,
  colorSchema,
  dateSchema,
  findOwned,
  handler,
  notFound,
  parseBody,
  round2,
  serializeGoal,
  serializeTransaction,
} from '../lib/finance';

/**
 * Savings goals (Step 4).
 *
 * Contribution choice (documented in the README): contributing without
 * an accountId only increases the goal's saved amount. With an
 * accountId, that account's balance is deducted and a type:'transfer',
 * category:'Goal Contribution' transaction (note "Goal: <name>") is
 * recorded, so the money movement is visible in history but never
 * counted as an expense. Deleting that transaction reverses both.
 */
const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a goal name.').max(60),
  target: amountSchema('target amount'),
  deadline: dateSchema.optional(),
  color: colorSchema.optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a goal name.').max(60).optional(),
  target: amountSchema('target amount').optional(),
  deadline: dateSchema.nullable().optional(),
  color: colorSchema.optional(),
});

const contributeSchema = z.object({
  amount: amountSchema('contribution amount'),
  accountId: z.string().min(1).optional(),
});

router.get(
  '/',
  handler(async (req, res) => {
    const goals = await Goal.find({ user: req.userId }).sort({ createdAt: 1 }).lean();
    res.json({ goals: goals.map(serializeGoal) });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(createSchema, req.body, res);
    if (!data) return;
    const goal = await Goal.create({
      user: req.userId,
      name: data.name,
      target: data.target,
      saved: 0,
      deadline: data.deadline ?? null,
      color: data.color ?? '#e85d04',
    });
    res.status(201).json({ goal: serializeGoal(goal) });
  }),
);

router.put(
  '/:id',
  handler(async (req, res) => {
    const data = parseBody(updateSchema, req.body, res);
    if (!data) return;
    const goal = await findOwned(Goal, req.params.id, req.userId!);
    if (!goal) return notFound(res, 'Goal');
    Object.assign(goal, data);
    await goal.save();
    res.json({ goal: serializeGoal(goal) });
  }),
);

router.delete(
  '/:id',
  handler(async (req, res) => {
    const goal = await findOwned(Goal, req.params.id, req.userId!);
    if (!goal) return notFound(res, 'Goal');
    await goal.deleteOne();
    res.json({ message: 'Goal deleted.' });
  }),
);

router.post(
  '/:id/contribute',
  handler(async (req, res) => {
    const data = parseBody(contributeSchema, req.body, res);
    if (!data) return;
    const goal = await findOwned(Goal, req.params.id, req.userId!);
    if (!goal) return notFound(res, 'Goal');

    let transaction = null;
    if (data.accountId) {
      const account = await findOwned(Account, data.accountId, req.userId!);
      if (!account) return notFound(res, 'Account');
      transaction = await Transaction.create({
        user: req.userId,
        account: account._id,
        toAccount: null,
        goal: goal._id,
        type: 'transfer',
        amount: data.amount,
        category: 'Goal Contribution',
        note: `Goal: ${goal.name}`,
        merchant: '',
        date: new Date(),
      });
      await adjustBalance(account._id, req.userId!, -data.amount);
    }

    goal.saved = round2((goal.saved ?? 0) + data.amount);
    await goal.save();

    const names = await accountNameMap(req.userId!);
    res.json({
      goal: serializeGoal(goal),
      transaction: transaction ? serializeTransaction(transaction, names) : null,
    });
  }),
);

export default router;
