import { describe, it, expect } from 'vitest';
import { isListed } from '../../src/utils/calculations';

describe('isListed', () => {
  it.each([
    ['a ticker', { ticker: 'VTI' }, true],
    ['only a name', { ticker: '', securityName: 'Private Note' }, true],
    ['only a value', { quantity: 1, price: 9000 }, true],
    ['only a proposed buy', { proposedChange: 500 }, true],
    ['nothing (the blank row)', { ticker: '', securityName: '', quantity: 0, price: 0 }, false],
  ])('a holding with %s', (_, holding, listed) => {
    expect(isListed(holding)).toBe(listed);
  });
});
