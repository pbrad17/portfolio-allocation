import { describe, it, expect } from 'vitest';
import { keepFullSell, matchAccounts, mergeHoldings } from '../../src/utils/updateAccounts';

let id = 0;
const h = (ticker, quantity, price, over = {}) => ({
  id: ++id, ticker, securityName: `${ticker} Fund`, style: 'Domestic Large Blend', quantity, price,
  costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});
const row = (ticker, quantity, price, over = {}) => { const { id: _id, ...rest } = h(ticker, quantity, price, over); return rest; };

describe('mergeHoldings', () => {
  it('takes quantity, price and basis from the file and keeps the advisor\'s work', () => {
    const old = h('VTI', 100, 300, { securityName: 'My Name', style: 'Real Estate', excluded: true, acquiredDate: '2020-01-02', proposedChange: -5000, costBasis: 10000 });
    const { holdings } = mergeHoldings([old], [row('VTI', 104, 310, { securityName: 'VANGUARD', costBasis: 11200 })]);
    expect(holdings).toEqual([{ ...old, quantity: 104, price: 310, costBasis: 11200 }]);
  });

  it('keeps the order, adds what is new at the end and names what is gone', () => {
    const { holdings, added, removed, updated } = mergeHoldings(
      [h('A', 1, 10), h('SOLD', 5, 10), h('B', 1, 10)], [row('NEW', 1, 5), row('B', 2, 10), row('A', 1, 11)]);
    expect(holdings.map(x => x.ticker)).toEqual(['A', 'B', 'NEW']);
    expect([updated, added.map(x => x.ticker), removed.map(x => x.ticker)]).toEqual([2, ['NEW'], ['SOLD']]);
  });

  it('keeps an idea that is not bought yet', () => {
    const { holdings, removed } = mergeHoldings([h('IDEA', 0, 50, { proposedChange: 9000 })], [row('A', 1, 10)]);
    expect(holdings.map(x => x.ticker)).toEqual(['IDEA', 'A']);
    expect(removed).toEqual([]);
  });

  it('keeps an old basis only while the share count is the same', () => {
    const basis = quantity => mergeHoldings([h('A', 10, 10, { costBasis: 80 })], [row('A', quantity, 12)]).holdings[0].costBasis;
    expect(basis(10)).toBe(80);
    expect(basis(11)).toBe(0);
  });

  it('leaves the file rows as they were, so the preview can be drawn again', () => {
    const file = [row('A', 1, 10)];
    mergeHoldings([h('A', 2, 10)], file);
    expect(file).toHaveLength(1);
  });

  it('keeps the last price when the file has none', () => {
    expect(mergeHoldings([h('A', 10, 10)], [row('A', 10, 0)]).holdings[0].price).toBe(10);
  });

  it('a full sell stays a full sell, a partial one stays as typed', () => {
    const changes = mergeHoldings([h('A', 10, 10, { proposedChange: -100 }), h('B', 10, 10, { proposedChange: -40 })],
      [row('A', 10, 12), row('B', 10, 12)]).holdings.map(x => x.proposedChange);
    expect(changes).toEqual([-120, -40]);
  });

  it('tells private investments apart by name, then by units when he renamed one', () => {
    const old = [h('NO NUMBER', 50, 1, { securityName: 'Atlas Point' }), h('NO NUMBER', 77.5, 9, { securityName: 'Renamed By Hand', style: 'Hedge Funds' })];
    const { holdings, added, removed } = mergeHoldings(old, [
      row('NO NUMBER', 77.5, 10, { securityName: 'MONROE CAP' }), row('NO NUMBER', 60, 1, { securityName: 'ATLAS POINT' })]);
    expect(holdings.map(x => [x.securityName, x.quantity, x.price])).toEqual([['Atlas Point', 60, 1], ['Renamed By Hand', 77.5, 10]]);
    expect([added, removed]).toEqual([[], []]);
  });

  it('pairs lots of one security and gives an extra lot the same treatment', () => {
    const { holdings } = mergeHoldings([h('A', 1, 10, { style: 'Cash', excluded: true })], [row('A', 2, 10), row('A', 3, 10)]);
    expect(holdings.map(x => [x.quantity, x.style, x.excluded])).toEqual([[2, 'Cash', true], [3, 'Cash', true]]);
  });

  it('updates a managed account kept as one row instead of listing its bonds', () => {
    const sma = h('MUNISMA', 1000, 1, { securityName: 'AB Muni SMA Account', style: 'Municipal Bonds', costBasis: 900 });
    const file = [row('$$$$', 50, 1), row('13063DGB8', 5, 100, { costBasis: 490 }), row('64966QCB8', 6, 100, { costBasis: 610 })];
    expect(mergeHoldings([sma], file).holdings).toEqual([{ ...sma, quantity: 1150, costBasis: 1150 }]);
    // With its own cash row, cash stays out of the managed row
    const both = mergeHoldings([h('$$$$', 10, 1), sma], file).holdings;
    expect(both.map(x => x.quantity)).toEqual([50, 1100]);
  });
});

describe('matchAccounts', () => {
  const acct = (n, name, ...tickers) => ({ id: n, name, holdings: tickers.map(t => h(t, 1, 1)) });
  const existing = [
    acct(1, 'Angie - Schwab Rev Trust *6561', 'A', 'B', 'C'),
    acct(2, 'Jay - Schwab Rev Trust *8768 (130/30)', 'D', 'E'),
    acct(3, 'Joint', 'F'),
  ];
  it.each([
    ['the same name', acct(0, 'joint', 'Z'), 3],
    ['the account number', acct(0, 'Trust ...561', 'Z'), 1],
    ['a longer number ending the same', acct(0, 'XXXX-8768', 'Z'), 2],
    ['the holdings, when the name says nothing', acct(0, 'Sheet1', 'A', 'B', 'Q'), 1],
    ['the holdings, when the only number is a date', acct(0, 'Positions 12-22-2026', 'D', 'E'), 2],
    ['nothing', acct(0, 'Sheet1', 'X', 'Y'), null],
    ['a different number, even with the same holdings', acct(0, 'IRA ...999', 'A', 'B', 'C'), null],
  ])('goes by %s', (_n, file, expected) => expect(matchAccounts([file], existing)).toEqual([expected]));

  it.each([
    ['a full number above the holdings', 'Positions for Single Account 12346561 as of 12/22/2026 $8,768.00', 1],
    ['a full number in the file name', 'Positions_Acct_12348768_122226.055738PM_ET.csv', 2],
    ['a number that is not in the session, whatever it holds', 'Account 55554444', null],
    ['no number, only a date and time, so by holdings', 'Positions_Acct_126561.055738PM_ET.csv 12/22/2026', 2],
  ])('reads %s', (_n, source, expected) => {
    expect(matchAccounts([{ ...acct(0, 'Positions Acct', 'D', 'E'), source }], existing)).toEqual([expected]);
  });

  it('never sends two files to one account', () => {
    expect(matchAccounts([acct(0, 'Sheet1', 'A', 'B', 'C'), acct(0, 'Trust ...6561', 'A')], existing)).toEqual([null, 1]);
  });

  it('does not guess between two accounts that fit equally well', () => {
    expect(matchAccounts([acct(0, 'Sheet1', 'A')], [acct(1, 'One', 'A'), acct(2, 'Two', 'A')])).toEqual([null]);
  });
});

it('keepFullSell leaves buys and oversells alone', () => {
  expect(keepFullSell(h('A', 10, 10, { proposedChange: 100 }), h('A', 10, 12, { proposedChange: 100 })).proposedChange).toBe(100);
  expect(keepFullSell(h('A', 10, 10, { proposedChange: -500 }), h('A', 10, 12, { proposedChange: -500 })).proposedChange).toBe(-500);
});
