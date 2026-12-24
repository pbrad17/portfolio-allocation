// The proposed changes, rearranged as orders to place: account by account,
// sells before buys. Proposed changes are dollars, so share counts are
// estimates at the price on the row, except when a position is sold in full.

import { getMarketValue, getRealizedGain } from './calculations';
import { isSheltered, taxStatusLabel } from '../data/accountTax';
import { isCashTicker } from './householdPositions';
import { formatCurrency } from './formatting';
import { isManagedAccount } from './ticker';

// Bonds are entered by face amount, and a managed account by its dollar value,
// so a share count would mislead
const CUSIP_RE = /^(?=.*\d)[A-Z0-9]{9}$/;

function toTrade(holding, account, asOf, assumeLongTerm) {
  const change = holding.proposedChange;
  const value = getMarketValue(holding);
  const amount = Math.abs(change);
  const full = change < 0 && value > 0 && amount >= value - 1;
  const gain = isSheltered(account) ? null : getRealizedGain(holding, asOf, assumeLongTerm);
  return {
    id: holding.id,
    side: change < 0 ? 'sell' : 'buy',
    ticker: holding.ticker,
    name: holding.securityName,
    price: holding.price,
    amount,
    full,
    shares: CUSIP_RE.test(holding.ticker) || isManagedAccount(holding) || !(holding.price > 0) ? null
      : full ? holding.quantity : amount / holding.price,
    oversold: change < 0 && amount > value + 1 ? amount - value : 0,
    gain,
    note: holding.note || '',
    noteInPdf: !!holding.noteInPdf,
    gainUnknown: change < 0 && !isSheltered(account) && !gain,
  };
}

const total = (trades, side) => trades.reduce((s, t) => (t.side === side ? s + t.amount : s), 0);

export function getTradeList(accounts, asOf, assumeLongTerm) {
  const listed = accounts.map(account => {
    const trades = account.holdings
      .filter(h => h.proposedChange && !isCashTicker(h.ticker))
      .map(h => toTrade(h, account, asOf, assumeLongTerm))
      .sort((a, b) => (a.side === b.side ? b.amount - a.amount : a.side === 'sell' ? -1 : 1));
    const buys = total(trades, 'buy');
    const sells = total(trades, 'sell');
    const cash = account.holdings.reduce((s, h) => (isCashTicker(h.ticker) ? s + getMarketValue(h) : s), 0);
    // Money market funds can pay for buys, but have to be sold first
    const cashFunds = account.holdings
      .filter(h => h.style === 'Cash' && !isCashTicker(h.ticker) && !h.excluded)
      .reduce((s, h) => s + Math.max(0, getMarketValue(h) + Math.min(0, h.proposedChange || 0)), 0);
    return {
      id: account.id,
      name: account.name,
      taxLabel: taxStatusLabel(account),
      sheltered: isSheltered(account),
      trades, buys, sells,
      cashAfter: cash + sells - buys,
      cashFunds,
    };
  }).filter(a => a.trades.length > 0);

  const sum = key => listed.reduce((s, a) => s + a[key], 0);
  return {
    accounts: listed,
    tradeCount: listed.reduce((n, a) => n + a.trades.length, 0),
    buys: sum('buys'),
    sells: sum('sells'),
  };
}

/** What the trades leave in cash, in words. `short` is a shortage nothing held can cover. */
export function cashLine({ cashAfter, cashFunds }) {
  if (cashAfter >= -1) return { short: false, text: `Cash After ${formatCurrency(cashAfter)}` };
  const need = formatCurrency(-cashAfter);
  if (cashFunds + cashAfter >= -1) return { short: false, text: `Needs ${need} From Cash Funds (${formatCurrency(cashFunds)} Held)` };
  return { short: true, text: `Short ${need} of Cash${cashFunds >= 1 ? ` (${formatCurrency(cashFunds)} in Cash Funds)` : ''}` };
}
