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

// A separately managed account the advisor enters as one row ("MUNISMA", "AB
// Muni SMA Account") stands for many securities. Made-up tickers are only
// trusted past five letters, the longest a real US ticker gets.
const SMA_TICKER_RE = /^(?=.{6})(SMA.*|.*SMA)$/;
const SMA_NAME_RE = /\bSMAs?\b(?! solar)|\bseparately managed\b/i;

export function isManagedAccount({ ticker, securityName }) {
  return SMA_TICKER_RE.test(ticker?.toUpperCase().trim() || '') || SMA_NAME_RE.test(securityName || '');
}

// An option: "SPY260116C00500000" (Yahoo), "-SPY260116C500" (Fidelity) or
// "SPY 01/16/2026 500.00 C" (Schwab). Nine characters could be a CUSIP.
const OPTION_RE = /^(?![A-Z0-9]{9}$)-?[A-Z.]{1,6}\d?(\s*\d{6}[CP]\d+(\.\d+)?| \d{1,2}\/\d{1,2}\/\d{2,4} [\d.]+ [CP])$/;

export const isOption = ticker => OPTION_RE.test(ticker?.toUpperCase().trim() || '');
