import { describe, it, expect } from 'vitest';
import { properName } from '../../src/utils/properName';
import { tableToAccounts } from '../../src/utils/importTable';
import { classifyImported } from '../../src/utils/sessionLookup';

describe('properName', () => {
  it.each([
    ['PALO ALTO NETWORKS INC', 'Palo Alto Networks Inc'],
    ['JPMORGAN CHASE & CO', 'JPMorgan Chase & Co'],
    ['ISHARES MSCI EMERGING MARKETS ETF', 'iShares MSCI Emerging Markets ETF'],
    ['STATE STREET SPDR S&P 500 ETF TRUST', 'State Street SPDR S&P 500 ETF Trust'],
    ['SCHWAB U.S. LARGE-CAP ETF', 'Schwab U.S. Large-Cap ETF'],
    ['AMAZON.COM INC', 'Amazon.com Inc'],
    ['THE COCA-COLA CO', 'The Coca-Cola Co'],
    ['ELI LILLY AND CO', 'Eli Lilly and Co'],
    ['ATLAS POINT PRIVATE LLC', 'Atlas Point Private LLC'],
    ['DFA SELECTIVELY HEDGED GLOBAL F/I I', 'DFA Selectively Hedged Global F/I I'],
    ['IRON MTN INC NEW REIT', 'Iron Mtn Inc New REIT'],
    ['MCDONALDS CORP', 'McDonalds Corp'],
    ['ONEOK INC', 'ONEOK Inc'],
    ['CHICAGO ILL GO REF 5.000% 01/01/2030', 'Chicago Ill GO Ref 5.000% 01/01/2030'],
  ])('%s', (caps, proper) => expect(properName(caps)).toBe(proper));

  it('separates words Schwab runs together', () => {
    expect(properName('VANGUARD CONSUMER DISCRETIONARY INDEX FUNDETF SHARES')).toBe('Vanguard Consumer Discretionary Index Fund ETF Shares');
    expect(properName('PALANTIR TECHNOLOGIES INCLASS A')).toBe('Palantir Technologies Inc Class A');
    expect(properName('TAIWAN SEMICONDUCTOR M FSPONSORED ADR')).toBe('Taiwan Semiconductor M F Sponsored ADR');
    expect(properName('STATE STREET HEALTH CARESELECT SECTOR SPDR ETF')).toBe('State Street Health Care Select Sector SPDR ETF');
  });

  it('keeps a word that is the ticker, and leaves names that already have small letters', () => {
    expect(properName('ZQX HOLDINGS INC', 'ZQX')).toBe('ZQX Holdings Inc');
    expect(properName('My OWN Name')).toBe('My OWN Name');
    expect(properName('')).toBe('');
  });
});

describe('names on import', () => {
  it('come in with proper capitalization', () => {
    const { accounts } = tableToAccounts([['Symbol/CUSIP', 'Name', 'Quantity', 'Price'], ['AAPL', 'APPLE INC', '1', '10']], 'A');
    expect(accounts[0].holdings[0].securityName).toBe('Apple Inc');
  });

  it('are not turned back to all caps by an earlier lookup', () => {
    const known = { accounts: [], customSecurities: {}, resolvedSecurities: { ZQXY: { name: 'ZEBRA FUND INC', style: 'Cash' } } };
    expect(classifyImported({ ticker: 'ZQXY', securityName: 'Zebra Fund Inc', style: '' }, known).securityName).toBe('Zebra Fund Inc');
  });
});

describe('Schwab money funds', () => {
  it('drop the fund family from the front of the name', () => {
    expect(properName('The Charles Schwab Family of Funds - Schwab Municipal Money Fund', 'SWTXX')).toBe('Schwab Municipal Money Fund');
    expect(properName('THE CHARLES SCHWAB FAMILY OF FUNDS - SCHWAB MUNICIPAL MONEY FUND', 'SWTXX')).toBe('Schwab Municipal Money Fund');
    expect(properName('Charles Schwab Corp', 'SCHW')).toBe('Charles Schwab Corp');
  });
});
