// Custodians send most security names in all caps ("ISHARES MSCI EMERGING
// MARKETS ETF"). Give those normal capitalization, taking how each word is
// written ("iShares", "JPMorgan", "MSCI") from the ticker database.

import { TICKER_DB } from '../data/tickerDb';

const WORD_RE = /[A-Za-z0-9][A-Za-z0-9&.'’]*/g;
const wordKey = word => word.toUpperCase().replace(/['’]|\.$/g, '');

const SMALL_WORDS = new Set(['and', 'of', 'the', 'for', 'in', 'on', 'to']);
// Abbreviations the ticker database does not happen to contain
const ACRONYMS = ['SMA', 'LLC', 'LP', 'LLP', 'ETN', 'GNMA', 'FNMA', 'FHLMC', 'FHLB', 'FFCB', 'GO', 'CD', 'FDIC',
  'UIT', 'BDC', 'SPAC', 'EM', 'EMU', 'UK', 'FTSE', 'CLO', 'MBS', 'NY', 'NJ', 'II', 'III', 'IV', 'VI', 'VII',
  'ONEOK', 'IDEXX', 'AMETEK', 'ANSYS', 'PACCAR', 'STERIS', 'SLB'];

const KNOWN_WORDS = (() => {
  const counts = new Map();
  for (const { name } of Object.values(TICKER_DB)) {
    if (name === name.toUpperCase()) continue;
    for (const word of name.match(WORD_RE) || []) {
      const spelling = word.replace(/['’]|\.$/g, '');
      const spellings = counts.get(wordKey(word)) || counts.set(wordKey(word), new Map()).get(wordKey(word));
      spellings.set(spelling, (spellings.get(spelling) || 0) + 1);
    }
  }
  const words = new Map(ACRONYMS.map(w => [w, w]));
  for (const [key, spellings] of counts) {
    words.set(key, [...spellings].sort((a, b) => b[1] - a[1])[0][0]);
  }
  return words;
})();

// Schwab runs some words together ("INDEX FUNDETF", "TECHNOLOGIES INCLASS A")
function separateWords(name) {
  return name
    .replace(/\bINCLASS\b/g, 'INC CLASS')
    .replace(/\bFSPONSORED\b/g, 'F SPONSORED')
    .replace(/\b([A-Z]+)(ETF|CLASS|SELECT)\b/g, '$1 $2');
}

// Yahoo names Schwab money funds "The Charles Schwab Family of Funds - Schwab
// Municipal Money Fund"; only the part after the dash is the fund.
const SCHWAB_FAMILY = /^(the )?(charles schwab|schwab charles) family (of )?funds\s*-\s*(schwab )?(?=\S)/i;

/**
 * Normal capitalization for an all-caps name, without the Schwab fund family.
 * Any other name is unchanged.
 */
export function properName(fullName, ticker) {
  const name = fullName?.replace(SCHWAB_FAMILY, prefix => (/[a-z]/.test(prefix) ? 'Schwab ' : 'SCHWAB '));
  if (!name || /[a-z]/.test(name) || !/[A-Z]/.test(name)) return name;
  const text = separateWords(name);
  return text.replace(WORD_RE, (word, at) => {
    const key = wordKey(word);
    const small = key.toLowerCase();
    if (at > 0 && at + word.length < text.length && SMALL_WORDS.has(small)) return small;
    if (KNOWN_WORDS.has(key)) {
      const known = KNOWN_WORDS.get(key);
      return word.replace(/['’]/g, '').length === word.length
        ? known + word.slice(known.length)
        : word[0] + word.slice(1).toLowerCase();
    }
    if (key === ticker || /^([A-Z]\.)+[A-Z]?$/.test(word) || /^[A-Z]&[A-Z]$/.test(word)) return word;
    if (/^\d/.test(word)) return word.replace(/^(\d+)(ST|ND|RD|TH)$/, (m, n, suffix) => n + suffix.toLowerCase());
    return word[0] + word.slice(1).toLowerCase();
  });
}
