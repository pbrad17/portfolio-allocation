import { describe, it, expect } from 'vitest';
import { STOCK_STYLES } from '../../src/data/stockStyles.js';
import { TICKER_DB } from '../../src/data/tickerDb.js';
import { STYLE_TO_CATEGORY } from '../../src/data/styleMapping.js';
import { classifyEquity } from '../../api/lookup.js';
import { outdatedStockStyles, refreshLookup } from '../../src/utils/sessionLookup.js';

describe('current stock styles', () => {
  it('covers the market with styles the app knows', () => {
    expect(Object.keys(STOCK_STYLES).length).toBeGreaterThan(1500);
    for (const style of new Set(Object.values(STOCK_STYLES))) expect(STYLE_TO_CATEGORY[style]).toBe('Domestic');
  });

  it('files PayPal as Mid Value, as Morningstar does', () => {
    expect(TICKER_DB.PYPL.style).toBe('Domestic Mid Value');
  });

  it('sets every U.S. stock in the built-in list, but not REITs, foreign companies or Coca-Cola', () => {
    for (const [t, { style }] of Object.entries(TICKER_DB)) {
      if (t !== 'KO' && STOCK_STYLES[t] && style.startsWith('Domestic')) expect([t, style]).toEqual([t, STOCK_STYLES[t]]);
    }
    expect(TICKER_DB.WELL.style).toBe('Real Estate');
    expect(TICKER_DB.MELI.style).toBe('Emerging Markets');
  });

  it('beats the price-ratio guess in a live lookup', () => {
    const look = (symbol, profile) => classifyEquity({ symbol, currency: 'USD' }, { summaryProfile: { country: 'United States', ...profile } });
    expect(look('PYPL')).toMatchObject({ style: 'Domestic Mid Value', confidence: 'high' });
    expect(look('BRK-B').style).toBe(STOCK_STYLES['BRK.B']);
    expect(look('WELL', { industry: 'REIT - Healthcare Facilities' }).style).toBe('Real Estate');
    expect(look('ZZZZ').confidence).toBe('review');
  });
});

describe('styles remembered from before', () => {
  const afrm = { name: 'Affirm', style: 'Domestic Large Blend' };

  it('are brought up to date unless the advisor confirmed them', () => {
    expect(refreshLookup('AFRM', afrm).style).toBe('Domestic Mid Growth');
    expect(refreshLookup('AFRM', { ...afrm, verified: true }).style).toBe('Domestic Large Blend');
    expect(refreshLookup('AFRM', { ...afrm, override: true }).style).toBe('Domestic Large Blend');
    expect(refreshLookup('WELL', { name: 'Welltower', style: 'Real Estate' }).style).toBe('Real Estate');
  });

  it('are listed once per stock, leaving out funds, other classes and accepted overrides', () => {
    const h = (ticker, style) => ({ ticker, style });
    const accounts = [
      { holdings: [h('PYPL', 'Domestic Large Blend'), h('VTI', 'Domestic Large Blend'), h('AAPL', 'Custom: AAPL'), h('MSFT', 'Domestic Large Growth')] },
      { holdings: [h('PYPL', 'Domestic Large Blend'), h('NVDA', STOCK_STYLES.NVDA), h('KO', 'Domestic Large Blend')] },
    ];
    expect(outdatedStockStyles(accounts, { MSFT: { override: true } }))
      .toEqual([{ ticker: 'PYPL', from: 'Domestic Large Blend', to: 'Domestic Mid Value' }]);
  });
});
