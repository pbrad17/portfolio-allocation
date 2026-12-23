import { it, expect } from 'vitest';
import { formatCurrency, formatPercent } from '../../src/utils/formatting.js';

it('an amount that rounds to zero has no minus sign', () => {
  expect(formatPercent(-0.0004)).toBe('0.0%');
  expect(formatPercent(-0.0006)).toBe('-0.1%');
  expect(formatCurrency(-0.4)).toBe('$0');
  expect(formatCurrency(-1.2)).toBe('-$1');
});
