import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { dateInput, fmtDate, todayInput } from '../lib/format';
import type { Account, Category, RecurringRule } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import TagInput from '../components/TagInput';
import Icon from '../components/icons';
import {
  ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHead, Skeleton, stagger, useToast,
} from '../components/ui';

interface RulesResponse { rules: RecurringRule[]; generated: number; }

export default function RecurringPage() {
  const { fmt } = useSettings();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<RulesResponse>('/recurring');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [deleting, setDeleting] = useState<RecurringRule | null>(null);
  const [busyId, setBusyId] = useState('');

  async function toggle(rule: RecurringRule) {
    setBusyId(rule.id);
    try {
      await api(`/recurring/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: rule.title, type: rule.type, amount: rule.amount, category: rule.category,
          accountId: rule.accountId, frequency: rule.frequency,
          startDate: dateInput(rule.startDate), note: rule.note ?? '', tags: rule.tags ?? [],
          active: !rule.active,
        }),
      });
      toast(rule.active ? `“${rule.title}” paused.` : `“${rule.title}” resumed.`);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not update.', 'error'); }
    finally { setBusyId(''); }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusyId(deleting.id);
    try {
      await api(`/recurring/${deleting.id}`, { method: 'DELETE' });
      toast('Recurring rule deleted. Past transactions were kept.');
      setDeleting(null);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete.', 'error'); }
    finally { setBusyId(''); }
  }

  return (
    <>
      <PageHead title="Recurring Transactions"
        sub="Salary, rent and subscriptions that add themselves on time."
        action={(
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} />Add Recurring
          </button>
        )} />

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data && data.rules.length === 0 ? (
          <EmptyState icon="repeat" title="Nothing recurring yet"
            body="Add your salary, rent or a subscription once — FinTrack will create the transaction automatically every week or month when you open the app."
            action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add Recurring</button>} />
        ) : data ? (
          <div className="stack">
            {data.rules.map((rule, i) => (
              <section key={rule.id} className="card recurring-card" style={stagger(i)}>
                <div className="recurring-top">
                  <span className={`recurring-icon ${rule.type}`}>
                    <Icon name="repeat" size={20} />
                  </span>
                  <div className="recurring-main">
                    <b>{rule.title}</b>
                    <small>
                      {rule.category} · {rule.accountName} · {rule.frequency === 'weekly' ? 'Every week' : 'Every month'}
                      {rule.active
                        ? ` · Next: ${fmtDate(rule.nextDue)}`
                        : ' · Paused'}
                      {rule.lastGenerated ? ` · Last added: ${fmtDate(rule.lastGenerated)}` : ''}
                    </small>
                    {rule.tags && rule.tags.length > 0 && (
                      <span className="tx-tags">
                        {rule.tags.map((tag) => <span key={tag} className="tag-chip small">#{tag}</span>)}
                      </span>
                    )}
                  </div>
                  <div className="recurring-right">
                    <span className={`recurring-amount ${rule.type === 'income' ? 'pos' : 'neg'}`}>
                      {rule.type === 'income' ? '+' : '−'}{fmt(rule.amount)}
                    </span>
                    <span className={`badge ${rule.active ? 'green' : 'grey'}`}>{rule.active ? 'Active' : 'Paused'}</span>
                  </div>
                </div>
                <div className="recurring-actions">
                  <button className="btn ghost small recurring-pill" disabled={busyId === rule.id}
                    onClick={() => void toggle(rule)}>
                    {rule.active ? 'Pause' : 'Resume'}
                  </button>
                  <button className="btn ghost small recurring-pill" onClick={() => setEditing(rule)}>
                    <Icon name="edit" size={14} />Edit
                  </button>
                  <button className="btn ghost small recurring-pill danger" onClick={() => setDeleting(rule)}>
                    <Icon name="trash" size={14} />Delete
                  </button>
                </div>
              </section>
            ))}
            <p className="muted-text">
              Due transactions are created automatically when you open FinTrack — no duplicates, and
              pausing a rule skips that period instead of adding it later.
            </p>
          </div>
        ) : null}

      {(adding || editing) && (
        <RecurringModal initial={editing}
          onClose={() => { setAdding(false); setEditing(null); }}
          onSaved={() => void reload()} />
      )}
      {deleting && (
        <ConfirmDialog title="Delete this recurring rule?"
          body={`“${deleting.title}” will stop creating transactions. Transactions already added will stay.`}
          busy={busyId === deleting.id} onCancel={() => setDeleting(null)}
          onConfirm={() => void confirmDelete()} />
      )}
    </>
  );
}

function RecurringModal({ initial, onClose, onSaved }: {
  initial?: RecurringRule | null; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [type, setType] = useState<'income' | 'expense'>(initial?.type === 'income' ? 'income' : 'expense');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? '');
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>(
    initial?.frequency === 'weekly' ? 'weekly' : 'monthly');
  const [startDate, setStartDate] = useState(initial ? dateInput(initial.startDate) : todayInput());
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    api<{ categories: Category[] }>('/categories').then((r) => setCategories(r.categories)).catch(() => {});
    api<{ accounts: Account[] }>('/accounts').then((r) => {
      setAccounts(r.accounts);
      setAccountId((cur) => cur || r.accounts[0]?.id || '');
    }).catch(() => {});
  }, []);

  const options = useMemo(() => {
    const list = categories.filter((c) => c.kind === type).map((c) => c.name);
    // Keep a saved category only while editing a rule of the same type;
    // switching type must reset it, otherwise an expense category could
    // be saved on an income rule (and show with a + sign).
    if (category && initial && type === initial.type && !list.includes(category)) {
      list.unshift(category);
    }
    return list;
  }, [categories, type, category, initial]);

  useEffect(() => {
    if (!options.includes(category)) setCategory(options[0] ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, categories.length]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    const body = {
      title: title.trim(), type, amount: Number(amount), category, accountId,
      frequency, startDate, tags, active: initial ? initial.active : true,
    };
    try {
      const res = initial
        ? await api<{ generated: number }>(`/recurring/${initial.id}`, { method: 'PUT', body: JSON.stringify(body) })
        : await api<{ generated: number }>('/recurring', { method: 'POST', body: JSON.stringify(body) });
      toast(res.generated > 0
        ? `Saved — ${res.generated} due transaction${res.generated === 1 ? '' : 's'} added now.`
        : initial ? 'Recurring rule updated.' : 'Recurring rule added.');
      onSaved(); onClose();
    } catch (err) {
      const ae = err as ApiError;
      setError(ae.message ?? 'Could not save. Please try again.');
      setFields(ae.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={initial ? 'Edit recurring rule' : 'Add recurring transaction'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <div className="segmented" role="tablist" aria-label="Type">
          <button type="button" className={type === 'expense' ? 'active expense' : ''} onClick={() => setType('expense')}>Expense</button>
          <button type="button" className={type === 'income' ? 'active income' : ''} onClick={() => setType('income')}>Income</button>
        </div>
        <Field label="Title" error={fields.title}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80}
            placeholder="e.g. Monthly salary, House rent" autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="Amount" error={fields.amount}>
            <input type="number" min="0" step="any" inputMode="decimal" required value={amount}
              onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </Field>
          <Field label="Frequency" error={fields.frequency}>
            <select value={frequency} onChange={(e) => setFrequency(e.target.value as 'weekly' | 'monthly')}>
              <option value="monthly">Every month</option>
              <option value="weekly">Every week</option>
            </select>
          </Field>
        </div>
        <div className="form-grid">
          <Field label="Category" error={fields.category}>
            <select value={category} onChange={(e) => setCategory(e.target.value)} required>
              {options.length === 0 && <option value="">No categories yet</option>}
              {options.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Account" error={fields.accountId}>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              {accounts.length === 0 && <option value="">No accounts yet</option>}
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Start date" error={fields.startDate}>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </Field>
        <Field label="Tags (optional)" error={fields.tags}>
          <TagInput tags={tags} onChange={setTags} />
        </Field>
        <p className="muted-text">
          The first transaction is added on the start date, then every {frequency === 'weekly' ? 'week' : 'month'} —
          automatically when you open FinTrack.
        </p>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || !accountId || !category}>
            {busy ? 'Saving…' : initial ? 'Save changes' : 'Add recurring'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
