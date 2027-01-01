import { Schema, model } from 'mongoose';

const transactionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    account: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    // Destination account for transfers (null for income/expense, and
    // for goal contributions where money leaves the account into a goal).
    toAccount: { type: Schema.Types.ObjectId, ref: 'Account', default: null },
    // Set when this transfer is a goal contribution, so deleting the
    // transaction also reverses the goal's saved amount.
    goal: { type: Schema.Types.ObjectId, ref: 'Goal', default: null },
    type: { type: String, enum: ['income', 'expense', 'transfer'], required: true },
    amount: { type: Number, required: true, min: 0 },
    category: { type: String, required: true },
    note: { type: String, default: '' },
    merchant: { type: String, default: '' },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const Transaction = model('Transaction', transactionSchema);
