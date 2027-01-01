import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PALETTE, type Category } from '../lib/types';
import Icon from './icons';
import { ColorPicker, ConfirmDialog, Field, stagger, useToast } from './ui';

const ICONS = ['spark', 'wallet', 'cart', 'car', 'heart', 'book', 'gift', 'home', 'phone', 'flame', 'target', 'chart'];

export default function CategoriesManager() {
  const toast = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const [color, setColor] = useState(PALETTE[0]);
  const [icon, setIcon] = useState('spark');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ categories: Category[] }>('/categories');
      setCategories(r.categories);
    } catch { /* section stays empty */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function startEdit(c: Category) {
    setEditing(c); setName(c.name); setKind(c.kind === 'income' ? 'income' : 'expense');
    setColor(c.color); setIcon(c.icon ?? 'spark');
  }
  function reset() { setEditing(null); setName(''); setKind('expense'); setColor(PALETTE[0]); setIcon('spark'); }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = JSON.stringify({ name: name.trim(), kind, color, icon });
      if (editing) await api(`/categories/${editing.id}`, { method: 'PUT', body });
      else await api('/categories', { method: 'POST', body });
      toast(editing ? 'Category updated.' : 'Category created.');
      reset();
      await load();
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not save category.', 'error'); }
    finally { setBusy(false); }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/categories/${deleting.id}`, { method: 'DELETE' });
      toast('Category deleted.');
      setDeleting(null);
      await load();
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not delete.', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <section className="card" style={stagger(2)}>
      <div className="card-head">
        <div><h3>Your categories</h3><p>Create your own with a colour and icon</p></div>
        <span className="badge orange">{categories.filter((c) => c.isCustom).length} custom</span>
      </div>
      <form onSubmit={save}>
        <div className="form-grid">
          <Field label="Category name">
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="e.g. Pets" />
          </Field>
          <Field label="Type">
            <select value={kind} onChange={(e) => setKind(e.target.value as 'income' | 'expense')}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </Field>
        </div>
        <Field label="Colour"><ColorPicker value={color} onChange={setColor} colors={PALETTE} /></Field>
        <Field label="Icon">
          <span className="icon-picker">
            {ICONS.map((name2) => (
              <button key={name2} type="button" aria-label={`Icon ${name2}`} onClick={() => setIcon(name2)}
                className={`icon-choice ${icon === name2 ? 'selected' : ''}`} style={{ color }}>
                <Icon name={name2} size={18} />
              </button>
            ))}
          </span>
        </Field>
        <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Saving…' : editing ? 'Save category' : 'Add category'}
          </button>
          {editing && <button type="button" className="btn ghost" onClick={reset}>Cancel edit</button>}
        </div>
      </form>
      <div className="category-list">
        {categories.map((c) => (
          <div key={c.id} className="category-row">
            <span className="tx-icon" style={{ background: `${c.color}30`, color: c.color }}>
              <Icon name={c.icon ?? 'spark'} size={17} />
            </span>
            <span className="tx-main">
              <span className="tx-title" style={{ display: 'block' }}>{c.name}</span>
              <span className="tx-sub" style={{ display: 'block' }}>
                {c.kind === 'income' ? 'Income' : 'Expense'} · {c.isCustom ? 'Your category' : 'Default'}
              </span>
            </span>
            {c.isCustom && (
              <span className="tx-actions">
                <button className="icon-btn" aria-label={`Edit ${c.name}`} onClick={() => startEdit(c)}><Icon name="edit" size={15} /></button>
                <button className="icon-btn danger" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}><Icon name="trash" size={15} /></button>
              </span>
            )}
          </div>
        ))}
      </div>
      {deleting && (
        <ConfirmDialog title="Delete this category?"
          body={`“${deleting.name}” will be removed from your category list. Existing transactions keep their category name.`}
          busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />
      )}
    </section>
  );
}
