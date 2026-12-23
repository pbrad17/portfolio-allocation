/**
 * A sortable column header. Kept outside the panels so a table head is not torn
 * down and rebuilt on every keystroke in a filter box.
 */
export default function SortHeader({ label, sortKey, align = 'left', title, view, onSort, className = 'px-2 py-1.5' }) {
  const active = view.sortKey === sortKey;
  return (
    <th
      className={`${className} font-medium text-text-primary/90 ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'}`}
      title={title}
      aria-sort={active ? (view.sortDir === 'desc' ? 'descending' : 'ascending') : undefined}
    >
      <button
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 hover:text-accent transition-colors ${active ? 'text-accent' : ''}`}
      >
        {label}
        {active && (
          <span aria-hidden="true" className="text-[9px]">{view.sortDir === 'desc' ? '▼' : '▲'}</span>
        )}
      </button>
    </th>
  );
}
