import { useReorder } from '../utils/useReorder';

const ARROW = 'px-1.5 py-0.5 text-xs rounded border border-border hover:border-accent hover:text-accent disabled:opacity-30 disabled:hover:border-border disabled:hover:text-text-primary transition-colors';

/** Up and down buttons for row `idx` of `keys`. */
export function MoveButtons({ keys, idx, onMove }) {
  return (
    <>
      <button onClick={() => onMove(keys[idx], keys[idx - 1])} disabled={idx === 0} className={ARROW} title="Move Up">▲</button>
      <button onClick={() => onMove(keys[idx], keys[idx + 1])} disabled={idx === keys.length - 1} className={ARROW} title="Move Down">▼</button>
    </>
  );
}

/**
 * A short list put in order by dragging a row or with its up/down buttons.
 *
 * - items: [{ key, ... }] in display order
 * - onMove(key, toKey): put `key` where `toKey` is
 * - children(item): the row's own content
 */
export default function ReorderList({ items, onMove, rowClassName = '', children }) {
  const { rowProps, rowClass } = useReorder(onMove);
  const keys = items.map(item => item.key);

  return (
    <div className="space-y-1">
      {items.map((item, idx) => (
        <div key={item.key} {...rowProps(item.key)} className={`flex items-center gap-2 rounded ${rowClassName} ${rowClass(item.key)}`}>
          <svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor" className="shrink-0 text-text-primary/30" aria-hidden="true">
            {[2, 6, 10].flatMap(y => [2, 6].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />))}
          </svg>
          {children(item)}
          <MoveButtons keys={keys} idx={idx} onMove={onMove} />
        </div>
      ))}
    </div>
  );
}
