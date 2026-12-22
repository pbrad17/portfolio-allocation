import { describe, it, expect } from 'vitest';
import { getTradeList } from '../../src/utils/tradeList';
import { exportTradesToCsv, parseCsv } from '../../src/utils/csv';

const h = (over = {}) => ({ id: 1, ticker: 'VTI', securityName: 'Vanguard Total', style: 'Domestic Large Blend', quantity: 100, price: 300, costBasis: 20000, acquiredDate: '2020-01-02', proposedChange: 0, ...over });
const cash = (amount, proposedChange = 0) => h({ id: 9, ticker: '$$$$', securityName: 'Cash', style: 'Cash', quantity: amount, price: 1, costBasis: 0, proposedChange });
const account = (holdings, over = {}) => ({ id: 1, name: 'Joint Brokerage', managed: true, taxStatus: 'taxable', holdings, ...over });
const only = (...holdings) => getTradeList([account(holdings)], '2026-12-21').accounts[0];

describe('getTradeList', () => {
  it('lists sells before buys, largest first, and skips untouched rows', () => {
    const { trades } = only(
      h({ id: 1, ticker: 'BUYS', proposedChange: 500 }), h({ id: 2, ticker: 'KEEP' }),
      h({ id: 3, ticker: 'SELLS', proposedChange: -600 }), h({ id: 4, ticker: 'SELLL', proposedChange: -900 }));
    expect(trades.map(t => t.ticker)).toEqual(['SELLL', 'SELLS', 'BUYS']);
  });

  it('turns dollars into shares', () => {
    expect(only(h({ proposedChange: -3000 })).trades[0]).toMatchObject({ side: 'sell', amount: 3000, shares: 10, full: false });
  });

  it('uses the exact share count for a full liquidation', () => {
    const t = only(h({ quantity: 33.333, price: 300.01, proposedChange: -10000 })).trades[0];
    expect(t).toMatchObject({ full: true, shares: 33.333 });
  });

  it('gives no share count for a CUSIP or a row with no price', () => {
    expect(only(h({ ticker: '13063DGB8', proposedChange: -500 })).trades[0].shares).toBeNull();
    expect(only(h({ quantity: 0, price: 0, proposedChange: 500 })).trades[0].shares).toBeNull();
  });

  it('flags a sell larger than the position', () => {
    expect(only(h({ proposedChange: -31000 })).trades[0].oversold).toBe(1000);
    expect(only(h({ proposedChange: -30000 })).trades[0].oversold).toBe(0);
  });

  it('treats the $$$$ row as cash, not as a trade', () => {
    const a = only(cash(5000, 3000), h({ proposedChange: -3000 }));
    expect(a.trades).toHaveLength(1);
    expect(a).toMatchObject({ sells: 3000, buys: 0, cashAfter: 8000 });
  });

  it('shows the shortfall when buys outrun cash', () => {
    expect(only(cash(1000), h({ proposedChange: 2500 })).cashAfter).toBe(-1500);
  });

  it('estimates gain only in taxable accounts with basis', () => {
    expect(only(h({ proposedChange: -15000 })).trades[0].gain).toMatchObject({ amount: 5000, term: true });
    expect(only(h({ costBasis: 0, proposedChange: -15000 })).trades[0]).toMatchObject({ gain: null, gainUnknown: true });
    const ira = getTradeList([account([h({ proposedChange: -15000 })], { taxStatus: 'deferred' })], '2026-12-21');
    expect(ira.accounts[0].trades[0]).toMatchObject({ gain: null, gainUnknown: false });
  });

  it('omits accounts with no trades and totals the rest', () => {
    const list = getTradeList([
      account([h()]), account([h({ proposedChange: -3000 }), h({ id: 2, proposedChange: 1000 })], { id: 2 }),
    ], '2026-12-21');
    expect(list.accounts.map(a => a.id)).toEqual([2]);
    expect(list).toMatchObject({ tradeCount: 2, buys: 1000, sells: 3000 });
  });
});

describe('exportTradesToCsv', () => {
  it('writes one line per trade, leaving unknowns blank', () => {
    const list = getTradeList([account([h({ proposedChange: -15000 }), h({ id: 2, ticker: '13063DGB8', securityName: 'CA, 5%', costBasis: 0, proposedChange: -300 })])], '2026-12-21');
    const [header, first, second] = parseCsv(exportTradesToCsv(list));
    expect(header).toEqual(['Account', 'Action', 'Ticker', 'Security Name', 'Amount', 'Shares', 'Price', 'Est. Taxable Gain', 'Term']);
    expect(first).toEqual(['Joint Brokerage', 'Sell', 'VTI', 'Vanguard Total', '15000', '50', '300', '5000', 'Long']);
    expect(second.slice(3, 9)).toEqual(['CA, 5%', '300', '', '300', '', '']);
  });
});
