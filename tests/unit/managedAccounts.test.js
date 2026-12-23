import { describe, it, expect } from 'vitest';
import { isManagedAccount } from '../../src/utils/ticker';
import { getConcentration, getWashSaleRisks } from '../../src/utils/analytics';
import { getHouseholdPositions } from '../../src/utils/householdPositions';
import { computeExpenseData } from '../../src/utils/expenses';
import { getPriceStatus } from '../../src/utils/priceStatus';
import { getTradeList } from '../../src/utils/tradeList';

const h = (ticker, securityName, value, over = {}) => ({
  id: ticker + value, ticker, securityName, style: 'Municipal Bonds', quantity: value, price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});
const acct = (id, ...holdings) => ({ id, name: `Account ${id}`, managed: true, taxStatus: 'taxable', holdings });

// How the advisor enters one: a single row standing in for many bonds
const accounts = [
  acct(1, h('MUNISMA', 'AB Muni SMA Account', 500), h('AAPL', 'Apple Inc', 100), h('BIG', 'Big Fund', 300)),
  acct(2, h('MUNISMA', 'AB Muni SMA Account', 100)),
];

describe('separately managed accounts entered as one row', () => {
  it('are recognized by name or by ticker', () => {
    expect(isManagedAccount({ ticker: 'MUNISMA', securityName: '' })).toBe(true);
    expect(isManagedAccount({ ticker: 'SMA-EQUITY', securityName: '' })).toBe(true);
    expect(isManagedAccount({ ticker: 'ABMUNI', securityName: 'AB Muni SMA' })).toBe(true);
    expect(isManagedAccount({ ticker: '', securityName: 'Parametric Separately Managed Account' })).toBe(true);
  });

  it('are not confused with real tickers and companies', () => {
    expect(isManagedAccount({ ticker: 'SMA', securityName: 'SmartStop Self Storage REIT Inc' })).toBe(false);
    expect(isManagedAccount({ ticker: 'SMTGY', securityName: 'SMA Solar Technology AG' })).toBe(false);
    expect(isManagedAccount({ ticker: 'PLSMA', securityName: 'Plasma Corp' })).toBe(false);
  });

  it('are listed apart from single positions but stay in the household total', () => {
    const c = getConcentration(accounts);
    expect(c.total).toBe(1000);
    expect(c.positions.map(p => p.ticker)).toEqual(['BIG', 'AAPL']);
    expect(c.positions[0].pct).toBeCloseTo(0.3);
    expect(c.managedAccounts).toHaveLength(1);
    expect(c.managedAccounts[0]).toMatchObject({ ticker: 'MUNISMA', value: 600, accounts: ['Account 1', 'Account 2'] });
    expect(c.managedAccounts[0].pct).toBeCloseTo(0.6);
  });

  it('count toward the total even with no ticker', () => {
    const c = getConcentration([acct(1, h('', 'Core Muni SMA', 600), h('AAPL', 'Apple Inc', 400))]);
    expect(c.positions[0].pct).toBeCloseTo(0.4);
    expect(c.managedAccounts[0]).toMatchObject({ name: 'Core Muni SMA', value: 600 });
  });

  it('are never the largest holding on the Positions tab', () => {
    const data = getHouseholdPositions(accounts);
    expect(data.largest.ticker).toBe('BIG');
    expect(data.positions.find(p => p.ticker === 'MUNISMA').isManagedAccount).toBe(true);
    expect(data.total).toBe(1000);
  });

  it('have no market price or fund expense ratio to look up, and the expense gap is stated', () => {
    expect(getPriceStatus([acct(1, h('MUNISMA', 'AB Muni SMA Account', 500))], {}).unpriced).toEqual([]);
    const e = computeExpenseData(accounts, {});
    expect(e.uncheckedCount).toBe(2);
    expect(e.managedAccountValue).toBe(600);
  });

  it('get no share count and no wash-sale warning', () => {
    const traded = [
      acct(1, h('MUNISMA', 'AB Muni SMA Account', 500, { costBasis: 900, proposedChange: -100 })),
      acct(2, h('MUNISMA', 'AB Muni SMA Account', 100, { proposedChange: 50 })),
    ];
    expect(getTradeList(traded).accounts[0].trades[0].shares).toBeNull();
    expect(getWashSaleRisks(traded, '2026-12-22')).toEqual([]);
  });
});
