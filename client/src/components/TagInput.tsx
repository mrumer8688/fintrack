import { KeyboardEvent, useState } from 'react';
import Icon from './icons';

/** Tag chips editor: type + Enter/comma to add, × to remove. Max 8. */
export default function TagInput({ tags, onChange }: {
  tags: string[]; onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState('');

  function add(raw: string) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 24);
    if (!tag || tags.includes(tag) || tags.length >= 8) { setDraft(''); return; }
    onChange([...tags, tag]);
    setDraft('');
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && tags.length) {
      onChange(tags.slice(0, -1));
    }
  }

  return (
    <div className="tag-input" onClick={(e) => {
      (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus();
    }}>
      {tags.map((tag) => (
        <span key={tag} className="tag-chip">
          #{tag}
          <button type="button" aria-label={`Remove tag ${tag}`}
            onClick={(e) => { e.stopPropagation(); onChange(tags.filter((t) => t !== tag)); }}>
            <Icon name="x" size={11} />
          </button>
        </span>
      ))}
      {tags.length < 8 && (
        <input value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey} onBlur={() => add(draft)}
          placeholder={tags.length ? 'Add tag…' : 'e.g. family, work, urgent'}
          aria-label="Add a tag and press Enter" maxLength={24} />
      )}
    </div>
  );
}
