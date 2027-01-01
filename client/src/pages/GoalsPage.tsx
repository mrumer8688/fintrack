import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { dateInput, daysUntil, fmtDate } from '../lib/format';
import { PALETTE, Account, Goal } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import Icon from '../components/icons';
import { ColorPicker, ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHead, Progress, Ring, Skeleton, stagger, useToast } from '../components/ui';

function GoalForm({ initial, onClose, onSaved }: { initial?: Goal | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [target, setTarget] = useState(initial ? String(initial.target) : '');
  const [deadline, setDeadline] = useState(initial?.deadline ? dateInput(initial.deadline) : '');
  const [color, setColor] = useState(initial?.color ?? PALETTE[2]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setFields({});
    const body = { name, target: Number(target), deadline: deadline || undefined, color };
    try {
      if (initial) await api(`/goals/${initial.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/goals', { method: 'POST', body: JSON.stringify(body) });
      toast(initial ? 'Goal updated.' : `Goal “${name}” created. You can do it!`);
      onSaved(); onClose();
    } catch (err) {
      const ae = err as ApiError; setError(ae.message); setFields(ae.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={initial ? 'Edit goal' : 'New goal'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <Field label="Goal name" error={fields.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Umrah, Emergency fund, New laptop" required autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="Target amount" error={fields.target}>
            <input type="number" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} required placeholder="0" />
          </Field>
          <Field label="Deadline (optional)">
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
        </div>
        <Field label="Colour"><ColorPicker value={color} onChange={setColor} colors={PALETTE} /></Field>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Create goal'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ContributeForm({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const { fmt } = useSettings();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ accounts: Account[] }>('/accounts').then((r) => setAccounts(r.accounts)).catch(() => {});
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api(`/goals/${goal.id}/contribute`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(amount), ...(accountId ? { accountId } : {}) }),
      });
      toast(`${fmt(Number(amount))} added to “${goal.name}”. Keep going!`);
      onSaved(); onClose();
    } catch (err) { setError((err as ApiError).message); }
    finally { setBusy(false); }
  }

  return (
    <Modal title={`Add money — ${goal.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <p className="muted-text" style={{ marginTop: 0 }}>
          Saved {fmt(goal.saved)} of {fmt(goal.target)} — {fmt(goal.remaining)} to go.
        </p>
        <Field label="Amount">
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus placeholder="0" />
        </Field>
        <Field label="Take from account (optional)">
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Just track it (no account)</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {fmt(a.balance)}</option>)}
          </select>
        </Field>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Adding…' : 'Add money'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function GoalsPage() {
  const { fmt } = useSettings();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<{ goals: Goal[] }>('/goals');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [contributing, setContributing] = useState<Goal | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/goals/${deleting.id}`, { method: 'DELETE' });
      toast('Goal deleted.');
      setDeleting(null);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete.', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHead title="Savings Goals" sub="Save for what matters, step by step."
        action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />New Goal</button>} />

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data && data.goals.length === 0 ? (
          <EmptyState icon="target" title="No goals yet"
            body="Dream big or start small — an emergency fund, Umrah, a new laptop. Set a target and watch it grow."
            action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Create your first goal</button>} />
        ) : data ? (
          <>
          <div className="totals-strip">
            <div className="card stat-card tone-mint" style={stagger(0)}><div className="stat-label">Total saved</div><div className="stat-value pos">{fmt(data.goals.reduce((s, g) => s + g.saved, 0))}</div></div>
            <div className="card stat-card tone-amber" style={stagger(1)}><div className="stat-label">Total target</div><div className="stat-value">{fmt(data.goals.reduce((s, g) => s + g.target, 0))}</div></div>
            <div className="card stat-card" style={stagger(2)}><div className="stat-label">Active goals</div><div className="stat-value">{data.goals.filter((g) => g.percent < 100).length}</div></div>
            <div className="card stat-card tone-mint" style={stagger(3)}><div className="stat-label">Completed</div><div className="stat-value pos">{data.goals.filter((g) => g.percent >= 100).length}</div></div>
          </div>
          <div className="grid cols-2">
            {data.goals.map((g, i) => {
              const done = g.percent >= 100;
              const dLeft = g.deadline ? daysUntil(g.deadline) : null;
              return (
                <div key={g.id} className="card" style={stagger(i)}>
                  <div className="goal-top">
                    <Ring percent={g.percent} size={112} stroke={11} color={g.color}>
                      <span className="big" style={{ fontSize: 26 }}>{Math.round(g.percent)}%</span>
                      <span className="small">saved</span>
                    </Ring>
                    <div style={{ flex: 1, minWidth: 200, width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                        <h3 style={{ fontSize: 21 }}>{g.name}</h3><span className="goal-big-pct" style={{ color: done ? '#0ca678' : '#e85d04' }}>{Math.round(g.percent)}%</span>
                        {done ? <span className="badge green">Goal reached</span>
                          : dLeft !== null ? <span className={`badge ${dLeft < 0 ? 'red' : dLeft <= 30 ? 'amber' : 'grey'}`}>{dLeft < 0 ? 'Past deadline' : `${dLeft} days left`}</span> : null}
                      </div>
                      <p className="muted-text" style={{ margin: '4px 0 10px' }}>
                        <b className="num" style={{ fontSize: 17, color: 'var(--text)' }}>{fmt(g.saved)}</b> of {fmt(g.target)}
                        {done ? ' — congratulations!' : ` · ${fmt(g.remaining)} to go`}
                        {g.deadline ? ` · by ${fmtDate(g.deadline)}` : ''}
                      </p>
                      <Progress percent={g.percent} color={g.color} />
                      <div style={{ display: 'flex', gap: 8, marginTop: 15, flexWrap: 'wrap' }}>
                        <button className="btn primary small" onClick={() => setContributing(g)}><Icon name="plus" size={14} />Add Money</button>
                        <button className="btn ghost small" onClick={() => setEditing(g)}>View Plan</button>
                        <button className="btn ghost small" onClick={() => setDeleting(g)}><Icon name="trash" size={14} />Delete</button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          </>
        ) : null}

      {adding && <GoalForm onClose={() => setAdding(false)} onSaved={() => void reload()} />}
      {editing && <GoalForm initial={editing} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
      {contributing && <ContributeForm goal={contributing} onClose={() => setContributing(null)} onSaved={() => void reload()} />}
      {deleting && (
        <ConfirmDialog title="Delete this goal?"
          body={`“${deleting.name}” and its progress (${fmt(deleting.saved)} saved) will be removed.`}
          busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />
      )}
    </>
  );
}
