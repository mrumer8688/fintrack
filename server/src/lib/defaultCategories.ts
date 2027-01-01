import { Category } from '../models/Category';

/**
 * Default categories for every FinTrack install. System categories
 * have user: null and isDefault: true, so every user automatically
 * "has" them; users can add their own later without touching these.
 */
export const DEFAULT_CATEGORIES: Array<{
  name: string;
  kind: 'income' | 'expense';
  color: string;
}> = [
  { name: 'Food', kind: 'expense', color: '#e85d04' },
  { name: 'Bills', kind: 'expense', color: '#faa307' },
  { name: 'Shopping', kind: 'expense', color: '#d6336c' },
  { name: 'Transport', kind: 'expense', color: '#1971c2' },
  { name: 'Health', kind: 'expense', color: '#2fbf9b' },
  { name: 'Education', kind: 'expense', color: '#7048e8' },
  { name: 'Entertainment', kind: 'expense', color: '#f08c00' },
  { name: 'Salary', kind: 'income', color: '#12805c' },
  { name: 'Freelance', kind: 'income', color: '#0ca678' },
  { name: 'Other', kind: 'expense', color: '#868e96' },
];

/**
 * Idempotent: upserts each default category, so running it any number
 * of times leaves exactly one copy of each. Returns how many default
 * categories exist afterwards. Assumes the DB is already connected.
 */
export async function seedDefaultCategories(): Promise<number> {
  for (const category of DEFAULT_CATEGORIES) {
    await Category.updateOne(
      { user: null, name: category.name, kind: category.kind },
      { $set: { color: category.color, isDefault: true } },
      { upsert: true },
    );
  }
  return Category.countDocuments({ user: null, isDefault: true });
}
