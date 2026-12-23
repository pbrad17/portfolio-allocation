import { formatCurrency } from '../utils/formatting';

/** Holdings set aside from the allocation, from getExcluded. Nothing when there are none. */
export default function ExcludedTable({ rows }) {
  if (rows.length === 0) return null;
  const cell = 'px-2 py-1';
  return (
    <table className="mt-3 text-xs border-collapse" aria-label="Set Aside">
      <caption className="text-left font-semibold text-steel-blue pb-1">Set Aside, Not Counted in This Allocation</caption>
      <thead>
        <tr className="bg-header-bg text-left">
          <th className={cell}>Ticker</th><th className={cell}>Security</th><th className={cell}>Account</th><th className={`${cell} text-right`}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-border/50">
            <td className={cell}>{r.ticker}</td><td className={cell}>{r.name}</td><td className={cell}>{r.account}</td>
            <td className={`${cell} text-right`}>{formatCurrency(r.value)}</td>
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
