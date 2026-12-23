import { formatCurrency } from '../utils/formatting';
import { useReorder } from '../utils/useReorder';
import { MoveButtons } from './ReorderList';
import NoteField from './NoteField';

/**
 * Holdings set aside from the allocation, from getExcluded. Nothing when there
 * are none. With onMove (the Summary) its notes and order can be changed; the
 * other pages show the same notes and follow the same order.
 */
export default function ExcludedTable({ rows, onMove }) {
  const { rowProps, rowClass } = useReorder(onMove);
  if (rows.length === 0) return null;
  const cell = 'px-2 py-1';
  const canMove = onMove && rows.length > 1;
  const hasNotes = onMove || rows.some(r => r.note);
  const keys = rows.map(r => r.id);
  return (
    <table className="mt-3 text-xs border-collapse" aria-label="Set Aside">
      <caption className="text-left font-semibold text-steel-blue pb-1">Set Aside, Not Counted in This Allocation</caption>
      <thead>
        <tr className="bg-header-bg text-left">
          <th className={cell}>Ticker</th><th className={cell}>Security</th><th className={cell}>Account</th><th className={`${cell} text-right`}>Amount</th>
          {hasNotes && <th className={cell}>Note</th>}
          {canMove && <th aria-label="Order" />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.id} {...(canMove ? rowProps(r.id) : {})} className={`border-b border-border/50 ${canMove ? rowClass(r.id) : ''}`}>
            <td className={cell}>{r.ticker}</td><td className={cell}>{r.name}</td><td className={cell}>{r.account}</td>
            <td className={`${cell} text-right`}>{formatCurrency(r.value)}</td>
            {hasNotes && (
              <td className={`${cell} max-w-[340px]`}>
                {onMove
                  ? <NoteField accountId={r.accountId} holdingId={r.id} label={r.ticker || r.name} note={r.note} inPdf={r.noteInPdf} />
                  : <span className="whitespace-pre-line text-steel-blue">{r.note}</span>}
              </td>
            )}
            {canMove && <td className={`${cell} whitespace-nowrap space-x-1`}><MoveButtons keys={keys} idx={i} onMove={onMove} /></td>}
          </tr>
        ))}
      </tbody>
      {rows.length > 1 && (
        <tfoot>
          <tr className="font-semibold">
            <td className={cell} colSpan={3}>Total</td>
            <td className={`${cell} text-right`}>{formatCurrency(rows.reduce((s, r) => s + r.value, 0))}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}
