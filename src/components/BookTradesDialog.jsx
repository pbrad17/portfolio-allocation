import { useState } from 'react';
import NumericInput from './NumericInput';
import { getMarketValue } from '../utils/calculations';
import { isCashTicker } from '../utils/householdPositions';
import { cashEffect, closesPosition, fillProblem, getFills } from '../utils/bookTrades';
import { formatCurrency, formatQuantity } from '../utils/formatting';

const TH = 'px-2 py-1.5 font-medium text-text-primary/90';
const INPUT = 'w-full bg-input-teal/20 border border-border text-text-primary px-2 py-1 rounded text-sm text-right focus:outline-none focus:border-accent';

function Result({ fill }) {
  const problem = fillProblem(fill);
  if (problem) return <span className="text-negative">{problem}</span>;
  if (closesPosition(fill)) return <span>Position removed{fill.note && ', with its note'}</span>;
  if (fill.into) return <span className="tabular-nums">Added to the {formatQuantity(fill.intoHeld)} held</span>;
  const after = fill.held + (fill.side === 'sell' ? -1 : 1) * fill.shares;
  return <span className="tabular-nums">{fill.held ? `${formatQuantity(fill.held)} → ` : 'New: '}{formatQuantity(after)}</span>;
}

/** Shows what booking the account's proposed trades will do, before it does it. */
export default function BookTradesDialog({ account, onBook, onCancel }) {
  const [fills, setFills] = useState(() => getFills(account.holdings).map(f => ({ ...f, filled: true })));
  const update = (id, change) => setFills(prev => prev.map(f => (f.id === id ? { ...f, ...change } : f)));

  const filled = fills.filter(f => f.filled);
  const ready = filled.length > 0 && !filled.some(fillProblem);
  const cashBefore = account.holdings.filter(h => isCashTicker(h.ticker)).reduce((s, h) => s + getMarketValue(h), 0);
  const cashAfter = cashBefore + cashEffect(filled);

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-label="Book Trades" className="bg-dark-bg border border-border rounded-lg p-6 max-w-4xl w-full mx-4 max-h-[90vh] flex flex-col shadow-2xl">
        <h3 className="text-accent font-bold mb-1">Book Trades in {account.name}</h3>
        <p className="text-sm text-text-primary/70 mb-3">
          Quantities and prices are estimates. Change them to what was actually filled, and untick any trade that was not placed.
        </p>
        <div className="overflow-auto">
          <table className="w-full text-sm table-fixed min-w-[720px]">
            <thead className="sticky top-0 z-10">
              <tr className="bg-header-bg text-xs">
                <th className={`${TH} w-[36px]`}><span className="sr-only">Placed</span></th>
                <th className={`${TH} text-left w-[54px]`}>Action</th>
                <th className={`${TH} text-left`}>Security</th>
                <th className={`${TH} text-right w-[112px]`}>Quantity</th>
                <th className={`${TH} text-right w-[100px]`}>Price</th>
                <th className={`${TH} text-right w-[96px]`}>Amount</th>
                <th className={`${TH} text-left w-[176px]`}>Held After</th>
              </tr>
            </thead>
            <tbody>
              {fills.map(f => {
                const label = f.ticker || f.name;
                return (
                  <tr key={f.id} className={`border-b border-border-light last:border-0 ${f.filled ? '' : 'opacity-50'}`}>
                    <td className="px-2 py-1 text-center">
                      <input type="checkbox" aria-label={`${label} was placed`} checked={f.filled} onChange={() => update(f.id, { filled: !f.filled })} className="accent-accent" />
                    </td>
                    <td className={`px-2 py-1 font-semibold ${f.side === 'sell' ? 'text-negative' : 'text-positive'}`}>{f.side === 'sell' ? 'Sell' : 'Buy'}</td>
                    <td className="px-2 py-1">
                      <div className="font-medium">{f.ticker}</div>
                      <div className="truncate text-xs text-text-primary/60" title={f.name}>{f.name}</div>
                    </td>
                    <td className="px-2 py-1"><NumericInput label={`${label} quantity`} value={f.shares} onChange={shares => update(f.id, { shares })} className={INPUT} placeholder="0.00" /></td>
                    <td className="px-2 py-1"><NumericInput label={`${label} price`} value={f.price} onChange={price => update(f.id, { price })} className={INPUT} placeholder="0.00" /></td>
                    <td className="px-2 py-1 text-right">{formatCurrency(f.shares * f.price)}</td>
                    <td className="px-2 py-1 text-xs">{f.filled ? <Result fill={f} /> : 'Stays proposed'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm tabular-nums">
          Cash: {formatCurrency(cashBefore)} → <span className={`font-semibold ${cashAfter < -1 ? 'text-negative' : ''}`}>{formatCurrency(cashAfter)}</span>
          {cashAfter < -1 && <span className="text-negative"> (more was bought than the cash covers)</span>}
        </p>
        <p className="mt-1 mb-4 text-xs text-text-primary/50">
          Cost basis follows where it is known. Buying more of something this account holds adds to that position; anything else is a new one, dated today. If you already imported
          a custodian file that includes these trades, cancel and use Clear Trades instead, or they will count twice.
        </p>
        <div className="flex gap-2 justify-end">
          <button onClick={onCancel} className="px-3 py-1.5 text-sm rounded border border-border text-text-primary/70 hover:text-text-primary transition-colors">
            Cancel
          </button>
          <button
            onClick={() => onBook(filled)}
            disabled={!ready}
            className="px-3 py-1.5 text-sm rounded bg-accent/80 border border-accent text-title-bg font-semibold hover:bg-accent transition-colors disabled:opacity-40 disabled:pointer-events-none"
          >
            Book {filled.length} Trade{filled.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}
