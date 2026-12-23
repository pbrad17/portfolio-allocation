import { afterEach, describe, it, expect, vi } from 'vitest';
import { formatPrice, formatQuantity, parseAmount, todayIso } from '../../src/utils/formatting';

describe('parseAmount', () => {
  it.each([
    ['5000', 5000], ['5,000.25', 5000.25], ['$5,000', 5000], [' $ 5,000 ', 5000],
    ['-$5,000', -5000], ['$-5,000', -5000], ['(5,000)', -5000], ['($5,000.50)', -5000.5],
    ['5,000-', -5000], ['\u22125,000', -5000], ['.5', 0.5], ['1e3', 1000], ['', 0], ['  ', 0],
  ])('reads %j as %d', (text, expected) => {
    expect(parseAmount(text)).toBe(expected);
  });

  it.each(['abc', '5k', '5%', '12/21', '.', '$', '1e999', '--5'])('refuses %j rather than guessing', (text) => {
    expect(parseAmount(text)).toBeNull();
  });
});

describe('formatQuantity and formatPrice', () => {
  it('group thousands with commas and add no $', () => {
    expect(formatQuantity(3229565.17)).toBe('3,229,565.17');
    expect(formatQuantity(12)).toBe('12.00');
    expect(formatPrice(1321.72)).toBe('1,321.72');
    expect(formatQuantity(null)).toBe('0.00');
  });
});

describe('todayIso', () => {
  afterEach(() => vi.useRealTimers());

  it('is the calendar day on the advisor\'s own clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 21, 23, 30));
    expect(todayIso()).toBe('2026-12-21');
    vi.setSystemTime(new Date(2026, 0, 5, 0, 30));
    expect(todayIso()).toBe('2026-01-05');
  });
});
