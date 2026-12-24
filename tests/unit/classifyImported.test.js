import { describe, it, expect } from 'vitest';
import { classifyImported, correctStyle } from '../../src/utils/sessionLookup';
import { TICKER_DB } from '../../src/data/tickerDb';

const row = (over = {}) => ({ ticker: 'VTI', securityName: 'VANGUARD TOTAL STK', style: TICKER_DB.VTI.style, quantity: 10, price: 300, costBasis: 2000, ...over });
const session = holding => [{ holdings: [{ id: 1, ...holding }] }];
const ctx = (over = {}) => ({ accounts: [], customSecurities: {}, resolvedSecurities: {}, ...over });

describe('classifyImported', () => {
  it('carries a style the advisor corrected in the open session', () => {
    const result = classifyImported(row(), ctx({ accounts: session({ ticker: 'VTI', securityName: 'Total Market', style: 'Domestic Mid Blend', quantity: 1, price: 5 }) }));
    expect(result).toMatchObject({ style: 'Domestic Mid Blend', securityName: 'Total Market' });
  });

  it('never copies quantity, price or basis from the other row', () => {
    const result = classifyImported(row(), ctx({ accounts: session({ ticker: 'VTI', securityName: 'X', style: 'Cash', quantity: 1, price: 5, costBasis: 9 }) }));
    expect(result).toMatchObject({ quantity: 10, price: 300, costBasis: 2000 });
  });

  it('puts a custom security first', () => {
    const result = classifyImported(row(), ctx({
      customSecurities: { VTI: { name: 'My Blend', allocations: {} } },
      accounts: session({ ticker: 'VTI', securityName: 'X', style: 'Cash' }),
    }));
    expect(result).toMatchObject({ style: 'Custom: VTI', securityName: 'My Blend' });
  });

  it('applies an accepted database override', () => {
    const result = classifyImported(row(), ctx({ resolvedSecurities: { VTI: { override: true, name: 'O', style: 'Real Estate' } } }));
    expect(result.style).toBe('Real Estate');
  });

  it('uses an earlier lookup for a ticker the database lacks', () => {
    const result = classifyImported(row({ ticker: 'ZZZZQ', style: '' }), ctx({ resolvedSecurities: { ZZZZQ: { name: 'Z', style: 'Real Estate' } } }));
    expect(result.style).toBe('Real Estate');
  });

  it('keeps a style the file itself supplied', () => {
    const file = row({ style: 'Real Estate' });
    expect(classifyImported(file, ctx({ accounts: session({ ticker: 'VTI', securityName: 'X', style: 'Cash' }) }))).toEqual(file);
  });

  it('leaves an unknown ticker alone', () => {
    const file = row({ ticker: 'ZZZZQ', style: '' });
    expect(classifyImported(file, ctx())).toEqual(file);
  });
});

describe('Schwab "NO NUMBER" private investments', () => {
  const accounts = session({ ticker: 'NO NUMBER', securityName: 'FUND ONE LLC', style: 'Hedge Funds' });
  const imported = securityName => classifyImported(row({ ticker: 'NO NUMBER', securityName, style: '' }), ctx({ accounts }));

  it('never takes the name or style of a different one', () => {
    expect(imported('FUND TWO LLC')).toMatchObject({ securityName: 'FUND TWO LLC', style: 'Other Alternatives' });
  });

  it('is Private Equity when the name says so', () => {
    expect(imported('XYZ PRIVATE EQUITY FUND IV LP').style).toBe('Private Equity');
    expect(imported('XYZ PRIVATE CREDIT FUND LP').style).toBe('Other Alternatives');
  });

  it('still keeps the style given to the same one', () => {
    expect(imported('Fund One LLC').style).toBe('Hedge Funds');
  });
});

describe('a REIT saved or exported as an ordinary stock', () => {
  const reit = (over = {}) => row({ ticker: 'VICI', securityName: 'VICI Pptys Inc REIT', style: 'Domestic Large Value', ...over });

  it('goes to Real Estate, by the built-in list or by name', () => {
    expect(correctStyle(reit({ securityName: 'Vici' })).style).toBe('Real Estate');
    expect(correctStyle(reit({ ticker: 'ZZZZ' })).style).toBe('Real Estate');
    expect(correctStyle(reit({ ticker: 'ZZZZ', style: 'Foreign Large Blend' })).style).toBe('Real Estate');
    expect(classifyImported(reit(), ctx()).style).toBe('Real Estate');
  });

  it('changes nothing else', () => {
    expect(correctStyle(reit({ style: 'Other Alternatives' })).style).toBe('Other Alternatives');
    expect(correctStyle(reit({ style: 'Custom: VICI' })).style).toBe('Custom: VICI');
    expect(correctStyle(reit({ style: '' })).style).toBe('');
    expect(correctStyle(reit({ ticker: 'ZZZZ', securityName: 'US Large Cap ex-REIT Fund' })).style).toBe('Domestic Large Value');
    expect(correctStyle(row({ style: 'Domestic Mid Blend' })).style).toBe('Domestic Mid Blend');
  });
});
