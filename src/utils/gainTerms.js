import { formatCurrency } from './formatting';

export const ASSUMED_NOTE = '* Assumed long-term: no purchase date on file.';

/** ' LT', ' ST', ' LT*' when the date is assumed, or nothing when unknown. */
export const termTag = gain => (gain.term === true ? ` LT${gain.assumed ? '*' : ''}` : gain.term === false ? ' ST' : '');

/** Realized gains by holding period, from getGainSummary (or one side of it). */
export function termSplit({ realizedLT, realizedST, realizedUnknownTerm, realizedAssumedLT }) {
  const assumed = realizedAssumedLT === 0 ? ''
    : Math.abs(realizedLT - realizedAssumedLT) < 0.005 ? ', all assumed' : `, ${formatCurrency(realizedAssumedLT)} of it assumed`;
  return `${formatCurrency(realizedLT)} long-term${assumed} / ${formatCurrency(realizedST)} short-term`
    + (realizedUnknownTerm !== 0 ? ` / ${formatCurrency(realizedUnknownTerm)} unknown term` : '');
}
