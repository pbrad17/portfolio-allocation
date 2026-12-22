import { afterEach, describe, it, expect, vi } from 'vitest';
import { parseAmount, todayIso } from '../../src/utils/formatting';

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
