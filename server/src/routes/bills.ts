import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Bill } from '../models/Bill';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import {
  addOneMonth,
  adjustBalance,
  amountSchema,
  dateSchema,
  findOwned,
  handler,
  notFound,
  parseBody,
  serializeBill,
} from '../lib/finance';

/**
 * Bills (Step 4). Status: paid / overdue (due before today) /
 * due-soon (due today to +3 days) / upcoming.
 *
 * Pay choice (documented in the README): paying without an accountId
 * only marks the bill paid. Paying with an accountId also creates an
 * expense transaction (category = bill.category or "Bills", merchant =
 * bill name) and deducts that account; the transaction reference is
 * stored on the bill so "unpay" reverses exactly it. Paying a
 * recurring bill also creates next month's unpaid copy (once — an
 * unpay/re-pay cycle does not duplicate it). Unpay does not remove an
 * already-created next-month copy.
 */
const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a bill name.').max(60),
  amount: amountSchema('bill amount'),
  dueDate: dateSchema,
  recurring: z.boolean().optional(),
  category: z.string().trim().max(40).optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a bill name.').max(60).optional(),
  amount: amountSchema('bill amount').optional(),
  dueDate: dateSchema.optional(),
  recurring: z.boolean().optional(),
  category: z.string().trim().max(40).optional(),
});

const paySchema = z.object({
  accountId: z.string().min(1).optional(),
});

router.get(
  '/',
  handler(async (req, res) => {
    const bills = await Bill.find({ user: req.userId }).sort({ dueDate: 1, createdAt: 1 }).lean();
    res.json({ bills: bills.map((bill) => serializeBill(bill)) });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(createSchema, req.body, res);
    if (!data) return;
    const bill = await Bill.create({
      user: req.userId,
      name: data.name,
      amount: data.amount,
      dueDate: data.dueDate,
      recurring: data.recurring ?? false,
      category: data.category ?? '',
      paid: false,
    });
    res.status(201).json({ bill: serializeBill(bill) });
  }),
);

router.put(
  '/:id',
  handler(async (req, res) => {
    const data = parseBody(updateSchema, req.body, res);
    if (!data) return;
    const bill = await findOwned(Bill, req.params.id, req.userId!);
    if (!bill) return notFound(res, 'Bill');
    Object.assign(bill, data);
    await bill.save();
    res.json({ bill: serializeBill(bill) });
  }),
);

router.delete(
  '/:id',
  handler(async (req, res) => {
    const bill = await findOwned(Bill, req.params.id, req.userId!);
    if (!bill) return notFound(res, 'Bill');
    await bill.deleteOne();
    res.json({ message: 'Bill deleted.' });
  }),
);

router.post(
  '/:id/pay',
  handler(async (req, res) => {
    const data = parseBody(paySchema, req.body, res);
    if (!data) return;
    const bill = await findOwned(Bill, req.params.id, req.userId!);
    if (!bill) return notFound(res, 'Bill');
    if (bill.paid) {
      return res.status(400).json({ message: 'This bill is already paid.' });
    }

    if (data.accountId) {
      const account = await findOwned(Account, data.accountId, req.userId!);
      if (!account) return notFound(res, 'Account');
      const transaction = await Transaction.create({
        user: req.userId,
        account: account._id,
        type: 'expense',
        amount: bill.amount,
        category: bill.category || 'Bills',
        note: `Bill payment: ${bill.name}`,
        merchant: bill.name,
        date: new Date(),
      });
      await adjustBalance(account._id, req.userId!, -bill.amount);
      bill.account = account._id;
      bill.transaction = transaction._id;
    }

    bill.paid = true;
    bill.paidAt = new Date();
    await bill.save();

    // Recurring bills roll forward: next month's unpaid copy, created
    // once (guarded so unpay + re-pay does not duplicate it).
    let nextBill = null;
    if (bill.recurring) {
      const nextDueDate = addOneMonth(new Date(bill.dueDate));
      const existing = await Bill.findOne({
        user: req.userId,
        name: bill.name,
        amount: bill.amount,
        recurring: true,
        paid: false,
        dueDate: nextDueDate,
      });
      nextBill =
        existing ??
        (await Bill.create({
          user: req.userId,
          name: bill.name,
          amount: bill.amount,
          dueDate: nextDueDate,
          recurring: true,
          category: bill.category ?? '',
          paid: false,
        }));
    }

    res.json({ bill: serializeBill(bill), nextBill: nextBill ? serializeBill(nextBill) : null });
  }),
);

router.post(
  '/:id/unpay',
  handler(async (req, res) => {
    const bill = await findOwned(Bill, req.params.id, req.userId!);
    if (!bill) return notFound(res, 'Bill');
    if (!bill.paid) {
      return res.status(400).json({ message: 'This bill is not paid yet.' });
    }

    // Reverse the expense transaction created at pay time, if any.
    if (bill.transaction) {
      const transaction = await Transaction.findOne({ _id: bill.transaction, user: req.userId });
      if (transaction) {
        await adjustBalance(transaction.account, req.userId!, transaction.amount);
        await transaction.deleteOne();
      }
    }
    bill.paid = false;
    bill.paidAt = null;
    bill.account = null;
    bill.transaction = null;
    await bill.save();
    res.json({ bill: serializeBill(bill) });
  }),
);

export default router;
