import { ChangeEvent, useState } from 'react';
import { api } from '../lib/api';
import { useSettings } from '../hooks/useSettings';
import Icon from './icons';
import { Modal, useToast } from './ui';

interface Row { date?: string; title?: string; note?: string; amount: number; type?: 'income' | 'expense'; category?: string; account?: string; }
interface Parsed { rows: Row[]; problems: string[]; }

const TEMPLATE = 'date,title,amount,type,category,account,note\n2027-01-02,Grocery store,2500,expense,Food,Cash,Weekly groceries\n2027-01-01,Monthly salary,145000,income,Salary,Bank,January salary\n';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

const HEADER_MAP: Record<string, keyof Row> = {
  date: 'date', day: 'date', title: 'title', description: 'title', merchant: 'title', name: 'title',
  amount: 'amount', value: 'amount', type: 'type', category: 'category', account: 'account',
  wallet: 'account', note: 'note', notes: 'note', details: 'note',
};

function toRows(text: string): Parsed {
  const grid = parseCsv(text);
  if (grid.length < 2) return { rows: [], problems: ['The file needs a header row and at least one transaction row.'] };
  const headers = grid[0].map((h) => HEADER_MAP[h.trim().toLowerCase().replace(/[^a-z]/g, '')]);
  if (!headers.includes('amount')) return { rows: [], problems: ['No amount column found. Please use the template headers.'] };
  const rows: Row[] = []; const problems: string[] = [];
  grid.slice(1, 501).forEach((cells, index) => {
    const raw: Record<string, string> = {};
    headers.forEach((key, i) => { if (key) raw[key] = (cells[i] ?? '').trim(); });
    const amount = Number(String(raw.amount ?? '').replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(amount) || amount === 0) { problems.push(`Row ${index + 2}: amount is missing or zero.`); return; }
    const typeRaw = (raw.type ?? '').toLowerCase();
    const type = typeRaw.startsWith('inc') || typeRaw === 'credit' ? 'income'
      : typeRaw.startsWith('exp') || typeRaw === 'debit' ? 'expense' : undefined;
    rows.push({
      date: raw.date || undefined, title: raw.title || undefined, note: raw.note || undefined,
      amount, type, category: raw.category || undefined, account: raw.account || undefined,
    });
  });
  if (grid.length > 501) problems.push('Only the first 500 rows will be imported.');
  return { rows, problems };
}

export default function ImportCsvModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const { fmt } = useSettings();
  const toast = useToast();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string>('');

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) { toast('Please choose a CSV file under 1 MB.', 'error'); return; }
    setFileName(file.name);
    setResult('');
    setParsed(toRows(await file.text()));
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'fintrack-import-template.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  async function confirmImport() {
    if (!parsed || parsed.rows.length === 0) return;
    setBusy(true);
    try {
      const r = await api<{ imported: number; duplicates: number; errors: { row: number; message: string }[] }>(
        '/transactions/import', { method: 'POST', body: JSON.stringify({ rows: parsed.rows }) },
      );
      const parts = [`Imported ${r.imported} transaction${r.imported === 1 ? '' : 's'}.`];
      if (r.duplicates) parts.push(`Skipped ${r.duplicates} duplicate${r.duplicates === 1 ? '' : 's'}.`);
      if (r.errors.length) parts.push(`${r.errors.length} row${r.errors.length === 1 ? '' : 's'} could not be imported: ${r.errors.slice(0, 3).map((x) => `row ${x.row} ${x.message}`).join(' ')}`);
      setResult(parts.join(' '));
      toast(parts[0]);
      onImported();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally { setBusy(false); }
  }

  return (
    <Modal title="Import transactions (CSV)" onClose={onClose} wide>
      <p className="muted-text" style={{ marginTop: 0 }}>
        Upload a CSV with date, title, amount, type, category and account columns.
        Account names must match your FinTrack accounts. New categories are created for you,
        duplicates are skipped, and balances update automatically.
      </p>
      <div className="import-actions">
        <label className="btn primary">
          <Icon name="download" size={16} />Choose CSV file
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => void onFile(e)} />
        </label>
        <button className="btn ghost" onClick={downloadTemplate}>Download template</button>
        {fileName && <span className="muted-text">{fileName}</span>}
      </div>
      {parsed && (
        <>
          {parsed.problems.map((p) => <div key={p} className="form-alert error">{p}</div>)}
          {parsed.rows.length > 0 && (
            <>
              <h4 className="import-preview-title">Preview — {parsed.rows.length} row{parsed.rows.length === 1 ? '' : 's'} ready</h4>
              <div className="import-preview">
                {parsed.rows.slice(0, 8).map((r, i) => (
                  <div key={i} className="import-row">
                    <span>{r.date ?? 'Today'}</span>
                    <span className="import-title">{r.title || r.category || 'Transaction'}</span>
                    <span>{r.category ?? 'Other'} · {r.account ?? 'First account'}</span>
                    <b className={(r.type ?? (r.amount < 0 ? 'expense' : 'income')) === 'income' ? 'pos' : 'neg'}>
                      {fmt(Math.abs(r.amount))}
                    </b>
                  </div>
                ))}
                {parsed.rows.length > 8 && <p className="muted-text">…and {parsed.rows.length - 8} more rows.</p>}
              </div>
            </>
          )}
        </>
      )}
      {result && <div className="form-alert success">{result}</div>}
      <div className="form-actions">
        <button className="btn ghost" onClick={onClose}>Close</button>
        <button className="btn primary" disabled={busy || !parsed || parsed.rows.length === 0} onClick={() => void confirmImport()}>
          {busy ? 'Importing…' : 'Confirm import'}
        </button>
      </div>
    </Modal>
  );
}
