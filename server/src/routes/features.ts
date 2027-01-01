import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Category } from '../models/Category';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap, addDays, applyTransactionEffect, budgetsWithProgress, dayKey,
  handler, monthKey, parseBody, round2, serializeTransaction, startOfDay,
} from '../lib/finance';

/** Calendar, notifications and CSV import (all user-scoped). */
const router = Router();
router.use(requireAuth);

/* ---------------- Calendar ---------------- */
router.get('/calendar', handler(async (req, res) => {
  const month = typeof req.query.month === 'string' ? req.query.month : monthKey(new Date());
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    return res.status(400).json({ message: 'Please choose a valid month.', fields: { month: 'Use YYYY-MM.' } });
  }
  const from = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  const to = new Date(Number(match[1]), Number(match[2]), 1);
  const rows = await Transaction.find({
    user: req.userId, type: { $in: ['income', 'expense'] }, date: { $gte: from, $lt: to },
  }).select('type amount date').lean();
  const days: Record<string, { date: string; income: number; expenses: number; count: number }> = {};
  let income = 0; let expenses = 0;
  for (const tx of rows as any[]) {
    const key = dayKey(new Date(tx.date));
    days[key] ??= { date: key, income: 0, expenses: 0, count: 0 };
    days[key].count += 1;
    if (tx.type === 'income') { days[key].income = round2(days[key].income + tx.amount); income += tx.amount; }
    else { days[key].expenses = round2(days[key].expenses + tx.amount); expenses += tx.amount; }
  }
  res.json({
    month, days: Object.values(days).sort((a, b) => a.date.localeCompare(b.date)),
    summary: { income: round2(income), expenses: round2(expenses), net: round2(income - expenses) },
  });
}));

/* ---------------- Notifications ---------------- */
interface Notice { key: string; kind: string; title: string; body: string; tone: string; link: string; read: boolean; }

async function buildNotifications(userId: string): Promise<Notice[]> {
  const user: any = await User.findById(userId).lean();
  const state = new Map<string, string>((user?.notificationState ?? []).map((n: any) => [n.key, n.status]));
  const notices: Omit<Notice, 'read'>[] = [];
  const now = new Date();
  const prefs = user?.settings?.notifications ?? {};

  if (prefs.budgetAlerts !== false) {
    const { budgets } = await budgetsWithProgress(userId, now);
    for (const b of budgets) {
      if (b.status === 'safe') continue;
      notices.push({
        key: `budget:${b.id}:${b.status}:${monthKey(now)}`, kind: 'budget',
        title: b.status === 'over' ? `${b.category} budget is over the limit` : `${b.category} budget is nearly used`,
        body: `${b.percent}% used this period.`, tone: b.status === 'over' ? 'red' : 'amber', link: '/app/budgets',
      });
    }
  }
  if (prefs.billReminders !== false) {
    const bills: any[] = await Bill.find({ user: userId, paid: false }).sort({ dueDate: 1 }).lean();
    for (const bill of bills) {
      const due = startOfDay(new Date(bill.dueDate));
      const today = startOfDay(now);
      if (due > addDays(today, 3)) continue;
      const overdue = due < today;
      notices.push({
        key: `bill:${bill._id}:${overdue ? 'overdue' : 'due'}:${dayKey(due)}`, kind: 'bill',
        title: overdue ? `${bill.name} bill is overdue` : `${bill.name} bill is due soon`,
        body: `Due ${due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`,
        tone: overdue ? 'red' : 'amber', link: '/app/bills',
      });
    }
  }
  const goals: any[] = await Goal.find({ user: userId }).lean();
  for (const goal of goals) {
    if (!goal.target || goal.target <= 0) continue;
    const pct = Math.floor(((goal.saved ?? 0) / goal.target) * 100);
    const milestone = [100, 90, 75, 50].find((m) => pct >= m);
    if (!milestone) continue;
    notices.push({
      key: `goal:${goal._id}:${milestone}`, kind: 'goal',
      title: milestone === 100 ? `${goal.name} goal reached` : `${goal.name} goal is ${milestone}% there`,
      body: 'Keep going — your savings goal is making progress.', tone: 'green', link: '/app/goals',
    });
  }
  const accounts: any[] = await Account.find({ user: userId }).lean();
  for (const account of accounts) {
    const balance = account.balance ?? 0;
    if (balance === 0 || balance >= 1000) continue;
    notices.push({
      key: `low:${account._id}:${dayKey(now)}`, kind: 'balance',
      title: balance < 0 ? `${account.name} balance is below zero` : `${account.name} balance is low`,
      body: 'Check this account before your next payment.', tone: balance < 0 ? 'red' : 'amber', link: '/app/accounts',
    });
  }
  return notices
    .filter((n) => state.get(n.key) !== 'dismissed')
    .map((n) => ({ ...n, read: state.get(n.key) === 'read' }));
}

router.get('/notifications', handler(async (req, res) => {
  const notifications = await buildNotifications(req.userId!);
  res.json({ notifications, unread: notifications.filter((n) => !n.read).length });
}));

const stateSchema = z.object({ keys: z.array(z.string().min(1).max(200)).min(1).max(100) });
async function setState(userId: string, keys: string[], status: 'read' | 'dismissed') {
  const user: any = await User.findById(userId);
  if (!user) return;
  const existing = new Map<string, any>((user.notificationState ?? []).map((n: any) => [n.key, n]));
  for (const key of keys) existing.set(key, { key, status, updatedAt: new Date() });
  user.notificationState = [...existing.values()].slice(-300);
  await user.save();
}
router.post('/notifications/read', handler(async (req, res) => {
  const data = parseBody(stateSchema, req.body, res); if (!data) return;
  await setState(req.userId!, data.keys, 'read');
  res.json({ message: 'Notifications marked as read.' });
}));
router.post('/notifications/dismiss', handler(async (req, res) => {
  const data = parseBody(stateSchema, req.body, res); if (!data) return;
  await setState(req.userId!, data.keys, 'dismissed');
  res.json({ message: 'Notification dismissed.' });
}));

/* ---------------- CSV import (bulk) ---------------- */
const importSchema = z.object({
  rows: z.array(z.object({
    date: z.string().max(40).optional(),
    title: z.string().trim().max(120).optional(),
    note: z.string().trim().max(200).optional(),
    amount: z.number().finite(),
    type: z.enum(['income', 'expense']).optional(),
    category: z.string().trim().max(40).optional(),
    account: z.string().trim().max(80).optional(),
  })).min(1).max(500),
});
const PALETTE = ['#e85d04', '#faa307', '#2fbf9b', '#4361ee', '#9b5de5', '#e64980', '#00b4d8', '#f48c06'];

router.post('/transactions/import', handler(async (req, res) => {
  const data = parseBody(importSchema, req.body, res); if (!data) return;
  const accounts: any[] = await Account.find({ user: req.userId }).lean();
  if (accounts.length === 0) return res.status(400).json({ message: 'Please create an account before importing.' });
  const byName = new Map(accounts.map((a) => [String(a.name).toLowerCase(), a]));
  const byType = new Map(accounts.map((a) => [String(a.type).toLowerCase(), a]));
  const existing: any[] = await Transaction.find({ user: req.userId }).select('account type amount category merchant note date').lean();
  const seen = new Set(existing.map((t) => dupKey(t)));
  const errors: { row: number; message: string }[] = [];
  let imported = 0; let duplicates = 0;
  const created: any[] = [];

  for (let i = 0; i < data.rows.length; i += 1) {
    const row = data.rows[i];
    const rowNo = i + 2; // header is row 1
    const amount = round2(Math.abs(row.amount));
    if (!amount || amount <= 0) { errors.push({ row: rowNo, message: 'Amount must be greater than 0.' }); continue; }
    const type = row.type ?? (row.amount < 0 ? 'expense' : 'income');
    const date = row.date ? new Date(row.date) : new Date();
    if (Number.isNaN(date.getTime())) { errors.push({ row: rowNo, message: 'Date is not valid.' }); continue; }
    const account = (row.account
      ? byName.get(row.account.toLowerCase()) ?? byType.get(row.account.toLowerCase())
        ?? accounts.find((a) => String(a._id) === row.account)
      : undefined) ?? accounts[0];
    if (row.account && !byName.has(row.account.toLowerCase()) && !byType.has(row.account.toLowerCase())
      && !accounts.some((a) => String(a._id) === row.account)) {
      errors.push({ row: rowNo, message: `Account "${row.account}" was not found.` }); continue;
    }
    const categoryName = row.category?.trim() || 'Other';
    const merchant = (row.title ?? '').trim();
    const note = (row.note ?? '').trim();
    const candidate = { account: account._id, type, amount, category: categoryName, merchant, note, date };
    const key = dupKey(candidate);
    if (seen.has(key)) { duplicates += 1; continue; }
    seen.add(key);

    const known = await Category.exists({
      kind: type, name: { $regex: `^${categoryName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
      $or: [{ user: null }, { user: req.userId }],
    });
    if (!known) {
      await Category.create({
        user: req.userId, name: categoryName, kind: type, isDefault: false, icon: 'spark',
        color: PALETTE[categoryName.length % PALETTE.length],
      }).catch(() => undefined);
    }
    const tx = await Transaction.create({ user: req.userId, ...candidate });
    await applyTransactionEffect(tx, 1);
    created.push(tx);
    imported += 1;
  }
  const names = await accountNameMap(req.userId!);
  res.status(201).json({
    imported, duplicates, errors,
    transactions: created.slice(0, 20).map((tx) => serializeTransaction(tx, names)),
    message: `Imported ${imported} transaction${imported === 1 ? '' : 's'}.`,
  });
}));

function dupKey(t: any): string {
  return [String(t.account), t.type, round2(t.amount), String(t.category).toLowerCase(),
    String(t.merchant ?? '').toLowerCase(), String(t.note ?? '').toLowerCase(),
    dayKey(new Date(t.date))].join('|');
}

export default router;
