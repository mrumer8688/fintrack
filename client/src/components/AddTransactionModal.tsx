import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, receiptObjectUrl } from '../lib/api';
import { prepareReceipt, RECEIPT_ACCEPT } from '../lib/receipt';
import Icon from './icons';
import TagInput from './TagInput';
import { dateInput, todayInput } from '../lib/format';
import type { Account, Category, Transaction } from '../lib/types';
import { Field, Modal, useToast } from './ui';

export default function AddTransactionModal({ initial, onClose, onSaved }: {
  initial?: Transaction | null; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<'income' | 'expense'>(initial?.type === 'income' ? 'income' : 'expense');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? '');
  const [merchant, setMerchant] = useState(initial?.merchant ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [date, setDate] = useState(initial ? dateInput(initial.date) : todayInput());
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [newCat, setNewCat] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [busy, setBusy] = useState(false);
  // Receipt: keep existing / remove it / upload a new compressed photo.
  const [receiptAction, setReceiptAction] = useState<'keep' | 'remove' | 'new'>('keep');
  const [receiptPreview, setReceiptPreview] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptSizeKb, setReceiptSizeKb] = useState(0);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const receiptInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    api<{ categories: Category[] }>('/categories').then((r) => setCategories(r.categories)).catch(() => {});
    api<{ accounts: Account[] }>('/accounts').then((r) => {
      setAccounts(r.accounts);
      setAccountId((cur) => cur || r.accounts[0]?.id || '');
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!initial?.hasReceipt) return;
    let live = true;
    let objectUrl = '';
    receiptObjectUrl(initial.id)
      .then((u) => { objectUrl = u; if (live) setReceiptPreview(u); else URL.revokeObjectURL(u); })
      .catch(() => {});
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [initial]);

  async function pickReceipt(file: File | undefined) {
    if (!file) return;
    setReceiptBusy(true);
    try {
      const prepared = await prepareReceipt(file);
      setReceiptDataUrl(prepared.dataUrl);
      setReceiptPreview(prepared.dataUrl);
      setReceiptSizeKb(prepared.sizeKb);
      setReceiptAction('new');
      setFields((f) => ({ ...f, receipt: '' }));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That photo could not be used.', 'error');
    } finally {
      setReceiptBusy(false);
      if (receiptInput.current) receiptInput.current.value = '';
    }
  }

  function removeReceipt() {
    setReceiptAction(initial?.hasReceipt ? 'remove' : 'keep');
    setReceiptDataUrl('');
    setReceiptPreview('');
    setReceiptSizeKb(0);
  }

  const options = useMemo(() => {
    const list = categories.filter((c) => c.kind === type).map((c) => c.name);
    if (category && !list.includes(category)) list.unshift(category);
    return list;
  }, [categories, type, category]);

  useEffect(() => {
    if (!options.includes(category)) setCategory(options[0] ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, categories.length]);

  async function addCategory() {
    const name = newCat.trim();
    if (!name) return;
    try {
      const { category: created } = await api<{ category: Category }>('/categories', {
        method: 'POST', body: JSON.stringify({ name, kind: type }),
      });
      setCategories((c) => [...c, created]);
      setCategory(created.name);
      setNewCat(''); setShowNewCat(false);
      toast(`Category “${created.name}” added.`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not add category.', 'error'); }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    const body: Record<string, unknown> = { type, amount: Number(amount), category, accountId, merchant: merchant.trim() || undefined, note: note.trim() || undefined, date, tags };
    if (receiptAction === 'new') body.receipt = { dataUrl: receiptDataUrl };
    else if (receiptAction === 'remove') body.receipt = null;
    try {
      if (initial) await api(`/transactions/${initial.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/transactions', { method: 'POST', body: JSON.stringify(body) });
      toast(initial ? 'Transaction updated.' : type === 'income' ? 'Income added.' : 'Expense added.');
      onSaved(); onClose();
    } catch (err) {
      const ae = err as ApiError;
      setError(ae.message ?? 'Could not save. Please try again.');
      setFields(ae.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={initial ? 'Edit transaction' : 'Add transaction'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="form-alert error">{error}</div>}
        <div className="segmented" role="tablist" aria-label="Transaction type">
          <button type="button" className={type === 'expense' ? 'active expense' : ''} onClick={() => setType('expense')}>Expense</button>
          <button type="button" className={type === 'income' ? 'active income' : ''} onClick={() => setType('income')}>Income</button>
        </div>
        <Field label="Amount" error={fields.amount}>
          <input type="number" min="0" step="any" inputMode="decimal" required value={amount}
            onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="Category" error={fields.category}>
            <select value={category} onChange={(e) => setCategory(e.target.value)} required>
              {options.length === 0 && <option value="">No categories yet</option>}
              {options.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Account" error={fields.accountId}>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              {accounts.length === 0 && <option value="">No accounts yet</option>}
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        {accounts.length === 0 && (
          <p className="muted-text">You need an account first. <Link className="auth-link" to="/app/accounts" onClick={onClose}>Add an account</Link></p>
        )}
        {showNewCat ? (
          <div className="inline-add">
            <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder={`New ${type} category`} autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addCategory(); } }} />
            <button type="button" className="btn primary small" onClick={() => void addCategory()}>Add</button>
            <button type="button" className="btn ghost small" onClick={() => setShowNewCat(false)}>Cancel</button>
          </div>
        ) : (
          <button type="button" className="text-btn" onClick={() => setShowNewCat(true)}>+ Add a custom category</button>
        )}
        <div className="form-grid">
          <Field label="Where / who (optional)"><input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g. Grocery store" /></Field>
          <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        </div>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a short note" /></Field>
        <Field label="Tags (optional)" error={fields.tags}>
          <TagInput tags={tags} onChange={setTags} />
        </Field>
        <Field label="Receipt photo (optional)" error={fields.receipt}>
          <input ref={receiptInput} type="file" accept={RECEIPT_ACCEPT} hidden
            aria-label="Choose receipt photo"
            onChange={(e) => void pickReceipt(e.target.files?.[0])} />
          {receiptPreview ? (
            <div className="receipt-upload has-photo">
              <img src={receiptPreview} alt="Receipt photo preview" />
              <div className="receipt-upload-text">
                <b>{receiptAction === 'new' ? 'New receipt ready' : 'Receipt attached'}</b>
                <small>{receiptAction === 'new' && receiptSizeKb ? `Compressed to about ${receiptSizeKb} KB. ` : ''}Tap Replace to choose another photo.</small>
                <div className="receipt-upload-actions">
                  <button type="button" className="btn ghost small" disabled={receiptBusy}
                    onClick={() => receiptInput.current?.click()}>Replace</button>
                  <button type="button" className="btn ghost small" disabled={receiptBusy}
                    onClick={removeReceipt}>Remove</button>
                </div>
              </div>
            </div>
          ) : (
            <button type="button" className="receipt-upload" disabled={receiptBusy}
              onClick={() => receiptInput.current?.click()}>
              <span className="receipt-upload-icon"><Icon name="camera" size={20} /></span>
              <span className="receipt-upload-text">
                <b>{receiptBusy ? 'Preparing photo…' : 'Add receipt photo'}</b>
                <small>JPG, PNG or WebP. The photo is resized automatically to save space.</small>
              </span>
            </button>
          )}
        </Field>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || receiptBusy || !accountId || !category}>
            {busy ? 'Saving…' : initial ? 'Save changes' : type === 'income' ? 'Add income' : 'Add expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
