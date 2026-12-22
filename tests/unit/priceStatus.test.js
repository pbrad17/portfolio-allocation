import { describe, it, expect } from 'vitest';
import { getPriceStatus, isUsdQuote } from '../../src/utils/priceStatus';
import { marketDate } from '../../api/quotes';

const held = (...tickers) => [{ holdings: tickers.map(ticker => ({ ticker })) }];
const live = date => ({ status: 'live', price: 1, date });

describe('getPriceStatus', () => {
  it('reports the latest date once everything is live', () => {
    expect(getPriceStatus(held('VTI', 'VOO'), { VTI: live('2026-12-18'), VOO: live('2026-12-21') }))
      .toEqual({ held: 2, unpriced: [], date: '2026-12-21' });
  });

  it('lists held tickers that failed, are foreign, or were never checked', () => {
    const s = getPriceStatus(held('VTI', 'BAD', 'SHOP.TO', 'NEW'), {
      VTI: live('2026-12-21'), BAD: { status: 'failed' }, 'SHOP.TO': { status: 'foreign', currency: 'CAD' },
    });
    expect(s.unpriced).toEqual(['BAD', 'SHOP.TO', 'NEW']);
  });

  it('ignores cash, CUSIPs, blanks, repeats and quotes for tickers not held', () => {
    expect(getPriceStatus(held('$$$$', '912828XX1', '', 'vti', 'VTI'), { VTI: live('2026-12-18'), OLD: live('2026-12-21') }))
      .toEqual({ held: 1, unpriced: [], date: '2026-12-18' });
  });

  it('has no date to claim when nothing is held', () => {
    expect(getPriceStatus(held('$$$$'), {})).toEqual({ held: 0, unpriced: [], date: null });
  });
});

describe('isUsdQuote', () => {
  it('accepts dollars or an unstated currency, and nothing else', () => {
    expect([{ currency: 'USD' }, {}, { currency: null }].every(isUsdQuote)).toBe(true);
    expect([{ currency: 'CAD' }, { currency: 'GBp' }].some(isUsdQuote)).toBe(false);
  });
});

describe('marketDate', () => {
  it('dates a mutual fund price struck in the evening to the market day, not the UTC day', () => {
    expect(marketDate({ regularMarketTime: 1797901477, gmtoffset: -18000 })).toBe('2026-12-21');
  });
  it('is null when Yahoo gives no time', () => {
    expect(marketDate({})).toBeNull();
  });
});
