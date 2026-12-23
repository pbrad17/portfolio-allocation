import { describe, it, expect } from 'vitest';
import { fitColumns } from '../../src/utils/pdfColumns.js';

// Every character is half the font size wide
const measure = (text, size) => String(text).length * size * 0.5;
const cols = [
  { key: 'ticker', label: 'Ticker', width: 8, align: 'left' },
  { key: 'name', label: 'Security', width: 18, align: 'left', text: true },
  { key: 'style', label: 'Style', width: 16, align: 'left', text: true },
  { key: 'value', label: 'Value', width: 12, align: 'right' },
];
const row = (name, style = 'Cash') => ({ ticker: 'SNSXX', name, style, value: '$75,000.00' });
const fit = (rows, width = 400) => fitColumns(cols, rows, { fontSize: 7, measure, width });
const total = fitted => fitted.columns.reduce((s, c) => s + c.width, 0);

describe('fitColumns', () => {
  it('keeps text that follows a number from touching it, and leaves the usual order alone', () => {
    const moved = [cols[0], cols[1], cols[3], cols[2]];
    expect(fitColumns(moved, [row('Short')], { fontSize: 7, measure, width: 400 }).columns.map(c => c.gap)).toEqual([undefined, undefined, undefined, 8]);
    expect(fit([row('Short')]).columns.some(c => c.gap)).toBe(false);
  });

  it('uses the whole width', () => {
    expect(total(fit([row('Short')]))).toBeCloseTo(400, 5);
    expect(total(fit([row('x'.repeat(200))]))).toBeCloseTo(400, 5);
  });

  it('gives a long name room that the other columns do not need', () => {
    const name = 'Schwab U.S. Treasury Money Fund Investor Shares, Class A';
    const fitted = fit([row(name)]);
    const col = fitted.columns.find(c => c.key === 'name');
    expect(col.width).toBeGreaterThan(measure(name, 7));
    expect(fitted.fontSize(col, name)).toBe(7);
  });

  it('shrinks only a name that is slightly too long, and never below 85%', () => {
    const fitted = fit([row('x'.repeat(200))]);
    const col = fitted.columns.find(c => c.key === 'name');
    const room = col.width - 7;
    const slightlyLong = 'y'.repeat(Math.ceil(room / 3.5) + 3);
    const size = fitted.fontSize(col, slightlyLong);
    expect(size).toBeLessThan(7);
    expect(measure(slightlyLong, size)).toBeLessThanOrEqual(col.width - 6);
    expect(fitted.fontSize(col, 'Short')).toBe(7);
    // Too long even then: it wraps at full size rather than being cut
    expect(fitted.fontSize(col, 'x'.repeat(200))).toBe(7);
  });

  it('never squeezes a number column below its widest number', () => {
    const fitted = fit([row('x'.repeat(200), 'y'.repeat(200))], 200);
    expect(fitted.columns.find(c => c.key === 'value').width).toBeGreaterThanOrEqual(35);
    expect(total(fitted)).toBeCloseTo(200, 5);
  });
});
