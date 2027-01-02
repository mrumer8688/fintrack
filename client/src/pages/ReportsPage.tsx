import { useState } from 'react';
import { api, downloadCsv } from '../lib/api';
import type { Budget, Goal, Transaction } from '../lib/types';
import type { ReportsData } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import { usePeriod } from '../hooks/usePeriod';
import { PERIODS } from '../lib/period';
import { catColor } from '../components/TxRow';
import Icon from '../components/icons';
import { Donut, EmptyState, ErrorState, PageHead, Progress, RingCentreValue, Skeleton, stagger, useToast } from '../components/ui';
import { moneyCompact } from '../lib/format';

export default function ReportsPage() {
  const { fmt, currency } = useSettings();
  const toast = useToast();
  const { period, label: periodLabel, setPeriod } = usePeriod();
  const [exporting, setExporting] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const { data, error, loading, reload } = useFetch<ReportsData>(`/reports?period=${period}`);

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadCsv();
      toast('Your transactions CSV is downloading.');
    } catch (e) { toast(e instanceof Error ? e.message : 'Export failed.', 'error'); }
    finally { setExporting(false); }
  }

  async function downloadPdf() {
    if (!data) return;
    setPdfBusy(true);
    try {
      const [{ buildReportPdf, downloadBlob }, budgetsRes, goalsRes, txRes] = await Promise.all([
        import('../lib/pdfReport'),
        api<{ budgets: Budget[] }>('/budgets').catch(() => ({ budgets: [] as Budget[] })),
        api<{ goals: Goal[] }>('/goals').catch(() => ({ goals: [] as Goal[] })),
        api<{ transactions: Transaction[] }>(
          data.period
            ? `/transactions?limit=100&from=${encodeURIComponent(data.period.from)}&to=${encodeURIComponent(data.period.to)}`
            : '/transactions?limit=100',
        ).catch(() => ({ transactions: [] as Transaction[] })),
      ]);
      const topTransactions = [...txRes.transactions]
        .filter((t) => t.type !== 'transfer')
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 12)
        .map((t) => ({
          title: t.merchant || t.category,
          category: t.category,
          date: new Date(t.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
          amount: t.amount,
          type: t.type,
        }));
      const blob = buildReportPdf({
        periodLabel,
        generatedOn: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
        currency,
        totals: data.totals,
        categories: data.categories,
        topMerchants: data.topMerchants,
        budgets: budgetsRes.budgets,
        goals: goalsRes.goals,
        topTransactions,
      });
      downloadBlob(blob, `fintrack-report-${period}.pdf`);
      toast('Your PDF report is downloading.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'PDF export failed.', 'error');
    } finally { setPdfBusy(false); }
  }

  const maxBar = Math.max(1, ...(data?.series.flatMap((s) => [s.income, s.expenses]) ?? [1]));
  const savedSeries = data?.series ?? [];
  const maxSaved = Math.max(1, ...savedSeries.map((s) => Math.abs(s.saved)));
  const W = 640; const H = 180; const PAD = 26;
  const points = savedSeries.map((s, i) => {
    const x = savedSeries.length <= 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (savedSeries.length - 1);
    const y = H / 2 - (s.saved / maxSaved) * (H / 2 - PAD);
    return `${x},${y}`;
  }).join(' ');
  const hasData = !!data && (data.totals.income > 0 || data.totals.expenses > 0);

  return (
    <>
      <PageHead title="Your Reports" sub={`Understand your spending patterns — ${periodLabel.toLowerCase()}.`}
        action={(
          <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="filter-pills" role="tablist" aria-label="Time range">
              {PERIODS.map((p) => (
                <button key={p.id} type="button" className={`filter-pill ${period === p.id ? 'active' : ''}`}
                  onClick={() => setPeriod(p.id)}>{p.label}</button>
              ))}
            </span>
            <button className="btn ghost" disabled={exporting} onClick={() => void exportCsv()}>
              <Icon name="download" size={16} />{exporting ? 'Preparing…' : 'Export CSV'}
            </button>
            <button className="btn primary" disabled={pdfBusy || !data} onClick={() => void downloadPdf()}>
              <Icon name="download" size={16} />{pdfBusy ? 'Preparing…' : 'Download PDF'}
            </button>
          </span>
        )} />

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data && !hasData ? (
          <EmptyState icon="chart" title="Nothing to report yet"
            body="Once you record income and expenses, your charts, category breakdown and savings trend will appear here." />
        ) : data ? (
          <div className="stack">
            <div className="totals-strip" style={{ marginBottom: 0 }}>
              <div className="card stat-card" style={stagger(0)}>
                <div className="stat-label">Total income</div>
                <div className="stat-value pos">{fmt(data.totals.income)}</div>
                <div className="stat-sub">{periodLabel}</div>
              </div>
              <div className="card stat-card" style={stagger(1)}>
                <div className="stat-label">Total expenses</div>
                <div className="stat-value neg">{fmt(data.totals.expenses)}</div>
                <div className="stat-sub">{periodLabel}</div>
              </div>
              <div className="card stat-card" style={stagger(2)}>
                <div className="stat-label">Total saved</div>
                <div className="stat-value">{fmt(data.totals.saved)}</div>
                <div className="stat-sub">{data.totals.income > 0 ? `${Math.round((data.totals.saved / data.totals.income) * 100)}% of income` : ''}</div>
              </div>
            </div>

            <section className="card" style={stagger(1)}>
              <div className="card-head">
                <div><h3>Income vs expenses</h3><p>Month by month</p></div>
                <div className="chart-legend">
                  <span><i style={{ background: '#0ca678' }} />Income</span>
                  <span><i style={{ background: '#e85d04' }} />Expenses</span>
                </div>
              </div>
              <div className="bars">
                {data.series.map((s, i) => (
                  <div key={s.month} className="bar-group">
                    <div className="bar-pair">
                      <div className="bar income" style={{ height: `${(s.income / maxBar) * 100}%`, animationDelay: `${i * 0.07}s` }}
                        title={`${s.label} income: ${fmt(s.income)}`} />
                      <div className="bar expense" style={{ height: `${(s.expenses / maxBar) * 100}%`, animationDelay: `${i * 0.07 + 0.05}s` }}
                        title={`${s.label} expenses: ${fmt(s.expenses)}`} />
                    </div>
                    <span className="bar-label">{s.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <div className="grid cols-2">
              <section className="card" style={stagger(2)}>
                <div className="card-head"><div><h3>Spending by category</h3><p>Where the money went · {periodLabel}</p></div></div>
                {data.categories.length === 0 ? <p className="muted-text">No expenses in this period.</p> : (
                  <div className="donut-wrap">
                    <Donut segments={data.categories.map((c) => ({ label: c.category, value: c.amount, color: catColor(c.category) }))}
                      centre={<RingCentreValue label="Spent" value={moneyCompact(data.totals.expenses, currency)} title={fmt(data.totals.expenses)} />} />
                    <div className="legend">
                      {data.categories.slice(0, 7).map((c) => (
                        <div key={c.category} className="legend-row legend-bar-row">
                          <i style={{ background: catColor(c.category) }} />
                          <span className="grow">{c.category}
                            <span className="legend-bar"><i style={{ width: `${Math.min(100, c.percent)}%`, background: catColor(c.category) }} /></span>
                          </span>
                          <span className="muted-text">{Math.round(c.percent)}%</span>
                          <b>{fmt(c.amount)}</b>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="card" style={stagger(3)}>
                <div className="card-head"><div><h3>Savings trend</h3><p>Income minus expenses, monthly</p></div></div>
                <svg className="trend-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Savings trend chart">
                  <defs>
                    <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#faa307" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#e85d04" stopOpacity="0.04" />
                    </linearGradient>
                  </defs>
                  <line x1={PAD} x2={W - PAD} y1={H / 2} y2={H / 2} stroke="var(--border)" strokeWidth="1.5" strokeDasharray="5 5" />
                  {savedSeries.length > 1 && (
                    <polygon points={`${PAD},${H / 2} ${points} ${W - PAD},${H / 2}`} fill="url(#trendFill)" />
                  )}
                  <polyline points={points} fill="none" stroke="#e85d04" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                  {savedSeries.map((s, i) => {
                    const [x, y] = points.split(' ')[i].split(',').map(Number);
                    return (
                      <g key={s.month}>
                        <circle cx={x} cy={y} r="5.5" fill="#fff" stroke="#e85d04" strokeWidth="3">
                          <title>{s.label}: saved {fmt(s.saved)}</title>
                        </circle>
                        <text x={x} y={H - 4} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--muted-2)">{s.label}</text>
                      </g>
                    );
                  })}
                </svg>
                <p className="muted-text" style={{ marginBottom: 0 }}>
                  {data.totals.saved >= 0
                    ? `You saved ${fmt(data.totals.saved)} in this period. Keep the line going up!`
                    : `You spent ${fmt(Math.abs(data.totals.saved))} more than you earned in this period.`}
                </p>
              </section>
            </div>

            <section className="card" style={stagger(4)}>
              <div className="card-head"><div><h3>Top places you spend</h3><p>Your biggest merchants and payees · {periodLabel}</p></div></div>
              {data.topMerchants.length === 0 ? <p className="muted-text">Add a “where / who” when recording expenses to see your top places here.</p> : (
                <div className="stack" style={{ gap: 14 }}>
                  {data.topMerchants.slice(0, 6).map((m) => (
                    <div key={m.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 7 }}>
                        <b>{m.name} <span className="muted-text" style={{ fontWeight: 600 }}>· {m.count} time{m.count === 1 ? '' : 's'}</span></b>
                        <b className="num">{fmt(m.amount)}</b>
                      </div>
                      <Progress percent={(m.amount / Math.max(1, data.topMerchants[0].amount)) * 100} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}
    </>
  );
}
