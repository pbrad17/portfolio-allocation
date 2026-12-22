import { describe, it, expect } from 'vitest';
import { sessionProblem } from '../../src/utils/sessionFile';

const session = (holding = {}, over = {}) => ({
  assumptions: { clientName: 'Sample' },
  accounts: [{ id: 1, name: 'Joint', holdings: [{ ticker: 'VTI', quantity: 10, price: 300, proposedChange: 0, ...holding }] }],
  ...over,
});

describe('sessionProblem', () => {
  it('accepts a saved session, including old files without the newer fields', () => {
    expect(sessionProblem(session())).toBeNull();
    expect(sessionProblem(session({ costBasis: null }))).toBeNull();
    expect(sessionProblem(session({}, { accounts: [{ name: 'Empty', holdings: [] }] }))).toBeNull();
  });

  it.each([
    ['null', null], ['a list', []], ['an empty object', {}], ['no client details', { accounts: session().accounts }],
    ['no accounts', session({}, { accounts: [] })], ['accounts that are not a list', session({}, { accounts: {} })],
    ['an account without holdings', session({}, { accounts: [{ name: 'Z' }] })],
    ['a missing account', session({}, { accounts: [null] })],
    ['a missing holding', session({}, { accounts: [{ name: 'Z', holdings: [null] }] })],
    ['text where a number belongs', session({ proposedChange: '500' })],
  ])('refuses %s', (_, data) => {
    expect(sessionProblem(data)).toEqual(expect.any(String));
  });

  it('names the account at fault', () => {
    expect(sessionProblem(session({}, { accounts: [{ name: 'Roth IRA' }] }))).toContain('Roth IRA');
  });
});
