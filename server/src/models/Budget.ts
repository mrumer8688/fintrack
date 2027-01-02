import { Schema, model } from 'mongoose';

const budgetSchema = new Schema(
  {
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  category: { type: String, required: true },
  limit: { type: Number, required: true, min: 0 },
  period: { type: String, enum: ['monthly', 'weekly'], default: 'monthly' },
  },
  { timestamps: true },
);

budgetSchema.index({ user: 1, createdAt: 1 });

export const Budget = model('Budget', budgetSchema);
