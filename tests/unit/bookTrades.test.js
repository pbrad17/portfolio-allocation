import { describe, it, expect } from 'vitest';
import { bookTrades, cashEffect, fillProblem, getFills, unbookTrades, sameHoldings } from '../../src/utils/bookTrades';

const h = (id, ticker, quantity, price, over = {}) => ({
  id, ticker, securityName: `${ticker} Fund`, style: 'Domestic Large Blend', quantity, price,
  costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});
const cash = (amount, over = {}) => h(9, '$$$$', amount, 1, { securityName: 'Cash', style: 'Cash', ...over });
const TODAY = '2026-12-24';
const book = (holdings, edit = f => f, sweep = false) => bookTrades(holdings, getFills(holdings).map(edit).filter(Boolean), { sweep, today: TODAY });
const row = (holdings, ticker) => holdings.find(x => x.ticker === ticker);

describe('getFills', () => {
  it('fills in the proposed quantity and price, sells first, never the cash row', () => {
    const fills = getFills([cash(0, { proposedChange: 2000 }), h(1, 'BUY', 0, 50, { proposedChange: 1000 }), h(2, 'SELL', 100, 30, { proposedChange: -3000 }), h(3, 'KEEP', 1, 1)]);
    expect(fills.map(f => [f.ticker, f.side, f.shares, f.price])).toEqual([['SELL', 'sell', 100, 30], ['BUY', 'buy', 20, 50]]);
  });
  it('never offers to sell more than is held', () => {
    expect(getFills([h(1, 'A', 10, 10, { proposedChange: -500 })])[0].shares).toBe(10);
  });
});

describe('fillProblem', () => {
  const [sell] = getFills([h(1, 'A', 10, 10, { proposedChange: -50 })]);
  it('accepts a complete fill and explains an incomplete or impossible one', () => {
    expect(fillProblem(sell)).toBeNull();
    expect(fillProblem({ ...sell, price: 0 })).toMatch(/price/i);
    expect(fillProblem({ ...sell, shares: 0 })).toMatch(/quantity/i);
    expect(fillProblem({ ...sell, shares: 11 })).toMatch(/10\.00 held/);
  });
});

describe('bookTrades', () => {
  it('removes a position sold in full and books the cash', () => {
    const after = book([cash(500), h(1, 'A', 33.333, 10, { proposedChange: -333.33 }), h(2, 'B', 5, 10)]);
    expect(after.map(x => x.ticker)).toEqual(['$$$$', 'B']);
    expect(row(after, '$$$$').quantity).toBe(833.33);
  });

  it('takes sold shares off, with the same share of the cost basis', () => {
    const a = row(book([cash(0), h(1, 'A', 100, 10, { proposedChange: -250, costBasis: 800, acquiredDate: '2020-01-02' })]), 'A');
    expect(a).toMatchObject({ quantity: 75, costBasis: 600, acquiredDate: '2020-01-02', proposedChange: 0 });
  });

  it('adds bought shares and their cost, and spends the cash', () => {
    const after = book([cash(1000), h(1, 'A', 10, 50, { proposedChange: 500, costBasis: 300, acquiredDate: '2020-01-02' })]);
    expect(row(after, 'A')).toMatchObject({ quantity: 20, costBasis: 800, acquiredDate: '2020-01-02' });
    expect(row(after, '$$$$').quantity).toBe(500);
  });

  it('gives a new position its cost and today as the purchase date', () => {
    expect(row(book([cash(1000), h(1, 'NEW', 0, 50, { proposedChange: 500 })]), 'NEW'))
      .toMatchObject({ quantity: 10, costBasis: 500, acquiredDate: TODAY });
  });

  it('keeps an unknown cost basis unknown when adding to it', () => {
    expect(row(book([cash(1000), h(1, 'A', 10, 50, { proposedChange: 500 })]), 'A')).toMatchObject({ quantity: 20, costBasis: 0, acquiredDate: '' });
  });

  it('uses the actual fill for shares, cash and basis, but leaves the live price', () => {
    const after = book([cash(1000), h(1, 'NEW', 0, 50, { proposedChange: 500 })], f => ({ ...f, shares: 9, price: 51 }));
    expect(row(after, 'NEW')).toMatchObject({ quantity: 9, price: 50, costBasis: 459, proposedChange: 0 });
    expect(row(after, '$$$$').quantity).toBe(541);
  });

  it('takes the fill price for a row that has none', () => {
    expect(row(book([cash(1000), h(1, 'NEW', 0, 0, { proposedChange: 500 })], f => ({ ...f, shares: 10, price: 50 })), 'NEW').price).toBe(50);
  });

  it('adds a cash row when there is none', () => {
    const after = book([h(1, 'A', 100, 10, { proposedChange: -250 })]);
    expect(after[0]).toMatchObject({ ticker: '$$$$', style: 'Cash', quantity: 250, price: 1 });
    expect(after[0].id).toBeUndefined();
  });

  it('handles cash saved as 1 x balance, and lets cash go negative rather than hide it', () => {
    const c = row(book([h(9, '$$$$', 1, 300), h(1, 'A', 1, 50, { proposedChange: 500 })]), '$$$$');
    expect(c).toMatchObject({ quantity: -200, price: 1 });
  });

  it('leaves trades that were not booked, and the sweep still offsets them', () => {
    const start = [cash(100, { proposedChange: -500 }), h(1, 'A', 10, 100, { proposedChange: -500 }), h(2, 'B', 0, 10, { proposedChange: 1000 })];
    const after = book(start, f => (f.ticker === 'A' ? f : null), true);
    expect(row(after, 'B')).toBe(start[2]);
    expect(row(after, '$$$$')).toMatchObject({ quantity: 600, proposedChange: -1000 });
  });

  it('clears a cash change typed by hand to offset the trades, and keeps the rest as a withdrawal', () => {
    const start = change => [cash(0, { proposedChange: change }), h(1, 'A', 100, 10, { proposedChange: -1000 })];
    const filled = f => ({ ...f, price: 9.9 });
    expect(row(book(start(1000), filled), '$$$$')).toMatchObject({ quantity: 990, proposedChange: 0 });
    expect(row(book(start(400)), '$$$$')).toMatchObject({ quantity: 1000, proposedChange: -600 });
    expect(row(book(start(0)), '$$$$').proposedChange).toBe(0);
  });

  it('leaves the account worth what was proposed when filled as estimated', () => {
    const start = [cash(1000), h(1, 'A', 77.123, 13.37, { proposedChange: -400 }), h(2, 'B', 3, 99.99, { proposedChange: 700 })];
    const value = list => list.reduce((s, x) => s + x.quantity * x.price, 0);
    const after = book(start);
    expect(value(after)).toBeCloseTo(value(start), 2);
    expect(row(after, 'A').quantity * 13.37).toBeCloseTo(77.123 * 13.37 - 400, 2);
    expect(cashEffect(getFills(start))).toBeCloseTo(-300, 6);
  });
});

describe('a buy typed on its own row', () => {
  const held = over => h(1, 'A', 100, 10, { costBasis: 800, acquiredDate: '2020-01-02', ...over });
  const extra = over => h(2, 'A', 0, 10, { proposedChange: 500, ...over });

  it('joins the position already held', () => {
    const after = book([cash(1000), held(), extra()]);
    expect(after.map(x => x.id)).toEqual([9, 1]);
    expect(row(after, 'A')).toMatchObject({ quantity: 150, costBasis: 1300, acquiredDate: '2020-01-02', proposedChange: 0 });
    expect(row(after, '$$$$').quantity).toBe(500);
  });

  it('leaves another trade on that position proposed when it was not placed', () => {
    const after = book([held({ proposedChange: 200 }), extra()], f => (f.id === 2 ? f : null));
    expect(row(after, 'A')).toMatchObject({ quantity: 150, proposedChange: 200 });
  });

  it('brings its note along without printing a private one', () => {
    const joined = (a, b) => row(book([held(a), extra(b)]), 'A');
    expect(joined({}, { note: 'New money' })).toMatchObject({ note: 'New money', noteInPdf: false });
    expect(joined({ note: 'Core', noteInPdf: true }, { note: 'Private' })).toMatchObject({ note: 'Core\nPrivate', noteInPdf: false });
    expect(joined({ note: 'Core', noteInPdf: true }, {})).toMatchObject({ note: 'Core', noteInPdf: true });
  });

  it('stays its own row when only one is set aside, the other is being sold, or the symbol is shared', () => {
    const rows = (a, b) => book([cash(0), held(a), extra(b)]).length;
    expect(rows({ excluded: true }, {})).toBe(3);
    expect(rows({ proposedChange: -100 }, {})).toBe(3);
    expect(rows({ ticker: 'NO NUMBER' }, { ticker: 'NO NUMBER' })).toBe(3);
  });
});

describe('undo', () => {
  const before = [cash(0), h(1, 'GONE', 1, 10, { proposedChange: -10 }), h(2, 'A', 10, 10, { proposedChange: -50 })];
  it('puts the holdings back, at any newer price', () => {
    const now = book(before).map(x => (x.ticker === 'A' ? { ...x, price: 11 } : x));
    const back = unbookTrades(before, now);
    expect(back.map(x => [x.ticker, x.quantity, x.price, x.proposedChange])).toEqual([['$$$$', 0, 1, 0], ['GONE', 1, 10, -10], ['A', 10, 11, -50]]);
  });
  it('knows a price refresh from a real edit', () => {
    const after = book(before);
    expect(sameHoldings(after, after.map(x => ({ ...x, id: 5, price: 3 })))).toBe(true);
    expect(sameHoldings(after, after.map(x => ({ ...x, quantity: 3 })))).toBe(false);
  });
});
