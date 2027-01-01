import { ReactNode, useState } from 'react';
import type { Account } from '../lib/types';
import { accountTypeLabel } from '../lib/types';
import Icon from './icons';
import { Wordmark } from './ui';

export function cardGradient(type: string): string {
  switch (type) {
    case 'bank': return 'linear-gradient(135deg, #191c22 0%, #2b2f38 45%, #4a4230 78%, #8a6d1f 115%)';
    case 'cash': return 'linear-gradient(135deg, #066e52 0%, #0ca678 48%, #2fbf9b 82%, #63e6be 120%)';
    case 'jazzcash': return 'linear-gradient(135deg, #a4133c 0%, #d6336c 38%, #e85d04 78%, #faa307 120%)';
    case 'easypaisa': return 'linear-gradient(135deg, #075e63 0%, #0b7285 45%, #1098ad 78%, #22b8cf 118%)';
    case 'card': return 'linear-gradient(135deg, #3b2a7a 0%, #5f3dc4 48%, #7048e8 80%, #9775fa 118%)';
    default: return 'linear-gradient(135deg, #b33e02 0%, #e85d04 52%, #f48c06 82%, #faa307 118%)';
  }
}

function Chip() {
  return (
    <svg className="bc-chip" viewBox="0 0 46 34" aria-hidden="true">
      <defs>
        <linearGradient id="bc-chip-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe9a8" />
          <stop offset="45%" stopColor="#f2c14e" />
          <stop offset="100%" stopColor="#c8912a" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="44" height="32" rx="6" fill="url(#bc-chip-gold)" stroke="rgba(35,38,45,.45)" />
      <path d="M1 12h14M1 22h14M45 12H31M45 22H31M15 1v11M31 1v11M15 22v11M31 22v11" stroke="rgba(35,38,45,.5)" strokeWidth="1.6" fill="none" />
      <rect x="15" y="11" width="16" height="12" rx="3" fill="none" stroke="rgba(35,38,45,.55)" strokeWidth="1.6" />
    </svg>
  );
}

function Contactless() {
  return (
    <svg className="bc-wave" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
      <path d="M6 8.5a5 5 0 0 1 0 7" />
      <path d="M9.5 6a9 9 0 0 1 0 12" />
      <path d="M13 3.5a13 13 0 0 1 0 17" />
    </svg>
  );
}

/**
 * Realistic payment-card style account card with a flip-to-back.
 * Number and CVV are always masked dots — no invented card numbers.
 */
export default function BankCard({ account, holder, balance, actions, mini = false }: {
  account: Account;
  holder?: string;
  balance: string;
  actions?: ReactNode;
  mini?: boolean;
}) {
  const [flipped, setFlipped] = useState(false);
  const holderName = (holder?.trim() || account.name).toUpperCase();

  return (
    <div className={`bank-card${mini ? ' mini' : ''}${flipped ? ' flipped' : ''}`}>
      <div className="bank-card-inner">
        {/* Front */}
        <div
          className="bank-card-face front"
          style={{ background: cardGradient(account.type) }}
          onClick={() => setFlipped(true)}
          title="Tap to see the back of the card"
        >
          <div className="bc-top">
            <span className="bc-brand"><Wordmark /></span>
            <span className="bc-top-right">
              <Contactless />
              {actions}
            </span>
          </div>
          <div className="bc-chip-row">
            <Chip />
            <span className="bc-type">{accountTypeLabel(account.type)}</span>
          </div>
          <div className="bc-number" aria-label="Card number hidden">
            <span>••••</span><span>••••</span><span>••••</span><span>••••</span>
          </div>
          <div className="bc-bottom">
            <span className="bc-holder">
              <small>Card holder</small>
              <strong>{holderName}</strong>
              <em>{account.name}</em>
            </span>
            <span className="bc-balance">
              <small>Balance · {account.currency}</small>
              <strong>{balance}</strong>
            </span>
          </div>
          <button
            type="button"
            className="bc-flip-btn"
            aria-label={`Flip ${account.name} card to see the back`}
            aria-pressed={flipped}
            onClick={(e) => { e.stopPropagation(); setFlipped(true); }}
          >
            <Icon name="swap" size={13} /> Flip
          </button>
        </div>

        {/* Back */}
        <div
          className="bank-card-face back"
          style={{ background: cardGradient(account.type) }}
          onClick={() => setFlipped(false)}
          title="Tap to see the front of the card"
        >
          <div className="bc-stripe" />
          <div className="bc-back-body">
            <div className="bc-sign-row">
              <span className="bc-sign">
                <small>Authorised signature</small>
                <strong>{account.name}</strong>
              </span>
              <span className="bc-cvv">
                <small>CVV</small>
                <strong>•••</strong>
              </span>
            </div>
            <div className="bc-back-meta">
              <span>{accountTypeLabel(account.type)} · {account.currency}</span>
              <span className="bc-brand small"><Wordmark /></span>
            </div>
            <p className="bc-back-note">
              This card shows your FinTrack account balance. Keep your login details private and never share your password.
            </p>
          </div>
          <button
            type="button"
            className="bc-flip-btn"
            aria-label={`Flip ${account.name} card to see the front`}
            aria-pressed={flipped}
            onClick={(e) => { e.stopPropagation(); setFlipped(false); }}
          >
            <Icon name="swap" size={13} /> Flip
          </button>
        </div>
      </div>
    </div>
  );
}
