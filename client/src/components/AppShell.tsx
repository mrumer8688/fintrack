import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { SettingsProvider } from '../hooks/useSettings';
import { PeriodProvider, usePeriod } from '../hooks/usePeriod';
import { PERIODS } from '../lib/period';
import TopbarSearch from './TopbarSearch';
import AddTransactionModal from './AddTransactionModal';
import Icon from './icons';
import { LogoMark, Wordmark, useToast } from './ui';
import { api } from '../lib/api';
import AmbientFx from './AmbientFx';
import NotificationBell from './NotificationBell';

const NAV = [
  ['/app', 'Dashboard', 'home'], ['/app/transactions', 'Transactions', 'activity'],
  ['/app/accounts', 'Accounts', 'wallet'], ['/app/budgets', 'Budgets', 'budget'],
  ['/app/goals', 'Goals', 'target'], ['/app/bills', 'Bills', 'bill'],
  ['/app/calendar', 'Calendar', 'calendar'], ['/app/recurring', 'Recurring', 'repeat'],
  ['/app/reports', 'Reports', 'chart'], ['/app/insights', 'Insights', 'spark'],
  ['/app/settings', 'Settings', 'gear'],
] as const;
const BOTTOM = [NAV[0], ['/app/transactions', 'Activity', 'activity'], NAV[3], NAV[4]] as const;

function PeriodPill() {
  const { period, label, setPeriod } = usePeriod();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, []);

  return (
    <div className="period-wrap" ref={ref}>
      <button type="button" className="period-pill" aria-haspopup="listbox" aria-expanded={open}
        onClick={() => setOpen((v) => !v)}>
        <Icon name="calendar" size={15} />{label}<Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="period-menu" role="listbox" aria-label="Choose period">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" role="option" aria-selected={period === p.id}
              className={`period-option ${period === p.id ? 'active' : ''}`}
              onClick={() => { setPeriod(p.id); setOpen(false); }}>
              <span className="period-option-text"><b>{p.label}</b><small>{p.hint}</small></span>
              {period === p.id && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const toast = useToast();

  // App-open check: due recurring transactions (salary, rent…)
  // are created automatically, once per app open.
  useEffect(() => {
    let live = true;
    api<{ generated: number }>('/recurring/run', { method: 'POST', body: '{}' })
      .then((r) => {
        if (live && r.generated > 0) {
          toast(`${r.generated} recurring transaction${r.generated === 1 ? '' : 's'} added.`);
          setRefreshKey((k) => k + 1);
        }
      })
      .catch(() => { /* dashboard fetch also runs the check */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onLogout() { await logout(); navigate('/'); }
  return (
    <SettingsProvider>
    <PeriodProvider>
      <div className="shell">
        <aside className="sidebar">
          <Link to="/app" className="logo"><LogoMark /><Wordmark /></Link>
          <nav className="side-nav" aria-label="Main">
            <span className="side-label">Menu</span>
            {NAV.slice(0, 8).map(([to, label, icon]) => (
              <NavLink key={to} to={to} end={to === '/app'}
                className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                <Icon name={icon} size={19} />{label}
              </NavLink>
            ))}
            <span className="side-label">Insights</span>
            {NAV.slice(8).map(([to, label, icon]) => (
              <NavLink key={to} to={to} end={to === '/app'}
                className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                <Icon name={icon} size={19} />{label}
              </NavLink>
            ))}
          </nav>
          <div className="side-user">
            <div className="who">
              <span className="avatar">{(user?.name ?? 'U').split(' ').map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase()}</span>
              <span style={{ minWidth: 0 }}>
                <span className="name" style={{ display: 'block' }}>{user?.name}</span>
                <span className="email" style={{ display: 'block' }}>{user?.email}</span>
              </span>
            </div>
            <button className="logout-btn" onClick={() => void onLogout()}><Icon name="logout" size={17} />Log Out</button>
          </div>
        </aside>

        <div className="shell-main">
          <AmbientFx variant="app" />
          <header className="topbar">
            <Link to="/app" className="logo mobile-logo"><LogoMark /><Wordmark /></Link>
            <TopbarSearch />
            <PeriodPill />
            <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setAdding(true)}>
              <Icon name="plus" size={17} /><span className="add-btn-label">Add Transaction</span>
            </button>
            <NotificationBell />
          </header>
          <main className="page"><Outlet key={refreshKey} /></main>
        </div>

        <nav className="bottom-nav" aria-label="Mobile">
          {BOTTOM.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/app'} className={({ isActive }) => (isActive ? 'active' : '')}>
              <Icon name={icon} size={20} />{label === 'Dashboard' ? 'Home' : label}
            </NavLink>
          ))}
          <button onClick={() => setMoreOpen(true)}><Icon name="more" size={20} />More</button>
        </nav>

        {moreOpen && (
          <div className="more-sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setMoreOpen(false); }}>
            <div className="more-sheet" role="dialog" aria-label="More sections">
              <h3>More</h3>
              <div className="more-grid">
                {NAV.slice(2).map(([to, label, icon]) => (
                  <NavLink key={to} to={to} onClick={() => setMoreOpen(false)}
                    className={({ isActive }) => (isActive ? 'active' : '')}>
                    <Icon name={icon} size={22} />{label}
                  </NavLink>
                ))}
              </div>
              <button className="btn ghost" style={{ width: '100%', marginTop: 16 }} onClick={() => void onLogout()}>
                <Icon name="logout" size={16} />Log Out ({user?.name})
              </button>
            </div>
          </div>
        )}

        {adding && (
          <AddTransactionModal onClose={() => setAdding(false)}
            onSaved={() => setRefreshKey((k) => k + 1)} />
        )}
      </div>
    </PeriodProvider>
    </SettingsProvider>
  );
}
