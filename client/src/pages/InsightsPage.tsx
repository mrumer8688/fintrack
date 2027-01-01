import type { InsightsData } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import { WhatIf } from '../components/InsightWidgets';
import CopilotChat from '../components/CopilotChat';
import Icon from '../components/icons';
import { EmptyState, ErrorState, Heatmap, PageHead, Progress, Ring, Skeleton, stagger } from '../components/ui';

const COMPONENTS = [
  ['savingsRate', 'Savings rate', 'How much of your income you keep'],
  ['budgetControl', 'Budget control', 'Staying inside your limits'],
  ['billsOnTime', 'Bills on time', 'Paying before the due date'],
  ['impulseSpending', 'Impulse spending', 'Small unplanned purchases'],
] as const;

export default function InsightsPage() {
  const { fmt, currency } = useSettings();
  const { data, error, loading, reload } = useFetch<InsightsData>('/insights');

  if (loading && !data) return (<><PageHead title="Smart Insights" sub="Your financial health, clearly explained." /><Skeleton rows={3} /></>);
  if (error && !data) return (<><PageHead title="Smart Insights" /><ErrorState message={error} onRetry={() => void reload()} /></>);
  if (!data) return null;

  const { health } = data;
  const hasHeat = data.heatmap.some((d) => d.total > 0);

  return (
    <>
      <PageHead title="Smart Insights" sub="Your financial health, clearly explained." />
      <div className="stack">
        <div className="grid main-side">
          <section className="card" style={stagger(0)}>
            <div className="card-head"><div><h3>Health score breakdown</h3><p>What makes up your score</p></div></div>
            {health.score === null ? (
              <EmptyState icon="spark" title="Not enough data yet"
                body={health.label || 'Record income and expenses for a little while and your health score will be calculated from your real activity.'} />
            ) : COMPONENTS.map(([key, label, sub]) => {
              const c = health.components[key];
              return (
                <div key={key} className="component-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
                    <b>{label}</b>
                    <b className="num" style={{ fontSize: 18 }}>{Math.round(c.score)}<span className="muted-text" style={{ fontSize: 12 }}>/100</span></b>
                  </div>
                  <p className="muted-text" style={{ margin: '0 0 9px' }}>{c.detail || sub}</p>
                  <Progress percent={c.score}
                    color={c.score >= 70 ? 'linear-gradient(90deg,#0ca678,#2fbf9b)' : c.score >= 45 ? 'linear-gradient(90deg,#faa307,#f48c06)' : 'linear-gradient(90deg,#d6336c,#e64980)'} />
                </div>
              );
            })}
          </section>

          <section className="card" style={{ ...stagger(1), textAlign: 'center' }}>
            <div className="card-head" style={{ textAlign: 'left' }}>
              <div><h3>Financial health</h3><p>Overall score</p></div>
              <span className={`badge ${health.score === null ? 'grey' : health.score >= 70 ? 'green' : health.score >= 45 ? 'amber' : 'red'}`}>
                {health.state || 'Getting started'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <Ring percent={health.score ?? 0} size={168} stroke={15}
                color={health.score === null ? '#faa307' : health.score >= 70 ? '#0ca678' : health.score >= 45 ? '#faa307' : '#e64980'}>
                <span className="big" style={{ fontSize: 46 }}>{health.score === null ? '—' : Math.round(health.score)}</span>
                <span className="small">out of 100</span>
              </Ring>
            </div>
            <p style={{ fontWeight: 800, margin: '16px 0 4px' }}>{health.label}</p>
            <p className="muted-text" style={{ margin: 0 }}>
              This month: earned {fmt(data.totals.income)}, spent {fmt(data.totals.expenses)}, saved {fmt(data.totals.saved)}.
            </p>
          </section>
        </div>

        <section className="card" style={stagger(2)}>
          <div className="card-head">
            <div><h3>Spending heatmap</h3><p>Your last 84 days — darker means more spent that day</p></div>
            <span className="badge orange"><Icon name="flame" size={13} />Daily spending</span>
          </div>
          {hasHeat
            ? <Heatmap days={data.heatmap} fmt={fmt} />
            : <p className="muted-text">No spending recorded in the last 84 days yet. Your heatmap will light up as you add expenses.</p>}
        </section>

        {data.insights.length > 0 && (
          <div className="grid cols-3">
            {data.insights.map((ins, i) => (
              <div key={`${ins.title}-${i}`} className={`card insight-card ${ins.tone}`} style={stagger(i)}>
                <div className="stat-icon icon-orange" style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', marginBottom: 12 }}>
                  <Icon name="spark" size={20} />
                </div>
                <h3>{ins.title}</h3>
                <p className="muted-text" style={{ marginBottom: 0 }}>{ins.body}</p>
              </div>
            ))}
          </div>
        )}

        <div className="grid cols-2">
          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>AI Copilot</h3><p>Ask questions about your money</p></div>
              <span className="badge orange">Your data</span>
            </div>
            <CopilotChat />
          </section>
          <section className="card" style={stagger(4)}>
            <div className="card-head">
              <div><h3>What-If simulator</h3><p>Small cuts, big difference</p></div>
            </div>
            <WhatIf currency={currency} />
          </section>
        </div>
      </div>
    </>
  );
}
