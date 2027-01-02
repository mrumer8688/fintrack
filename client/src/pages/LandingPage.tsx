import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { CopilotPreview, WhatIf } from '../components/InsightWidgets';
import Icon from '../components/icons';
import { Donut, Heatmap, LogoMark, Progress, Wordmark, Ring, RingCentreValue, stagger } from '../components/ui';
import '../styles/auth.css';
import AmbientFx from '../components/AmbientFx';

const FEATURES = [
  ['chart', 'icon-orange', 'Dashboard Analytics', 'Balance, income, expenses and savings at a glance — charts, category donut, budget progress, goals and upcoming bills on one rich dashboard that updates with every transaction.'],
  ['wallet', 'icon-charcoal', 'Accounts & wallets', 'Cash, bank and mobile wallets like EasyPaisa or JazzCash — every balance in one place, with easy transfers between them.'],
  ['activity', 'icon-mint', 'Income & expenses', 'Record money in and out in seconds, with categories, notes and search. Your totals update instantly.'],
  ['budget', 'icon-rose', 'Smart budgets', 'Set an overall monthly limit or per-category budgets, and see exactly how much is left before you overspend.'],
  ['target', 'icon-mint', 'Savings goals', 'Umrah, an emergency fund, a new laptop — set a target, add money step by step and watch the ring fill up.'],
  ['bill', 'icon-amber', 'Bills & reminders', 'Electricity, internet, rent — track due dates, pay from an account and never miss a deadline again.'],
  ['spark', 'icon-orange', 'Insights & health score', 'A health score out of 100, a spending heatmap and smart insights that show exactly where your money goes.'],
] as const;

const FAQS = [
  ['Is FinTrack free to use?', 'Yes. Create an account and start tracking right away — accounts, transactions, budgets, goals, bills, reports and insights are all included.'],
  ['Does FinTrack connect to my bank?', 'No. You add your accounts and transactions yourself, so your bank login details are never asked for and never leave your bank. Your FinTrack password is stored securely and never shown anywhere.'],
  ['Which currency does it support?', 'Pakistani Rupee (Rs) is the default, and you can switch to USD, EUR, GBP, AED or SAR in Settings at any time.'],
  ['What is the financial health score?', 'A score out of 100 built from your real activity: savings rate, budget control, bills paid on time and impulse spending. New accounts start with no score until there is enough data — never a made-up number.'],
  ['Can I use it on my phone?', 'Yes. FinTrack is fully responsive, with a bottom navigation bar on mobile and a sidebar on desktop, in light or dark theme.'],
  ['Can I download my data?', 'Any time. Export all your transactions as a CSV file from Reports or Settings and open it in Excel or Google Sheets.'],
] as const;

export default function LandingPage() {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeLink, setActiveLink] = useState('features');
  const [scrollPct, setScrollPct] = useState(0);
  useEffect(() => {
    // rAF-throttled + integer-only updates: setting state on every
    // scroll event re-rendered the whole landing page mid-scroll
    // (the vibration/ghosting Umer saw in his video).
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const max = document.documentElement.scrollHeight - innerHeight;
        const pct = max > 0 ? Math.round(Math.min(100, (scrollY / max) * 100)) : 0;
        setScrollPct((prev) => (prev === pct ? prev : pct));
      });
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);
  // Idle-prefetch the next screen so Login/Dashboard open instantly.
  useEffect(() => {
    const idle = window.requestIdleCallback?.bind(window)
      ?? ((cb: () => void) => window.setTimeout(cb, 1200));
    const handle = idle(() => {
      if (localStorage.getItem('fintrack_token')) {
        void import('../components/AppShell');
        void import('./DashboardPage');
      } else {
        void import('./LoginPage');
        void import('./SignupPage');
      }
    });
    return () => { if (typeof handle === 'number') window.clearTimeout(handle); };
  }, []);
  const heatDays = useMemo(() => Array.from({ length: 84 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (83 - i));
    const wave = Math.abs(Math.sin(i * 1.7)) * 4200 + (i % 7 === 5 ? 3800 : 0) + (i % 11 === 0 ? 2600 : 0);
    return { date: d.toISOString().slice(0, 10), total: Math.round(wave) };
  }), []);

  return (
    <div className="lp">
      <div className="lp-nav-wrap">
        <header className="lp-nav">
          <span className="lp-scroll-line" style={{ width: `${scrollPct}%` }} aria-hidden="true" />
          <Link to="/" className="logo"><LogoMark /><Wordmark /></Link>
          <nav className="lp-links" aria-label="Landing">
            {[['features', 'Features'], ['insights', 'Insights'], ['how', 'How it works'], ['faq', 'FAQ']].map(([id, label]) => (
              <a key={id} href={`#${id}`} className={activeLink === id ? 'active' : ''} onClick={() => setActiveLink(id)}>{label}</a>
            ))}
          </nav>
          {user ? (
            <Link to="/app" className="btn primary shine" style={{ marginLeft: 'auto' }}>Open Dashboard</Link>
          ) : (
            <>
              <Link to="/login" className="lp-login" style={{ marginLeft: 'auto' }}>Login</Link>
              <Link to="/signup" className="btn primary shine">Get Started <span aria-hidden="true">→</span></Link>
            </>
          )}
          <button type="button" className={`lp-burger ${menuOpen ? 'open' : ''}`}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}>
            <i /><i /><i />
          </button>
        </header>
        {menuOpen && (
          <nav className="lp-mobile-menu" aria-label="Mobile">
            <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
            <a href="#insights" onClick={() => setMenuOpen(false)}>Insights</a>
            <a href="#how" onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>
            {user
              ? <Link to="/app" className="btn primary">Open Dashboard</Link>
              : (<>
                  <Link to="/login">Login</Link>
                  <Link to="/signup" className="btn primary">Get Started</Link>
                </>)}
          </nav>
        )}
      </div>

      <section className="lp-hero">
        <AmbientFx variant="dark" />
        <div className="lp-rings" aria-hidden="true" />
        <div className="lp-hero-inner">
          <div>
            <span className="lp-eyebrow"><i className="live-dot" />Smart Personal Finance Platform</span>
            <h1>Don&apos;t just track money.<br /><em>Understand it.</em></h1>
            <p className="lp-sub">
              Income, expenses, budgets and savings — all in one place, clear and simple.
              See not just where your money goes, but <b>why</b> — with a health score, spending heatmap and smart insights.
            </p>
            <div className="lp-cta-row">
              <Link to={user ? '/app' : '/signup'} className="btn primary shine">Get Started Free <span aria-hidden="true">→</span></Link>
              <a href="#insights" className="btn glass-dark">See Smart Insights</a>
            </div>
            <ul className="lp-checks">
              {['Built for PKR', 'Budgets with alerts', 'AI Copilot', 'Health Score'].map((c) => (
                <li key={c}><span className="check-dot"><Icon name="check" size={12} /></span>{c}</li>
              ))}
            </ul>
            <div className="lp-wallet-chips">
              {[['Bank', '#faa307'], ['Cash', '#2fbf9b'], ['JazzCash', '#ef476f'], ['EasyPaisa', '#12b886']].map(([name, dot]) => (
                <span key={name} className="wallet-chip"><i style={{ background: dot }} />{name}</span>
              ))}
            </div>
          </div>

          <div className="lp-preview" aria-label="Dashboard preview">
            <div className="lp-preview-head">
              <span><b>Dashboard</b><small>January 2027 · Overview</small></span>
              <span className="badge orange">● PREVIEW DATA</span>
            </div>
            <div className="lp-balance">
              <div className="lp-balance-top"><div className="k">Total Balance</div><span className="trend-chip">↑ 12.4% this month</span></div>
              <div className="v">Rs 248,650</div>
              <div className="lp-balance-subs">
                <span><small>Income</small><b>↑ Rs 145,000</b></span>
                <span><small>Expenses</small><b>↓ Rs 86,420</b></span>
                <span><small>Saved</small><b>Rs 58,580</b></span>
              </div>
            </div>
            <div className="lp-wallets">
              {[
                ['Bank', 'Rs 152,300', '#23262d', 'wallet', '+8.2%'],
                ['Cash', 'Rs 18,450', '#0ca678', 'wallet', '+3.1%'],
                ['JazzCash', 'Rs 42,900', '#e64980', 'phone', '+5.6%'],
                ['EasyPaisa', 'Rs 35,000', '#087f5b', 'phone', '+4.4%'],
              ].map(([name, amount, bg, icon, trend]) => (
                <div key={name} className="lp-wallet">
                  <span className="lp-wallet-icon" style={{ background: bg }}><Icon name={icon} size={15} /></span>
                  <span className="lp-wallet-name">{name}</span><b>{amount}</b>
                  <small className="lp-wallet-trend">{trend}</small>
                </div>
              ))}
            </div>
            <div className="lp-preview-cols">
              <div>
                <div className="k lp-col-k">Income vs expenses</div><div className="lp-chart-legend"><span><i style={{ background: '#0ca678' }} />Income</span><span><i style={{ background: '#e85d04' }} />Expenses</span></div>
                <div className="lp-bars" aria-hidden="true">
                  {[['Aug', 62, 48], ['Sep', 70, 55], ['Oct', 66, 60], ['Nov', 82, 58], ['Dec', 90, 72], ['Jan', 100, 64]].map(([m, inc, exp], i) => (
                    <span key={m as string} className="lp-bar-group">
                      <span className="lp-bar-pair">
                        <i className="inc" style={{ height: `${inc}%`, animationDelay: `${i * 0.07}s` }} />
                        <i className="exp" style={{ height: `${exp}%`, animationDelay: `${i * 0.07 + 0.05}s` }} />
                      </span>
                      <small>{m}</small>
                    </span>
                  ))}
                </div>
              </div>
              <div className="lp-donut">
                <div className="k lp-col-k">Spending by category</div>
                <Donut size={128} segments={[
                  { label: 'Food', value: 34, color: '#e85d04' },
                  { label: 'Bills', value: 26, color: '#0ca678' },
                  { label: 'Shopping', value: 22, color: '#33373f' },
                  { label: 'Transport', value: 18, color: '#12b886' },
                ]} centre={<><span className="big" title="Rs 86,420" style={{ fontSize: 21 }}>Rs 86k</span><span className="small">spent</span></>} />
                <div className="lp-donut-legend">
                  <span><i style={{ background: '#e85d04' }} />Food 34%</span>
                  <span><i style={{ background: '#0ca678' }} />Bills 26%</span>
                  <span><i style={{ background: '#33373f' }} />Shopping 22%</span>
                  <span><i style={{ background: '#12b886' }} />Transport 18%</span>
                </div>
              </div>
            </div>
            <div className="lp-budget">
              <div className="lp-budget-top"><span>Monthly Budget</span><b>Rs 86,420 / 120,000 · 72%</b></div>
              <Progress percent={72} tall />
            </div>
            <p className="muted-text" style={{ margin: '14px 0 0', fontSize: 12.5 }}>
              Example numbers for Preview only — your account starts at zero with your real money.
            </p>
            <div className="lp-float-card lp-float-goal" aria-hidden="true">
              <span>Umrah Goal</span><b>68% saved</b>
              <Progress percent={68} color="#0ca678" />
            </div>
            <div className="lp-float-card lp-float-alert" aria-hidden="true">
              <span>Budget Alert</span><b>Food at 72% this month</b>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="features">
        <AmbientFx variant="light" />
        <div className="lp-section-head">
          <span className="lp-kicker">EVERYTHING IN ONE PLACE</span>
          <h2>Built for real life, <em>not spreadsheets</em></h2>
          <p>Nine connected screens that share the same data — add a transaction once and your balance, budget, reports and health score all update.</p>
        </div>
        <div className="grid cols-3">
          {FEATURES.map(([icon, cls, title, body], i) => (
            <div key={title} className={`card feature-card ${i === 0 ? 'feature-wide span-2' : ''}`} style={stagger(i)}>
              <div className={`stat-icon ${cls}`}><Icon name={icon} size={24} /></div>
              <h3>{title}</h3>
              <p>{body}</p>
              {i === 0 && (
                <div className="feature-tags">
                  {['Live balance', 'Category donut', 'Budget progress', 'Upcoming bills'].map((tag) => <span key={tag}>{tag}</span>)}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="lp-dark" id="insights">
        <AmbientFx variant="dark" />
        <div className="lp-section">
          <div className="lp-section-head">
            <span className="lp-kicker" style={{ color: '#faa307' }}>Insights</span>
            <h2>See your money <em style={{ color: '#faa307' }}>clearly</em></h2>
            <p>A health score from your real activity, a heatmap of daily spending, and tools that turn small habits into big savings. Preview examples below.</p>
          </div>
          <div className="grid cols-3" style={{ marginBottom: 18 }}>
            <div className="card" style={{ ...stagger(0), textAlign: 'center' }}>
              <div className="card-head" style={{ textAlign: 'left' }}>
                <div><h3>Financial health</h3><p>Preview score</p></div>
                <span className="badge green">Strong</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <Ring percent={82} size={150} stroke={14} color="#2fbf9b">
                  <span className="big" style={{ fontSize: 42 }}>82</span>
                  <span className="small">out of 100</span>
                </Ring>
              </div>
              <div className="health-legend">
                <span><i style={{ background: '#2fbf9b' }} />Savings rate · Strong</span>
                <span><i style={{ background: '#faa307' }} />Budget control · Good</span>
                <span><i style={{ background: '#12b886' }} />Bills on time · Excellent</span>
                <span><i style={{ background: '#e64980' }} />Impulse spending · Watch</span>
              </div>
            </div>
            <div className="card span-2" style={stagger(1)}>
              <div className="card-head">
                <div><h3>Spending heatmap</h3><p>84 days at a glance — Preview data</p></div>
                <span className="badge orange"><Icon name="flame" size={13} />Daily spending</span>
              </div>
              <Heatmap days={heatDays} fmt={(n) => `Rs ${n.toLocaleString()}`} />
              <p className="muted-text" style={{ marginBottom: 0 }}>Weekend spikes and heavy days jump out instantly, so you know exactly which habits to change.</p>
            </div>
          </div>
          <div className="grid cols-3" style={{ marginBottom: 18 }}>
            {[
              ['Weekend spending', 'You spend about 38% more on weekends. A small weekend limit keeps the month on track.', 'icon-rose'],
              ['Bills on time', 'Every bill paid before its due date this quarter — that is lifting your health score.', 'icon-mint'],
              ['Goal pace', 'At this pace your Umrah goal finishes two months early. Keep the same weekly saving.', 'icon-amber'],
            ].map(([title, body, cls], i) => (
              <div key={title} className="card insight-card" style={stagger(i)}>
                <div className={`stat-icon ${cls}`} style={{ width: 46, height: 46, borderRadius: 15, display: 'grid', placeItems: 'center', marginBottom: 12 }}>
                  <Icon name="spark" size={21} />
                </div>
                <h3>{title}</h3>
                <p className="muted-text" style={{ marginBottom: 0 }}>{body}</p>
              </div>
            ))}
          </div>
          <div className="grid cols-2">
            <div className="card" style={stagger(2)}>
              <div className="card-head">
                <div><h3>AI Copilot</h3><p>Ask questions about your money</p></div>
                <span className="badge orange">Preview</span>
              </div>
              <CopilotPreview />
            </div>
            <div className="card" style={stagger(3)}>
              <div className="card-head">
                <div><h3>What-If simulator</h3><p>Try it — drag the slider</p></div>
              </div>
              <WhatIf />
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="how">
        <AmbientFx variant="light" />
        <div className="lp-section-head">
          <span className="lp-kicker">How it works</span>
          <h2>From zero to <em>in control</em> in minutes</h2>
          <p>No bank login, no complicated setup. Your account starts at zero — everything you see is your real money.</p>
        </div>
        <div className="grid cols-3">
          {[
            ['01', 'Create your account', 'Sign up with your name, email and currency. It takes less than a minute.'],
            ['02', 'Add accounts & transactions', 'Add cash, bank or mobile wallet, then record income and expenses as they happen.'],
            ['03', 'Budget, save & improve', 'Set budgets and goals, pay bills on time, and watch your health score climb.'],
          ].map(([n, title, body], i) => (
            <div key={n} className="card step-card" style={stagger(i)}>
              <div className="step-num">{n}</div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="lp-section" id="faq" style={{ paddingTop: 0 }}>
        <AmbientFx variant="light" />
        <div className="lp-section-head">
          <span className="lp-kicker">FAQ</span>
          <h2>Questions, <em>answered</em></h2>
        </div>
        <div style={{ maxWidth: 780, margin: '0 auto' }}>
          {FAQS.map(([q, a], i) => (
            <div key={q} className={`card faq-item ${openFaq === i ? 'open' : ''}`} style={stagger(i)}>
              <button className="faq-q" onClick={() => setOpenFaq(openFaq === i ? -1 : i)} aria-expanded={openFaq === i}>
                {q}<span className="chev">+</span>
              </button>
              {openFaq === i && <div className="faq-a">{a}</div>}
            </div>
          ))}
        </div>
      </section>

      <div className="lp-cta-wrap">
        <section className="lp-cta">
          <AmbientFx variant="dark" /><div className="lp-cta-rings" aria-hidden="true" />
          <h2>Your money, <em>finally clear.</em></h2>
          <p>Join FinTrack today and turn confusion into confidence — one transaction, one budget, one goal at a time.</p>
          <Link to={user ? '/app' : '/signup'} className="btn primary shine" style={{ padding: '16px 34px', fontSize: 16, borderRadius: 15 }}>
            Get Started Free <span aria-hidden="true">→</span>
          </Link>
        </section>
      </div>

      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div style={{ maxWidth: 300 }}>
            <Link to="/" className="logo" style={{ marginBottom: 12 }}><LogoMark /><Wordmark /></Link>
            <p style={{ lineHeight: 1.65, fontSize: 14, margin: '10px 0 0' }}>
              Don&apos;t just track money. Understand it. Income, expenses, budgets, goals and bills — clear and simple.
            </p>
          </div>
          <div>
            <h4>Product</h4>
            <a href="#features">Features</a>
            <a href="#insights">Insights</a>
            <a href="#how">How it works</a>
            <a href="#faq">FAQ</a>
          </div>
          <div>
            <h4>Account</h4>
            <Link to="/signup">Create account</Link>
            <Link to="/login">Log in</Link>
            <Link to="/forgot-password">Forgot password</Link>
          </div>
          <div>
            <h4>Inside the app</h4>
            <Link to="/app">Dashboard</Link>
            <Link to="/app/budgets">Budgets</Link>
            <Link to="/app/goals">Goals</Link>
            <Link to="/app/reports">Reports</Link>
          </div>
        </div>
        <div className="lp-footer-bottom">
          <span>© {new Date().getFullYear()} FinTrack. Made for smarter everyday money.</span>
          <span>Preview — figures on this page are sample figures.</span>
        </div>
      </footer>
    </div>
  );
}
