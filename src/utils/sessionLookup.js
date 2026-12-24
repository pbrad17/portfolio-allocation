// Cross-account autofill source.
//
// A ticker the advisor has already entered somewhere else in the session is
// the best available reference for that security: it carries whatever manual
// corrections were made to the name or style (individual muni bonds keyed by
// CUSIP, funds the static database has misclassified, ADRs renamed after a
// name-drift alert). So an existing session row outranks TICKER_DB in the
// ticker-blur resolve chain.
//
// Only the security-level fields travel: securityName, style, price. Quantity,
// cost basis, acquisition date, and proposed change are position-specific and
// must never be copied from another lot.

import { TICKER_DB } from '../data/tickerDb';
import { STOCK_STYLES } from '../data/stockStyles';
import { regionBucket } from '../data/styleMapping';
import { properName } from './properName';
import { NO_SYMBOL } from './ticker';

/**
 * Find the holding to autofill from.
 *
 * Scans in account order (accounts array order, then holdings order) and
 * returns the first row that both matches the ticker and actually has
 * something to teach — a row carrying the ticker but no name and no style is
 * skipped so the chain can fall through to the database instead of blanking
 * the new row.
 *
 * @param accounts          all session accounts
 * @param ticker            ticker being resolved (case/whitespace insensitive)
 * @param excludeHoldingId  id of the row being edited — never its own source
 * @param securityName      needed only to match a "NO NUMBER" holding
 * @returns { securityName, style, price } or null
 */
export function findSessionHolding(accounts, ticker, excludeHoldingId, securityName) {
  const t = ticker?.toUpperCase().trim();
  if (!t || !Array.isArray(accounts)) return null;

  for (const account of accounts) {
    for (const h of account?.holdings || []) {
      if (excludeHoldingId != null && h.id === excludeHoldingId) continue;
      if (h.ticker?.toUpperCase().trim() !== t) continue;
      if (!h.securityName && !h.style) continue;
      if (t === NO_SYMBOL && h.securityName?.trim().toUpperCase() !== securityName?.trim().toUpperCase()) continue;
      return {
        securityName: h.securityName || '',
        style: h.style || '',
        // 0 means "no price entered yet" — don't propagate it over a
        // database snapshot that at least has a real number.
        price: (h.price || 0) > 0 ? h.price : null,
      };
    }
  }
  return null;
}

/**
 * A REIT is Real Estate, never a stock style. Files saved before the app knew
 * that still carry the old style, so it is put right as they load.
 */
export function correctStyle(holding) {
  const stockStyle = ['Domestic', 'Foreign'].includes(regionBucket(holding.style));
  const isReit = TICKER_DB[holding.ticker?.toUpperCase().trim()]?.style === 'Real Estate'
    || /(?<!\b(ex|non)[ -])\bREIT\b/i.test(holding.securityName || '');
  return stockStyle && isReit ? { ...holding, style: 'Real Estate' } : holding;
}

/** A remembered lookup, cleaned up: the stock may have changed style since. */
export function refreshLookup(ticker, entry) {
  const stale = !entry.override && !entry.verified && entry.style?.startsWith('Domestic');
  return { ...entry, name: properName(entry.name, ticker), style: (stale && STOCK_STYLES[ticker]) || entry.style };
}

/** U.S. stocks held under a style that is no longer current: [{ ticker, from, to }]. */
export function outdatedStockStyles(accounts, resolvedSecurities) {
  const found = {};
  for (const { ticker, style } of accounts.flatMap(a => a.holdings)) {
    const to = STOCK_STYLES[ticker];
    if (!to || !style?.startsWith('Domestic') || resolvedSecurities[ticker]?.override) continue;
    // Coca-Cola's own setting in the built-in list is fine too
    if (![to, TICKER_DB[ticker]?.style].includes(style)) found[ticker] ??= { ticker, from: style, to };
  }
  return Object.values(found);
}

/**
 * Give an imported row the same treatment as a typed ticker: custom security,
 * then a row already in the session, then an accepted override, then an
 * earlier lookup. A custodian file knows none of these, so without this a
 * refreshed export would undo the advisor's corrections.
 *
 * A style that differs from the static database came from the file itself
 * (this app's own export) and is kept. Only name and style ever change.
 */
export function classifyImported(row, { accounts, customSecurities, resolvedSecurities }) {
  const holding = correctStyle(row);
  const t = holding.ticker?.toUpperCase().trim();
  if (!t || (holding.style && holding.style !== TICKER_DB[t]?.style)) return holding;

  // One custom security or lookup cannot speak for every private investment
  const shared = t === NO_SYMBOL;
  const custom = !shared && customSecurities[t];
  if (custom) return { ...holding, securityName: custom.name || holding.securityName, style: `Custom: ${t}` };

  const resolved = !shared && resolvedSecurities[t];
  const match = findSessionHolding(accounts, t, null, holding.securityName)
    || (resolved && (resolved.override || !TICKER_DB[t])
      ? { securityName: resolved.name, style: resolved.style } : null);
  if (!match) return shared ? { ...holding, style: /\bprivate equity\b/i.test(holding.securityName) ? 'Private Equity' : 'Other Alternatives' } : holding;
  return correctStyle({
    ...holding,
    securityName: properName(match.securityName, t) || holding.securityName,
    style: match.style || holding.style,
  });
}

/**
 * A fresh custodian file knows nothing of what the advisor excluded from the
 * allocation or wrote beside a holding, so replacing the accounts keeps both:
 * same account name, same security. `lost` lists the ones that found no match.
 */
export function carryExclusions(imported, previous) {
  const clean = text => (text || '').trim().toUpperCase();
  const keyOf = (account, h) => {
    const t = clean(h.ticker);
    return JSON.stringify([clean(account.name), t, t && t !== NO_SYMBOL ? '' : clean(h.securityName)]);
  };
  const marks = new Map();
  const lost = new Map();
  for (const a of previous) {
    for (const h of a.holdings) {
      if (!(h.excluded || h.note) || !(h.ticker || h.securityName)) continue;
      const key = keyOf(a, h);
      const other = marks.get(key); // another lot of the same security
      const both = other?.note && h.note && other.note !== h.note;
      const note = both ? `${other.note}; ${h.note}` : h.note || other?.note;
      const noteInPdf = both ? other.noteInPdf && h.noteInPdf : (h.note ? h : other)?.noteInPdf;
      const asideOrder = h.asideOrder ?? other?.asideOrder;
      marks.set(key, {
        ...(h.excluded || other?.excluded ? { excluded: true } : {}),
        ...(note ? { note } : {}),
        ...(noteInPdf ? { noteInPdf: true } : {}),
        ...(asideOrder != null ? { asideOrder } : {}),
      });
      lost.set(key, `${h.ticker || h.securityName} in ${a.name}${note ? ` (note: ${note})` : ''}`);
    }
  }
  const accounts = imported.map(a => ({
    ...a,
    holdings: a.holdings.map(h => {
      const key = keyOf(a, h);
      if (!marks.has(key)) return h;
      lost.delete(key);
      return { ...h, ...marks.get(key) };
    }),
  }));
  return { accounts, lost: [...lost.values()] };
}

/**
 * Before 2026-12-22 an import gave every "NO NUMBER" holding the name of the
 * first one in the session, and files saved then still carry it. The price is
 * the only clue left: an exact match with one other private investment names
 * the lot. A lot with no price cannot be named, so it stops borrowing one.
 * Round prices prove nothing, since many private funds sit at $1.00.
 */
export function repairPrivateNames(accounts) {
  const nameOf = h => h.securityName?.trim().toUpperCase() || '';
  const lots = accounts.flatMap(a => a.holdings || [])
    .filter(h => h.ticker?.toUpperCase().trim() === NO_SYMBOL && nameOf(h));
  const notes = [];

  const repaired = accounts.map(account => ({
    ...account,
    holdings: (account.holdings || []).map(h => {
      if (!lots.includes(h)) return h;
      const price = h.price || 0;
      const pricedElsewhere = lots.some(l => nameOf(l) === nameOf(h) && l.price > 0 && l.price !== price);
      if (!pricedElsewhere) return h;

      let securityName;
      if (price === 0) {
        securityName = `Unidentified Private Investment (${h.quantity || 0} units)`;
        notes.push(`${account.name}: ${h.quantity || 0} units with no price were saved as ${h.securityName}, probably by mistake. Please enter the right name.`);
      } else {
        const others = lots.filter(l => l.price === price && nameOf(l) !== nameOf(h));
        if (Number.isInteger(price) || new Set(others.map(nameOf)).size !== 1) return h;
        securityName = others[0].securityName;
        notes.push(`${account.name}: ${h.quantity} units at $${price} were saved as ${h.securityName}. The price matches ${securityName}, so they now carry that name.`);
      }
      return { ...h, securityName };
    }),
  }));
  return { accounts: repaired, notes };
}
