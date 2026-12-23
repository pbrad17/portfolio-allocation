// Refresh accounts already in the session from a newer custodian file.
//
// The file is right about what is held: quantity, price and cost basis. The
// session is right about everything the advisor did: names, styles, exclusions,
// proposed trades, order, and the account's own settings.

import { getMarketValue } from './calculations';
import { isCashTicker } from './householdPositions';
import { NO_SYMBOL, isManagedAccount } from './ticker';

const clean = text => (text || '').trim().toUpperCase();
const isShared = h => !clean(h.ticker) || clean(h.ticker) === NO_SYMBOL;
const keyOf = h => (isCashTicker(clean(h.ticker)) ? '$$$$' : isShared(h) ? `name:${clean(h.securityName)}` : clean(h.ticker));

/** "Sell All" is stored in dollars, so it has to follow the position's value. */
export function keepFullSell(before, after) {
  const value = getMarketValue(before);
  const full = value > 0 && Math.abs(before.proposedChange + value) <= 1;
  return full ? { ...after, proposedChange: -getMarketValue(after) } : after;
}

function refresh(old, row) {
  return keepFullSell(old, {
    ...old,
    securityName: old.securityName || row.securityName,
    style: old.style || row.style,
    quantity: row.quantity,
    price: row.price > 0 ? row.price : old.price,
    // An old total basis says nothing about a different number of shares
    costBasis: row.costBasis > 0 ? row.costBasis : row.quantity === old.quantity ? old.costBasis : 0,
    acquiredDate: row.acquiredDate || old.acquiredDate,
  });
}

// A managed account entered as one row stands for everything in the file, or
// everything but cash when the session has a cash row of its own
function asManagedRow(existing, rows) {
  const held = existing.filter(h => !isCashTicker(h.ticker) && h.quantity);
  const [sma] = held;
  if (held.length !== 1 || !isManagedAccount(sma) || rows.some(r => keyOf(r) === keyOf(sma))) return rows;
  const ownCash = existing.some(h => isCashTicker(h.ticker));
  const inside = rows.filter(r => !ownCash || !isCashTicker(r.ticker));
  if (inside.length === 0) return rows;
  const basisOf = r => (isCashTicker(r.ticker) ? getMarketValue(r) : r.costBasis);
  const price = sma.price > 0 ? sma.price : 1;
  return [...rows.filter(r => !inside.includes(r)), {
    ...sma,
    price,
    quantity: inside.reduce((s, r) => s + getMarketValue(r), 0) / price,
    costBasis: inside.every(r => basisOf(r) > 0) ? inside.reduce((s, r) => s + basisOf(r), 0) : 0,
  }];
}

/** @returns { holdings, updated (count), added, removed } */
export function mergeHoldings(existing, fileRows) {
  const left = [...asManagedRow(existing, fileRows)];
  const take = (test) => {
    const i = left.findIndex(test);
    return i < 0 ? null : left.splice(i, 1)[0];
  };
  const matches = new Map();
  for (const h of existing) {
    const row = keyOf(h) !== 'name:' && take(r => keyOf(r) === keyOf(h));
    if (row) matches.set(h, row);
  }
  // A private investment renamed by hand still has the same number of units
  for (const h of existing) {
    if (matches.has(h) || !isShared(h) || !h.quantity) continue;
    const row = take(r => isShared(r) && r.quantity === h.quantity);
    if (row) matches.set(h, row);
  }

  const removed = existing.filter(h => !matches.has(h) && h.quantity);
  const kept = existing
    .filter(h => matches.has(h) || (!h.quantity && (h.ticker || h.securityName)))
    .map(h => (matches.has(h) ? refresh(h, matches.get(h)) : h));
  const added = left.map(row => {
    const lot = existing.find(h => keyOf(h) === keyOf(row));
    return lot ? { ...row, securityName: lot.securityName, style: lot.style, ...(lot.excluded ? { excluded: true } : {}) } : row;
  });
  return { holdings: [...kept, ...added], updated: matches.size, added, removed };
}

// "*6561", "...561", "XXXX-8768", a full number; not a bare "(130/30)", a
// date, a "122226.055738PM" file stamp or a dollar amount
const NOT_ACCOUNT_RE = /\b(\d{6,8}\.\d{4,6} ?[AP]M|\d{1,2}[-./]\d{1,2}[-./]\d{2,4}|\d{4}[-./]\d{1,2}[-./]\d{1,2})\b|\$ ?[\d,.]+/gi;
const numbersIn = text => [...(text || '').replace(/_/g, ' ').replace(NOT_ACCOUNT_RE, ' ').matchAll(/(?<=[*.x#-]\s?)\d{3,}|\d{4,}/gi)].map(m => m[0]);
const fileNumbers = file => numbersIn(`${file.name} ${file.source || ''}`);
const sameEnding = (a, b) => a.endsWith(b) || b.endsWith(a);

/**
 * The session account each file account belongs to (its id), or null for a new
 * one: by name, then account number, then by what it holds. Only a suggestion;
 * the advisor sees it and can change it before anything lands.
 */
export function matchAccounts(files, existing) {
  const result = files.map(() => null);
  const pass = (score) => files.forEach((file, i) => {
    if (result[i] !== null) return;
    const ranked = existing.filter(a => !result.includes(a.id))
      .map(a => ({ id: a.id, score: score(file, a) }))
      .filter(m => m.score > 0).sort((a, b) => b.score - a.score);
    if (ranked.length === 1 || ranked[0]?.score > ranked[1]?.score) result[i] = ranked[0].id;
  });
  pass((file, a) => (clean(file.name) === clean(a.name) ? 1 : 0));
  pass((file, a) => (fileNumbers(file).some(n => numbersIn(a.name).some(m => sameEnding(n, m))) ? 1 : 0));
  pass((file, a) => {
    if (fileNumbers(file).length && numbersIn(a.name).length) return 0;
    const mine = new Set(a.holdings.filter(h => !isCashTicker(h.ticker)).map(keyOf));
    const theirs = new Set(file.holdings.filter(h => !isCashTicker(h.ticker)).map(keyOf));
    const shared = [...theirs].filter(k => mine.has(k)).length;
    const overlap = shared / Math.max(mine.size, theirs.size, 1);
    return overlap >= 0.5 ? overlap : 0;
  });
  return result;
}
