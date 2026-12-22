import { describe, it, expect } from 'vitest';
import { getClassificationGaps } from '../../src/utils/calculations';

const h = (ticker, style, value = 1000, over = {}) => ({ ticker, securityName: '', style, quantity: value, price: 1, proposedChange: 0, ...over });
const gaps = (holdings, custom = {}) => getClassificationGaps([{ holdings }], custom);
const mix = allocations => ({ MIX: { name: 'Mix', allocations } });

describe('getClassificationGaps', () => {
  it('says nothing when every dollar has a home', () => {
    expect(gaps([h('VTI', 'Domestic Large Blend'), h('OTH', 'Other Equity'), h('MIX', 'Custom: MIX')],
      mix({ Domestic: 0.1, Foreign: 0.2, Cash: 0.7 }))).toEqual([]);
  });

  it('ignores a blank row and a position fully sold', () => {
    expect(gaps([h('', '', 0), h('OLD', '', 1000, { proposedChange: -1000 })])).toEqual([]);
  });

  it('names holdings with no style and prices them once', () => {
    const [text, ...rest] = gaps([h('AAA', ''), h('AAA', ''), h('', '', 500, { securityName: 'Private Note' })]);
    expect(rest).toEqual([]);
    expect(text).toContain('AAA, Private Note');
    expect(text).toContain('$2,500');
    expect(text).toContain('Other Equity');
  });

  it('treats an unrecognized style or a missing custom security the same way', () => {
    expect(gaps([h('AAA', 'Not A Style'), h('BBB', 'Custom: GONE')])[0]).toContain('$2,000');
  });

  it('reports the dollars an incomplete custom security leaves out', () => {
    const text = gaps([h('MIX', 'Custom: MIX')], mix({ Domestic: 0.6 }))[0];
    expect(text).toContain('60.0%');
    expect(text).toContain('$400');
    expect(text).toContain('left out');
  });

  it('reports the dollars counted twice when a custom security passes 100%', () => {
    const text = gaps([h('MIX', 'Custom: MIX')], mix({ Domestic: 0.8, Foreign: 0.4 }))[0];
    expect(text).toContain('120.0%');
    expect(text).toContain('$200');
    expect(text).toContain('counted twice');
  });
});
