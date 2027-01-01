import { FormEvent, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { SettingsProvider } from '../hooks/useSettings';
import AddTransactionModal from './AddTransactionModal';
import Icon from './icons';
import { LogoMark } from './ui';
import AmbientFx from './AmbientFx';
import NotificationBell from './NotificationBell';

const NAV = [
  ['/app', 'Dashboard', 'home'], ['/app/transactions', 'Transactions', 'activity'],
  ['/app/accounts', 'Accounts', 'wallet'], ['/app/budgets', 'Budgets', 'budget'],
  ['/app/goals', 'Goals', 'target'], ['/app/bills', 'Bills', 'bill'],
  ['/app/calendar', 'Calendar', 'calendar'], ['/app/reports', 'Reports', 'chart'], ['/app/insights', 'Insights', 'spark'],
  ['/app/settings', 'Settings', 'gear'],
] as const;
const BOTTOM = [NAV[0], ['/app/transactions', 'Activity', 'activity'], NAV[3], NAV[4]] as const;

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  async function onLogout() { await logout(); navigate('/'); }
  function onSearch(e: FormEvent) {
    e.preventDefault();
    navigate(`/app/transactions${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`);
  }

  return (
    <SettingsProvider>
      <div className="shell">
        <aside className="sidebar">
          <Link to="/app" className="logo"><LogoMark />Fin<span>Track</span></Link>
          <nav className="side-nav" aria-label="Main">
            <span className="side-label">Menu</span>
            {NAV.slice(0, 7).map(([to, label, icon]) => (
              <NavLink key={to} to={to} end={to === '/app'}
                className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                <Icon name={icon} size={19} />{label}
              </NavLink>
            ))}
            <span className="side-label">Insights</span>
            {NAV.slice(7).map(([to, label, icon]) => (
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
            <Link to="/app" className="logo mobile-logo"><LogoMark />Fin<span>Track</span></Link>
            <form className="search-box" onSubmit={onSearch} role="search">
              <Icon name="search" size={18} />
              <input value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search transactions…" aria-label="Search transactions" />
            </form>
            <span className="period-pill"><Icon name="calendar" size={15} />This Month</span>
            <NotificationBell />
            <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setAdding(true)}>
              <Icon name="plus" size={17} /><span className="add-btn-label">Add Transaction</span>
            </button>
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
    </SettingsProvider>
  );
}
