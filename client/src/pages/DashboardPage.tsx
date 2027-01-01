import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { daysUntil, fmtDate } from '../lib/format';
import type { Bill, DashboardData } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';
import AddTransactionModal from '../components/AddTransactionModal';
import TxRow, { catColor } from '../components/TxRow';
import Icon from '../components/icons';
import { Donut, EmptyState, ErrorState, PageHead, Progress, Ring, Skeleton, stagger, useToast } from '../components/ui';

export default function DashboardPage() {
  const { user } = useAuth();
  const { fmt, currency } = useSettings();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<DashboardData>('/dashboard');
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (user?.name ?? '').split(' ')[0];

  async function payBill(bill: Bill) {
    setPaying(bill.id);
    try {
      await api(`/bills/${bill.id}/pay`, { method: 'POST', body: JSON.stringify({}) });
      toast(`“${bill.name}” marked as paid.`);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not pay this bill.', 'error'); }
    finally { setPaying(null); }
  }

  if (loading && !data) return (<><PageHead title={`${greet}${first ? `, ${first}` : ''}`} sub="Your money at a glance." /><Skeleton rows={4} /></>);
  if (error && !data) return (<><PageHead title="Dashboard" /><ErrorState message={error} onRetry={() => void reload()} /></>);
  if (!data) return null;

  const { month, health } = data;
  const isNew = data.accounts.length === 0 && data.recentTransactions.length === 0;
  const donutSegs = data.categoryBreakdown.map((c) => ({ label: c.category, value: c.amount, color: c.color || catColor(c.category) }));

  return (
    <>
      <PageHead title={`${greet}${first ? `, ${first}` : ''}`} sub="Your money at a glance — this month so far."
        action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add Transaction</button>} />

      {isNew && (
        <div style={{ marginBottom: 18 }}>
          <EmptyState icon="wallet" title="Welcome to FinTrack"
            body="Your account starts at zero. Add your first account — cash, bank or mobile wallet — then record your first income or expense."
            action={<Link className="btn primary" to="/app/accounts"><Icon name="plus" size={16} />Add your first account</Link>} />
        </div>
      )}

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        <div className="card balance-card" style={{ ...stagger(0), gridColumn: 'span 1' }}>
          <div className="label">Total Balance</div>
          <div className="amount">{fmt(data.totalBalance)}</div>
          <div className="sub">Across {data.accounts.length} account{data.accounts.length === 1 ? '' : 's'}</div>
        </div>
        {[
          { label: 'Income', value: month.income, icon: 'arrowUp', cls: 'icon-mint', sub: 'This month' },
          { label: 'Expenses', value: month.expenses, icon: 'arrowDown', cls: 'icon-rose', sub: 'This month' },
          { label: 'Saved', value: month.saved, icon: 'target', cls: 'icon-amber', sub: month.income > 0 ? `${Math.round((month.saved / month.income) * 100)}% of income` : 'Income minus expenses' },
        ].map((s, i) => (
          <div key={s.label} className="card stat-card" style={stagger(i + 1)}>
            <div className={`stat-icon ${s.cls}`}><Icon name={s.icon} size={21} /></div>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{fmt(s.value)}</div>
            <div className="stat-sub">{s.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid main-side">
        <div className="stack">
          <section className="card" style={stagger(2)}>
            <div className="card-head">
              <div><h3>Recent transactions</h3><p>Your latest activity</p></div>
              <Link className="view-link" to="/app/transactions">View all →</Link>
            </div>
            {data.recentTransactions.length === 0 ? (
              <p className="muted-text">No transactions yet. Tap “Add Transaction” to record your first income or expense.</p>
            ) : (
              <div className="tx-list">
                {data.recentTransactions.map((tx) => <TxRow key={tx.id} tx={tx} currency={currency} />)}
              </div>
            )}
          </section>

          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>Where your money goes</h3><p>Spending by category this month</p></div>
              <Link className="view-link" to="/app/reports">Reports →</Link>
            </div>
            {donutSegs.length === 0 ? (
              <p className="muted-text">No expenses this month yet — your category chart will appear here.</p>
            ) : (
              <div className="donut-wrap">
                <Donut segments={donutSegs} centre={<><span className="small">Spent</span><span className="big" style={{ fontSize: 24 }}>{fmt(month.expenses)}</span></>} />
                <div className="legend">
                  {data.categoryBreakdown.slice(0, 6).map((c) => (
                    <div key={c.category} className="legend-row">
                      <i style={{ background: c.color || catColor(c.category) }} />
                      <span className="grow">{c.category}</span>
                      <span className="muted-text">{Math.round(c.percent)}%</span>
                      <b>{fmt(c.amount)}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="card" style={stagger(4)}>
            <div className="card-head">
              <div><h3>Goals</h3><p>Saving for what matters</p></div>
              <Link className="view-link" to="/app/goals">All goals →</Link>
            </div>
            {data.goals.length === 0 ? (
              <p className="muted-text">No goals yet. <Link className="auth-link" to="/app/goals">Create your first goal</Link> — an emergency fund is a great start.</p>
            ) : data.goals.slice(0, 3).map((g) => (
              <div key={g.id} style={{ padding: '10px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
                  <b>{g.name}</b>
                  <span className="muted-text">{fmt(g.saved)} of {fmt(g.target)} · {Math.round(g.percent)}%</span>
                </div>
                <Progress percent={g.percent} color={g.color} />
              </div>
            ))}
          </section>
        </div>

        <div className="stack">
          <section className="card" style={{ ...stagger(2), textAlign: 'center' }}>
            <div className="card-head" style={{ textAlign: 'left' }}>
              <div><h3>Financial health</h3><p>Your overall score</p></div>
              <Link className="view-link" to="/app/insights">Insights →</Link>
            </div>
            {health.score === null ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <Ring percent={0} color="#faa307"><span className="big">—</span><span className="small">No score yet</span></Ring>
                </div>
                <p className="muted-text" style={{ marginTop: 14 }}>{health.label || 'Add a few transactions and your health score will appear here.'}</p>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <Ring percent={health.score} color={health.score >= 70 ? '#0ca678' : health.score >= 45 ? '#faa307' : '#e64980'}>
                    <span className="big">{Math.round(health.score)}</span><span className="small">out of 100</span>
                  </Ring>
                </div>
                <p style={{ fontWeight: 800, margin: '14px 0 2px' }}>{health.label}</p>
                <p className="muted-text" style={{ margin: 0 }}>See what is helping or hurting your score in Insights.</p>
              </>
            )}
          </section>

          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>Monthly budget</h3><p>Overall spending limit</p></div>
              <Link className="view-link" to="/app/budgets">Budgets →</Link>
            </div>
            {data.budget ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 9 }}>
                  <b className="num" style={{ fontSize: 19 }}>{fmt(data.budget.spent)}</b>
                  <span className="muted-text">of {fmt(data.budget.limit)} · {Math.round(data.budget.percent)}%</span>
                </div>
                <Progress percent={data.budget.percent} tall
                  color={data.budget.percent >= 100 ? 'linear-gradient(90deg,#d6336c,#e64980)' : data.budget.percent >= 80 ? 'linear-gradient(90deg,#faa307,#f48c06)' : undefined} />
                <p className="muted-text" style={{ marginBottom: 0 }}>
                  {data.budget.remaining >= 0 ? `${fmt(data.budget.remaining)} left this month.` : `${fmt(Math.abs(data.budget.remaining))} over your budget.`}
                </p>
              </>
            ) : (
              <p className="muted-text">No budget set yet. <Link className="auth-link" to="/app/budgets">Set a monthly budget</Link> to stay in control.</p>
            )}
          </section>

          <section className="card" style={stagger(4)}>
            <div className="card-head">
              <div><h3>Upcoming bills</h3><p>Due soon — do not miss them</p></div>
              <Link className="view-link" to="/app/bills">All bills →</Link>
            </div>
            {data.upcomingBills.length === 0 ? (
              <p className="muted-text">No upcoming bills. <Link className="auth-link" to="/app/bills">Add a bill</Link> to get reminders.</p>
            ) : data.upcomingBills.slice(0, 4).map((b) => {
              const d = daysUntil(b.dueDate);
              return (
                <div key={b.id} className="mini-row">
                  <span style={{ minWidth: 0 }}>
                    <b style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.name}</b>
                    <span className={`badge ${d < 0 ? 'red' : d <= 3 ? 'amber' : 'grey'}`}>
                      {d < 0 ? `${Math.abs(d)}d overdue` : d === 0 ? 'Due today' : `Due in ${d}d`} · {fmtDate(b.dueDate)}
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 9, alignItems: 'center', flex: 'none' }}>
                    <b className="num">{fmt(b.amount)}</b>
                    <button className="btn primary small" disabled={paying === b.id} onClick={() => void payBill(b)}>
                      {paying === b.id ? '…' : 'Pay'}
                    </button>
                  </span>
                </div>
              );
            })}
          </section>

          <section className="card" style={stagger(5)}>
            <div className="card-head">
              <div><h3>Your accounts</h3><p>Balances right now</p></div>
              <Link className="view-link" to="/app/accounts">Accounts →</Link>
            </div>
            {data.accounts.length === 0 ? (
              <p className="muted-text">No accounts yet.</p>
            ) : data.accounts.map((a) => (
              <div key={a.id} className="mini-row">
                <span style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                  <i style={{ width: 13, height: 13, borderRadius: 5, background: a.color, flex: 'none' }} />
                  <span style={{ minWidth: 0 }}>
                    <b style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</b>
                    <span className="muted-text">{a.type}</span>
                  </span>
                </span>
                <b className="num">{fmt(a.balance)}</b>
              </div>
            ))}
          </section>
        </div>
      </div>

      {adding && <AddTransactionModal onClose={() => setAdding(false)} onSaved={() => void reload()} />}
    </>
  );
}
