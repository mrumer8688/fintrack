import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { dateInput, daysUntil, fmtDate, todayInput } from '../lib/format';
import type { Account, Bill } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import Icon from '../components/icons';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHead, Skeleton, stagger, useToast } from '../components/ui';

const RECURRING = [
  ['none', 'One time'], ['monthly', 'Every month'],
] as const;

function BillForm({ initial, onClose, onSaved }: { initial?: Bill | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [dueDate, setDueDate] = useState(initial ? dateInput(initial.dueDate) : todayInput());
  const [recurring, setRecurring] = useState(initial ? (initial.recurring ? 'monthly' : 'none') : 'monthly');
  const [category, setCategory] = useState(initial?.category ?? 'Bills');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setFields({});
    const body = { name, amount: Number(amount), dueDate, recurring: recurring === 'monthly', category: category.trim() || undefined };
    try {
      if (initial) await api(`/bills/${initial.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/bills', { method: 'POST', body: JSON.stringify(body) });
      toast(initial ? 'Bill updated.' : `Bill “${name}” added.`);
      onSaved(); onClose();
    } catch (err) {
      const ae = err as ApiError; setError(ae.message); setFields(ae.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={initial ? 'Edit bill' : 'Add bill'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <Field label="Bill name" error={fields.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Electricity, Internet, Rent" required autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="Amount" error={fields.amount}>
            <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0" />
          </Field>
          <Field label="Due date" error={fields.dueDate}>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
          </Field>
        </div>
        <div className="form-grid">
          <Field label="Repeats">
            <select value={recurring} onChange={(e) => setRecurring(e.target.value)}>
              {RECURRING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Category">
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Bills" />
          </Field>
        </div>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add bill'}</button>
        </div>
      </form>
    </Modal>
  );
}

function PayForm({ bill, onClose, onSaved }: { bill: Bill; onClose: () => void; onSaved: () => void }) {
  const { fmt } = useSettings();
  const toast = useToast();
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
      await api(`/bills/${bill.id}/pay`, { method: 'POST', body: JSON.stringify(accountId ? { accountId } : {}) });
      toast(`“${bill.name}” paid. Nice and on time!`);
      onSaved(); onClose();
    } catch (err) { setError((err as ApiError).message); }
    finally { setBusy(false); }
  }

  return (
    <Modal title={`Pay — ${bill.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <p className="muted-text" style={{ marginTop: 0 }}>
          Amount <b className="num" style={{ fontSize: 17, color: 'var(--text)' }}>{fmt(bill.amount)}</b> · due {fmtDate(bill.dueDate)}
        </p>
        <Field label="Pay from account (optional)">
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Just mark as paid</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} — {fmt(a.balance)}</option>)}
          </select>
        </Field>
        <p className="muted-text">If you choose an account, the amount is deducted and recorded as an expense.</p>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Paying…' : 'Mark as paid'}</button>
        </div>
      </form>
    </Modal>
  );
}

function dueBadge(b: Bill) {
  if (b.paid) return <span className="badge green">Paid{b.paidAt ? ` · ${fmtDate(b.paidAt)}` : ''}</span>;
  const d = daysUntil(b.dueDate);
  if (d < 0) return <span className="badge red">OVERDUE · {Math.abs(d)}d</span>;
  if (d <= 3) return <span className="badge red">DUE SOON</span>;
  if (d <= 7) return <span className="badge amber">THIS WEEK</span>;
  return <span className="badge grey">LATER · {d}d</span>;
}

export default function BillsPage() {
  const { fmt } = useSettings();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<{ bills: Bill[] }>('/bills');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [deleting, setDeleting] = useState<Bill | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [busy, setBusy] = useState(false);

  async function unpay(b: Bill) {
    try {
      await api(`/bills/${b.id}/unpay`, { method: 'POST', body: JSON.stringify({}) });
      toast(`“${b.name}” moved back to upcoming.`);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not update.', 'error'); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/bills/${deleting.id}`, { method: 'DELETE' });
      toast('Bill deleted.');
      setDeleting(null);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete.', 'error'); }
    finally { setBusy(false); }
  }

  const bills = data?.bills ?? [];
  const upcoming = bills.filter((b) => !b.paid).sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate));
  const paid = bills.filter((b) => b.paid);
  const dueTotal = upcoming.reduce((s, b) => s + b.amount, 0);

  const row = (b: Bill) => (
    <div key={b.id} className="tx-row">
      <span className="tx-icon icon-amber"><Icon name="bill" size={19} /></span>
      <span className="tx-main">
        <span className="tx-title" style={{ display: 'block' }}>{b.name}</span>
        <span className="tx-sub" style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', marginTop: 3 }}>
          {dueBadge(b)}
          <span>{fmtDate(b.dueDate)}{b.recurring ? ' · repeats monthly' : ''}</span>
        </span>
      </span>
      <span className="tx-amount">{fmt(b.amount)}</span>
      <span className="tx-actions" style={{ alignItems: 'center' }}>
        {b.paid
          ? <button className="btn ghost small" onClick={() => void unpay(b)}>Undo</button>
          : <button className="btn ghost small pay-outline" onClick={() => setPaying(b)}>Pay</button>}
        <button className="icon-btn" aria-label={`Edit ${b.name}`} onClick={() => setEditing(b)}><Icon name="edit" size={15} /></button>
        <button className="icon-btn danger" aria-label={`Delete ${b.name}`} onClick={() => setDeleting(b)}><Icon name="trash" size={15} /></button>
      </span>
    </div>
  );

  return (
    <>
      <PageHead title="Bills & Recurring" sub="Never miss a due date again."
        action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add Bill</button>} />

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : bills.length === 0 ? (
          <EmptyState icon="bill" title="No bills yet"
            body="Add electricity, internet, rent and other regular bills. FinTrack will keep the due dates in front of you."
            action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add your first bill</button>} />
        ) : (
          <div className="stack">
            <div className="totals-strip" style={{ marginBottom: 0 }}>
              <div className="card stat-card" style={stagger(0)}>
                <div className="stat-label">Still to pay</div>
                <div className="stat-value">{fmt(dueTotal)}</div>
                <div className="stat-sub">{upcoming.length} upcoming bill{upcoming.length === 1 ? '' : 's'}</div>
              </div>
              <div className="card stat-card tone-mint" style={stagger(1)}>
                <div className="stat-label">Paid</div>
                <div className="stat-value pos">{fmt(paid.reduce((s, b) => s + b.amount, 0))}</div>
                <div className="stat-sub">{paid.length} bill{paid.length === 1 ? '' : 's'} settled</div>
              </div>
              <div className="card stat-card tone-rose" style={stagger(2)}>
                <div className="stat-label">Due soon</div>
                <div className="stat-value neg">{upcoming.filter((b) => daysUntil(b.dueDate) <= 3).length}</div>
                <div className="stat-sub">Due within 3 days</div>
              </div>
              <div className="card stat-card tone-amber" style={stagger(3)}>
                <div className="stat-label">Next due</div>
                <div className="stat-value" style={{ fontSize: 22 }}>{upcoming[0] ? fmtDate(upcoming[0].dueDate) : '—'}</div>
                <div className="stat-sub">{upcoming[0] ? upcoming[0].name : 'Nothing upcoming'}</div>
              </div>
            </div>
            <section className="card" style={stagger(1)}>
              <div className="card-head"><div><h3>Upcoming Bills</h3><p>Sorted by due date</p></div></div>
              {upcoming.length === 0
                ? <p className="muted-text">All clear — nothing due right now. Well done!</p>
                : <div className="tx-list">{upcoming.map(row)}</div>}
            </section>
            {paid.length > 0 && (
              <section className="card" style={stagger(2)}>
                <div className="card-head"><div><h3>Paid Bills</h3><p>Settled bills</p></div></div>
                <div className="tx-list">{paid.map(row)}</div>
              </section>
            )}
          </div>
        )}

      {adding && <BillForm onClose={() => setAdding(false)} onSaved={() => void reload()} />}
      {editing && <BillForm initial={editing} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
      {paying && <PayForm bill={paying} onClose={() => setPaying(null)} onSaved={() => void reload()} />}
      {deleting && (
        <ConfirmDialog title="Delete this bill?"
          body={`“${deleting.name}” (${fmt(deleting.amount)}) will be removed from your bills.`}
          busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />
      )}
    </>
  );
}
