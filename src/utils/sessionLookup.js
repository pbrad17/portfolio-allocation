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

  const custom = customSecurities[t];
  if (custom) return { ...holding, securityName: custom.name || holding.securityName, style: `Custom: ${t}` };

  const resolved = resolvedSecurities[t];
  const match = findSessionHolding(accounts, t, null, holding.securityName)
    || (resolved && (resolved.override || !TICKER_DB[t])
      ? { securityName: resolved.name, style: resolved.style } : null);
  if (!match) return t === NO_SYMBOL ? { ...holding, style: 'Other Alternatives' } : holding;
  return correctStyle({
    ...holding,
    securityName: properName(match.securityName, t) || holding.securityName,
    style: match.style || holding.style,
  });
}
