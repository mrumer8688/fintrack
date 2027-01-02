import { Schema, model } from 'mongoose';

const billSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    dueDate: { type: Date, required: true },
    paid: { type: Boolean, default: false },
    recurring: { type: Boolean, default: false },
    // Expense category used when the bill is paid from an account.
    category: { type: String, default: '' },
    // Account the bill was paid from (null when paid without one).
    account: { type: Schema.Types.ObjectId, ref: 'Account', default: null },
    paidAt: { type: Date, default: null },
    // Expense transaction created by paying from an account, so
    // "unpay" can reverse exactly that transaction and balance.
    transaction: { type: Schema.Types.ObjectId, ref: 'Transaction', default: null },
  },
  { timestamps: true },
);

// Upcoming/overdue bills: user + unpaid + soonest due first.
billSchema.index({ user: 1, paid: 1, dueDate: 1 });

export const Bill = model('Bill', billSchema);
