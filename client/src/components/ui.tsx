import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clampPct } from '../lib/format';
import Icon from './icons';

/* ---------- Toasts ---------- */
interface Toast { id: number; msg: string; tone: 'success' | 'error'; }
const ToastCtx = createContext<(msg: string, tone?: 'success' | 'error') => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, msg, tone }]);
    // Errors stay longer so they can be read (and screenshotted).
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3600);
  }, []);
  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            <Icon name={t.tone === 'success' ? 'check' : 'x'} size={16} />
            <span className="toast-msg">{t.msg}</span>
            <button type="button" className="toast-close" aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}>
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Modal & confirm ---------- */
export function Modal({ title, onClose, children, wide, className }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; className?: string }) {
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const close = useCallback(() => {
    if (timer.current) return;
    setClosing(true);
    timer.current = window.setTimeout(onClose, 160);
  }, [onClose]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', h);
    // Scroll lock without scrollbar jump: compensate for the scrollbar
    // width so the page behind does not shift sideways.
    const sw = window.innerWidth - document.documentElement.clientWidth;
    const prevOverflow = document.body.style.overflow;
    const prevPadding = document.body.style.paddingRight;
    document.body.style.overflow = 'hidden';
    if (sw > 0) document.body.style.paddingRight = `${sw}px`;
    return () => {
      window.removeEventListener('keydown', h);
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPadding;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [close]);
  // Portal to <body>: a transformed card ancestor would otherwise become
  // the containing block for position:fixed, making the overlay expand
  // inside the card instead of covering the screen.
  return createPortal(
    <div className={`modal-backdrop${closing ? ' closing' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={`modal ${wide ? 'wide' : ''} ${className ?? ''}${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={close} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ title, body, confirmLabel = 'Delete', busy, onCancel, onConfirm }: {
  title: string; body: string; confirmLabel?: string; busy?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="muted-text" style={{ marginTop: 0 }}>{body}</p>
      <div className="form-actions">
        <button className="btn ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button className="btn danger" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Modal>
  );
}

/* ---------- Page states ---------- */
export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  const comma = title.indexOf(', ');
  const words = title.split(' ');
  const head = comma > 0 ? title.slice(0, comma + 2) : words.length > 1 ? `${words.slice(0, -1).join(' ')} ` : title;
  const tail = comma > 0 ? title.slice(comma + 2) : words.length > 1 ? words[words.length - 1] : '';
  return (
    <div className="page-head">
      <div><h1>{head}{tail && <em className="title-em">{tail}</em>}</h1>{sub && <p>{sub}</p>}</div>
      {action && <div className="page-head-action">{action}</div>}
    </div>
  );
}

export function CountUp({ value, fmt }: { value: number; fmt: (n: number) => string }) {
  return <>{fmt(value)}</>;
}
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton-wrap" aria-label="Loading">
      <div className="card loading-card"><span className="loading-dot" />Loading your money…</div>
      {Array.from({ length: Math.max(0, rows - 1) }).map((_, i) => <div key={i} className="skeleton" />)}
    </div>
  );
}
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state-card card">
      <div className="state-icon error"><Icon name="x" /></div>
      <h3>Something went wrong</h3>
      <p>{message}</p>
      <button className="btn primary" onClick={onRetry}>Try again</button>
    </div>
  );
}
export function EmptyState({ icon = 'spark', title, body, action }: { icon?: string; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="state-card card">
      <div className="state-icon"><Icon name={icon} /></div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

/* ---------- Charts ---------- */
export function Progress({ percent, color, tall }: { percent: number; color?: string; tall?: boolean }) {
  return (
    <div className={`progress ${tall ? 'tall' : ''}`}>
      <i style={{ width: `${clampPct(percent)}%`, ...(color ? { background: color } : {}) }} />
    </div>
  );
}

/** Centre label for rings/donuts: font auto-scales so text always fits
 *  inside the ring, perfectly centred, at any amount. Full value in title. */
export function RingCentreValue({ label, value, title, size = 170, stroke = 22, maxFont = 30 }: {
  label?: string; value: string; title?: string; size?: number; stroke?: number; maxFont?: number;
}) {
  const inner = size - stroke * 2 - 14;
  const fit = inner / Math.max(1, value.length * 0.56);
  const fontSize = Math.max(13, Math.min(maxFont, Math.floor(fit)));
  return (
    <>
      {label && <span className="small">{label}</span>}
      <span className="big" title={title ?? value} style={{ fontSize }}>{value}</span>
    </>
  );
}

export function Ring({ percent, size = 128, stroke = 12, color = '#e85d04', track, children }: {
  percent: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="ring-track" style={track ? { stroke: track } : undefined} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - clampPct(percent) / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} className="ring-value" />
      </svg>
      <div className="ring-centre" style={{ width: size - stroke * 2, height: size - stroke * 2 }}>{children}</div>
    </div>
  );
}

export function Donut({ segments, size = 186, centre }: {
  segments: { label: string; value: number; color: string }[]; size?: number; centre?: ReactNode;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const stroke = 24;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="ring-track" />
        {total > 0 && segments.map((s) => {
          const frac = Math.max(0, s.value) / total;
          const dash = Math.max(0, frac * c - 3);
          const el = (
            <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color}
              strokeWidth={stroke} strokeDasharray={`${dash} ${c - dash}`}
              strokeDashoffset={-acc * c} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="ring-value" />
          );
          acc += frac;
          return el;
        })}
      </svg>
      <div className="ring-centre" style={{ width: size - stroke * 2, height: size - stroke * 2 }}>{centre}</div>
    </div>
  );
}

export function Heatmap({ days, fmt }: { days: { date: string; total: number }[]; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...days.map((d) => d.total));
  const level = (t: number) => (t <= 0 ? 0 : t / max < 0.25 ? 1 : t / max < 0.5 ? 2 : t / max < 0.8 ? 3 : 4);
  return (
    <div>
      <div className="heatmap" role="img" aria-label="Spending heatmap for the last 84 days">
        {days.map((d) => (
          <i key={d.date} className={`hm-${level(d.total)}`}
            title={`${d.date}: ${fmt ? fmt(d.total) : d.total}`} />
        ))}
      </div>
      <div className="heatmap-legend"><span>Less</span><i className="hm-0" /><i className="hm-1" /><i className="hm-2" /><i className="hm-3" /><i className="hm-4" /><span>More</span></div>
    </div>
  );
}

/* ---------- Form bits ---------- */
export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label>{label}</label>
      {children}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}
export function ColorPicker({ value, onChange, colors }: { value: string; onChange: (c: string) => void; colors: string[] }) {
  return (
    <div className="color-row">
      {colors.map((c) => (
        <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => onChange(c)}
          className={`color-dot ${value === c ? 'selected' : ''}`} style={{ background: c }} />
      ))}
    </div>
  );
}
export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <button type="button" className="toggle-row" onClick={() => onChange(!checked)} aria-pressed={checked}>
      <span><b>{label}</b>{sub && <small>{sub}</small>}</span>
      <span className={`toggle ${checked ? 'on' : ''}`}><i /></span>
    </button>
  );
}
export const stagger = (i: number) => ({ animationDelay: `${Math.min(i, 10) * 0.06}s` });

/** Approved chart-bars logo mark. */
/** FinTrack wordmark: one word, no gap between Fin and Track. */
export function Wordmark() {
  return <span className="wordmark">Fin<span className="wordmark-track">Track</span></span>;
}

export function LogoMark() {
  return (
    <span className="logo-mark" aria-hidden="true">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round">
        <path d="M5 20v-6M12 20V6M19 20v-9" />
      </svg>
    </span>
  );
}

