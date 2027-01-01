import { Schema, model } from 'mongoose';

const categorySchema = new Schema(
  {
    // null for system default categories (seeded); set for user-created ones.
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: ['income', 'expense'], default: 'expense' },
    color: { type: String, default: '#e85d04' },
    icon: { type: String, default: 'spark' },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// One category name per kind per owner (defaults share user: null),
// which also makes the seed script idempotent via upsert.
categorySchema.index({ user: 1, name: 1, kind: 1 }, { unique: true });

export const Category = model('Category', categorySchema);
