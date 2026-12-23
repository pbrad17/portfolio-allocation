// How the Positions tab is sorted and filtered. Kept in localStorage because
// the tab unmounts on every tab change; the PDF reads the same sort.
const VIEW_KEY = 'bp-positions-view';

export function readPositionsView() {
  try {
    const stored = JSON.parse(localStorage.getItem(VIEW_KEY));
    if (stored && typeof stored === 'object') {
      return {
        sortKey: typeof stored.sortKey === 'string' ? stored.sortKey : 'value',
        sortDir: stored.sortDir === 'asc' ? 'asc' : 'desc',
        multiOnly: !!stored.multiOnly,
      };
    }
  } catch { /* fall through to defaults */ }
  return { sortKey: 'value', sortDir: 'desc', multiOnly: false };
}

export function savePositionsView(view) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch { /* best effort */ }
}
