import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import Icon from './icons';

interface Notice { key: string; kind: string; title: string; body: string; tone: string; link: string; read: boolean; }

export default function NotificationBell() {
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      const r = await api<{ notifications: Notice[] }>('/notifications');
      setItems(r.notifications);
    } catch { /* bell stays quiet offline */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const unread = items.filter((n) => !n.read).length;

  async function markAllRead() {
    const keys = items.filter((n) => !n.read).map((n) => n.key);
    if (keys.length === 0) return;
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    await api('/notifications/read', { method: 'POST', body: JSON.stringify({ keys }) }).catch(() => {});
  }
  async function dismiss(key: string) {
    setItems((list) => list.filter((n) => n.key !== key));
    await api('/notifications/dismiss', { method: 'POST', body: JSON.stringify({ keys: [key] }) }).catch(() => {});
  }
  function openNotice(n: Notice) {
    setOpen(false);
    if (!n.read) {
      setItems((list) => list.map((x) => (x.key === n.key ? { ...x, read: true } : x)));
      void api('/notifications/read', { method: 'POST', body: JSON.stringify({ keys: [n.key] }) }).catch(() => {});
    }
    navigate(n.link);
  }

  return (
    <div className="bell-wrap" ref={ref}>
      <button className="icon-btn bell-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        onClick={() => { setOpen((v) => !v); if (!open) void load(); }}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <h3>Notifications</h3>
            {unread > 0 && <button className="text-btn" style={{ padding: 0 }} onClick={() => void markAllRead()}>Mark all read</button>}
          </div>
          {items.length === 0 ? (
            <p className="muted-text">All clear. Budget, bill, goal and low-balance alerts will appear here.</p>
          ) : items.map((n) => (
            <div key={n.key} className={`notice tone-${n.tone} ${n.read ? 'read' : ''}`}>
              <button className="notice-main" onClick={() => openNotice(n)}>
                <b>{n.title}</b>
                <small>{n.body}</small>
              </button>
              <button className="icon-btn" aria-label="Dismiss notification" onClick={() => void dismiss(n.key)}>
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
