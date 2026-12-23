import { describe, it, expect } from 'vitest';
import { repairPrivateNames, classifyImported } from '../../src/utils/sessionLookup';
import { getWashSaleRisks } from '../../src/utils/analytics';

const lot = (securityName, quantity, price, over = {}) => ({
  ticker: 'NO NUMBER', securityName, style: 'Other Alternatives', quantity, price, costBasis: 0, proposedChange: 0, ...over,
});
const acct = (name, ...holdings) => ({ name, holdings });
const names = result => result.accounts.map(a => a.holdings.map(h => h.securityName));

// Files saved before 2026-12-22 can hold several private investments that were
// all given the first one's name.
describe('repairPrivateNames', () => {
  it('gives a lot back its name when its price belongs to one other private investment', () => {
    const result = repairPrivateNames([
      acct('Trust A', lot('FUND ONE LLC', 1000, 1), lot('FUND TWO CORP', 400, 9.66)),
      acct('Trust B', lot('FUND ONE LLC', 2000, 1), lot('FUND ONE LLC', 500, 9.66)),
    ]);
    expect(names(result)).toEqual([['FUND ONE LLC', 'FUND TWO CORP'], ['FUND ONE LLC', 'FUND TWO CORP']]);
    expect(result.notes).toHaveLength(1);
    expect(result.notes[0]).toContain('Trust B');
  });

  it('takes the borrowed name off a lot with no price', () => {
    const result = repairPrivateNames([
      acct('Trust', lot('FUND ONE LLC', 1000, 1)),
      acct('IRA', lot('FUND ONE LLC', 18, 0)),
    ]);
    expect(names(result)[1]).toEqual(['Unidentified Private Investment (18 units)']);
    expect(result.notes[0]).toContain('IRA');
  });

  it.each([
    ['a stale price that matches nothing', [lot('FUND ONE LLC', 1, 1.02), lot('FUND ONE LLC', 1, 1), lot('FUND TWO CORP', 1, 9.66)]],
    ['a round price, which many funds share', [lot('FUND ONE LLC', 1, 1), lot('FUND ONE LLC', 1, 1.02), lot('FUND TWO CORP', 1, 1)]],
    ['a price two other funds share', [lot('FUND ONE LLC', 1, 1), lot('FUND ONE LLC', 1, 9.66), lot('FUND TWO CORP', 1, 9.66), lot('FUND THREE LP', 1, 9.66)]],
    ['a worthless holding under its own name', [lot('FUND ONE LLC', 1, 1), lot('DEAD CO', 18, 0)]],
    ['ordinary tickers', [lot('X', 1, 1, { ticker: 'AAA' }), lot('X', 1, 0, { ticker: 'AAA' })]],
  ])('leaves alone %s', (_l, holdings) => {
    const accounts = [acct('A', ...holdings)];
    expect(repairPrivateNames(accounts)).toEqual({ accounts, notes: [] });
  });
});

describe('"NO NUMBER" never links two private investments', () => {
  it('on import, even with a custom security or lookup stored under that symbol', () => {
    const known = { accounts: [], customSecurities: { 'NO NUMBER': { name: 'FUND ONE LLC' } }, resolvedSecurities: { 'NO NUMBER': { name: 'FUND ONE LLC', style: 'Cash' } } };
    expect(classifyImported(lot('FUND TWO CORP', 1, 9.66, { style: '' }), known))
      .toMatchObject({ securityName: 'FUND TWO CORP', style: 'Other Alternatives' });
  });

  it('in the wash-sale check', () => {
    const at = buyName => [
      { ...acct('Joint', lot('FUND ONE LLC', 100, 1, { costBasis: 500, proposedChange: -100 })), taxStatus: 'taxable' },
      { ...acct('IRA', lot(buyName, 100, 1, { proposedChange: 50 })), taxStatus: 'deferred' },
    ];
    expect(getWashSaleRisks(at('FUND TWO CORP'), '2026-12-22')).toEqual([]);
    expect(getWashSaleRisks(at('Fund One LLC'), '2026-12-22')).toHaveLength(1);
  });
});
