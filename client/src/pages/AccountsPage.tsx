import { FormEvent, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { ACCOUNT_TYPES, CURRENCIES, PALETTE, Account } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import Icon from '../components/icons';
import BankCard from '../components/BankCard';
import { useAuth } from '../hooks/useAuth';
import { ColorPicker, ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHead, Skeleton, stagger, useToast } from '../components/ui';

interface AccountsResponse { accounts: Account[]; totalBalance: number; }

function AccountForm({ initial, defaultCurrency, onClose, onSaved }: {
  initial?: Account | null; defaultCurrency: string; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState(initial?.type ?? 'cash');
  const [balance, setBalance] = useState(initial ? String(initial.balance) : '0');
  const [currency, setCurrency] = useState(initial?.currency ?? defaultCurrency);
  const [color, setColor] = useState(initial?.color ?? PALETTE[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setFields({});
    try {
      if (initial) {
        await api(`/accounts/${initial.id}`, { method: 'PUT', body: JSON.stringify({ name, type, currency, color }) });
        toast('Account updated.');
      } else {
        await api('/accounts', { method: 'POST', body: JSON.stringify({ name, type, initialBalance: Number(balance) || 0, currency, color }) });
        toast(`“${name}” account added.`);
      }
      onSaved(); onClose();
    } catch (err) {
      const ae = err as ApiError; setError(ae.message); setFields(ae.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={initial ? 'Edit account' : 'Add account'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <Field label="Account name" error={fields.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meezan Bank, Cash, EasyPaisa" required autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="Type">
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {ACCOUNT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Currency">
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        {initial ? (
          <Field label="Current balance">
            <input type="number" value={balance} disabled title="Balance changes through transactions and transfers" />
          </Field>
        ) : (
          <Field label="Starting balance" error={fields.initialBalance}>
            <input type="number" step="any" value={balance} onChange={(e) => setBalance(e.target.value)} required />
          </Field>
        )}
        <Field label="Card colour"><ColorPicker value={color} onChange={setColor} colors={PALETTE} /></Field>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add account'}</button>
        </div>
      </form>
    </Modal>
  );
}

function TransferForm({ accounts, onClose, onSaved }: { accounts: Account[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [from, setFrom] = useState(accounts[0]?.id ?? '');
  const [to, setTo] = useState(accounts[1]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (from === to) { setError('Choose two different accounts.'); return; }
    setBusy(true); setError('');
    try {
      await api('/accounts/transfer', { method: 'POST', body: JSON.stringify({ fromAccountId: from, toAccountId: to, amount: Number(amount), note: note.trim() || undefined }) });
      toast('Transfer complete.');
      onSaved(); onClose();
    } catch (err) { setError((err as ApiError).message); }
    finally { setBusy(false); }
  }

  return (
    <Modal title="Transfer money" onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <Field label="From account">
          <select value={from} onChange={(e) => setFrom(e.target.value)} required>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="To account">
          <select value={to} onChange={(e) => setTo(e.target.value)} required>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="Amount">
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus placeholder="0" />
        </Field>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Monthly savings" /></Field>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Transferring…' : 'Transfer'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AccountsPage() {
  const { fmt, currency } = useSettings();
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<AccountsResponse>('/accounts');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/accounts/${deleting.id}`, { method: 'DELETE' });
      toast('Account deleted.');
      setDeleting(null);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete this account.', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHead title="Your Accounts" sub="Bank, cash and mobile wallets — all your money in one view."
        action={(
          <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn ghost" disabled={!data || data.accounts.length < 2} onClick={() => setTransferring(true)}>
              <Icon name="swap" size={16} />Transfer
            </button>
            <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add Account</button>
          </span>
        )} />

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data && data.accounts.length === 0 ? (
          <EmptyState icon="wallet" title="No accounts yet"
            body="Add your cash, bank account or mobile wallet to start tracking. Your balance starts at exactly what you enter."
            action={<button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add your first account</button>} />
        ) : data ? (
          <>
            <div className="card balance-card" style={{ ...stagger(0), marginBottom: 18 }}>
              <div className="label">Total Balance</div>
              <div className="amount">{fmt(data.totalBalance)}</div>
              <div className="sub">Across {data.accounts.length} account{data.accounts.length === 1 ? '' : 's'}</div>
            </div>
            <p style={{ margin: '0 0 14px', color: 'var(--muted)', fontWeight: 700, fontSize: 14 }}>
              Tap any card to flip it and see the back.
            </p>
            <div className="grid cols-3">
              {data.accounts.map((a, i) => (
                <div key={a.id} style={stagger(i + 1)}>
                  <BankCard
                    account={a}
                    holder={user?.name}
                    balance={fmt(a.balance)}
                    actions={(
                      <span className="w-actions">
                        <button className="icon-btn" aria-label={`Edit ${a.name}`} onClick={(e) => { e.stopPropagation(); setEditing(a); }}><Icon name="edit" size={15} /></button>
                        <button className="icon-btn" aria-label={`Delete ${a.name}`} onClick={(e) => { e.stopPropagation(); setDeleting(a); }}><Icon name="trash" size={15} /></button>
                      </span>
                    )}
                  />
                </div>
              ))}
            </div>
          </>
        ) : null}

      {adding && <AccountForm defaultCurrency={currency} onClose={() => setAdding(false)} onSaved={() => void reload()} />}
      {editing && <AccountForm initial={editing} defaultCurrency={currency} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
      {transferring && data && <TransferForm accounts={data.accounts} onClose={() => setTransferring(false)} onSaved={() => void reload()} />}
      {deleting && (
        <ConfirmDialog title="Delete this account?"
          body={`“${deleting.name}” will be removed. Accounts with transactions cannot be deleted.`}
          busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />
      )}
    </>
  );
}
