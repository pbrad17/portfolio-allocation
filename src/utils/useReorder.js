import { useState } from 'react';

/** Drag a row onto another. Spread rowProps(key) on each row; onMove(key, toKey). */
export function useReorder(onMove) {
  const [dragKey, setDragKey] = useState(null);
  const [overKey, setOverKey] = useState(null);
  const endDrag = () => { setDragKey(null); setOverKey(null); };

  const rowProps = key => ({
    'data-reorder': true,
    draggable: true,
    onDragStart: e => {
      setDragKey(key);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', key);
    },
    onDragEnd: endDrag,
    onDragOver: e => {
      if (dragKey == null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (overKey !== key) setOverKey(key);
    },
    onDrop: e => {
      if (dragKey == null) return;
      e.preventDefault();
      if (dragKey !== key) onMove(dragKey, key);
      endDrag();
    },
  });
  const rowClass = key => `cursor-grab active:cursor-grabbing ${dragKey === key ? 'opacity-40' : ''} ${
    overKey === key && dragKey !== key ? 'ring-1 ring-accent' : ''}`;
  return { rowProps, rowClass };
}
