import { Router } from 'express';
import { z } from 'zod';
import { Account } from '../models/Account';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { requireAuth } from '../middleware/auth';
import {
  ACCOUNT_TYPES,
  CURRENCIES,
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
  serializeAccount,
  serializeTransaction,
} from '../lib/finance';

/** Accounts/wallets and transfers between them (Step 4). */
const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Please enter an account name.').max(60),
  type: z.enum(ACCOUNT_TYPES, { errorMap: () => ({ message: 'Please choose an account type.' }) }),
  initialBalance: z.number().finite('Please enter a valid opening balance.').optional(),
  currency: z.enum(CURRENCIES).optional(),
  color: colorSchema.optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, 'Please enter an account name.').max(60).optional(),
  type: z.enum(ACCOUNT_TYPES).optional(),
  color: colorSchema.optional(),
  currency: z.enum(CURRENCIES).optional(),
});

const transferSchema = z.object({
  fromAccountId: z.string().min(1, 'Please choose the account to transfer from.'),
  toAccountId: z.string().min(1, 'Please choose the account to transfer to.'),
  amount: amountSchema('transfer amount'),
  note: z.string().trim().max(200).optional(),
  date: dateSchema.optional(),
});

router.get(
  '/',
  handler(async (req, res) => {
    const accounts = await Account.find({ user: req.userId }).sort({ createdAt: 1 }).lean();
    const serialized = accounts.map(serializeAccount);
    const totalBalance = round2(serialized.reduce((sum, a) => sum + a.balance, 0));
    res.json({ accounts: serialized, totalBalance });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(createSchema, req.body, res);
    if (!data) return;
    const user = await User.findById(req.userId).select('currency').lean();
    const account = await Account.create({
      user: req.userId,
      name: data.name,
      type: data.type,
      balance: round2(data.initialBalance ?? 0),
      currency: data.currency ?? user?.currency ?? 'PKR',
      color: data.color ?? '#e85d04',
    });
    res.status(201).json({ account: serializeAccount(account) });
  }),
);

/**
 * Moves money between two of the user's accounts. Recorded as a single
 * type:'transfer', category:'Transfer' transaction — never counted as
 * income or expense. Registered before /:id so "transfer" is not an id.
 */
router.post(
  '/transfer',
  handler(async (req, res) => {
    const data = parseBody(transferSchema, req.body, res);
    if (!data) return;
    if (data.fromAccountId === data.toAccountId) {
      return res.status(400).json({
        message: 'Please choose two different accounts.',
        fields: { toAccountId: 'Choose a different account to transfer to.' },
      });
    }
    const from = await findOwned(Account, data.fromAccountId, req.userId!);
    if (!from) return notFound(res, 'Account');
    const to = await findOwned(Account, data.toAccountId, req.userId!);
    if (!to) return notFound(res, 'Account');
    if (data.amount > round2(from.balance ?? 0)) {
      return res.status(400).json({
        message: 'This account does not have enough balance for that transfer.',
        fields: { amount: 'Amount is more than the available balance.' },
      });
    }

    const transaction = await Transaction.create({
      user: req.userId,
      account: from._id,
      toAccount: to._id,
      type: 'transfer',
      amount: data.amount,
      category: 'Transfer',
      note: data.note ?? '',
      merchant: '',
      date: data.date ?? new Date(),
    });
    const updatedFrom = await adjustBalance(from._id, req.userId!, -data.amount);
    const updatedTo = await adjustBalance(to._id, req.userId!, data.amount);
    const names = await accountNameMap(req.userId!);
    res.json({
      transaction: serializeTransaction(transaction, names),
      accounts: [serializeAccount(updatedFrom!), serializeAccount(updatedTo!)],
    });
  }),
);

router.put(
  '/:id',
  handler(async (req, res) => {
    const data = parseBody(updateSchema, req.body, res);
    if (!data) return;
    const account = await findOwned(Account, req.params.id, req.userId!);
    if (!account) return notFound(res, 'Account');
    Object.assign(account, data);
    await account.save();
    res.json({ account: serializeAccount(account) });
  }),
);

router.delete(
  '/:id',
  handler(async (req, res) => {
    const account = await findOwned(Account, req.params.id, req.userId!);
    if (!account) return notFound(res, 'Account');
    const inUse = await Transaction.exists({
      user: req.userId,
      $or: [{ account: account._id }, { toAccount: account._id }],
    });
    if (inUse) {
      return res.status(409).json({
        message: 'This account has transactions, so it cannot be deleted. Delete its transactions first.',
      });
    }
    await account.deleteOne();
    res.json({ message: 'Account deleted.' });
  }),
);

export default router;
