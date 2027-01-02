import { Schema, model } from 'mongoose';

/**
 * A recurring income/expense rule (salary, rent, subscriptions).
 * Due transactions are generated when the user opens the app (login,
 * dashboard fetch, or POST /api/recurring/run) — no cron needed.
 * nextDue/lastGenerated plus a unique index on the generated
 * transaction make generation duplicate-safe.
 */
const recurringRuleSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    account: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: ['income', 'expense'], required: true },
    amount: { type: Number, required: true, min: 0 },
    category: { type: String, required: true, trim: true, maxlength: 40 },
    note: { type: String, default: '', maxlength: 200 },
    tags: { type: [String], default: [] },
    frequency: { type: String, enum: ['weekly', 'monthly'], required: true },
    startDate: { type: Date, required: true },
    nextDue: { type: Date, required: true, index: true },
    lastGenerated: { type: Date, default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// App-open due check: only this user's active, due rules.
recurringRuleSchema.index({ user: 1, active: 1, nextDue: 1 });

export const RecurringRule = model('RecurringRule', recurringRuleSchema);
