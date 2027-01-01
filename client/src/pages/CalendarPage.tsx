import { useMemo, useState } from 'react';
import type { Transaction } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import TxRow from '../components/TxRow';
import Icon from '../components/icons';
import { EmptyState, ErrorState, PageHead, Skeleton } from '../components/ui';

interface DayTotal { date: string; income: number; expenses: number; count: number; }
interface CalendarData { month: string; days: DayTotal[]; summary: { income: number; expenses: number; net: number }; }

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function CalendarPage() {
  const { fmt, currency } = useSettings();
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selected, setSelected] = useState<string>(keyOf(new Date()));
  const month = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
  const { data, error, loading, reload } = useFetch<CalendarData>(`/calendar?month=${month}`);
  const dayTx = useFetch<{ transactions: Transaction[] }>(
    selected ? `/transactions?from=${selected}&to=${selected}&limit=100` : null,
  );

  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const map = new Map((data?.days ?? []).map((d) => [d.date, d]));
    const max = Math.max(1, ...(data?.days ?? []).map((d) => d.expenses));
    const out: ({ date: Date; key: string; total?: DayTotal; level: number } | null)[] = [];
    for (let i = 0; i < lead; i += 1) out.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(cursor.getFullYear(), cursor.getMonth(), day);
      const key = keyOf(date);
      const total = map.get(key);
      const ratio = total ? total.expenses / max : 0;
      out.push({ date, key, total, level: !total || total.expenses <= 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 0.8 ? 3 : 4 });
    }
    return out;
  }, [cursor, data]);

  const move = (delta: number) => {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
    setCursor(next);
    setSelected(keyOf(next));
  };
  const todayKey = keyOf(new Date());
  const title = cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHead title="Money Calendar" sub="See which days cost the most, at a glance." />
      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data ? (
          <>
            <div className="totals-strip">
              <div className="card stat-card tone-mint"><div className="stat-label">Income</div><div className="stat-value pos">{fmt(data.summary.income)}</div></div>
              <div className="card stat-card tone-rose"><div className="stat-label">Expenses</div><div className="stat-value neg">{fmt(data.summary.expenses)}</div></div>
              <div className="card stat-card tone-amber"><div className="stat-label">Net</div><div className="stat-value">{fmt(data.summary.net)}</div></div>
            </div>
            <div className="grid main-side">
              <section className="card">
                <div className="card-head">
                  <div><h3>{title}</h3><p>Darker orange means more spending that day</p></div>
                  <span className="cal-nav">
                    <button className="icon-btn" aria-label="Previous month" onClick={() => move(-1)}><Icon name="arrowDown" size={16} /></button>
                    <button className="btn ghost small" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(todayKey); }}>Today</button>
                    <button className="icon-btn" aria-label="Next month" onClick={() => move(1)}><Icon name="arrowUp" size={16} /></button>
                  </span>
                </div>
                <div className="cal-grid cal-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
                <div className="cal-grid">
                  {cells.map((cell, i) => cell === null
                    ? <span key={`blank-${i}`} className="cal-cell blank" />
                    : (
                      <button key={cell.key} type="button"
                        className={`cal-cell level-${cell.level} ${cell.key === selected ? 'selected' : ''} ${cell.key === todayKey ? 'today' : ''}`}
                        onClick={() => setSelected(cell.key)}
                        aria-label={`${cell.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`}>
                        <b>{cell.date.getDate()}</b>
                        {cell.total && cell.total.expenses > 0 && <small>−{fmt(cell.total.expenses)}</small>}
                        {cell.total && cell.total.income > 0 && <small className="pos">+{fmt(cell.total.income)}</small>}
                      </button>
                    ))}
                </div>
              </section>
              <section className="card">
                <div className="card-head">
                  <div>
                    <h3>{new Date(`${selected}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
                    <p>Transactions on this day</p>
                  </div>
                </div>
                {dayTx.loading && !dayTx.data ? <Skeleton rows={2} />
                  : dayTx.data && dayTx.data.transactions.length === 0 ? (
                    <EmptyState icon="calendar" title="Nothing on this day" body="No income or expenses were recorded on the selected day." />
                  ) : (
                    <div className="tx-list">
                      {(dayTx.data?.transactions ?? []).map((tx) => <TxRow key={tx.id} tx={tx} currency={currency} />)}
                    </div>
                  )}
              </section>
            </div>
          </>
        ) : null}
    </>
  );
}
