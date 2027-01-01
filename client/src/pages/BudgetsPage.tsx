import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import type { Budget, Category } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import { catColor } from '../components/TxRow';
import Icon from '../components/icons';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHead, Progress, Ring, Skeleton, stagger, useToast } from '../components/ui';

interface BudgetsResponse { budgets: Budget[]; overall: Budget | null; }

function statusBadge(b: Budget) {
  if (b.percent >= 100) return <span className="badge red">Over</span>;
  if (b.percent >= 80) return <span className="badge amber">Warning</span>;
  return <span className="badge green">Safe</span>;
}
function barColor(b: Budget) {
  if (b.percent >= 100) return 'linear-gradient(90deg,#d6336c,#e64980)';
  if (b.percent >= 80) return 'linear-gradient(90deg,#faa307,#f48c06)';
  return undefined;
}

function BudgetForm({ initial, existing, onClose, onSaved }: {
  initial?: Budget | null; existing: string[]; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [category, setCategory] = useState(initial?.category ?? '');
  const [limit, setLimit] = useState(initial ? String(initial.limit) : '');
  const [period, setPeriod] = useState(initial?.period ?? 'monthly');
  const [options, setOptions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    api<{ categories: Category[] }>('/categories').then((r) => {
      const names = r.categories.filter((c) => c.kind === 'expense').map((c) => c.name);
      setOptions(['Overall', ...names]);
      setCategory((cur) => cur || 'Overall');
    }).catch(() => setOptions(['Overall']));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setFields({});
    const body = { category, limit: Number(limit), period };
    try {
      if (initial) await api(`/budgets/${initial.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/budgets', { method: 'POST', body: JSON.stringify(body) });
      toast(initial ? 'Budget updated.' : `Budget for ${category} created.`);
      onSaved(); onClose();
    } catch (err) {
      const ae = err as ApiError; setError(ae.message); setFields(ae.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={initial ? 'Edit budget' : 'New budget'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <Field label="Category" error={fields.category}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} required>
            {options.map((c) => (
              <option key={c} value={c} disabled={!initial && existing.includes(c)}>
                {c}{!initial && existing.includes(c) ? ' (already set)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-grid">
          <Field label="Limit" error={fields.limit}>
            <input type="number" min="0" step="any" value={limit} onChange={(e) => setLimit(e.target.value)} required autoFocus placeholder="0" />
          </Field>
          <Field label="Period">
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
            </select>
          </Field>
        </div>
        <p className="muted-text">Choose “Overall” for one total spending limit, or pick a category like Food or Transport.</p>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Create budget'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function BudgetsPage() {
  const { fmt } = useSettings();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<BudgetsResponse>('/budgets');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [deleting, setDeleting] = useState<Budget | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/budgets/${deleting.id}`, { method: 'DELETE' });
      toast('Budget deleted.');
      setDeleting(null);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete.', 'error'); }
    finally { setBusy(false); }
  }

  const overall = data?.overall ?? null;
  const rest = (data?.budgets ?? []).filter((b) => b.id !== overall?.id);

  return (
    <>
      <PageHead title="Smart Budgets" sub="Set limits, stay in control every month."
        action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />New Budget</button>} />

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data && data.budgets.length === 0 ? (
          <EmptyState icon="budget" title="No budgets yet"
            body="Set an overall monthly limit or a limit per category — FinTrack will show how much is left as you spend."
            action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Create your first budget</button>} />
        ) : data ? (
          <>
            {overall && (
              <section className="card" style={{ ...stagger(0), marginBottom: 18 }}>
                <div className="donut-wrap" style={{ justifyContent: 'flex-start' }}>
                  <Ring percent={overall.percent} size={150}
                    color={overall.percent >= 100 ? '#e64980' : overall.percent >= 80 ? '#faa307' : '#e85d04'}>
                    <span className="big">{Math.round(overall.percent)}%</span>
                    <span className="small">used</span>
                  </Ring>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: 23 }}>Overall budget</h3>{statusBadge(overall)}
                    </div>
                    <p className="muted-text">
                      Spent <b className="num">{fmt(overall.spent)}</b> of <b className="num">{fmt(overall.limit)}</b> this {overall.period === 'weekly' ? 'week' : 'month'}.
                      {' '}{overall.remaining >= 0 ? `${fmt(overall.remaining)} still available.` : `${fmt(Math.abs(overall.remaining))} over the limit.`}
                    </p>
                    <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
                      <button className="btn ghost small" onClick={() => setEditing(overall)}><Icon name="edit" size={14} />Edit</button>
                      <button className="btn ghost small" onClick={() => setDeleting(overall)}><Icon name="trash" size={14} />Delete</button>
                    </div>
                  </div>
                </div>
              </section>
            )}
            {data.budgets.some((b) => b.percent >= 80) && (
              <section className="card dark-panel" style={{ ...stagger(1), marginBottom: 18 }}>
                <div className="card-head"><div><h3>Budget Alerts</h3><p>Categories that need attention</p></div>
                  <span className="badge amber">{data.budgets.filter((b) => b.percent >= 80).length} alert{data.budgets.filter((b) => b.percent >= 80).length === 1 ? '' : 's'}</span></div>
                {data.budgets.filter((b) => b.percent >= 80).map((b) => (
                  <div key={b.id} className="mini-row">
                    <span><b>{b.category}</b> <span className="muted-text">· {Math.round(b.percent)}% of {fmt(b.limit)} used</span></span>
                    {statusBadge(b)}
                  </div>
                ))}
              </section>
            )}
            {rest.length > 0 && (
              <div className="grid cols-3">
                {rest.map((b, i) => (
                  <div key={b.id} className="card" style={stagger(i + 1)}>
                    <div className="card-head">
                      <div>
                        <h3 style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <i style={{ width: 13, height: 13, borderRadius: 5, background: catColor(b.category), display: 'inline-block' }} />
                          {b.category}
                        </h3>
                        <p>{b.period === 'weekly' ? 'Weekly' : 'Monthly'} limit</p>
                      </div>
                      {statusBadge(b)}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 9 }}>
                      <b className="num" style={{ fontSize: 20 }}>{fmt(b.spent)}</b>
                      <span className="muted-text">of {fmt(b.limit)} · {Math.round(b.percent)}%</span>
                    </div>
                    <Progress percent={b.percent} tall color={barColor(b)} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 13 }}>
                      <span className="muted-text">{b.remaining >= 0 ? `${fmt(b.remaining)} left` : `${fmt(Math.abs(b.remaining))} over`}</span>
                      <span style={{ display: 'flex', gap: 6 }}>
                        <button className="icon-btn" aria-label={`Edit ${b.category} budget`} onClick={() => setEditing(b)}><Icon name="edit" size={15} /></button>
                        <button className="icon-btn danger" aria-label={`Delete ${b.category} budget`} onClick={() => setDeleting(b)}><Icon name="trash" size={15} /></button>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!overall && rest.length > 0 && (
              <p className="muted-text" style={{ marginTop: 18 }}>Tip: add an “Overall” budget for one total monthly spending limit.</p>
            )}
          </>
        ) : null}

      {adding && <BudgetForm existing={(data?.budgets ?? []).map((b) => b.category)} onClose={() => setAdding(false)} onSaved={() => void reload()} />}
      {editing && <BudgetForm initial={editing} existing={[]} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
      {deleting && (
        <ConfirmDialog title="Delete this budget?"
          body={`The ${deleting.category} budget (${fmt(deleting.limit)}) will be removed. Your transactions stay untouched.`}
          busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />
      )}
    </>
  );
}
