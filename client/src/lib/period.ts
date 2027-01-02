/** Shared topbar period selector. Ids must match the server (finance.ts). */
export type PeriodId = 'this-month' | 'last-month' | 'last-6-months' | 'this-year';

export const PERIODS: { id: PeriodId; label: string; hint: string }[] = [
  { id: 'this-month', label: 'This Month', hint: 'Current month so far' },
  { id: 'last-month', label: 'Last Month', hint: 'Previous calendar month' },
  { id: 'last-6-months', label: 'Last 6 Months', hint: 'Six months including this one' },
  { id: 'this-year', label: 'This Year', hint: 'January to now' },
];

export const DEFAULT_PERIOD: PeriodId = 'this-month';

export function isPeriodId(value: unknown): value is PeriodId {
  return PERIODS.some((p) => p.id === value);
}

export function periodLabel(id: PeriodId): string {
  return PERIODS.find((p) => p.id === id)?.label ?? 'This Month';
}

/** Monthly buckets the period covers (reports series length). */
export function seriesMonthsFor(id: PeriodId, now = new Date()): number {
  switch (id) {
    case 'last-6-months': return 6;
    case 'this-year': return now.getMonth() + 1;
    default: return 1;
  }
}

/**
 * Dashboard income-vs-expenses chart length: a one-month period still
 * shows the 6-month trend for context; longer periods show themselves.
 */
export function chartMonthsFor(id: PeriodId, now = new Date()): number {
  return Math.max(6, seriesMonthsFor(id, now));
}

export function chartLabelFor(id: PeriodId): string {
  return id === 'this-year' ? 'This year, month by month' : 'Last 6 months';
}
