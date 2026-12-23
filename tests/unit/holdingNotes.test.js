import { describe, it, expect } from 'vitest';
import { getExcluded, getGainSummary, getRealizedGain } from '../../src/utils/calculations.js';
import { carryExclusions } from '../../src/utils/sessionLookup.js';
import { getTradeList } from '../../src/utils/tradeList.js';
import { mergeHoldings } from '../../src/utils/updateAccounts.js';
import { termSplit, termTag } from '../../src/utils/gainTerms.js';

const h = (ticker, over = {}) => ({
  ticker, securityName: ticker, style: 'Cash', quantity: 100, price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});

describe('notes on holdings', () => {
  it('reach the Set Aside table and the trade list', () => {
    const accounts = [{ id: 1, name: 'Trust', holdings: [
      h('SNSXX', { excluded: true, note: 'Vacation Fund', noteInPdf: true }), h('VTI', { proposedChange: -50, note: 'Too concentrated' }),
    ] }];
    expect(getExcluded(accounts)[0]).toMatchObject({ note: 'Vacation Fund', noteInPdf: true });
    expect(getTradeList(accounts, '2026-07-30').accounts[0].trades[0]).toMatchObject({ note: 'Too concentrated', noteInPdf: false });
  });

  it('survive updating the account from a newer file', () => {
    const { holdings } = mergeHoldings([h('VTI', { note: 'Core', noteInPdf: true })], [h('VTI', { quantity: 120 })]);
    expect(holdings[0]).toMatchObject({ quantity: 120, note: 'Core', noteInPdf: true });
  });

  it('survive a Replace import, and are repeated back when the holding is gone', () => {
    const previous = [{ name: 'Trust', holdings: [h('VTI', { note: 'Core' }), h('SNSXX', { excluded: true, note: 'Vacation Fund', noteInPdf: true, asideOrder: 1 })] }];
    const same = carryExclusions([{ name: 'Trust', holdings: [h('VTI'), h('SNSXX')] }], previous);
    expect(same.accounts[0].holdings[0]).toMatchObject({ note: 'Core' });
    expect(same.accounts[0].holdings[0].excluded).toBeFalsy();
    expect(same.accounts[0].holdings[1]).toMatchObject({ excluded: true, note: 'Vacation Fund', noteInPdf: true, asideOrder: 1 });
    expect(carryExclusions([{ name: 'Trust', holdings: [] }], previous).lost)
      .toEqual(['VTI in Trust (note: Core)', 'SNSXX in Trust (note: Vacation Fund)']);
  });

  it('never make a private note public when two lots of one security are combined', () => {
    const previous = [{ name: 'T', holdings: [h('VTI', { note: 'Private', excluded: true }), h('VTI', { note: 'Public', noteInPdf: true })] }];
    const [row] = carryExclusions([{ name: 'T', holdings: [h('VTI')] }], previous).accounts[0].holdings;
    expect(row).toMatchObject({ note: 'Private; Public', excluded: true });
    expect(row.noteInPdf).toBeFalsy();
  });
});

describe('Set Aside order', () => {
  it('follows the advisor, with anything set aside since at the end', () => {
    const accounts = [
      { id: 1, name: 'A', holdings: [h('NEW', { excluded: true }), h('SWTXX', { excluded: true, asideOrder: 0 }), h('SNSXX', { excluded: true, asideOrder: 2 })] },
      { id: 2, name: 'B', holdings: [h('SWTXX', { excluded: true, asideOrder: 1 })] },
    ];
    expect(getExcluded(accounts).map(r => `${r.ticker} ${r.account}`)).toEqual(['SWTXX A', 'SWTXX B', 'SNSXX A', 'NEW A']);
  });
});

describe('treating holdings without a purchase date as long-term', () => {
  const sell = acquiredDate => h('VTI', { quantity: 100, price: 10, costBasis: 400, proposedChange: -1000, acquiredDate });
  const accounts = [{ id: 1, name: 'Joint', taxStatus: 'taxable', holdings: [sell(''), sell('2026-06-01'), sell('2020-01-01')] }];

  it('fills in blank dates only: a recent purchase is still short-term', () => {
    expect(getRealizedGain(sell(''), '2026-07-30', true)).toMatchObject({ term: true, assumed: true });
    expect(getRealizedGain(sell('2026-06-01'), '2026-07-30', true)).toMatchObject({ term: false, assumed: false });
    expect(getRealizedGain(sell('2020-01-01'), '2026-07-30', true)).toMatchObject({ term: true, assumed: false });
  });

  it('is off unless asked for', () => {
    expect(getRealizedGain(sell(''), '2026-07-30')).toMatchObject({ term: null, assumed: false });
    expect(getGainSummary(accounts, '2026-07-30').taxable).toMatchObject({ realizedLT: 600, realizedST: 600, realizedUnknownTerm: 600, realizedAssumedLT: 0 });
  });

  it('says how much of the long-term gain is assumed', () => {
    const { taxable } = getGainSummary(accounts, '2026-07-30', true);
    expect(taxable).toMatchObject({ realizedLT: 1200, realizedST: 600, realizedUnknownTerm: 0, realizedAssumedLT: 600 });
    expect(termSplit(taxable)).toBe('$1,200 long-term, $600 of it assumed / $600 short-term');
    expect(termSplit(getGainSummary(accounts, '2026-07-30').taxable)).toBe('$600 long-term / $600 short-term / $600 unknown term');
    expect([true, false, null].map(term => termTag({ term }))).toEqual([' LT', ' ST', '']);
    expect(termTag({ term: true, assumed: true })).toBe(' LT*');
  });

  it('reaches the trade list', () => {
    expect(getTradeList(accounts, '2026-07-30', true).accounts[0].trades[0].gain.assumed).toBe(true);
  });
});
