import { NextFunction, Response } from 'express';
import { HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Budget } from '../models/Budget';
import { Category } from '../models/Category';
import { Transaction } from '../models/Transaction';
import { AuthedRequest } from '../middleware/auth';

/**
 * Shared finance helpers for Step 4 (accounts, transactions, budgets,
 * goals, bills, reports, insights, dashboard, settings).
 *
 * Rules that hold everywhere:
 * - Every query is scoped to the authenticated user. Another user's id
 *   is indistinguishable from a missing one: 404, never 403.
 * - Money is rounded to 2 decimal places on every balance change.
 * - Transfers (including goal contributions) move balances but are
 *   never counted as income or expenses in totals/reports/health.
 */

export const CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'] as const;
export const ACCOUNT_TYPES = ['bank', 'cash', 'jazzcash', 'easypaisa', 'card', 'other'] as const;

/** Round to 2 decimal places (paise/cents), avoiding -0. */
export function round2(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Wraps an async route handler so rejections reach errorHandler. */
export function handler(
  fn: (req: AuthedRequest, res: Response) => Promise<unknown>,
) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };
}

/** Same { message, fields } validation shape as the auth routes. */
export function validationError(res: Response, error: z.ZodError): void {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!fields[key]) fields[key] = issue.message;
  }
  res.status(400).json({ message: 'Please check the highlighted fields.', fields });
}

/** Parses with zod; on failure sends the 400 and returns null. */
export function parseBody<S extends z.ZodTypeAny>(
  schema: S,
  body: unknown,
  res: Response,
): z.infer<S> | null {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    validationError(res, parsed.error);
    return null;
  }
  return parsed.data;
}

export function notFound(res: Response, what = 'Item'): void {
  res.status(404).json({ message: `${what} not found.` });
}

export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && Types.ObjectId.isValid(id);
}

/**
 * Finds a document owned by the user. Returns null for a malformed id,
 * a missing document, or another user's document (all become 404).
 */
export async function findOwned<T>(
  model: Model<T>,
  id: unknown,
  userId: string,
): Promise<HydratedDocument<T> | null> {
  if (!isValidId(id)) return null;
  return model.findOne({ _id: id, user: userId } as Record<string, unknown>);
}

/** Positive money amount, rounded to 2dp. */
export const amountSchema = (label = 'amount') =>
  z
    .number({ invalid_type_error: `Please enter a valid ${label}.` })
    .finite(`Please enter a valid ${label}.`)
    .positive(`The ${label} must be greater than 0.`)
    .transform(round2);

/** Optional/required date accepted as an ISO/date string, stored as Date. */
export const dateSchema = z
  .string()
  .trim()
  .min(1, 'Please enter a valid date.')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Please enter a valid date.')
  .transform((value) => new Date(value));

/** Normalises tags: trim, lowercase, dedupe, max 8, short labels only. */
export function normalizeTags(tags: string[] | undefined): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (tag) seen.add(tag);
    if (seen.size >= 8) break;
  }
  return [...seen];
}

export const tagsSchema = z
  .array(
    z.string().trim().min(1).max(24, 'Each tag must be 24 characters or less.')
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u, 'Tags can use letters, numbers, spaces, - and _.'),
  )
  .max(8, 'You can add up to 8 tags.')
  .transform(normalizeTags);

export const colorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Please choose a valid colour.');

/* ------------------------------------------------------------------ */
/* Date ranges (server-local time)                                     */
/* ------------------------------------------------------------------ */

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** First instant of the month after `date`'s month (exclusive end). */
export function startOfNextMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

/** Monday 00:00 of the week containing `date` (weeks run Mon-Sun). */
export function startOfWeek(date: Date): Date {
  const day = startOfDay(date);
  const offset = (day.getDay() + 6) % 7; // Mon=0 ... Sun=6
  day.setDate(day.getDate() - offset);
  return day;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Same day next month, clamped (31 Jan -> 28/29 Feb). */
export function addOneMonth(date: Date): Date {
  const day = date.getDate();
  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1, date.getHours(), date.getMinutes(), date.getSeconds());
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(day, lastDay));
  return next;
}

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Parses a from/to query value; a bare YYYY-MM-DD `to` means end of day. */
export function parseRangeDate(value: string, endOfDay: boolean): Date | null {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return addDays(startOfDay(parsed), 1); // exclusive upper bound
  }
  return parsed;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Shared topbar period selector values (client + server must agree). */
export const PERIOD_IDS = ['this-month', 'last-month', 'last-6-months', 'this-year'] as const;
export type PeriodId = (typeof PERIOD_IDS)[number];

export interface PeriodRange {
  id: PeriodId;
  label: string;
  from: Date;
  to: Date; // exclusive
  /** Monthly series buckets covering [from, to). */
  seriesMonths: number;
}

/** Resolves a period id to its [from, to) range in server-local time. */
export function periodRange(id: PeriodId, now = new Date()): PeriodRange {
  const thisMonth = startOfMonth(now);
  switch (id) {
    case 'last-month':
      return {
        id, label: 'Last Month',
        from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: thisMonth,
        seriesMonths: 1,
      };
    case 'last-6-months':
      return {
        id, label: 'Last 6 Months',
        from: new Date(now.getFullYear(), now.getMonth() - 5, 1), to: startOfNextMonth(now),
        seriesMonths: 6,
      };
    case 'this-year':
      return {
        id, label: 'This Year',
        from: new Date(now.getFullYear(), 0, 1), to: new Date(now.getFullYear() + 1, 0, 1),
        seriesMonths: now.getMonth() + 1,
      };
    default:
      return {
        id: 'this-month', label: 'This Month',
        from: thisMonth, to: startOfNextMonth(now),
        seriesMonths: 1,
      };
  }
}

/* ------------------------------------------------------------------ */
/* Serializers                                                         */
/* ------------------------------------------------------------------ */

type Doc = Record<string, any>;

export function serializeAccount(account: Doc) {
  return {
    id: String(account._id),
    name: account.name as string,
    type: account.type as string,
    balance: round2(account.balance ?? 0),
    currency: account.currency as string,
    color: account.color as string,
  };
}

export function serializeCategory(category: Doc) {
  return {
    id: String(category._id),
    name: category.name as string,
    kind: category.kind as string,
    color: category.color as string,
    isDefault: Boolean(category.isDefault),
    icon: (category.icon as string) ?? 'spark',
    isCustom: Boolean(category.user),
  };
}

export function serializeTransaction(tx: Doc, accountNames: Map<string, string>) {
  const toAccountId = tx.toAccount ? String(tx.toAccount) : null;
  return {
    id: String(tx._id),
    type: tx.type as string,
    amount: round2(tx.amount ?? 0),
    category: tx.category as string,
    accountId: String(tx.account),
    accountName: accountNames.get(String(tx.account)) ?? 'Unknown account',
    toAccountId,
    toAccountName: toAccountId ? (accountNames.get(toAccountId) ?? 'Unknown account') : null,
    note: (tx.note as string) ?? '',
    merchant: (tx.merchant as string) ?? '',
    date: new Date(tx.date).toISOString(),
    hasReceipt: Boolean(tx.hasReceipt),
    tags: Array.isArray(tx.tags) ? tx.tags : [],
  };
}

export function serializeGoal(goal: Doc) {
  const target = round2(goal.target ?? 0);
  const saved = round2(goal.saved ?? 0);
  return {
    id: String(goal._id),
    name: goal.name as string,
    target,
    saved,
    deadline: goal.deadline ? new Date(goal.deadline).toISOString() : null,
    color: (goal.color as string) ?? '#e85d04',
    percent: target > 0 ? clamp(Math.round((saved / target) * 100), 0, 100) : 0,
    remaining: round2(Math.max(0, target - saved)),
  };
}

export type BillStatus = 'paid' | 'overdue' | 'due-soon' | 'upcoming';

export function billStatus(bill: Doc, now = new Date()): BillStatus {
  if (bill.paid) return 'paid';
  const due = startOfDay(new Date(bill.dueDate));
  const today = startOfDay(now);
  if (due < today) return 'overdue';
  if (due <= addDays(today, 3)) return 'due-soon'; // due today .. +3 days
  return 'upcoming';
}

export function serializeBill(bill: Doc, now = new Date()) {
  return {
    id: String(bill._id),
    name: bill.name as string,
    amount: round2(bill.amount ?? 0),
    dueDate: new Date(bill.dueDate).toISOString(),
    paid: Boolean(bill.paid),
    recurring: Boolean(bill.recurring),
    category: (bill.category as string) ?? '',
    status: billStatus(bill, now),
    paidAt: bill.paidAt ? new Date(bill.paidAt).toISOString() : null,
    accountId: bill.account ? String(bill.account) : null,
  };
}

export type BudgetStatus = 'safe' | 'warning' | 'over';

export function budgetStatus(spent: number, limit: number): BudgetStatus {
  if (spent > limit) return 'over';
  if (limit > 0 && spent / limit >= 0.8) return 'warning';
  return 'safe';
}

export function serializeBudget(budget: Doc, spent: number) {
  const limit = round2(budget.limit ?? 0);
  const spentRounded = round2(spent);
  return {
    id: String(budget._id),
    category: budget.category as string,
    limit,
    period: budget.period as string,
    spent: spentRounded,
    remaining: round2(limit - spentRounded),
    percent: limit > 0 ? Math.round((spentRounded / limit) * 100) : 0,
    status: budgetStatus(spentRounded, limit),
  };
}

/** id -> name map for all of the user's accounts. */
export async function accountNameMap(userId: string): Promise<Map<string, string>> {
  const accounts = await Account.find({ user: userId }).select('name').lean();
  return new Map(accounts.map((a: Doc) => [String(a._id), a.name as string]));
}

/* ------------------------------------------------------------------ */
/* Balance effects                                                     */
/* ------------------------------------------------------------------ */

/** Adjusts one owned account's balance by `delta`, rounded to 2dp. */
export async function adjustBalance(accountId: unknown, userId: string, delta: number) {
  const account = await Account.findOne({ _id: accountId, user: userId });
  if (!account) return null;
  account.balance = round2((account.balance ?? 0) + delta);
  await account.save();
  return account;
}

/**
 * Applies (direction = 1) or reverses (direction = -1) a transaction's
 * effect on account balances:
 * - income: account += amount; expense: account -= amount
 * - transfer: account -= amount, toAccount += amount (when present;
 *   goal contributions have no toAccount, money leaves into the goal)
 */
export async function applyTransactionEffect(tx: Doc, direction: 1 | -1): Promise<void> {
  const amount = round2(tx.amount ?? 0) * direction;
  const userId = String(tx.user);
  if (tx.type === 'income') {
    await adjustBalance(tx.account, userId, amount);
  } else if (tx.type === 'expense') {
    await adjustBalance(tx.account, userId, -amount);
  } else if (tx.type === 'transfer') {
    await adjustBalance(tx.account, userId, -amount);
    if (tx.toAccount) await adjustBalance(tx.toAccount, userId, amount);
  }
}

/* ------------------------------------------------------------------ */
/* Aggregations shared by budgets / dashboard / reports / insights     */
/* ------------------------------------------------------------------ */

export interface Totals {
  income: number;
  expenses: number;
  saved: number;
}

/** Income/expense totals in [from, to); transfers never counted. */
export async function totalsBetween(userId: string, from: Date, to: Date): Promise<Totals> {
  const rows = await Transaction.aggregate([
    { $match: { user: new Types.ObjectId(userId), type: { $in: ['income', 'expense'] }, date: { $gte: from, $lt: to } } },
    { $group: { _id: '$type', total: { $sum: '$amount' } } },
  ]);
  const income = round2(rows.find((r) => r._id === 'income')?.total ?? 0);
  const expenses = round2(rows.find((r) => r._id === 'expense')?.total ?? 0);
  return { income, expenses, saved: round2(income - expenses) };
}

export async function currentMonthTotals(userId: string, now = new Date()): Promise<Totals> {
  return totalsBetween(userId, startOfMonth(now), startOfNextMonth(now));
}

/** Expense total in [from, to), optionally for one category. */
export async function expensesBetween(
  userId: string,
  from: Date,
  to: Date,
  category?: string,
): Promise<number> {
  const match: Record<string, unknown> = {
    user: new Types.ObjectId(userId),
    type: 'expense',
    date: { $gte: from, $lt: to },
  };
  if (category) match.category = category;
  const rows = await Transaction.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  return round2(rows[0]?.total ?? 0);
}

/** Period window for a budget: current month, or current week Mon-Sun. */
export function budgetWindow(period: string, now = new Date()): { from: Date; to: Date } {
  if (period === 'weekly') {
    const from = startOfWeek(now);
    return { from, to: addDays(from, 7) };
  }
  return { from: startOfMonth(now), to: startOfNextMonth(now) };
}

/**
 * All of the user's budgets with current-period progress. The budget
 * whose category is exactly "Overall" counts every expense and is also
 * returned separately as `overall` (null when there is none).
 */
export async function budgetsWithProgress(userId: string, now = new Date()) {
  const budgets = await Budget.find({ user: userId }).sort({ createdAt: 1 }).lean();
  if (budgets.length === 0) return { budgets: [], overall: null };
  // One grouped aggregate per window (month + week) instead of one
  // query per budget — budgets used to be an N+1 on every dashboard,
  // insights and health-score call.
  const windows = [budgetWindow('monthly', now), budgetWindow('weekly', now)];
  const grouped = await Promise.all(windows.map(async ({ from, to }) => {
    const rows = await Transaction.aggregate([
      { $match: { user: new Types.ObjectId(userId), type: 'expense', date: { $gte: from, $lt: to } } },
      { $group: { _id: '$category', total: { $sum: '$amount' } } },
    ]);
    const byCategory = new Map<string, number>(rows.map((r) => [r._id as string, r.total ?? 0]));
    const total = rows.reduce((sum, r) => sum + (r.total ?? 0), 0);
    return { byCategory, total };
  }));
  const serialized = budgets.map((budget: Doc) => {
    const g = grouped[budget.period === 'weekly' ? 1 : 0];
    const spent = budget.category === 'Overall' ? g.total : (g.byCategory.get(budget.category) ?? 0);
    return serializeBudget(budget, spent);
  });
  const overall =
    serialized.find((b) => b.category === 'Overall' && b.period === 'monthly') ??
    serialized.find((b) => b.category === 'Overall') ??
    null;
  return { budgets: serialized, overall };
}

const colorCache = new Map<string, { at: number; colors: Map<string, string> }>();

async function categoryColors(userId: string): Promise<Map<string, string>> {
  const hit = colorCache.get(userId);
  if (hit && Date.now() - hit.at < 30_000) return hit.colors;
  const categories = await Category.find({ $or: [{ user: null }, { user: userId }] })
    .select('name color user').lean();
  const colors = new Map<string, string>();
  for (const category of categories as Doc[]) {
    if (!category.user && !colors.has(category.name)) colors.set(category.name, category.color);
  }
  for (const category of categories as Doc[]) {
    if (category.user) colors.set(category.name, category.color);
  }
  colorCache.set(userId, { at: Date.now(), colors });
  return colors;
}

/** Current-month expense breakdown by category, largest first. */
export async function categoryBreakdown(userId: string, now = new Date()) {
  return categoryBreakdownBetween(userId, startOfMonth(now), startOfNextMonth(now));
}

/** Expense breakdown by category in [from, to), largest first. */
export async function categoryBreakdownBetween(userId: string, from: Date, to: Date) {
  const rows = await Transaction.aggregate([
    { $match: { user: new Types.ObjectId(userId), type: 'expense', date: { $gte: from, $lt: to } } },
    { $group: { _id: '$category', amount: { $sum: '$amount' } } },
    { $sort: { amount: -1 } },
  ]);
  const total = rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);

  // Colour lookup: the user's own categories win over defaults.
  // Cached 30s per user (warm serverless instance) — this lookup ran
  // on every dashboard/reports/insights call.
  const colors = await categoryColors(userId);
  const fallback = ['#e85d04', '#faa307', '#d6336c', '#1971c2', '#2fbf9b', '#7048e8', '#f08c00', '#868e96'];

  return rows.map((row, index) => ({
    category: row._id as string,
    amount: round2(row.amount ?? 0),
    percent: total > 0 ? Math.round(((row.amount ?? 0) / total) * 100) : 0,
    color: colors.get(row._id as string) ?? fallback[index % fallback.length],
  }));
}

/* ------------------------------------------------------------------ */
/* Financial health score (explainable, weighted)                      */
/* ------------------------------------------------------------------ */

export interface HealthComponent {
  score: number;
  detail: string;
}

export interface Health {
  score: number | null;
  state: 'ready' | 'not-enough-data';
  label: string;
  components: {
    savingsRate: HealthComponent;
    budgetControl: HealthComponent;
    billsOnTime: HealthComponent;
    impulseSpending: HealthComponent;
  };
  totals: Totals; // last 90 days
}

/**
 * Health score from the last 90 days, weighted:
 * savings rate 35, budget control 25, bills on time 20, impulse 20.
 *
 * - Savings: saved/income; 30%+ scores 100, 0% or less scores 0.
 * - Budget control: current budgets (Overall excluded when category
 *   budgets exist, to avoid double counting). Per budget, up to 80%
 *   used scores 100, 100% scores 50, 120%+ scores 0. No budgets = 50.
 * - Bills on time: bills due in the last 90 days. Paid on/before the
 *   due date = full credit, paid late = half, still unpaid = none.
 *   No bills due = 50 (neutral).
 * - Impulse: share of expenses that are "small and frequent" treats —
 *   Shopping/Entertainment/Food transactions at or below the median
 *   expense amount. 0% share scores 100, 50%+ scores 0.
 *
 * Not enough data when there are fewer than 5 income/expense
 * transactions in the window or no income at all.
 */
export async function computeHealth(
  userId: string,
  now = new Date(),
  budgetInfo?: ReturnType<typeof budgetsWithProgress>,
): Promise<Health> {
  const from = addDays(startOfDay(now), -89);
  const to = addDays(startOfDay(now), 1);
  const [totals, txCount, expenses, bills] = await Promise.all([
    totalsBetween(userId, from, to),
    Transaction.countDocuments({ user: userId, type: { $in: ['income', 'expense'] }, date: { $gte: from, $lt: to } }),
    Transaction.find({ user: userId, type: 'expense', date: { $gte: from, $lt: to } })
      .select('amount category')
      .lean(),
    Bill.find({ user: userId, dueDate: { $gte: from, $lte: now } }).lean(),
  ]);

  if (txCount < 5 || totals.income <= 0) {
    const detail = 'Not enough data yet — add a few income and expense transactions.';
    return {
      score: null,
      state: 'not-enough-data',
      label: 'Not enough data',
      components: {
        savingsRate: { score: 0, detail },
        budgetControl: { score: 0, detail },
        billsOnTime: { score: 0, detail },
        impulseSpending: { score: 0, detail },
      },
      totals,
    };
  }

  // Savings rate
  const rate = totals.saved / totals.income;
  const savingsRate: HealthComponent = {
    score: clamp(Math.round((rate / 0.3) * 100), 0, 100),
    detail:
      rate >= 0
        ? `You saved ${Math.round(rate * 100)}% of your income in the last 90 days.`
        : `You spent ${Math.round(Math.abs(rate) * 100)}% more than you earned in the last 90 days.`,
  };

  // Budget control
  const { budgets } = await (budgetInfo ?? budgetsWithProgress(userId, now));
  const categoryBudgets = budgets.filter((b) => b.category !== 'Overall');
  const scoredBudgets = categoryBudgets.length > 0 ? categoryBudgets : budgets;
  let budgetControl: HealthComponent;
  if (scoredBudgets.length === 0) {
    budgetControl = { score: 50, detail: 'No budgets set yet — set one to improve this score.' };
  } else {
    const perBudget = scoredBudgets.map((b) => clamp(100 - Math.max(0, b.percent - 80) * 2.5, 0, 100));
    const over = scoredBudgets.filter((b) => b.status === 'over').length;
    budgetControl = {
      score: Math.round(perBudget.reduce((sum, s) => sum + s, 0) / perBudget.length),
      detail:
        over > 0
          ? `${over} of ${scoredBudgets.length} budget${scoredBudgets.length === 1 ? ' is' : 's are'} over the limit right now.`
          : `All ${scoredBudgets.length} budget${scoredBudgets.length === 1 ? ' is' : 's are'} within the limit right now.`,
    };
  }

  // Bills on time
  let billsOnTime: HealthComponent;
  if (bills.length === 0) {
    billsOnTime = { score: 50, detail: 'No bills were due in the last 90 days.' };
  } else {
    let credit = 0;
    for (const bill of bills as Doc[]) {
      if (!bill.paid) continue;
      const paidAt = bill.paidAt ? new Date(bill.paidAt) : null;
      const onTime = !paidAt || startOfDay(paidAt) <= startOfDay(new Date(bill.dueDate));
      credit += onTime ? 1 : 0.5;
    }
    billsOnTime = {
      score: Math.round((credit / bills.length) * 100),
      detail: `${bills.filter((b: Doc) => b.paid).length} of ${bills.length} bills due in the last 90 days are paid.`,
    };
  }

  // Impulse spending: small Shopping/Entertainment/Food expenses.
  let impulseSpending: HealthComponent;
  const expenseTotal = expenses.reduce((sum, e: Doc) => sum + (e.amount ?? 0), 0);
  if (expenseTotal <= 0 || expenses.length === 0) {
    impulseSpending = { score: 100, detail: 'No expenses in the last 90 days.' };
  } else {
    const amounts = expenses.map((e: Doc) => e.amount as number).sort((a, b) => a - b);
    const median = amounts[Math.floor(amounts.length / 2)];
    const impulseCategories = new Set(['Shopping', 'Entertainment', 'Food']);
    const impulseAmount = expenses
      .filter((e: Doc) => impulseCategories.has(e.category) && e.amount <= median)
      .reduce((sum, e: Doc) => sum + (e.amount ?? 0), 0);
    const share = impulseAmount / expenseTotal;
    impulseSpending = {
      score: clamp(Math.round(100 - share * 200), 0, 100),
      detail: `${Math.round(share * 100)}% of spending was small Shopping, Entertainment or Food purchases.`,
    };
  }

  const score = Math.round(
    savingsRate.score * 0.35 +
      budgetControl.score * 0.25 +
      billsOnTime.score * 0.2 +
      impulseSpending.score * 0.2,
  );
  const label =
    score >= 80 ? 'Excellent' : score >= 65 ? 'Good' : score >= 50 ? 'Fair' : score >= 35 ? 'Needs attention' : 'At risk';

  return {
    score,
    state: 'ready',
    label,
    components: { savingsRate, budgetControl, billsOnTime, impulseSpending },
    totals,
  };
}

/* ------------------------------------------------------------------ */
/* Shared series / heatmap / insight cards (dashboard + reports +      */
/* insights use the same code so the dashboard needs ONE API call)    */
/* ------------------------------------------------------------------ */

export interface SeriesPoint { month: string; label: string; income: number; expenses: number; saved: number }

/** Monthly income/expense/saved buckets for [firstMonth, end). */
export async function monthlySeries(
  userId: string, firstMonth: Date, months: number, end: Date,
): Promise<SeriesPoint[]> {
  const rows = await Transaction.aggregate([
    { $match: { user: new Types.ObjectId(userId), type: { $in: ['income', 'expense'] }, date: { $gte: firstMonth, $lt: end } } },
    { $group: { _id: { year: { $year: '$date' }, month: { $month: '$date' }, type: '$type' }, total: { $sum: '$amount' } } },
  ]);
  const byKey = new Map<string, number>();
  for (const r of rows) byKey.set(`${r._id.year}-${r._id.month}-${r._id.type}`, r.total ?? 0);
  const series: SeriesPoint[] = [];
  for (let i = 0; i < months; i += 1) {
    const monthDate = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + i, 1);
    const income = round2(byKey.get(`${monthDate.getFullYear()}-${monthDate.getMonth() + 1}-income`) ?? 0);
    const expenses = round2(byKey.get(`${monthDate.getFullYear()}-${monthDate.getMonth() + 1}-expense`) ?? 0);
    series.push({ month: monthKey(monthDate), label: monthLabel(monthDate), income, expenses, saved: round2(income - expenses) });
  }
  return series;
}

/** 84-day daily expense totals for the spending heatmap. */
export async function spendingHeatmap(userId: string, now = new Date()) {
  const start = addDays(startOfDay(now), -83);
  const end = addDays(startOfDay(now), 1);
  const rows = await Transaction.aggregate([
    { $match: { user: new Types.ObjectId(userId), type: 'expense', date: { $gte: start, $lt: end } } },
    { $group: { _id: { year: { $year: '$date' }, month: { $month: '$date' }, day: { $dayOfMonth: '$date' } }, total: { $sum: '$amount' } } },
  ]);
  const byDay = new Map<string, number>();
  for (const row of rows) {
    byDay.set(dayKey(new Date(row._id.year, row._id.month - 1, row._id.day)), round2(row.total ?? 0));
  }
  return Array.from({ length: 84 }, (_, i) => {
    const key = dayKey(addDays(start, i));
    return { date: key, total: byDay.get(key) ?? 0 };
  });
}

export interface InsightCard { title: string; body: string; tone: 'good' | 'warn' | 'info' }

/** Plain-language insight cards from already-computed pieces. */
export function buildInsightCards(
  health: Health,
  breakdown: { category: string; percent: number }[],
  budgetInfo: Awaited<ReturnType<typeof budgetsWithProgress>>,
  overdueBills: number,
): InsightCard[] {
  const insights: InsightCard[] = [];
  if (health.state === 'not-enough-data') {
    insights.push({
      title: 'Add a few transactions',
      body: 'Once you have at least 5 income and expense transactions, your health score and personal insights will appear here.',
      tone: 'info',
    });
  } else {
    const { savingsRate, impulseSpending } = health.components;
    if (health.totals.saved > 0) {
      insights.push({ title: 'You are saving money', body: savingsRate.detail, tone: savingsRate.score >= 50 ? 'good' : 'info' });
    } else {
      insights.push({ title: 'Spending is above income', body: savingsRate.detail, tone: 'warn' });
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
      insights.push({ title: 'Budgets are under control', body: 'Every budget is still within its limit for this period.', tone: 'good' });
    }
    if (impulseSpending.score < 50) {
      insights.push({ title: 'Small purchases add up', body: impulseSpending.detail, tone: 'warn' });
    }
  }
  if (overdueBills > 0) {
    insights.push({
      title: overdueBills === 1 ? 'A bill is overdue' : `${overdueBills} bills are overdue`,
      body: 'Pay overdue bills soon to avoid late fees and protect your health score.',
      tone: 'warn',
    });
  }
  return insights;
}
