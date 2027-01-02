import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { Account, Category, Transaction } from '../lib/types';
import { useFetch } from '../hooks/useFetch';
import { useSettings } from '../hooks/useSettings';
import AddTransactionModal from '../components/AddTransactionModal';
import ImportCsvModal from '../components/ImportCsvModal';
import TxRow from '../components/TxRow';
import Icon from '../components/icons';
import { ConfirmDialog, EmptyState, ErrorState, PageHead, Skeleton, stagger, useToast } from '../components/ui';

interface TxResponse {
  transactions: Transaction[]; total: number; page: number; pages: number;
  totals: { income: number; expenses: number };
}

export default function TransactionsPage() {
  const { fmt, currency } = useSettings();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [type, setType] = useState('');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState(params.get('tag') ?? '');
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [importing, setImporting] = useState(false);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => { setSearch(params.get('search') ?? ''); setTag(params.get('tag') ?? ''); setPage(1); }, [params]);
  useEffect(() => {
    api<{ categories: Category[] }>('/categories').then((r) => setCategories(r.categories)).catch(() => {});
    api<{ accounts: Account[] }>('/accounts').then((r) => setAccounts(r.accounts)).catch(() => {});
  }, []);

  const path = useMemo(() => {
    const q = new URLSearchParams({ page: String(page), limit: '15' });
    if (search.trim()) q.set('search', search.trim());
    if (type) q.set('type', type);
    if (category) q.set('category', category);
    if (tag.trim()) q.set('tag', tag.trim().toLowerCase());
    if (accountId) q.set('accountId', accountId);
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    if (minAmount) q.set('minAmount', minAmount);
    if (maxAmount) q.set('maxAmount', maxAmount);
    return `/transactions?${q.toString()}`;
  }, [search, type, category, tag, accountId, from, to, minAmount, maxAmount, page]);

  const { data, error, loading, reload } = useFetch<TxResponse>(path);
  const filtered = !!(search || type || category || tag || accountId || from || to || minAmount || maxAmount);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/transactions/${deleting.id}`, { method: 'DELETE' });
      toast('Transaction deleted.');
      setDeleting(null);
      void reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete.', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHead title="Your Transactions" sub="Every rupee in and out, in one place."
        action={(
          <span className="head-actions">
            <button className="btn ghost" onClick={() => setImporting(true)}><Icon name="download" size={16} />Import CSV</button>
            <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add Transaction</button>
          </span>
        )} />

      <div className="filter-grid">
        <label className="filter-field filter-search">Search
          <input value={search} placeholder="Merchant, note, category or tag…"
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search transactions" />
        </label>
        <div className="filter-field filter-type"><span>Type</span>
          <span className="filter-pills" role="tablist" aria-label="Type">
            {[['', 'All'], ['income', 'Income'], ['expense', 'Expenses'], ['transfer', 'Transfers']].map(([v, label]) => (
              <button key={v} type="button" className={`filter-pill ${type === v ? 'active' : ''}`}
                onClick={() => { setType(v); setPage(1); }}>{label}</button>
            ))}
          </span>
        </div>
        <label className="filter-field">Category
          <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="Category">
            <option value="">All categories</option>
            {[...new Set(categories.map((c) => c.name))].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="filter-field">Account
          <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }} aria-label="Account">
            <option value="">All accounts</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="filter-field">Tag
          <input value={tag} placeholder="e.g. family" aria-label="Filter by tag"
            onChange={(e) => { setTag(e.target.value); setPage(1); }} />
        </label>
        <label className="filter-field">From
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="From date" />
        </label>
        <label className="filter-field">To
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="To date" />
        </label>
        <label className="filter-field">Min amount
          <input type="number" min="0" inputMode="decimal" value={minAmount} placeholder="0"
            onChange={(e) => { setMinAmount(e.target.value); setPage(1); }} aria-label="Minimum amount" />
        </label>
        <label className="filter-field">Max amount
          <input type="number" min="0" inputMode="decimal" value={maxAmount} placeholder="Any"
            onChange={(e) => { setMaxAmount(e.target.value); setPage(1); }} aria-label="Maximum amount" />
        </label>
        {filtered && (
          <div className="filter-field filter-clear"><span aria-hidden="true">&nbsp;</span>
            <button className="btn ghost" onClick={() => {
              setSearch(''); setType(''); setCategory(''); setTag(''); setAccountId('');
              setFrom(''); setTo(''); setMinAmount(''); setMaxAmount(''); setPage(1); setParams({});
            }}>
              Clear filters
            </button>
          </div>
        )}
      </div>

      {data && (
        <div className="totals-strip">
          <div className="card stat-card tone-mint" style={stagger(0)}>
            <div className="stat-label">Income {filtered ? '(filtered)' : ''}</div>
            <div className="stat-value pos">{fmt(data.totals.income)}</div>
            <div className="stat-sub">Money coming in</div>
          </div>
          <div className="card stat-card tone-rose" style={stagger(1)}>
            <div className="stat-label">Expenses {filtered ? '(filtered)' : ''}</div>
            <div className="stat-value neg">{fmt(data.totals.expenses)}</div>
            <div className="stat-sub">Money going out</div>
          </div>
          <div className="card stat-card" style={stagger(2)}>
            <div className="stat-label">Net</div>
            <div className="stat-value">{fmt(data.totals.income - data.totals.expenses)}</div>
            <div className="stat-sub">Income minus expenses</div>
          </div>
          <div className="card stat-card tone-amber" style={stagger(3)}>
            <div className="stat-label">Transactions</div>
            <div className="stat-value">{data.total ?? data.transactions.length}</div>
            <div className="stat-sub">{filtered ? 'Matching your filters' : 'All time'}</div>
          </div>
        </div>
      )}

      {loading && !data ? <Skeleton rows={3} />
        : error && !data ? <ErrorState message={error} onRetry={() => void reload()} />
        : data && data.transactions.length === 0 ? (
          <EmptyState icon="activity"
            title={filtered ? 'No matches found' : 'No transactions yet'}
            body={filtered ? 'Try a different search or clear the filters.' : 'Record your first income or expense and it will show up here.'}
            action={!filtered ? <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add Transaction</button> : undefined} />
        ) : data ? (
          <>
            <section className="card" style={stagger(1)}>
              <div className="card-head"><div><h3>All Activity</h3><p>Grouped by day</p></div></div>
              {groupByDay(data.transactions).map(([label, items]) => (
                <div key={label} className="tx-group">
                  <h4 className="tx-group-title">{label}</h4>
                  <div className="tx-list">
                    {items.map((tx) => (
                      <TxRow key={tx.id} tx={tx} currency={currency} onEdit={setEditing} onDelete={setDeleting} />
                    ))}
                  </div>
                </div>
              ))}
            </section>
            {data.pages > 1 && (
              <div className="pagination">
                <button className="btn ghost small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
                <span>Page {data.page} of {data.pages}</span>
                <button className="btn ghost small" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
              </div>
            )}
          </>
        ) : null}

      {importing && <ImportCsvModal onClose={() => setImporting(false)} onImported={() => void reload()} />}
      {adding && <AddTransactionModal onClose={() => setAdding(false)} onSaved={() => void reload()} />}
      {editing && <AddTransactionModal initial={editing} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
      {deleting && (
        <ConfirmDialog title="Delete this transaction?"
          body={`“${deleting.merchant || deleting.category}” (${fmt(deleting.amount)}) will be removed and your account balance will be updated.`}
          busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />
      )}
    </>
  );
}

/** Group transactions under Today / Yesterday / date headings, order kept. */
function groupByDay(txs: Transaction[]): [string, Transaction[]][] {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const label = (iso: string) => {
    const d = new Date(iso); const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  const groups: [string, Transaction[]][] = [];
  for (const tx of txs) {
    const l = label(tx.date);
    const last = groups[groups.length - 1];
    if (last && last[0] === l) last[1].push(tx);
    else groups.push([l, [tx]]);
  }
  return groups;
}
