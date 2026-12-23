import { useState } from 'react';
import { useAppContext } from '../AppContext';

/** The note on one holding, saved when he leaves the box, like the number fields. */
export default function NoteField({ accountId, holdingId, label, note, inPdf, autoFocus, onDone }) {
  const { updateHolding } = useAppContext();
  const [draft, setDraft] = useState(null); // null when not being typed in
  const text = draft ?? note ?? '';

  const handleBlur = () => {
    if (draft != null) {
      const next = draft.trim();
      if (next !== (note || '')) updateHolding(accountId, holdingId, 'note', next);
      // The next note typed here must not print because this one did
      if (!next) updateHolding(accountId, holdingId, 'noteInPdf', false);
      setDraft(null);
    }
    onDone?.();
  };

  return (
    <div className="flex items-start gap-2">
      <textarea
        rows={1}
        value={text}
        onChange={e => setDraft(e.target.value)}
        onBlur={handleBlur}
        autoFocus={autoFocus}
        aria-label={`Note for ${label}`}
        placeholder="Add a Note..."
        className="flex-1 min-w-[120px] field-sizing-content resize-none bg-transparent border border-transparent text-steel-blue px-2 py-0.5 rounded text-xs hover:border-border focus:border-accent focus:bg-input-teal/20 focus:outline-none"
      />
      {text.trim() && (
        <label className="flex items-center gap-1 pt-0.5 text-[11px] text-text-primary/50 whitespace-nowrap cursor-pointer" title="Print this note in the client's PDF. Off, only you see it.">
          <input
            type="checkbox"
            checked={!!inPdf}
            onChange={e => updateHolding(accountId, holdingId, 'noteInPdf', e.target.checked)}
            className="accent-accent"
          />
          Show in PDF
        </label>
      )}
    </div>
  );
}
