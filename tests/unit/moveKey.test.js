import { describe, it, expect } from 'vitest';
import { moveKey } from '../../src/utils/moveKey.js';

describe('moveKey', () => {
  it('puts a key in the place of another, in either direction', () => {
    expect(moveKey(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(moveKey(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveKey(['a', 'b'], 'a', 'a')).toEqual(['a', 'b']);
  });
});
