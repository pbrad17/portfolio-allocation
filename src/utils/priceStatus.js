import { isFetchableTicker } from './expenses';

// Every price in this app is US dollars. Yahoo quotes foreign listings in the
// local currency (London even in pence), so those must not be used as-is.
export function isUsdQuote(quote) {
  return !quote.currency || quote.currency === 'USD';
}

// Which held tickers have a live price behind them, and as of when. Cash and
// CUSIPs are left out: Yahoo never prices them.
export function getPriceStatus(accounts, quoteStatus) {
  const held = [...new Set(accounts
    .flatMap(a => a.holdings.map(h => h.ticker?.toUpperCase().trim()))
    .filter(t => t && isFetchableTicker(t)))];
  const live = held.map(t => quoteStatus[t]).filter(q => q?.status === 'live');
  return {
    held: held.length,
    unpriced: held.filter(t => quoteStatus[t]?.status !== 'live'),
    date: live.map(q => q.date).filter(Boolean).sort().at(-1) || null,
  };
}
