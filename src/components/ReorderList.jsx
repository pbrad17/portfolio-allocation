import { useState } from 'react';

const ARROW = 'px-1.5 py-0.5 text-xs rounded border border-border hover:border-accent hover:text-accent disabled:opacity-30 disabled:hover:border-border disabled:hover:text-text-primary transition-colors';

/**
 * A short list put in order by dragging a row or with its up/down buttons.
 *
 * - items: [{ key, ... }] in display order
 * - onMove(key, toKey): put `key` where `toKey` is
 * - children(item): the row's own content
 */
export default function ReorderList({ items, onMove, rowClassName = '', children }) {
  const [dragKey, setDragKey] = useState(null);
  const [overKey, setOverKey] = useState(null);
  const endDrag = () => { setDragKey(null); setOverKey(null); };

  return (
    <div className="space-y-1">
      {items.map((item, idx) => (
        <div
          key={item.key}
          data-reorder
          draggable
          onDragStart={e => {
            setDragKey(item.key);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', item.key);
          }}
          onDragEnd={endDrag}
          onDragOver={e => {
            if (dragKey == null) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (overKey !== item.key) setOverKey(item.key);
          }}
          onDrop={e => {
            if (dragKey == null) return;
            e.preventDefault();
            if (dragKey !== item.key) onMove(dragKey, item.key);
            endDrag();
          }}
          className={`flex items-center gap-2 rounded cursor-grab active:cursor-grabbing ${rowClassName} ${dragKey === item.key ? 'opacity-40' : ''} ${
            overKey === item.key && dragKey !== item.key ? 'ring-1 ring-accent' : ''
          }`}
        >
          <svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor" className="shrink-0 text-text-primary/30" aria-hidden="true">
            {[2, 6, 10].flatMap(y => [2, 6].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />))}
          </svg>
          {children(item)}
          <button onClick={() => onMove(item.key, items[idx - 1].key)} disabled={idx === 0} className={ARROW} title="Move Up">▲</button>
          <button onClick={() => onMove(item.key, items[idx + 1].key)} disabled={idx === items.length - 1} className={ARROW} title="Move Down">▼</button>
        </div>
      ))}
    </div>
  );
}
