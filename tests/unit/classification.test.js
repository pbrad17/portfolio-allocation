import { describe, it, expect } from 'vitest';
import { classifyEquity } from '../../api/lookup.js';
import { matchCategory, classifyFundByName } from '../../src/data/categoryMap.js';
import { TICKER_DB } from '../../src/data/tickerDb.js';
import { canonicalTicker, yahooSymbol } from '../../src/utils/ticker.js';
import { isFetchableTicker } from '../../src/utils/expenses.js';
import { importFromCsv } from '../../src/utils/csv.js';
import { getConcentration } from '../../src/utils/analytics.js';

describe('share-class symbols', () => {
  it.each(['BRK/B', 'BRK.B', 'BRK-B', 'BRK B'])('%s is one security', t => {
    expect(canonicalTicker(t)).toBe('BRK.B');
    expect(yahooSymbol(t)).toBe('BRK-B');
  });

  it.each(['VTI', 'SHOP.TO', 'VOD.L', '$$$$', '13063DGB8', 'NO NUMBER', ''])('leaves %s alone', t => {
    expect(canonicalTicker(t)).toBe(t);
    expect(yahooSymbol(t)).toBe(t);
  });

  it('fills in Berkshire from a Schwab file', () => {
    const [h] = importFromCsv('Symbol/CUSIP,Name,Quantity,Price\nBRK/B,BERKSHIRE HATHAWAY CLASS B,10,500', 'x.csv').accounts[0].holdings;
    expect(h).toMatchObject({ ticker: 'BRK.B', style: 'Domestic Large Value' });
  });
});

describe('built-in list', () => {
  it.each(['AMT', 'ARE', 'AVB', 'BXP', 'CCI', 'CPT', 'DLR', 'EQIX', 'EQR', 'ESS', 'EXR', 'FRT', 'HST', 'INVH', 'IRM',
    'KIM', 'MAA', 'O', 'PLD', 'PSA', 'REG', 'SBAC', 'SPG', 'UDR', 'VICI', 'VTR', 'WELL', 'WY'])('%s is a REIT', t => {
    expect(TICKER_DB[t].style).toBe('Real Estate');
  });

  it.each(['DFSD', 'GVI', 'ISTB', 'LDUR', 'PTLDX', 'SCHJ', 'SCHO', 'SHY', 'THIIX'])('%s is short duration', t => {
    expect(TICKER_DB[t].style).toBe('Short Duration Bonds');
  });

  it.each(['VWENX', 'VWIAX', 'VWINX'])('%s holds stocks and bonds, so it is left for a Custom Security', t => {
    expect(TICKER_DB[t]).toBeUndefined();
  });
});

describe('live lookup', () => {
  const equity = (industry, country = 'United States') => classifyEquity(
    { currency: 'USD' }, { summaryProfile: { sector: 'Real Estate', industry, country } });

  it('puts a REIT in Real Estate', () => {
    expect(equity('REIT - Specialty').style).toBe('Real Estate');
  });

  it('leaves a real estate services company in its style box', () => {
    expect(equity('Real Estate Services').style).toBe('Domestic Large Blend');
  });

  it.each([
    ['Greater China Region', 'Emerging Markets'],
    ['Digital Assets', 'Other Alternatives'],
    ['Short-Term Inflation-Protected Bond', 'TIPS'],
    ['Global Large-Stock Growth', 'Foreign Large Growth'],
    ['Global Large-Stock Value', 'Foreign Large Value'],
  ])('knows the category %s', (category, style) => {
    expect(matchCategory(category).style).toBe(style);
  });

  it.each([
    ['iShares MSCI Brazil ETF', 'Emerging Markets'],
    ['BlackRock Global Equity Mkt Netrl A', 'Hedge Funds'],
    ['Georgia Municipal Bond Fund', 'Municipal Bonds'],
    ['Vanguard Total Stock Market Index', 'Domestic Large Blend'],
  ])('reads the name %s', (name, style) => {
    expect(classifyFundByName(name).style).toBe(style);
  });
});

describe('"NO NUMBER" private investments', () => {
  it('are never looked up', () => {
    expect(isFetchableTicker('NO NUMBER')).toBe(false);
  });

  it('are separate positions in the concentration table', () => {
    const h = (securityName, price) => ({ ticker: 'NO NUMBER', securityName, style: '', quantity: 1, price });
    const { positions } = getConcentration([{ name: 'A', holdings: [h('FUND ONE', 60), h('FUND TWO', 30)] }, { name: 'B', holdings: [h('Fund One', 10)] }]);
    expect(positions.map(p => [p.name, p.value])).toEqual([['FUND ONE', 70], ['FUND TWO', 30]]);
  });
});

describe('advisor corrections, 2026-12-22', () => {
  it('keeps Coca-Cola as Large Blend', () => {
    expect(TICKER_DB.KO.style).toBe('Domestic Large Blend');
  });

  it('keeps Midstream Energy for pipeline partnerships, not every energy fund', () => {
    expect(matchCategory('Equity Energy')).toEqual({ style: 'Domestic Large Blend', confidence: 'review' });
    expect(matchCategory('Energy Limited Partnership').style).toBe('Midstream Energy');
  });
});

describe('Treasury bill funds', () => {
  it.each(['BIL', 'SGOV', 'SHV'])('%s is short duration', t => {
    expect(TICKER_DB[t].style).toBe('Short Duration Bonds');
  });

  it('are told apart from other ultrashort funds by name', () => {
    expect(matchCategory('Ultrashort Bond', 'F/m US Treasury 3 Month Bill Fund').style).toBe('Short Duration Bonds');
    expect(matchCategory('Ultrashort Bond', 'SPDR Bloomberg 3-12 Month T-Bill ETF').style).toBe('Short Duration Bonds');
    expect(matchCategory('Ultrashort Bond', 'JPMorgan Ultra-Short Income ETF').style).toBe('Cash');
  });

  it('are read from the name when there is no category', () => {
    expect(classifyFundByName('Example 0-3 Month Treasury Bond ETF').style).toBe('Short Duration Bonds');
    expect(classifyFundByName('Example Treasury Inflation-Protected ETF').style).toBe('TIPS');
  });

  it('leave Treasury money market funds as Cash', () => {
    expect(TICKER_DB.VUSXX.style).toBe('Cash');
  });
});

describe('private equity funds', () => {
  it('are read from the name when there is no category, for the advisor to confirm', () => {
    expect(classifyFundByName('Example Private Equity Fund')).toMatchObject({ style: 'Private Equity', confidence: 'review' });
    expect(classifyFundByName('Example Private Equity Real Estate Fund').style).toBe('Real Estate');
  });
});
