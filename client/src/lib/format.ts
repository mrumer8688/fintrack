const SYMBOLS: Record<string, string> = { PKR: 'Rs', USD: '$', EUR: '€', GBP: '£', AED: 'AED', SAR: 'SAR', INR: '₹' };

export function money(amount: number, currency = 'PKR'): string {
  const sym = SYMBOLS[currency] ?? currency;
  const abs = Math.abs(amount);
  const num = abs.toLocaleString('en-US', { maximumFractionDigits: abs % 1 === 0 ? 0 : 2 });
  const sign = amount < 0 ? '−' : '';
  return sym.length > 1 ? `${sign}${sym} ${num}` : `${sign}${sym}${num}`;
}
export function signedMoney(amount: number, type: string, currency = 'PKR'): string {
  if (type === 'income') return `+${money(amount, currency)}`;
  if (type === 'expense') return `−${money(amount, currency)}`;
  return money(amount, currency);
}
export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function todayInput(): string { return new Date().toISOString().slice(0, 10); }
export function dateInput(iso?: string | null): string {
  if (!iso) return todayInput();
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? todayInput() : d.toISOString().slice(0, 10);
}
export function daysUntil(iso: string): number {
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(iso); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}
export function clampPct(n: number): number { return Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0)); }

/** Compact money for tight spots (donut centres): Rs 100k, Rs 1.2M. */
export function moneyCompact(amount: number, currency = 'PKR'): string {
  const sym = SYMBOLS[currency] ?? currency;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  let num: string;
  if (abs >= 1_000_000) num = `${trimZero(abs / 1_000_000)}M`;
  else if (abs >= 10_000) num = `${trimZero(abs / 1_000)}k`;
  else num = abs.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return sym.length > 1 ? `${sign}${sym} ${num}` : `${sign}${sym}${num}`;
}
function trimZero(n: number): string {
  return (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');
}
