import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { fmtDate } from '../lib/format';
import type { Account, Category, Goal, Transaction } from '../lib/types';
import { useSettings } from '../hooks/useSettings';
import Icon from './icons';

interface SearchResponse {
  transactions: Transaction[];
  accounts: Account[];
  goals: Goal[];
  categories: Category[];
}

interface ResultItem {
  key: string;
  group: string;
  title: string;
  sub: string;
  icon: string;
  to: string;
}

const EMPTY: SearchResponse = { transactions: [], accounts: [], goals: [], categories: [] };

/**
 * Topbar search with live results: transactions, accounts, goals and
 * categories from GET /api/search. Arrow keys + Enter, Escape closes,
 * plain Enter (no highlighted result) opens Transactions pre-filtered.
 */
export default function TopbarSearch() {
  const navigate = useNavigate();
  const { fmt } = useSettings();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResponse>(EMPTY);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const items = useMemo<ResultItem[]>(() => [
    ...results.transactions.map((tx) => ({
      key: `tx-${tx.id}`,
      group: 'Transactions',
      title: tx.merchant || tx.note || tx.category,
      sub: `${tx.category} · ${fmtDate(tx.date)} · ${tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}${fmt(tx.amount)}`,
      icon: 'activity',
      to: `/app/transactions?search=${encodeURIComponent(tx.merchant || tx.note || tx.category)}`,
    })),
    ...results.accounts.map((a) => ({
      key: `acc-${a.id}`,
      group: 'Accounts',
      title: a.name,
      sub: `${a.type} · ${fmt(a.balance)}`,
      icon: 'wallet',
      to: '/app/accounts',
    })),
    ...results.goals.map((g) => ({
      key: `goal-${g.id}`,
      group: 'Goals',
      title: g.name,
      sub: `${fmt(g.saved)} of ${fmt(g.target)} · ${Math.round(g.percent)}%`,
      icon: 'target',
      to: '/app/goals',
    })),
    ...results.categories.map((c) => ({
      key: `cat-${c.id}`,
      group: 'Categories',
      title: c.name,
      sub: c.kind === 'income' ? 'Income category' : 'Expense category',
      icon: c.icon || 'spark',
      to: `/app/transactions?search=${encodeURIComponent(c.name)}`,
    })),
  ], [results, fmt]);

  // Debounced live search; stale responses are ignored by sequence id.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(EMPTY);
      setLoading(false);
      return;
    }
    setLoading(true);
    const seq = ++requestRef.current;
    const timer = setTimeout(() => {
      api<SearchResponse>(`/search?q=${encodeURIComponent(q)}`)
        .then((r) => { if (requestRef.current === seq) { setResults(r); setActive(-1); } })
        .catch(() => { if (requestRef.current === seq) setResults(EMPTY); })
        .finally(() => { if (requestRef.current === seq) setLoading(false); });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  function go(to: string) {
    setOpen(false);
    setActive(-1);
    navigate(to);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (open && active >= 0 && items[active]) {
      go(items[active].to);
      return;
    }
    const q = query.trim();
    go(`/app/transactions${q ? `?search=${encodeURIComponent(q)}` : ''}`);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (items.length === 0) return;
      setActive((cur) => {
        const next = e.key === 'ArrowDown' ? cur + 1 : cur - 1;
        return ((next % items.length) + items.length) % items.length;
      });
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  }

  const showPanel = open && query.trim().length >= 2;
  let lastGroup = '';

  return (
    <div className="topbar-search" ref={wrapRef}>
      <form className="search-box" onSubmit={onSubmit} role="search">
        <Icon name="search" size={18} />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search transactions, accounts, goals…"
          aria-label="Search FinTrack"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="topbar-search-results"
          aria-activedescendant={active >= 0 ? `search-result-${active}` : undefined}
          autoComplete="off"
        />
      </form>
      {showPanel && (
        <div className="search-panel" id="topbar-search-results" role="listbox" aria-label="Search results">
          {loading && items.length === 0 ? (
            <p className="search-empty">Searching…</p>
          ) : items.length === 0 ? (
            <p className="search-empty">
              No matches for “{query.trim()}”. Press Enter to search transactions anyway.
            </p>
          ) : (
            items.map((item, i) => {
              const header = item.group !== lastGroup ? item.group : null;
              lastGroup = item.group;
              return (
                <span key={item.key} style={{ display: 'contents' }}>
                  {header && <span className="search-group">{header}</span>}
                  <button
                    type="button"
                    id={`search-result-${i}`}
                    role="option"
                    aria-selected={active === i}
                    className={`search-result ${active === i ? 'active' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(item.to)}
                  >
                    <span className="search-result-icon"><Icon name={item.icon} size={16} /></span>
                    <span className="search-result-text">
                      <b>{item.title}</b>
                      <small>{item.sub}</small>
                    </span>
                  </button>
                </span>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
