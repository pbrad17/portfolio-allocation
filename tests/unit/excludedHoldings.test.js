import { describe, it, expect } from 'vitest';
import {
  getSummaryData, getCapitalizationData, getClassificationGaps, getExcludedNote, getAccountTotal,
} from '../../src/utils/calculations.js';
import { getPortfolioAnalysis } from '../../src/utils/analytics.js';
import { getHouseholdPositions } from '../../src/utils/householdPositions.js';
import { carryExclusions } from '../../src/utils/sessionLookup.js';
import { TARGET_PROFILES } from '../../src/data/targetProfiles.js';

const h = (ticker, style, value, over = {}) => ({
  ticker, securityName: ticker, style, quantity: value, price: 1, proposedChange: 0, ...over,
});
const vacation = h('SNSXX', 'Cash', 75000, { excluded: true });
const household = (...extra) => [
  { id: 1, name: 'Trust', managed: true, holdings: [h('VTI', 'Domestic Large Blend', 60000), h('$$$$', 'Cash', 40000), ...extra] },
  { id: 2, name: 'Outside', managed: false, holdings: [h('VTI', 'Domestic Large Blend', 1000)] },
];
const profile = TARGET_PROFILES['75/25'];

describe('a holding excluded from the allocation', () => {
  it('leaves the Summary exactly as if it were not there', () => {
    expect(getSummaryData(household(vacation), profile, {}, 'model')).toEqual(getSummaryData(household(), profile, {}, 'model'));
  });

  it('leaves Capitalization and the style warnings too', () => {
    const stock = h('ABC', 'Domestic Large Growth', 500, { excluded: true });
    const unstyled = h('XYZ', '', 500, { excluded: true });
    expect(getCapitalizationData(household(stock), profile)).toEqual(getCapitalizationData(household(), profile));
    expect(getClassificationGaps(household(unstyled))).toEqual([]);
  });

  it('is left out of the dollars the rebalancing check suggests trading', () => {
    const run = accounts => {
      const { rows } = getSummaryData(accounts, profile);
      return getPortfolioAnalysis({ accounts, summaryRows: rows, yieldByTicker: {} });
    };
    expect(run(household(vacation)).drift).toEqual(run(household()).drift);
    expect(run(household(vacation)).portfolioTotal).toBe(100000);
  });

  it('still counts in its account and in Positions, where it is marked', () => {
    const accounts = household(vacation);
    expect(getAccountTotal(accounts[0].holdings)).toBe(175000);
    const data = getHouseholdPositions(accounts);
    expect(data.total).toBe(176000);
    expect(data.positions.find(p => p.ticker === 'SNSXX')).toMatchObject({ postValue: 75000, excludedValue: 75000 });
    expect(data.positions.find(p => p.ticker === 'VTI').excludedValue).toBe(0);
    // Positions less what is excluded ties to the Summary
    expect(data.total - data.excludedValue).toBe(getSummaryData(accounts, profile).overallTotal);
    expect(data.managedTotal).toBe(getSummaryData(accounts, profile).total);
  });
});

describe('getExcludedNote', () => {
  it('names the holding, its account and its value', () => {
    expect(getExcludedNote(household(vacation))).toBe('Set aside and not counted in this allocation: SNSXX in Trust ($75,000).');
  });

  it('adds up several, and says nothing when there is nothing to say', () => {
    expect(getExcludedNote(household(vacation, h('', 'Cash', 5000, { securityName: 'Escrow', excluded: true }))))
      .toBe('Set aside and not counted in this allocation ($80,000 in total): SNSXX in Trust ($75,000), Escrow in Trust ($5,000).');
    expect(getExcludedNote(household())).toBeNull();
    expect(getExcludedNote(household(h('', '', 0, { excluded: true })))).toBeNull();
  });
});

describe('carryExclusions', () => {
  const previous = household(vacation);
  it('keeps a holding excluded when a fresh custodian file replaces the account', () => {
    const { accounts, lost } = carryExclusions([{ name: 'TRUST ', holdings: [h('SNSXX', 'Cash', 75123), h('VTI', '', 5)] }], previous);
    expect(accounts[0].holdings.map(x => !!x.excluded)).toEqual([true, false]);
    expect(lost).toEqual([]);
  });

  it('does not exclude the same ticker in another account, and reports what it could not find', () => {
    const { accounts, lost } = carryExclusions([{ name: 'Other', holdings: [h('SNSXX', 'Cash', 10)] }], previous);
    expect(accounts[0].holdings[0].excluded).toBeFalsy();
    expect(lost).toEqual(['SNSXX in Trust']);
  });

  it('tells private investments apart by name', () => {
    const fund = (name, over) => h('NO NUMBER', '', 10, { securityName: name, ...over });
    const { accounts } = carryExclusions(
      [{ name: 'Trust', holdings: [fund('Fund A'), fund('Fund B')] }],
      [{ name: 'Trust', holdings: [fund('FUND B', { excluded: true })] }],
    );
    expect(accounts[0].holdings.map(x => !!x.excluded)).toEqual([false, true]);
  });
});
