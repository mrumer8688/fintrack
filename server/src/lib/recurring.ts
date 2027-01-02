import { RecurringRule } from '../models/RecurringRule';
import { Transaction } from '../models/Transaction';
import { addDays, addOneMonth, applyTransactionEffect, startOfDay } from './finance';

/**
 * Recurring transaction generation. Runs when the user opens the app
 * (login, dashboard fetch, recurring screen, or POST /recurring/run)
 * instead of a cron job. Duplicate-safe three ways:
 * - nextDue only moves forward and is saved after each generation;
 * - a unique (recurringRule, recurringDueDate) index on Transaction;
 * - a per-run cap so a long-dormant weekly rule cannot flood.
 */
const MAX_PER_RULE_PER_RUN = 60;

export function advanceDue(date: Date, frequency: string): Date {
  return frequency === 'weekly' ? addDays(date, 7) : addOneMonth(date);
}

/** Next occurrence on/after `from`, advancing from `due` (no generation). */
export function nextOccurrenceOnOrAfter(due: Date, frequency: string, from: Date): Date {
  let next = new Date(due);
  let guard = 0;
  while (next < from && guard < 600) {
    next = advanceDue(next, frequency);
    guard += 1;
  }
  return next;
}

export interface RecurringRunResult {
  generated: number;
  rulesChecked: number;
}

/** Generates every due transaction for one user. Never throws per-rule. */
export async function generateDueRecurring(
  userId: string,
  now = new Date(),
): Promise<RecurringRunResult> {
  const rules = await RecurringRule.find({ user: userId, active: true, nextDue: { $lte: now } });
  let generated = 0;
  for (const rule of rules) {
    try {
      let created = 0;
      while (rule.nextDue <= now && created < MAX_PER_RULE_PER_RUN) {
        const due = new Date(rule.nextDue);
        try {
          const tx = await Transaction.create({
            user: userId,
            account: rule.account,
            type: rule.type,
            amount: rule.amount,
            category: rule.category,
            merchant: rule.title,
            note: rule.note || 'Recurring',
            tags: rule.tags ?? [],
            date: due,
            recurringRule: rule._id,
            recurringDueDate: due,
          });
          await applyTransactionEffect(tx, 1);
          generated += 1;
          created += 1;
        } catch (err) {
          // Already generated for this due date (concurrent run):
          // skip creation, still advance so we never retry forever.
          if ((err as { code?: number }).code !== 11000) throw err;
        }
        rule.lastGenerated = due;
        rule.nextDue = advanceDue(due, rule.frequency);
        await rule.save();
      }
      // Still behind after the cap (very old weekly rule): jump to
      // the next future occurrence instead of flooding next open.
      if (rule.nextDue <= now) {
        rule.nextDue = nextOccurrenceOnOrAfter(rule.nextDue, rule.frequency, startOfDay(now));
        await rule.save();
      }
    } catch (err) {
      console.error('[recurring] generation failed for a rule:', (err as Error).message);
    }
  }
  return { generated, rulesChecked: rules.length };
}
