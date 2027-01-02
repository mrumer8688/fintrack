import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { daysUntil, fmtDate, moneyCompact } from '../lib/format';
import type { Bill, DashboardData, InsightsData, ReportsData } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';
import { usePeriod } from '../hooks/usePeriod';
import { chartLabelFor, chartMonthsFor } from '../lib/period';
import BankCard from '../components/BankCard';
import TxRow, { catColor } from '../components/TxRow';
import Icon from '../components/icons';
import { CountUp, Donut, EmptyState, ErrorState, Heatmap, PageHead, Progress, Ring, RingCentreValue, Skeleton, stagger, useToast } from '../components/ui';

export default function DashboardPage() {
  const { user } = useAuth();
  const { fmt, currency } = useSettings();
  const toast = useToast();
  const { period, label: periodLabel } = usePeriod();
  const { data, error, loading, reload } = useFetch<DashboardData>(`/dashboard?period=${period}`);
  const { data: report } = useFetch<ReportsData>(`/reports?months=${chartMonthsFor(period)}`);
  const { data: insights } = useFetch<InsightsData>('/insights');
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
  const donutSegs = data.categoryBreakdown.map((c) => ({ label: c.category, value: c.amount, color: !c.color || c.color.toLowerCase() === '#868e96' ? catColor(c.category) : c.color }));

  return (
    <>
      <PageHead title={`${greet}${first ? `, ${first}` : ''}`} sub={`Your money at a glance — ${periodLabel.toLowerCase()}.`}
 />

      {isNew && (
        <div style={{ marginBottom: 18 }}>
          <EmptyState icon="wallet" title="Welcome to FinTrack"
            body="Your account starts at zero. Add your first account — cash, bank or mobile wallet — then record your first income or expense."
            action={<Link className="btn primary" to="/app/accounts"><Icon name="plus" size={16} />Add your first account</Link>} />
        </div>
      )}

      <div className="grid main-side dashboard-hero" style={{ marginBottom: 18 }}>
        <div className="card balance-card" style={{ ...stagger(0) }}>
          <div className="balance-top">
            <div className="label">Total Balance</div>
            <span className="balance-period">{periodLabel}</span>
          </div>
          <div className="amount"><CountUp value={data.totalBalance} fmt={fmt} /></div>
          <div className="sub">Across {data.accounts.length} account{data.accounts.length === 1 ? '' : 's'}</div>
          <BalanceSparkline series={report?.series ?? []} fallback={month.saved} />
          <div className="balance-mini-row">
            <span><small>Income</small><b>{fmt(month.income)}</b></span>
            <span><small>Expenses</small><b>{fmt(month.expenses)}</b></span>
            <span><small>Saved</small><b>{fmt(month.saved)}</b></span>
          </div>
          {data.accounts.length > 0 && (
            <div className="balance-accounts">
              {data.accounts.slice(0, 4).map((a) => (
                <span key={a.id} className="balance-account-chip">
                  <i style={{ background: a.color }} />{a.name} · {moneyCompact(a.balance, currency)}
                </span>
              ))}
            </div>
          )}
        </div>
          <section className="card dark-panel health-panel" style={{ ...stagger(1), textAlign: 'center' }}>
            <div className="card-head" style={{ textAlign: 'left' }}>
              <div><h3>Financial Health Score</h3><p>Your overall score</p></div>
              <Link className="view-link" to="/app/insights">Insights →</Link>
            </div>
            {health.score === null ? (
              <>
                <div className="health-ring-wrap" style={{ display: 'flex', justifyContent: 'center' }}>
                  <Ring percent={0} color="#faa307"><span className="big">—</span><span className="small">No score yet</span></Ring>
                </div>
                <p className="muted-text" style={{ marginTop: 14 }}>{health.label || 'Add a few transactions and your health score will appear here.'}</p>
              </>
            ) : (
              <>
                <div className="health-ring-wrap" style={{ display: 'flex', justifyContent: 'center' }}>
                  <Ring percent={health.score} color={health.score >= 70 ? '#0ca678' : health.score >= 45 ? '#faa307' : '#e64980'}>
                    <span className="big">{Math.round(health.score)}</span><span className="small">out of 100</span>
                  </Ring>
                </div>
                <p style={{ fontWeight: 800, margin: '14px 0 2px' }}>{health.label}</p>
                <p className="muted-text" style={{ margin: 0 }}>See what is helping or hurting your score in Insights.</p>
              </>
            )}
          </section>

      </div>

      <div className="grid cols-3" style={{ marginBottom: 18 }}>
        {[
          { label: 'Income', value: month.income, icon: 'arrowUp', cls: 'icon-mint', tone: 'tone-mint',
            sub: periodLabel, foot: month.income > 0 ? `You kept ${Math.max(0, Math.round((month.saved / month.income) * 100))}% of it` : 'Add income to see your trend',
            percent: month.income > 0 ? Math.max(0, (month.saved / month.income) * 100) : 0 },
          { label: 'Expenses', value: month.expenses, icon: 'arrowDown', cls: 'icon-rose', tone: 'tone-rose',
            sub: periodLabel, foot: month.income > 0 ? `${Math.round((month.expenses / month.income) * 100)}% of income spent` : 'Spending in this period',
            percent: month.income > 0 ? (month.expenses / month.income) * 100 : 0 },
          { label: 'Saved', value: month.saved, icon: 'target', cls: 'icon-amber', tone: 'tone-amber',
            sub: month.income > 0 ? `${Math.round((month.saved / month.income) * 100)}% of income` : 'Income minus expenses',
            foot: month.saved >= 0 ? 'Ahead this period — keep going' : 'Spending is ahead of income',
            percent: month.income > 0 ? Math.max(0, (month.saved / month.income) * 100) : 0 },
        ].map((s, i) => (
          <div key={s.label} className={`card stat-card ${s.tone}`} style={stagger(i + 1)}>
            <div className={`stat-icon ${s.cls}`}><Icon name={s.icon} size={21} /></div>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{fmt(s.value)}</div>
            <div className="stat-sub">{s.sub}</div>
            <div className="stat-foot">
              <Progress percent={s.percent} />
              <span>{s.foot}</span>
            </div>
          </div>
        ))}
      </div>

      {data.accounts.length > 0 && (
        <div className="grid cols-4" style={{ marginBottom: 18 }}>
          {data.accounts.slice(0, 4).map((a, i) => (
            <div key={a.id} style={stagger(i)}>
              <BankCard account={a} holder={user?.name} balance={fmt(a.balance)} mini />
            </div>
          ))}
        </div>
      )}

      <div className="grid cols-2" style={{ marginBottom: 18 }}>
          <section className="card" style={stagger(2)}>
            <div className="card-head">
              <div><h3>Income vs expenses</h3><p>{chartLabelFor(period)}</p></div>
              <div className="chart-legend">
                <span><i style={{ background: '#0ca678' }} />Income</span>
                <span><i style={{ background: '#e85d04' }} />Expenses</span>
              </div>
            </div>
            {report && report.series.some((m) => m.income > 0 || m.expenses > 0) ? (
              <div className="bars">
                {report.series.map((m, i) => {
                  const max = Math.max(1, ...report.series.flatMap((x) => [x.income, x.expenses]));
                  return (
                    <div key={m.month} className="bar-group">
                      <div className="bar-pair">
                        <div className="bar income" title={`${m.label} income ${fmt(m.income)}`} style={{ height: `${Math.max(2, (m.income / max) * 100)}%`, animationDelay: `${i * 0.07}s` }} />
                        <div className="bar expense" title={`${m.label} expenses ${fmt(m.expenses)}`} style={{ height: `${Math.max(2, (m.expenses / max) * 100)}%`, animationDelay: `${i * 0.07 + 0.05}s` }} />
                      </div>
                      <span className="bar-label">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted-text">Your income and expense chart will appear here as you add transactions.</p>
            )}
          </section>

          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>Where your money goes</h3><p>Spending by category · {periodLabel}</p></div>
              <Link className="view-link" to="/app/reports">Reports →</Link>
            </div>
            {donutSegs.length === 0 ? (
              <p className="muted-text">No expenses in this period yet — your category chart will appear here.</p>
            ) : (
              <div className="donut-wrap">
                <Donut segments={donutSegs} centre={<RingCentreValue label="Spent" value={moneyCompact(month.expenses, currency)} title={fmt(month.expenses)} />} />
                <div className="legend">
                  {data.categoryBreakdown.slice(0, 6).map((c) => (
                    <div key={c.category} className="legend-row">
                      <i style={{ background: !c.color || c.color.toLowerCase() === '#868e96' ? catColor(c.category) : c.color }} />
                      <span className="grow">{c.category}</span>
                      <span className="muted-text">{Math.round(c.percent)}%</span>
                      <b>{fmt(c.amount)}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

      </div>

      <div className="grid cols-3" style={{ marginBottom: 18 }}>
          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>Monthly Budget</h3><p>Overall spending limit</p></div>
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
              <div><h3>Savings Goals</h3><p>Saving for what matters</p></div>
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
          <section className="card" style={stagger(4)}>
            <div className="card-head">
              <div><h3>Upcoming Bills</h3><p>Due soon — do not miss them</p></div>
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

      </div>

      <div className="grid main-side">
        <div className="stack">
          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>Recent Transactions</h3><p>Latest activity · {periodLabel}</p></div>
              <Link className="view-link" to="/app/transactions">View all →</Link>
            </div>
            <div className="filter-pills" style={{ marginBottom: 8 }}>
              <Link className="filter-pill active" to="/app/transactions">All</Link>
              <Link className="filter-pill" to="/app/transactions">Income</Link>
              <Link className="filter-pill" to="/app/transactions">Expenses</Link>
            </div>
            {data.recentTransactions.length === 0 ? (
              <p className="muted-text">No transactions in this period. Tap “Add Transaction” to record income or an expense.</p>
            ) : (
              <div className="tx-list">
                {data.recentTransactions.map((tx) => <TxRow key={tx.id} tx={tx} currency={currency} />)}
              </div>
            )}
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
        <div className="stack">
          <section className="card" style={stagger(6)}>
            <div className="card-head">
              <div><h3>Spending heatmap</h3><p>Your last 84 days</p></div>
              <Link className="view-link" to="/app/insights">Insights →</Link>
            </div>
            {insights && insights.heatmap.some((d) => d.total > 0)
              ? <Heatmap days={insights.heatmap} fmt={fmt} />
              : <p className="muted-text">No spending recorded in the last 84 days yet. Your heatmap will light up as you add expenses.</p>}
          </section>

          {insights && insights.insights.length > 0 && (
            <section className="card dark-panel insight-strip" style={stagger(7)}>
              <div className="card-head">
                <div><h3>Smart Insight</h3><p>From your real activity</p></div>
                <span className="badge orange">Insight</span>
              </div>
              <b>{insights.insights[0].title}</b>
              <p className="muted-text" style={{ marginBottom: 0 }}>{insights.insights[0].body}</p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

/** Mini saved-trend sparkline from real report series (white on balance card). */
function BalanceSparkline({ series, fallback }: {
  series: { label: string; saved: number }[]; fallback: number;
}) {
  const values = series.length > 1 ? series.map((m) => m.saved) : [0, fallback];
  const max = Math.max(1, ...values.map((v) => Math.abs(v)));
  const W = 320; const H = 54; const PAD = 6;
  const points = values.map((v, i) => {
    const x = values.length <= 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (values.length - 1);
    const y = H / 2 - (v / max) * (H / 2 - PAD);
    return `${x},${y}`;
  }).join(' ');
  return (
    <div className="balance-spark" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <polygon points={`${PAD},${H / 2} ${points} ${W - PAD},${H / 2}`} fill="rgba(255,255,255,.18)" />
        <polyline points={points} fill="none" stroke="#fff" strokeWidth="3"
          strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>Saved trend</span>
    </div>
  );
}
