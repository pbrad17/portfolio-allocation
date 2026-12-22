import { describe, it, expect } from 'vitest';
import { hasUserChanges } from '../../src/utils/unsavedChanges';

const work = (holding = {}, over = {}) => ({
  assumptions: { clientName: 'Sample', asOfDate: '2026-12-21', targetProfile: '75/25' },
  customSecurities: {},
  accounts: [{ id: 1, name: 'Joint', holdings: [{ id: 1, ticker: 'VTI', quantity: 10, price: 300, ...holding }] }],
  ...over,
});
const live = price => ({ VTI: { status: 'live', price } });

describe('hasUserChanges', () => {
  it('is false for identical work', () => {
    expect(hasUserChanges(work(), work(), {})).toBe(false);
  });

  it.each([
    ['a quantity', work({ quantity: 11 })],
    ['a client name', work({}, { assumptions: { clientName: 'Other' } })],
    ['a custom security', work({}, { customSecurities: { X: { name: '', allocations: {} } } })],
    ['an added account', work({}, { accounts: [...work().accounts, { id: 2, name: 'IRA', holdings: [] }] })],
    ['a removed row', work({}, { accounts: [{ id: 1, name: 'Joint', holdings: [] }] })],
  ])('sees %s', (_, changed) => {
    expect(hasUserChanges(work(), changed, {})).toBe(true);
  });

  it('ignores a price that arrived from a live quote', () => {
    expect(hasUserChanges(work(), work({ price: 301 }), live(301))).toBe(false);
  });

  it('sees a price typed by hand', () => {
    expect(hasUserChanges(work(), work({ price: 305 }), live(301))).toBe(true);
    expect(hasUserChanges(work(), work({ price: 305 }), { VTI: { status: 'failed' } })).toBe(true);
  });
});

it('still knows a live price once a later refresh fails', () => {
  expect(hasUserChanges(work(), work({ price: 301 }), { VTI: { status: 'failed', price: 301 } })).toBe(false);
});
