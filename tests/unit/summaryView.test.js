import { describe, it, expect } from 'vitest';
import { getSummaryData, getSectionTotal, getCapitalizationData } from '../../src/utils/calculations.js';
import { getDriftAnalysis } from '../../src/utils/analytics.js';
import { getHouseholdPositions } from '../../src/utils/householdPositions.js';
import { TARGET_PROFILES } from '../../src/data/targetProfiles.js';
import { STYLE_OPTIONS, canonicalStyle, displayName, sleeveOf, summarySections } from '../../src/data/styleMapping.js';

const h = (ticker, style, value) => ({ ticker, securityName: ticker, style, quantity: value, price: 1, proposedChange: 0 });
const accounts = [{
  id: 1, name: 'A', managed: true, holdings: [
    h('DFAU', 'Domestic Large Blend', 400), h('DXUV', 'Domestic Mid Value', 60), h('JPM', 'Domestic Large Value', 40),
    h('DFAI', 'Foreign Large Growth', 150), h('DXIV', 'Foreign Small Value', 50),
    h('DFCF', 'Investment Grade', 200), h('VTEB', 'Municipal Bonds', 100),
  ],
}];
const profile = TARGET_PROFILES['85/15'];
const row = (rows, category) => rows.find(r => r.category === category);

describe('model targets', () => {
  it('matches the workbook to the decimal for the two value classes', () => {
    expect(TARGET_PROFILES['100/0']['Domestic Value']).toBeCloseTo(0.1364, 6);
    expect(TARGET_PROFILES['100/0']['Foreign Value']).toBeCloseTo(0.05, 6);
    expect(TARGET_PROFILES['60/40']['Domestic Value']).toBeCloseTo(0.0818, 6);
    expect(TARGET_PROFILES['60/40']['Foreign Value']).toBeCloseTo(0.03, 6);
  });

  it('adds up to 100% in both views for every profile', () => {
    for (const [name, p] of Object.entries(TARGET_PROFILES)) {
      for (const view of ['condensed', 'model']) {
        const sum = getSummaryData(accounts, p, {}, view).rows
          .filter(r => !r.subRow).reduce((s, r) => s + r.targetPct, 0);
        expect(sum, `${name} ${view}`).toBeCloseTo(1, 6);
      }
    }
  });
});

describe('getSummaryData views', () => {
  it('keeps value inside Domestic and Foreign in the condensed view', () => {
    const { rows } = getSummaryData(accounts, profile);
    expect(row(rows, 'Domestic').portfolioDollar).toBe(500);
    expect(row(rows, 'Domestic').targetPct).toBeCloseTo(0.527, 6);
    expect(row(rows, 'Foreign').label).toBe('International All Cap');
    expect(row(rows, 'Domestic Value')).toBeUndefined();
  });

  it('gives every Value-styled holding its own full row in the model view', () => {
    const { rows, total } = getSummaryData(accounts, profile, {}, 'model');
    const value = row(rows, 'Domestic Value');
    expect(value).toMatchObject({ label: 'U.S. All Cap Value', portfolioDollar: 100 });
    expect(value.subRow).toBeUndefined();
    expect(value.targetPct).toBeCloseTo(0.1159, 6);
    expect(value.reallocation).toBeCloseTo((0.1159 - 0.1) * total, 6);
    expect(row(rows, 'Domestic').portfolioDollar).toBe(400);
    expect(row(rows, 'Domestic').targetPct).toBeCloseTo(0.4111, 6);
    expect(row(rows, 'Foreign Value').portfolioDollar).toBe(50);
    expect(row(rows, 'Foreign').portfolioDollar).toBe(150);
  });

  it('states each target in dollars, so Target $ less Portfolio $ is the reallocation', () => {
    for (const view of ['condensed', 'model']) {
      const { rows, total } = getSummaryData(accounts, profile, {}, view);
      const main = rows.filter(r => !r.subRow);
      for (const r of main) expect(r.targetDollar - r.portfolioDollar).toBeCloseTo(r.reallocation, 6);
      expect(main.reduce((s, r) => s + r.targetDollar, 0)).toBeCloseTo(total, 6);
      expect(row(rows, 'Municipal Bonds').targetDollar).toBeNull();
      const sections = summarySections(view).map(s => getSectionTotal(rows, s.categories).targetDollar);
      expect(sections.reduce((s, v) => s + v, 0)).toBeCloseTo(total, 6);
    }
  });

  it('still counts municipal bonds toward the core bond target', () => {
    const { rows } = getSummaryData(accounts, profile, {}, 'model');
    expect(row(rows, 'Investment Grade')).toMatchObject({ label: 'Global Intermediate Bonds', portfolioDollar: 300 });
    expect(row(rows, 'Municipal Bonds').subRow).toBe(true);
  });

  it('has the same section totals in both views', () => {
    const totals = view => {
      const { rows } = getSummaryData(accounts, profile, {}, view);
      return summarySections(view).map(s => getSectionTotal(rows, s.categories));
    };
    totals('condensed').forEach((t, i) => {
      for (const key of Object.keys(t)) expect(totals('model')[i][key]).toBeCloseTo(t[key], 6);
    });
  });

  it('follows the order of the model grid', () => {
    expect(summarySections('model')[0].categories.slice(0, 6).map(c => displayName(c))).toEqual([
      'U.S. All Cap', 'U.S. All Cap Value', 'Real Estate Investment Trust',
      'International All Cap', 'International All Cap Value', "Intn'l. Emerging Markets",
    ]);
  });

  it('splits a custom security with a value portion, and folds it back in the condensed view', () => {
    const accts = [{ id: 1, name: 'A', holdings: [h('MIX', 'Custom: MIX', 1000)] }];
    const custom = { MIX: { name: 'Mix', allocations: { Domestic: 0.5, 'Domestic Value': 0.2, Cash: 0.3 } } };
    expect(row(getSummaryData(accts, profile, custom, 'model').rows, 'Domestic Value').portfolioDollar).toBeCloseTo(200, 6);
    expect(row(getSummaryData(accts, profile, custom).rows, 'Domestic').portfolioDollar).toBeCloseTo(700, 6);
    // the value portion is still equity the capitalization page leaves out
    expect(getCapitalizationData(accts, profile, custom).coverage.excludedPost).toBeCloseTo(700, 6);
  });

  it('carries the labels into the rebalancing check and the Positions tab', () => {
    const drift = getDriftAnalysis(getSummaryData(accounts, profile, {}, 'model').rows);
    expect(drift.find(d => d.category === 'Domestic Value').label).toBe('U.S. All Cap Value');
    const jpm = view => getHouseholdPositions(accounts, { view }).positions.find(p => p.ticker === 'JPM').category;
    expect(jpm('model')).toBe('U.S. All Cap Value');
    expect(jpm('condensed')).toBe('U.S. All Cap');
  });
});

describe('Private Equity', () => {
  it.each(['model', 'condensed'])('is its own row under Alternatives with no target (%s view)', view => {
    expect(summarySections(view).find(x => x.name === 'Alternatives').categories)
      .toEqual(['Commodities', 'Hedge Funds', 'Midstream Energy', 'Private Equity', 'Other Alternatives']);
    const accounts = [{ id: 1, managed: true, holdings: [{ ticker: 'PE', style: 'Private Equity', quantity: 10, price: 100 }] }];
    for (const profile of Object.values(TARGET_PROFILES)) {
      const row = getSummaryData(accounts, profile, {}, view).rows.find(r => r.category === 'Private Equity');
      expect(row).toMatchObject({ portfolioDollar: 1000, targetPct: 0, targetDollar: 0, reallocation: -1000 });
    }
  });
});

describe('names', () => {
  it('shows the model names and reads either back to the stored style', () => {
    expect(displayName('Domestic Large Blend')).toBe('U.S. Large Core');
    expect(canonicalStyle('International Large Blend')).toBe('Foreign Large Blend');
    expect(displayName('Foreign Small Value')).toBe('International Small Value');
    for (const { style } of STYLE_OPTIONS) {
      expect(canonicalStyle(displayName(style))).toBe(style);
      expect(canonicalStyle(style)).toBe(style);
      expect(canonicalStyle(style.replace(/^Foreign/, 'International'))).toBe(style); // files exported before the grid's names
    }
    expect(canonicalStyle('Something else')).toBe('Something else');
  });

  it('puts only Domestic and Foreign value styles in the value classes', () => {
    expect(sleeveOf('Domestic Small Value')).toBe('Domestic Value');
    expect(sleeveOf('Foreign Large Blend')).toBe('Foreign');
    expect(sleeveOf('Emerging Markets')).toBe('Emerging Markets');
    expect(sleeveOf('')).toBeUndefined();
  });
});

it('lists Cash first in Fixed Income in both views', () => {
  for (const view of ['condensed', 'model']) {
    expect(summarySections(view).find(s => s.name === 'Fixed Income').categories[0]).toBe('Cash');
  }
});
