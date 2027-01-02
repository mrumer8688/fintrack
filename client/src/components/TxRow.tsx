import { fmtDate, signedMoney } from '../lib/format';
import { PALETTE, Transaction } from '../lib/types';
import Icon from './icons';
import ReceiptThumb from './Receipt';

const KNOWN: Record<string, string> = {
  Food: '#e85d04', Bills: '#faa307', Shopping: '#e64980', Transport: '#0090e0',
  Health: '#2fbf9b', Education: '#845ef7', Entertainment: '#f48c06',
  Salary: '#009e77', Freelance: '#2fbf9b', Other: '#9b5de5',
};
export function catColor(name: string): string {
  if (KNOWN[name]) return KNOWN[name];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export default function TxRow({ tx, currency, onEdit, onDelete }: {
  tx: Transaction; currency: string; onEdit?: (t: Transaction) => void; onDelete?: (t: Transaction) => void;
}) {
  const isTransfer = tx.type === 'transfer';
  const title = isTransfer
    ? `${tx.accountName} → ${tx.toAccountName ?? 'Account'}`
    : tx.merchant || tx.category;
  const sub = isTransfer
    ? `Transfer · ${fmtDate(tx.date)}${tx.note ? ` · ${tx.note}` : ''}`
    : `${tx.category} · ${tx.accountName} · ${fmtDate(tx.date)}${tx.note ? ` · ${tx.note}` : ''}`;
  const color = isTransfer ? '#845ef7' : tx.type === 'income' ? '#2fbf9b' : catColor(tx.category);
  return (
    <div className="tx-row">
      <span className="tx-icon" style={{ background: `${color}30`, color }}>
        {isTransfer ? <Icon name="swap" size={19} /> : (tx.category || '?').charAt(0).toUpperCase()}
      </span>
      <span className="tx-main">
        <span className="tx-title" style={{ display: 'block' }}>{title}</span>
        <span className="tx-sub" style={{ display: 'block' }}>{sub}</span>
        {tx.tags && tx.tags.length > 0 && (
          <span className="tx-tags">
            {tx.tags.map((tag) => <span key={tag} className="tag-chip small">#{tag}</span>)}
          </span>
        )}
      </span>
      {tx.hasReceipt && <ReceiptThumb transactionId={tx.id} title={title} />}
      <span className={`tx-amount ${tx.type === 'income' ? 'pos' : tx.type === 'expense' ? 'neg' : ''}`}>
        {signedMoney(tx.amount, tx.type, currency)}
      </span>
      {(onEdit || onDelete) && !isTransfer && (
        <span className="tx-actions">
          {onEdit && <button className="icon-btn" aria-label="Edit transaction" onClick={() => onEdit(tx)}><Icon name="edit" size={15} /></button>}
          {onDelete && <button className="icon-btn danger" aria-label="Delete transaction" onClick={() => onDelete(tx)}><Icon name="trash" size={15} /></button>}
        </span>
      )}
    </div>
  );
}
