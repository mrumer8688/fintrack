import { useEffect, useRef, useState } from 'react';
import { api, type ApiError } from '../lib/api';
import { formatCopilotError, isNetworkFailure } from '../lib/copilot';
import Icon from './icons';
import { useToast } from './ui';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTIONS = [
  'Why did my expenses increase this month?',
  'How much can I save this month?',
  'Which budget is at risk?',
  'Where did most of my money go?',
];

/**
 * Real AI Copilot chat (Insights screen). Answers come from
 * POST /api/copilot, grounded in the signed-in user's own data.
 * If the server has no GEMINI_API_KEY yet, the API returns
 * AI_NOT_CONFIGURED and we show an honest setup-needed state.
 */
export default function CopilotChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Hello! Ask me anything about your money — your income, spending, budgets, goals or bills. I answer from your own FinTrack data.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  async function send(question: string) {
    const text = question.trim();
    if (!text || sending) return;
    const history = messages
      .filter((_, i) => i > 0) // skip the greeting
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setInput('');
    setError('');
    setSending(true);
    try {
      // Server answers within ~8s; 12s client timeout covers cold start.
      // One automatic retry if the request never reached the server.
      let data: { reply: string } | null = null;
      for (let attempt = 0; attempt < 2 && !data; attempt += 1) {
        try {
          data = await api<{ reply: string }>('/copilot', {
            method: 'POST',
            body: JSON.stringify({ message: text, history }),
            timeoutMs: 12_000,
          });
        } catch (err) {
          if (attempt === 0 && isNetworkFailure(err as ApiError)) continue;
          throw err;
        }
      }
      setSetupNeeded(false);
      setMessages((prev) => [...prev, { role: 'assistant', text: data!.reply }]);
      toast('AI Copilot answered from your data.', 'success');
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.code === 'AI_NOT_CONFIGURED') {
        setSetupNeeded(true);
        toast('AI Copilot is not switched on yet. Add the free key in Vercel, then redeploy.', 'error');
      } else {
        // Proper notification: toast + dismissible notice in the chat,
        // simple English with the error code/status for a screenshot.
        const notice = `${formatCopilotError(apiErr)} If it keeps happening, please screenshot this message.`;
        setError(notice);
        toast(notice, 'error');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="copilot">
      <div className="copilot-messages" ref={listRef} aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`chat-bubble ${m.role === 'user' ? 'user' : 'ai'}`}>
            {m.text}
          </div>
        ))}
        {sending && <div className="chat-bubble ai copilot-thinking">Thinking…</div>}
      </div>

      {setupNeeded && (
        <div className="copilot-setup" role="status">
          <b>AI Copilot is not switched on yet.</b>
          <p>
            It needs a free Google Gemini API key on the server
            (<code>GEMINI_API_KEY</code> or <code>GROQ_API_KEY</code> in the Vercel environment settings).
            Once that key is added and the site redeploys, ask again and I will
            answer from your real data. Nothing is faked in the meantime.
          </p>
        </div>
      )}
      {error && (
        <div className="copilot-error" role="alert">
          <Icon name="bell" size={16} />
          <span>{error}</span>
          <button type="button" className="icon-btn" aria-label="Dismiss notification"
            onClick={() => setError('')}>
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      <div className="copilot-suggestions">
        {SUGGESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="btn small ghost"
            disabled={sending}
            onClick={() => void send(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <form
        className="copilot-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label className="sr-only" htmlFor="copilot-input">Ask the AI Copilot</label>
        <input
          id="copilot-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your money…"
          maxLength={1000}
          disabled={sending}
          autoComplete="off"
        />
        <button type="submit" className="btn primary copilot-send" disabled={sending || !input.trim()}>
          <Icon name="send" size={16} /> {sending ? 'Sending…' : 'Ask'}
        </button>
      </form>
      <p className="muted-text copilot-note">
        Answers use only your FinTrack data. General budgeting guidance, not professional financial advice.
      </p>
    </div>
  );
}
