import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Category } from '../models/Category';
import { RecurringRule } from '../models/RecurringRule';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap,
  amountSchema,
  dateSchema,
  findOwned,
  handler,
  notFound,
  parseBody,
  round2,
  startOfDay,
  tagsSchema,
} from '../lib/finance';
import { generateDueRecurring, nextOccurrenceOnOrAfter } from '../lib/recurring';

/**
 * Recurring income/expense rules. Listing (and the app-open check)
 * first generates anything due, so balances are always current.
 * Pausing stops generation; resuming skips the paused period
 * instead of back-filling it.
 */
const router = Router();
router.use(requireAuth);

const writeSchema = z.object({
  title: z.string().trim().min(1, 'Please enter a title.').max(80),
  type: z.enum(['income', 'expense'], {
    errorMap: () => ({ message: 'Please choose income or expense.' }),
  }),
  amount: amountSchema(),
  category: z.string().trim().min(1, 'Please choose a category.').max(40),
  accountId: z.string().min(1, 'Please choose an account.'),
  frequency: z.enum(['weekly', 'monthly'], {
    errorMap: () => ({ message: 'Please choose weekly or monthly.' }),
  }),
  startDate: dateSchema,
  note: z.string().trim().max(200).optional(),
  tags: tagsSchema.optional(),
  active: z.boolean().optional(),
});

function serializeRule(rule: any, names: Map<string, string>) {
  return {
    id: String(rule._id),
    title: rule.title,
    type: rule.type,
    amount: round2(rule.amount ?? 0),
    category: rule.category,
    accountId: String(rule.account),
    accountName: names.get(String(rule.account)) ?? 'Unknown account',
    frequency: rule.frequency,
    startDate: new Date(rule.startDate).toISOString(),
    nextDue: new Date(rule.nextDue).toISOString(),
    lastGenerated: rule.lastGenerated ? new Date(rule.lastGenerated).toISOString() : null,
    active: Boolean(rule.active),
    note: rule.note ?? '',
    tags: Array.isArray(rule.tags) ? rule.tags : [],
  };
}

/**
 * A category saved against the wrong type (e.g. Bills on an income rule)
 * makes expenses display with a + sign. Reject when the category exists
 * only for the opposite kind; unknown/custom names stay allowed.
 */
async function categoryKindMismatch(
  userId: string, category: string, type: 'income' | 'expense',
): Promise<boolean> {
  const found = await Category.find({
    name: category, $or: [{ user: userId }, { user: null }],
  }).select('kind').lean();
  return found.length > 0 && !found.some((c: any) => c.kind === type);
}

function categoryError(res: any, type: 'income' | 'expense') {
  res.status(400).json({
    message: 'Please check the highlighted fields.',
    fields: { category: `This category is not an ${type} category. Please choose another.` },
  });
}

router.get(
  '/',
  handler(async (req, res) => {
    const run = await generateDueRecurring(req.userId!);
    const [rules, names] = await Promise.all([
      RecurringRule.find({ user: req.userId }).sort({ active: -1, nextDue: 1, createdAt: 1 }).lean(),
      accountNameMap(req.userId!),
    ]);
    res.json({ rules: rules.map((r) => serializeRule(r, names)), generated: run.generated });
  }),
);

/** App-open check: generate due transactions, report how many. */
router.post(
  '/run',
  handler(async (req, res) => {
    const run = await generateDueRecurring(req.userId!);
    res.json({ generated: run.generated, rulesChecked: run.rulesChecked });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(writeSchema, req.body, res);
    if (!data) return;
    const account = await findOwned(Account, data.accountId, req.userId!);
    if (!account) return notFound(res, 'Account');
    if (await categoryKindMismatch(req.userId!, data.category, data.type)) {
      return categoryError(res, data.type);
    }
    const rule = await RecurringRule.create({
      user: req.userId,
      account: account._id,
      title: data.title,
      type: data.type,
      amount: data.amount,
      category: data.category,
      frequency: data.frequency,
      startDate: data.startDate,
      nextDue: data.startDate,
      note: data.note ?? '',
      tags: data.tags ?? [],
      active: data.active ?? true,
    });
    // A start date today/in the past generates right away.
    const run = rule.active ? await generateDueRecurring(req.userId!) : { generated: 0 };
    const fresh = await RecurringRule.findById(rule._id).lean();
    const names = await accountNameMap(req.userId!);
    res.status(201).json({ rule: serializeRule(fresh, names), generated: run.generated });
  }),
);

router.put(
  '/:id',
  handler(async (req, res) => {
    const data = parseBody(writeSchema, req.body, res);
    if (!data) return;
    const rule = await findOwned(RecurringRule, req.params.id, req.userId!);
    if (!rule) return notFound(res, 'Recurring rule');
    const account = await findOwned(Account, data.accountId, req.userId!);
    if (!account) return notFound(res, 'Account');
    // Allow pause/resume of a legacy mismatched rule unchanged; only
    // block saving a new mismatch.
    const unchanged = data.type === rule.type && data.category === rule.category;
    if (!unchanged && await categoryKindMismatch(req.userId!, data.category, data.type)) {
      return categoryError(res, data.type);
    }

    const wasActive = rule.active;
    rule.title = data.title;
    rule.type = data.type;
    rule.amount = data.amount;
    rule.category = data.category;
    rule.account = account._id;
    rule.frequency = data.frequency;
    rule.startDate = data.startDate;
    if (data.note !== undefined) rule.note = data.note;
    if (data.tags !== undefined) rule.tags = data.tags;
    if (data.active !== undefined) rule.active = data.active;
    // Resuming after a pause skips missed occurrences (no back-fill).
    if (!wasActive && rule.active) {
      rule.nextDue = nextOccurrenceOnOrAfter(rule.nextDue, rule.frequency, startOfDay(new Date()));
    }
    await rule.save();
    const run = rule.active ? await generateDueRecurring(req.userId!) : { generated: 0 };
    const fresh = await RecurringRule.findById(rule._id).lean();
    const names = await accountNameMap(req.userId!);
    res.json({ rule: serializeRule(fresh, names), generated: run.generated });
  }),
);

router.delete(
  '/:id',
  handler(async (req, res) => {
    const rule = await findOwned(RecurringRule, req.params.id, req.userId!);
    if (!rule) return notFound(res, 'Recurring rule');
    // Already-generated transactions stay; only future ones stop.
    await rule.deleteOne();
    res.json({ message: 'Recurring rule deleted. Past transactions were kept.' });
  }),
);

export default router;
