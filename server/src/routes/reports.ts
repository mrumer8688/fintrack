import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap,
  categoryBreakdown,
  categoryBreakdownBetween,
  dayKey,
  handler,
  monthKey,
  monthLabel,
  parseBody,
  parseRangeDate,
  PERIOD_IDS,
  periodRange,
  round2,
  startOfMonth,
  startOfNextMonth,
} from '../lib/finance';

/**
 * Reports (Step 4): monthly income/expense/saved series, current-month
 * category breakdown and top merchants, plus a CSV export. Transfers
 * are excluded from every total; they do appear in the CSV (with their
 * type) so the export is a complete history.
 */
const router = Router();
router.use(requireAuth);

const querySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).default(6),
  // Shared topbar period; when present it drives the series AND the
  // category/merchant breakdowns. Legacy ?months= keeps its old
  // current-month breakdown behaviour.
  period: z.enum(PERIOD_IDS).optional(),
});

const csvQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

router.get(
  '/',
  handler(async (req, res) => {
    const query = parseBody(querySchema, req.query, res);
    if (!query) return;
    const now = new Date();
    const range = query.period ? periodRange(query.period, now) : null;
    const months = range ? range.seriesMonths : query.months;
    const firstMonth = range
      ? range.from
      : new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
    const end = range ? range.to : startOfNextMonth(now);

    const rows = await Transaction.aggregate([
      {
        $match: {
          user: new Types.ObjectId(req.userId),
          type: { $in: ['income', 'expense'] },
          date: { $gte: firstMonth, $lt: end },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: '$date' },
            month: { $month: '$date' },
            type: '$type',
          },
          total: { $sum: '$amount' },
        },
      },
    ]);

    const series = [];
    for (let i = 0; i < months; i += 1) {
      const monthDate = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + i, 1);
      const sumFor = (type: string) =>
        round2(
          rows.find(
            (r) =>
              r._id.year === monthDate.getFullYear() &&
              r._id.month === monthDate.getMonth() + 1 &&
              r._id.type === type,
          )?.total ?? 0,
        );
      const income = sumFor('income');
      const expenses = sumFor('expense');
      series.push({
        month: monthKey(monthDate),
        label: monthLabel(monthDate),
        income,
        expenses,
        saved: round2(income - expenses),
      });
    }

    const breakdownFrom = range ? range.from : startOfMonth(now);
    const [breakdown, merchantRows] = await Promise.all([
      range
        ? categoryBreakdownBetween(req.userId!, range.from, range.to)
        : categoryBreakdown(req.userId!, now),
      Transaction.aggregate([
        {
          $match: {
            user: new Types.ObjectId(req.userId),
            type: 'expense',
            date: { $gte: breakdownFrom, $lt: end },
          },
        },
        {
          $group: {
            // Merchant, falling back to note, then category.
            _id: {
              $cond: [
                { $gt: [{ $strLenCP: { $ifNull: ['$merchant', ''] } }, 0] },
                '$merchant',
                {
                  $cond: [
                    { $gt: [{ $strLenCP: { $ifNull: ['$note', ''] } }, 0] },
                    '$note',
                    '$category',
                  ],
                },
              ],
            },
            amount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { amount: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const totals = {
      income: round2(series.reduce((sum, m) => sum + m.income, 0)),
      expenses: round2(series.reduce((sum, m) => sum + m.expenses, 0)),
      saved: 0,
    };
    totals.saved = round2(totals.income - totals.expenses);

    res.json({
      period: range
        ? { id: range.id, label: range.label, from: range.from.toISOString(), to: range.to.toISOString(), seriesMonths: range.seriesMonths }
        : null,
      series,
      categories: breakdown.map(({ category, amount, percent }) => ({ category, amount, percent })),
      topMerchants: merchantRows.map((row) => ({
        name: row._id as string,
        amount: round2(row.amount ?? 0),
        count: row.count as number,
      })),
      totals,
    });
  }),
);

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

router.get(
  '/export.csv',
  handler(async (req, res) => {
    const query = parseBody(csvQuerySchema, req.query, res);
    if (!query) return;
    const filter: Record<string, unknown> = { user: req.userId };
    if (query.from || query.to) {
      const date: Record<string, Date> = {};
      if (query.from) {
        const from = parseRangeDate(query.from, false);
        if (!from) {
          return res.status(400).json({
            message: 'Please check the highlighted fields.',
            fields: { from: 'Please enter a valid date.' },
          });
        }
        date.$gte = from;
      }
      if (query.to) {
        const to = parseRangeDate(query.to, true);
        if (!to) {
          return res.status(400).json({
            message: 'Please check the highlighted fields.',
            fields: { to: 'Please enter a valid date.' },
          });
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.to.trim())) date.$lt = to;
        else date.$lte = to;
      }
      filter.date = date;
    }

    const [rows, names] = await Promise.all([
      Transaction.find(filter).sort({ date: 1, createdAt: 1 }).lean(),
      accountNameMap(req.userId!),
    ]);

    const lines = ['date,type,category,merchant,note,account,amount'];
    for (const tx of rows as Array<Record<string, any>>) {
      const fromName = names.get(String(tx.account)) ?? 'Unknown account';
      const account =
        tx.type === 'transfer' && tx.toAccount
          ? `${fromName} -> ${names.get(String(tx.toAccount)) ?? 'Unknown account'}`
          : fromName;
      lines.push(
        [
          dayKey(new Date(tx.date)),
          tx.type,
          tx.category,
          tx.merchant ?? '',
          tx.note ?? '',
          account,
          round2(tx.amount ?? 0).toFixed(2),
        ]
          .map(csvCell)
          .join(','),
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fintrack-transactions.csv"');
    res.send(`${lines.join('\n')}\n`);
  }),
);

export default router;
