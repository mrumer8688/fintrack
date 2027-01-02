import { Schema, model } from 'mongoose';

const accountSchema = new Schema(
  {
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true },
  type: { type: String, enum: ['bank', 'cash', 'jazzcash', 'easypaisa', 'card', 'other'], default: 'bank' },
  balance: { type: Number, default: 0 },
  currency: { type: String, default: 'PKR' },
  color: { type: String, default: '#e85d04' },
  },
  { timestamps: true },
);

accountSchema.index({ user: 1, createdAt: 1 });

export const Account = model('Account', accountSchema);
