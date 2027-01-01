import { Router } from 'express';
import { z } from 'zod';
import { Category } from '../models/Category';
import { Budget } from '../models/Budget';
import { Transaction } from '../models/Transaction';
import { requireAuth } from '../middleware/auth';
import { colorSchema, escapeRegExp, findOwned, handler, notFound, parseBody, serializeCategory } from '../lib/finance';

/** Categories: shared defaults (user: null) plus the user's own (Step 4). */
const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a category name.').max(40),
  kind: z.enum(['income', 'expense'], {
    errorMap: () => ({ message: 'Please choose income or expense.' }),
  }),
  color: colorSchema.optional(),
  icon: z.string().trim().max(30).optional(),
});
const updateSchema = createSchema.partial();

router.get(
  '/',
  handler(async (req, res) => {
    const categories = await Category.find({ $or: [{ user: null }, { user: req.userId }] })
      .sort({ kind: 1, name: 1 })
      .lean();
    res.json({ categories: categories.map(serializeCategory) });
  }),
);

router.post(
  '/',
  handler(async (req, res) => {
    const data = parseBody(createSchema, req.body, res);
    if (!data) return;
    // Case-insensitive duplicate check against the user's own categories.
    const duplicate = await Category.exists({
      user: req.userId,
      kind: data.kind,
      name: { $regex: `^${escapeRegExp(data.name)}$`, $options: 'i' },
    });
    if (duplicate) {
      return res.status(409).json({
        message: 'You already have a category with this name.',
        fields: { name: 'This category already exists.' },
      });
    }
    try {
      const category = await Category.create({
        user: req.userId,
        name: data.name,
        kind: data.kind,
        color: data.color ?? '#e85d04',
        icon: data.icon ?? 'spark',
        isDefault: false,
      });
      return res.status(201).json({ category: serializeCategory(category) });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        return res.status(409).json({
          message: 'You already have a category with this name.',
          fields: { name: 'This category already exists.' },
        });
      }
      throw err;
    }
  }),
);

router.put('/:id', handler(async (req, res) => {
  const data = parseBody(updateSchema, req.body, res); if (!data) return;
  const category = await findOwned(Category, req.params.id, req.userId!);
  if (!category) return notFound(res, 'Category');
  const oldName = category.name;
  const newName = data.name ?? oldName;
  const newKind = data.kind ?? category.kind;
  const duplicate = await Category.exists({ _id: { $ne: category._id }, user: req.userId, kind: newKind,
    name: { $regex: `^${escapeRegExp(newName)}$`, $options: 'i' } });
  if (duplicate) return res.status(409).json({ message: 'You already have a category with this name.', fields: { name: 'This category already exists.' } });
  Object.assign(category, data);
  await category.save();
  if (newName !== oldName) {
    await Transaction.updateMany({ user: req.userId, category: oldName }, { $set: { category: newName } });
    await Budget.updateMany({ user: req.userId, category: oldName }, { $set: { category: newName } });
  }
  res.json({ category: serializeCategory(category) });
}));

router.delete('/:id', handler(async (req, res) => {
  const category = await findOwned(Category, req.params.id, req.userId!);
  if (!category) return notFound(res, 'Category');
  await category.deleteOne();
  res.json({ message: 'Category deleted. Existing transactions keep their category name.' });
}));

export default router;
