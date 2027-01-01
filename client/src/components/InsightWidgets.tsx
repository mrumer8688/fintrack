import { useState } from 'react';
import { money } from '../lib/format';
import { stagger } from './ui';

/** Clearly-labelled preview chat — sample questions and answers only. */
export function CopilotPreview({ currency = 'PKR' }: { currency?: string }) {
  const qa = [
    { q: 'Where did most of my money go this month?', a: `Food and transport together were about 46% of your spending. Cutting takeout by ${money(6000, currency)} would cover your internet bill.` },
    { q: 'Can I afford a new phone?', a: `At your current saving pace you would reach ${money(85000, currency)} in about 4 months without touching your emergency fund.` },
    { q: 'How can I save more?', a: 'Your subscriptions add up to a noticeable monthly total. Pausing two you rarely use frees money for your top goal.' },
  ];
  const [picked, setPicked] = useState(0);
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {qa.map((item, i) => (
          <button key={item.q} type="button" onClick={() => setPicked(i)}
            className={`btn small ${picked === i ? 'primary' : 'ghost'}`}>{item.q}</button>
        ))}
      </div>
      <div className="chat" key={picked}>
        <div className="chat-bubble user">{qa[picked].q}</div>
        <div className="chat-bubble ai" style={stagger(1)}>{qa[picked].a}</div>
      </div>
      <p className="muted-text" style={{ marginBottom: 0 }}>
        <span className="badge orange">Preview</span>{' '}
        Sample conversation with example numbers. Sign in and open Insights to ask the real AI Copilot about your own account.
      </p>
    </div>
  );
}

/** Working What-If maths: cut a monthly amount, see yearly + goal impact. */
export function WhatIf({ currency = 'PKR', defaultCut = 5000, goalTarget = 200000 }: {
  currency?: string; defaultCut?: number; goalTarget?: number;
}) {
  const [cut, setCut] = useState(defaultCut);
  const yearly = cut * 12;
  const monthsToGoal = cut > 0 ? Math.ceil(goalTarget / cut) : 0;
  const withGrowth = Math.round(yearly * 1.08);
  return (
    <div>
      <label style={{ fontWeight: 800, fontSize: 14, display: 'block' }}>
        If I cut <span className="num" style={{ color: 'var(--tangerine)', fontSize: 19 }}>{money(cut, currency)}</span> of spending every month…
      </label>
      <input type="range" min={0} max={30000} step={500} value={cut}
        onChange={(e) => setCut(Number(e.target.value))} aria-label="Monthly spending cut" />
      <div className="whatif-out">
        <div className="card whatif-main"><div className="v">{money(yearly, currency)}</div><div className="k">Saved in 1 year</div></div>
        <div className="card"><div className="v">{money(withGrowth, currency)}</div><div className="k">With 8% growth</div></div>
        <div className="card">
          <div className="v">{cut > 0 ? `${monthsToGoal} mo` : '—'}</div>
          <div className="k">To reach {money(goalTarget, currency)}</div>
        </div>
      </div>
    </div>
  );
}
