import { useMemo, useState } from 'react';
import { useAppContext } from '../AppContext';
import { getTradeList } from '../utils/tradeList';
import { getGainSummary } from '../utils/calculations';
import { ASSUMED_NOTE, termTag } from '../utils/gainTerms';
import { download } from '../utils/download';
import { formatCurrency, formatDate, formatPrice, formatQuantity, outputFileName } from '../utils/formatting';

const TH = 'px-3 py-1.5 font-medium text-text-primary/90';
const DASH = <span className="text-text-primary/30">—</span>;

function Stat({ label, value, hint }) {
  return (
    <div className="flex-1 min-w-[150px]">
      <div className="text-xs text-steel-blue">{label}</div>
      <div className="text-lg font-semibold text-text-primary tabular-nums">{value}</div>
      {hint && <div className="text-xs text-text-primary/40">{hint}</div>}
    </div>
  );
}

function Gain({ trade, sheltered }) {
  if (trade.side === 'buy') return null;
  if (sheltered) return <span className="text-text-primary/50">Not Taxable</span>;
  if (trade.gainUnknown) return <span title="No cost basis entered">{DASH}</span>;
  const { amount } = trade.gain;
  return (
    <span className={amount > 0 ? 'text-positive' : amount < 0 ? 'text-negative' : ''}>
      {formatCurrency(amount)}{termTag(trade.gain)}
    </span>
  );
}

function AccountTrades({ account, trades }) {
  const short = account.cashAfter < -1;
  return (
    <section className="bg-dark-bg rounded-lg border border-border shadow-[var(--panel-shadow)] overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3">
        <h3 className="font-semibold">
          {account.name} <span className="ml-1 text-xs font-normal text-steel-blue">{account.taxLabel}</span>
        </h3>
        <p className="text-sm text-text-primary/70 tabular-nums">
          Sells {formatCurrency(account.sells)} · Buys {formatCurrency(account.buys)} ·{' '}
          {short
            ? <span className="text-negative font-semibold">Short {formatCurrency(-account.cashAfter)} of cash</span>
            : <>Cash After {formatCurrency(account.cashAfter)}</>}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm table-fixed min-w-[760px]">
          <thead>
            <tr className="bg-header-bg text-xs">
              <th className={`${TH} text-left w-[9%]`}>Action</th>
              <th className={`${TH} text-left w-[12%]`}>Ticker</th>
              <th className={`${TH} text-left`}>Security</th>
              <th className={`${TH} text-right w-[13%]`}>Amount</th>
              <th className={`${TH} text-right w-[13%]`}>Shares</th>
              <th className={`${TH} text-right w-[10%]`}>Price</th>
              <th className={`${TH} text-right w-[15%]`}>Est. Gain</th>
            </tr>
          </thead>
          <tbody>
            {trades.map(t => (
              <tr key={t.id} className="border-b border-border-light last:border-0">
                <td className={`px-3 py-1.5 font-semibold ${t.side === 'sell' ? 'text-negative' : 'text-positive'}`}>
                  {t.side === 'sell' ? (t.full ? 'Sell All' : 'Sell') : 'Buy'}
                </td>
                <td className="px-3 py-1.5 font-medium">{t.ticker || DASH}</td>
                <td className="px-3 py-1.5">
                  <div className="truncate" title={t.name}>{t.name || DASH}</div>
                  {t.oversold > 0 && (
                    <div className="text-xs text-negative">{formatCurrency(t.oversold)} more than the position holds</div>
                  )}
                  {t.note && <div className="text-xs text-steel-blue whitespace-pre-line">{t.note}</div>}
                </td>
                <td className="px-3 py-1.5 text-right">{formatCurrency(t.amount)}</td>
                <td className="px-3 py-1.5 text-right">
                  {t.shares == null
                    ? <span title="Enter this one by dollar or face amount">{DASH}</span>
                    : `${t.full ? '' : '≈ '}${formatQuantity(t.shares)}`}
                </td>
                <td className="px-3 py-1.5 text-right text-text-primary/70">{t.price > 0 ? `$${formatPrice(t.price)}` : DASH}</td>
                <td className="px-3 py-1.5 text-right"><Gain trade={t} sheltered={account.sheltered} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function TradesPanel() {
  const { accounts, assumptions } = useAppContext();
  const list = useMemo(() => getTradeList(accounts, assumptions.asOfDate, assumptions.assumeLongTerm), [accounts, assumptions.asOfDate, assumptions.assumeLongTerm]);
  const gains = useMemo(() => getGainSummary(accounts, assumptions.asOfDate, assumptions.assumeLongTerm).taxable, [accounts, assumptions.asOfDate, assumptions.assumeLongTerm]);
  const [side, setSide] = useState('all');
  const count = s => list.accounts.reduce((n, a) => n + a.trades.filter(t => t.side === s).length, 0);
  const missingBasis = list.accounts.flatMap(a => a.trades).filter(t => t.gainUnknown).length;

  if (list.tradeCount === 0) {
    return (
      <div className="max-w-3xl">
        <h2 className="text-xl font-bold text-accent">Trades</h2>
        <p className="text-sm text-text-primary/60 mt-3">
          No trades proposed yet. Enter amounts in the Proposed Change column on the Accounts tab and
          they will be listed here as orders, account by account.
        </p>
      </div>
    );
  }

  const handleExport = async () => {
    const { exportTradesToCsv } = await import('../utils/csv');
    download(new Blob([exportTradesToCsv(list)], { type: 'text/csv' }), outputFileName(assumptions.clientName, 'Trade List', 'csv'));
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-accent">Trades</h2>
          <p className="text-xs text-text-primary/50 mt-1">
            Every proposed change as an order to place, sells first. Share counts are estimates at the price shown.
          </p>
        </div>
        <button
          onClick={handleExport}
          className="px-4 py-2 bg-steel-blue/30 border border-steel-blue text-sm rounded hover:bg-steel-blue/50 transition-colors"
        >
          Download Trade List (.csv)
        </button>
      </div>

      <section className="bg-dark-bg rounded-lg border border-border p-4 flex flex-wrap gap-4">
        <Stat label="Orders" value={list.tradeCount} hint={`in ${list.accounts.length} account${list.accounts.length === 1 ? '' : 's'}`} />
        <Stat label="Total Sells" value={formatCurrency(list.sells)} />
        <Stat label="Total Buys" value={formatCurrency(list.buys)} />
        <Stat
          label="Est. Taxable Gain"
          value={gains.sellCount > 0 ? formatCurrency(gains.realized) : '—'}
          hint={missingBasis > 0
            ? `${missingBasis} sell${missingBasis === 1 ? '' : 's'} missing cost basis, not included`
            : assumptions.asOfDate && `As of ${formatDate(assumptions.asOfDate)}`}
        />
      </section>

      <div className="flex w-fit rounded border border-border overflow-hidden" role="group" aria-label="Show Trades">
        {[
          { key: 'all', label: `All (${list.tradeCount})` },
          { key: 'sell', label: `Sells (${count('sell')})` },
          { key: 'buy', label: `Buys (${count('buy')})` },
        ].map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setSide(key)}
            aria-pressed={side === key}
            className={`px-4 py-1.5 text-sm transition-colors ${
              side === key
                ? 'bg-steel-blue/30 text-accent font-semibold'
                : 'bg-dark-bg text-text-primary/60 hover:text-text-primary hover:bg-alt-bg'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {side !== 'all' && count(side) === 0 && (
        <p className="text-sm text-text-primary/60">No {side}s proposed.</p>
      )}
      {list.accounts.map(a => {
        const trades = side === 'all' ? a.trades : a.trades.filter(t => t.side === side);
        return trades.length > 0 && <AccountTrades key={a.id} account={a} trades={trades} />;
      })}
      {list.accounts.some(a => a.trades.some(t => t.gain?.assumed)) && <p className="text-xs text-text-primary/50">{ASSUMED_NOTE}</p>}
    </div>
  );
}
