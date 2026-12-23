// Share classes are written BRK/B by Schwab, BRK-B by Yahoo and BRK.B here.
// Only A and B: any other single letter can be an exchange (VOD.L is London).
const SHARE_CLASS_RE = /^([A-Z]{1,5})[/. -]([AB])$/;

export function canonicalTicker(ticker) {
  return ticker.replace(SHARE_CLASS_RE, '$1.$2');
}

export function yahooSymbol(ticker) {
  return ticker.replace(SHARE_CLASS_RE, '$1-$2');
}

// Schwab's symbol for every private investment a third party reports through
// it (there is no CUSIP). It identifies none of them, so their names must.
export const NO_SYMBOL = 'NO NUMBER';
