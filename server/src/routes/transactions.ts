import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Goal } from '../models/Goal';
import { Transaction } from '../models/Transaction';
import { Receipt } from '../models/Receipt';
import { parseReceiptDataUrl, ParsedReceipt } from '../lib/receipt';
import { requireAuth } from '../middleware/auth';
import {
  accountNameMap,
  amountSchema,
  applyTransactionEffect,
  dateSchema,
  escapeRegExp,
  findOwned,
  handler,
  isValidId,
  notFound,
  parseBody,
  parseRangeDate,
  round2,
  serializeTransaction,
  tagsSchema,
} from '../lib/finance';

/**
 * Income/expense transactions (Step 4). Creating, editing and deleting
 * a transaction always keeps account balances in step: edit reverses
 * the old effect and applies the new one (including account changes).
 * Transfers are created via POST /api/accounts/transfer (or a goal
 * contribution); they cannot be edited here, but deleting one reverses
 * both accounts (and a goal contribution also reduces the goal).
 */
const router = Router();
router.use(requireAuth);

const writeSchema = z.object({
  type: z.enum(['income', 'expense'], {
    errorMap: () => ({ message: 'Please choose income or expense.' }),
  }),
  amount: amountSchema(),
  category: z.string().trim().min(1, 'Please choose a category.').max(40),
  accountId: z.string().min(1, 'Please choose an account.'),
  note: z.string().trim().max(200).optional(),
  merchant: z.string().trim().max(80).optional(),
  date: dateSchema.optional(),
  tags: tagsSchema.optional(),
  // Receipt photo as a base64 data URL (client-resized/compressed).
  // On edit: omitted = keep current, null = remove, object = replace.
  receipt: z
    .union([z.object({ dataUrl: z.string().max(3_000_000) }), z.null()])
    .optional(),
});

const querySchema = z.object({
  search: z.string().trim().max(100).optional(),
  type: z.enum(['income', 'expense', 'transfer']).optional(),
  category: z.string().trim().max(40).optional(),
  accountId: z.string().optional(),
  tag: z.string().trim().toLowerCase().max(24).optional(),
  from: z.string().optional(),
  minAmount: z.coerce.number().min(0).optional(),
  maxAmount: z.coerce.number().min(0).optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Validates a receipt payload; sends the 400 and returns undefined on error. */
function checkedReceipt(
  input: { dataUrl: string } | null | undefined,
  res: Parameters<typeof parseBody>[2],
): ParsedReceipt | null | 'keep' | undefined {
  // 'keep' = field omitted; undefined return = error already sent.
  if (input === undefined) return 'keep';
  if (input === null) return null;
  const parsed = parseReceiptDataUrl(input.dataUrl);
  if (!parsed.ok) {
    res.status(400).json({
      message: 'Please check the highlighted fields.',
      fields: { receipt: parsed.message },
    });
    return undefined;
  }
  return parsed.receipt;
}

/** Stores/replaces the receipt for a transaction and syncs hasReceipt. */
async function saveReceipt(
  transactionId: unknown,
  userId: string,
  receipt: ParsedReceipt,
): Promise<void> {
  await Receipt.findOneAndUpdate(
    { transaction: transactionId },
    {
      user: userId,
      transaction: transactionId,
      contentType: receipt.contentType,
      data: receipt.data,
      size: receipt.size,
    },
    { upsert: true, new: true },
  );
}

async function removeReceipt(transactionId: unknown): Promise<void> {
  await Receipt.deleteOne({ transaction: transactionId });
}

router.get(
  '/',
  handler(async (req, res) => {
    const query = parseBody(querySchema, req.query, res);
    if (!query) return;

    const filter: Record<string, unknown> = { user: new Types.ObjectId(req.userId) };
    if (query.type) filter.type = query.type;
    if (query.category) filter.category = query.category;
    if (query.tag) filter.tags = query.tag;
    if (query.accountId) {
      if (!isValidId(query.accountId)) return notFound(res, 'Account');
      const accountObjectId = new Types.ObjectId(query.accountId);
      filter.$or = [{ account: accountObjectId }, { toAccount: accountObjectId }];
    }
    if (query.minAmount !== undefined || query.maxAmount !== undefined) {
      const amount: Record<string, number> = {};
      if (query.minAmount !== undefined) amount.$gte = query.minAmount;
      if (query.maxAmount !== undefined) amount.$lte = query.maxAmount;
      filter.amount = amount;
    }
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
        // A bare YYYY-MM-DD `to` becomes next midnight (exclusive);
        // a full timestamp is inclusive.
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.to.trim())) date.$lt = to;
        else date.$lte = to;
      }
      filter.date = date;
    }
    if (query.search) {
      const pattern = { $regex: escapeRegExp(query.search), $options: 'i' };
      const searchOr = [{ note: pattern }, { merchant: pattern }, { category: pattern }, { tags: pattern }];
      // Combine with the account $or (if any) via $and.
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    const [total, rows, totalsRows, names] = await Promise.all([
      Transaction.countDocuments(filter),
      Transaction.find(filter)
        .sort({ date: -1, createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean(),
      // Totals cover the whole filtered set, excluding transfers
      // (so a type=transfer filter yields zero totals).
      Transaction.aggregate([
        {
          $match: {
            ...filter,
            type: query.type
              ? query.type === 'transfer'
                ? '__none__'
                : query.type
              : { $in: ['income', 'expense'] },
          },
        },
        { $group: { _id: '$type', total: { $sum: '$amount' } } },
      ]),
      accountNameMap(req.userId!),
    ]);

    const income = round2(totalsRows.find((r) => r._id === 'income')?.total ?? 0);
    const expenses = round2(totalsRows.find((r) => r._id === 'expense')?.total ?? 0);

    res.json({
      transactions: rows.map((tx) => serializeTransaction(tx, names)),
      total,
      page: query.page,
      pages: Math.max(1, Math.ceil(total / query.limit)),
      totals: { income, expenses },
    });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(writeSchema, req.body, res);
    if (!data) return;
    const account = await findOwned(Account, data.accountId, req.userId!);
    if (!account) return notFound(res, 'Account');
    const receipt = checkedReceipt(data.receipt, res);
    if (receipt === undefined) return;

    const transaction = await Transaction.create({
      user: req.userId,
      account: account._id,
      type: data.type,
      amount: data.amount,
      category: data.category,
      note: data.note ?? '',
      merchant: data.merchant ?? '',
      date: data.date ?? new Date(),
      hasReceipt: Boolean(receipt && receipt !== 'keep'),
      tags: data.tags ?? [],
    });
    if (receipt && receipt !== 'keep') await saveReceipt(transaction._id, req.userId!, receipt);
    await applyTransactionEffect(transaction, 1);
    const names = await accountNameMap(req.userId!);
    res.status(201).json({ transaction: serializeTransaction(transaction, names) });
  }),
);

router.put(
  '/:id',
  handler(async (req, res) => {
    const data = parseBody(writeSchema, req.body, res);
    if (!data) return;
    const transaction = await findOwned(Transaction, req.params.id, req.userId!);
    if (!transaction) return notFound(res, 'Transaction');
    if (transaction.type === 'transfer') {
      return res.status(400).json({
        message: 'Transfers cannot be edited. Delete the transfer and create a new one instead.',
      });
    }
    const account = await findOwned(Account, data.accountId, req.userId!);
    if (!account) return notFound(res, 'Account');
    const receipt = checkedReceipt(data.receipt, res);
    if (receipt === undefined) return;

    // Reverse the old effect first, then apply the new one — this also
    // covers changing the account, type, or amount.
    await applyTransactionEffect(transaction, -1);
    transaction.type = data.type;
    transaction.amount = data.amount;
    transaction.category = data.category;
    transaction.account = account._id;
    if (data.note !== undefined) transaction.note = data.note;
    if (data.merchant !== undefined) transaction.merchant = data.merchant;
    if (data.date !== undefined) transaction.date = data.date;
    if (data.tags !== undefined) transaction.tags = data.tags;
    if (receipt !== 'keep') transaction.hasReceipt = Boolean(receipt);
    await transaction.save();
    if (receipt && receipt !== 'keep') await saveReceipt(transaction._id, req.userId!, receipt);
    else if (receipt === null) await removeReceipt(transaction._id);
    await applyTransactionEffect(transaction, 1);

    const names = await accountNameMap(req.userId!);
    res.json({ transaction: serializeTransaction(transaction, names) });
  }),
);

router.delete(
  '/:id',
  handler(async (req, res) => {
    const transaction = await findOwned(Transaction, req.params.id, req.userId!);
    if (!transaction) return notFound(res, 'Transaction');

    await applyTransactionEffect(transaction, -1);

    // Keep linked records consistent: deleting a goal contribution
    // reduces the goal; deleting a bill-payment expense un-pays the bill.
    if (transaction.goal) {
      const goal = await Goal.findOne({ _id: transaction.goal, user: req.userId });
      if (goal) {
        goal.saved = round2(Math.max(0, (goal.saved ?? 0) - transaction.amount));
        await goal.save();
      }
    }
    const bill = await Bill.findOne({ user: req.userId, transaction: transaction._id });
    if (bill) {
      bill.paid = false;
      bill.paidAt = null;
      bill.account = null;
      bill.transaction = null;
      await bill.save();
    }

    await removeReceipt(transaction._id);
    await transaction.deleteOne();
    res.json({ message: 'Transaction deleted.' });
  }),
);


/**
 * Receipt photo bytes. Owner-only: another user's transaction (or a
 * transaction without a receipt) is a plain 404. Served with private
 * no-store caching so the image never lands in a shared cache.
 */
router.get(
  '/:id/receipt',
  handler(async (req, res) => {
    const transaction = await findOwned(Transaction, req.params.id, req.userId!);
    if (!transaction) return notFound(res, 'Receipt');
    const receipt = await Receipt.findOne({ transaction: transaction._id, user: req.userId });
    if (!receipt) return notFound(res, 'Receipt');
    res.setHeader('Content-Type', receipt.contentType);
    res.setHeader('Content-Length', String(receipt.size ?? receipt.data.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline; filename="receipt"');
    res.send(receipt.data);
  }),
);

export default router;
