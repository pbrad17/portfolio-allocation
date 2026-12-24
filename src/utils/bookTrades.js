// Once the trading team has placed the proposed trades, book them: shares are
// added or removed, a position sold in full goes, and the cash moves. A "fill"
// is what actually happened to one trade; it starts as the estimate and the
// advisor corrects it before anything is booked.

import { getMarketValue, hasKnownBasis } from './calculations';
import { formatQuantity } from './formatting';
import { isCashTicker } from './householdPositions';
import { NO_SYMBOL } from './ticker';
import { keepFullSell } from './updateAccounts';

const round = (n, places) => Number(n.toFixed(places));
const isSell = fill => fill.side === 'sell';

// A buy typed on a new row joins the position the account already holds, unless
// that one is being sold or only one of the two is set aside
function existingRow(h, holdings) {
  const symbol = x => (x.ticker || '').trim().toUpperCase();
  if (h.quantity || !symbol(h) || symbol(h) === NO_SYMBOL) return undefined;
  return holdings.find(x => x.quantity > 0 && symbol(x) === symbol(h)
    && !(x.proposedChange < 0) && !x.excluded === !h.excluded);
}

/** One estimated fill per proposed trade, sells first. Cash is never a trade. */
export function getFills(holdings) {
  return holdings.filter(h => h.proposedChange && !isCashTicker(h.ticker)).map(h => {
    const side = h.proposedChange < 0 ? 'sell' : 'buy';
    const amount = Math.abs(h.proposedChange);
    const held = h.quantity || 0;
    const existing = side === 'buy' ? existingRow(h, holdings) : undefined;
    const full = side === 'sell' && amount >= getMarketValue(h) - 1;
    return {
      id: h.id, side, held,
      into: existing?.id, // the row a buy is added to, when not its own
      intoHeld: existing?.quantity,
      ticker: h.ticker,
      name: h.securityName,
      note: h.note || '',
      price: h.price || 0,
      shares: full ? held : h.price > 0 ? amount / h.price : 0,
    };
  }).sort((a, b) => (a.side === b.side ? 0 : isSell(a) ? -1 : 1));
}

// Selling the last of a position, give or take a rounded share count
const closes = fill => isSell(fill) && (fill.held - fill.shares) * fill.price < 1;

/** Why this fill cannot be booked yet, or null. */
export function fillProblem(fill) {
  if (!(fill.shares > 0)) return 'Enter the quantity';
  if (!(fill.price > 0)) return 'Enter the price';
  if (isSell(fill) && fill.shares > fill.held + 0.005) return `Only ${formatQuantity(fill.held)} held`;
  return null;
}

export const closesPosition = fill => !fillProblem(fill) && closes(fill);

/** What the fills do to cash: sells less buys. */
export const cashEffect = fills => fills.reduce((s, f) => s + (isSell(f) ? 1 : -1) * f.shares * f.price, 0);

function applyFill(h, fill, today) {
  const quantity = h.quantity || 0;
  const booked = { ...h, proposedChange: 0, price: h.price > 0 ? h.price : fill.price };
  if (isSell(fill)) {
    const left = quantity - fill.shares;
    return { ...booked, quantity: round(left, 6), costBasis: round((h.costBasis || 0) * (left / quantity), 2) };
  }
  const cost = fill.shares * fill.price;
  const isNew = !quantity;
  return {
    ...booked,
    quantity: round(quantity + fill.shares, 6),
    // An unknown basis stays unknown: the new shares alone would understate it
    costBasis: isNew ? round(cost, 2) : hasKnownBasis(h) ? round(h.costBasis + cost, 2) : h.costBasis,
    acquiredDate: isNew ? today : h.acquiredDate,
  };
}

function join(h, fill, from, today) {
  const noted = [h, from].filter(x => x.note);
  return {
    ...applyFill(h, fill, today),
    proposedChange: h.proposedChange,
    ...(from.note ? { note: noted.map(x => x.note).join('\n'), noteInPdf: noted.every(x => !!x.noteInPdf) } : {}),
  };
}

/** The account's holdings after `fills`. A cash row it has to add has no id. */
export function bookTrades(holdings, fills, { sweep, today }) {
  const fillOf = new Map(fills.map(f => [f.id, f]));
  const after = holdings
    .filter(h => !(fillOf.has(h.id) && (fillOf.get(h.id).into || closes(fillOf.get(h.id)))))
    .map(h => (fillOf.has(h.id) ? applyFill(h, fillOf.get(h.id), today) : h))
    .map(h => fills.filter(f => f.into && f.into === h.id)
      .reduce((row, f) => join(row, f, holdings.find(x => x.id === f.id), today), h));

  const cash = after.find(h => isCashTicker(h.ticker))
    || { ticker: '$$$$', securityName: 'Cash', style: 'Cash', quantity: 0, price: 1, proposedChange: 0, costBasis: 0, acquiredDate: '' };
  const change = cash.proposedChange || 0;
  let left;
  if (sweep) {
    left = -after.reduce((s, h) => (h === cash ? s : s + (h.proposedChange || 0)), 0);
  } else {
    // Typed by hand: take out what offset these trades. The rest is a deposit
    // or withdrawal that has not happened yet.
    const offset = -holdings.reduce((s, h) => (fillOf.has(h.id) ? s + h.proposedChange : s), 0);
    left = change && Math.abs(change - offset) >= 1 ? change - offset : 0;
  }
  const booked = { ...cash, quantity: round(getMarketValue(cash) + cashEffect(fills), 2), price: 1, proposedChange: left || 0 };
  return after.includes(cash) ? after.map(h => (h === cash ? booked : h)) : [booked, ...after];
}

/** Same holdings apart from prices, which a refresh changes on its own? */
export function sameHoldings(a, b) {
  const text = list => JSON.stringify(list, (key, value) => (key === 'price' || key === 'id' ? undefined : value));
  return text(a) === text(b);
}

/** The holdings as they were before booking, at the latest prices. */
export function unbookTrades(before, now) {
  const priceOf = new Map(now.map(h => [h.id, h.price]));
  return before.map(h => (h.price > 0 && !isCashTicker(h.ticker) && priceOf.has(h.id)
    ? keepFullSell(h, { ...h, price: priceOf.get(h.id) }) : h));
}
