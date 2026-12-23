import { describe, it, expect } from 'vitest';
import { getCapitalizationData } from '../../src/utils/calculations.js';
import { TARGET_PROFILES } from '../../src/data/targetProfiles.js';
import { FUND_MIXES } from '../../src/data/fundMixes.js';

const h = (ticker, style, value, proposedChange = 0) => ({ id: ticker, ticker, style, quantity: value, price: 1, proposedChange });
const acct = holdings => [{ id: 1, managed: true, holdings }];
const model = (p, scale = 1e6) => acct([
  h('DFAU', 'Domestic Large Blend', (p.Domestic - p['Domestic Value']) * scale),
  h('DXUV', 'Domestic Mid Value', p['Domestic Value'] * scale),
  h('DFAI', 'Foreign Large Blend', (p.Foreign - p['Foreign Value']) * scale),
  h('DXIV', 'Foreign Small Value', p['Foreign Value'] * scale),
]);

describe('capitalization targets', () => {
  it('every fund mix adds to 100%', () => {
    expect(Object.keys(FUND_MIXES)).toEqual(['DFAU', 'DXUV', 'DFAI', 'DXIV']);
    for (const m of Object.values(FUND_MIXES)) expect(Object.values(m).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
  });

  it('a household holding exactly the model is on target in every box, at every risk level', () => {
    for (const p of Object.values(TARGET_PROFILES).filter(q => q.Domestic)) {
      const d = getCapitalizationData(model(p), p);
      for (const section of [d.domestic, d.foreign, d.combined]) {
        for (const r of section.rows) expect(r.difference).toBeCloseTo(0, 10);
        expect(section.rows.reduce((s, r) => s + r.targetPct, 0)).toBeCloseTo(section.targetTotalPct, 10);
      }
      expect(d.combined.currentTotal).toBeCloseTo((p.Domestic + p.Foreign) * 1e6, 4);
    }
  });

  it('splits a trade in a model fund the same way, and counts every other fund by its style', () => {
    const { domestic } = getCapitalizationData(acct([h('DFAU', 'Domestic Large Blend', 1000, -500), h('IJS', 'Domestic Small Value', 1000)]), TARGET_PROFILES['70/30']);
    const row = s => domestic.rows.find(r => r.style === s);
    expect(row('Mid Growth').currentDollar).toBeCloseTo(1000 * FUND_MIXES.DFAU['Mid Growth'], 8);
    expect(row('Mid Growth').changeDollar).toBeCloseTo(-500 * FUND_MIXES.DFAU['Mid Growth'], 8);
    expect(row('Small Value').currentDollar).toBeCloseTo(1000 + 1000 * FUND_MIXES.DFAU['Small Value'], 8);
  });

  it('has no targets when the model holds no stocks', () => {
    const d = getCapitalizationData([], TARGET_PROFILES['0/100'] || {});
    for (const r of d.combined.rows) expect(r.targetPct).toBe(0);
  });
});
