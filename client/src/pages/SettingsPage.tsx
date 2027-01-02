import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { downloadCsv } from '../lib/api';
import { CURRENCIES, Settings } from '../lib/types';
import { useSettings } from '../hooks/useSettings';
import { useAuth } from '../hooks/useAuth';
import Icon from '../components/icons';
import CategoriesManager from '../components/CategoriesManager';
import InstallApp from '../components/InstallApp';
import { ErrorState, Field, PageHead, Skeleton, Toggle, stagger, useToast } from '../components/ui';

export default function SettingsPage() {
  const { settings, update, reload } = useSettings();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('PKR');
  const [savingProfile, setSavingProfile] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (settings) { setName(settings.name); setCurrency(settings.currency); }
  }, [settings]);
  useEffect(() => {
    if (!settings) {
      const t = setTimeout(() => setLoadError('Could not load your settings. Please try again.'), 6000);
      return () => clearTimeout(t);
    }
    setLoadError('');
  }, [settings]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await update({ name: name.trim(), currency });
      toast('Profile saved.');
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not save.', 'error'); }
    finally { setSavingProfile(false); }
  }

  async function patch(p: Partial<Settings>, message: string) {
    try {
      await update(p);
      toast(message);
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not save.', 'error'); }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadCsv();
      toast('Your transactions CSV is downloading.');
    } catch (e) { toast(e instanceof Error ? e.message : 'Export failed.', 'error'); }
    finally { setExporting(false); }
  }

  if (!settings) {
    return (
      <>
        <PageHead title="Your Settings" sub="Profile, currency, theme and notifications." />
        {loadError
          ? <ErrorState message={loadError} onRetry={() => { setLoadError(''); void reload(); }} />
          : <Skeleton rows={3} />}
      </>
    );
  }

  const n = settings.notifications;
  return (
    <>
      <PageHead title="Your Settings" sub="Profile, currency, theme and notifications." />
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card" style={stagger(0)}>
            <div className="card-head">
              <div><h3>Profile</h3><p>How FinTrack greets you</p></div>
              <span className="avatar">{(settings.name || 'U').charAt(0).toUpperCase()}</span>
            </div>
            <form onSubmit={saveProfile}>
              <Field label="Your name">
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </Field>
              <Field label="Email">
                <input value={settings.email || user?.email || ''} disabled />
              </Field>
              <Field label="Currency">
                <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}{c === 'PKR' ? ' — Pakistani Rupee (Rs)' : ''}</option>)}
                </select>
              </Field>
              <button type="submit" className="btn primary" disabled={savingProfile}>
                {savingProfile ? 'Saving…' : 'Save profile'}
              </button>
            </form>
          </section>

          <section className="card" style={stagger(1)}>
            <div className="card-head"><div><h3>Your data</h3><p>Take it with you, any time</p></div></div>
            <p className="muted-text">Download all your transactions as a CSV file — open it in Excel or Google Sheets.</p>
            <button className="btn ghost" disabled={exporting} onClick={() => void exportCsv()}>
              <Icon name="download" size={16} />{exporting ? 'Preparing…' : 'Export transactions (CSV)'}
            </button>
            <p className="muted-text">To import a CSV, open Transactions and choose Import CSV.</p>
          </section>

          <InstallApp />

          <CategoriesManager />
        </div>

        <div className="stack">
          <section className="card" style={stagger(1)}>
            <div className="card-head"><div><h3>Appearance</h3><p>Warm cream or charcoal dark</p></div></div>
            <div className="segmented" role="tablist" aria-label="Theme">
              <button type="button" className={settings.theme !== 'dark' ? 'active' : ''}
                onClick={() => void patch({ theme: 'light' }, 'Light theme on.')}>Light</button>
              <button type="button" className={settings.theme === 'dark' ? 'active' : ''}
                onClick={() => void patch({ theme: 'dark' }, 'Dark theme on.')}>Dark</button>
            </div>
            <p className="muted-text" style={{ marginBottom: 0 }}>Your theme is saved to your account and follows you on every device.</p>
          </section>

          <section className="card" style={stagger(2)}>
            <div className="card-head"><div><h3>Notifications</h3><p>Helpful nudges, never spam</p></div></div>
            <div className="stack" style={{ gap: 11 }}>
              <Toggle label="Bill reminders" sub="Before a bill is due" checked={n.billReminders}
                onChange={(v) => void patch({ notifications: { ...n, billReminders: v } }, v ? 'Bill reminders on.' : 'Bill reminders off.')} />
              <Toggle label="Budget alerts" sub="When you are close to a limit" checked={n.budgetAlerts}
                onChange={(v) => void patch({ notifications: { ...n, budgetAlerts: v } }, v ? 'Budget alerts on.' : 'Budget alerts off.')} />
              <Toggle label="Weekly summary" sub="Your week in money, every Monday" checked={n.weeklySummary}
                onChange={(v) => void patch({ notifications: { ...n, weeklySummary: v } }, v ? 'Weekly summary on.' : 'Weekly summary off.')} />
            </div>
          </section>

          <section className="card" style={stagger(3)}>
            <div className="card-head">
              <div><h3>Security</h3><p>Keeping your account safe</p></div>
              <span className="stat-icon icon-mint" style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center' }}>
                <Icon name="shield" size={20} />
              </span>
            </div>
            <p className="muted-text" style={{ marginBottom: 0 }}>
              Your password is stored securely and never shown anywhere. Use a strong, unique password,
              and log out on shared devices. Forgot it? Use “Forgot password” on the login page to reset it by email.
            </p>
          </section>

          <section className="card danger-zone" style={stagger(4)}>
            <div className="card-head">
              <div><h3>Danger zone</h3><p>Leaving this device?</p></div>
              <span className="badge red">Careful</span>
            </div>
            <p className="muted-text">
              Log out here on shared or public devices so nobody else can open your FinTrack.
              Your data stays safely saved in your account.
            </p>
            <button className="btn danger" onClick={() => { void logout().then(() => navigate('/')); }}>
              <Icon name="logout" size={16} />Log Out
            </button>
          </section>
        </div>
      </div>
    </>
  );
}
