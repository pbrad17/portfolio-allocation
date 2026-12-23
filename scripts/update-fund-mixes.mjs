// Rebuilds src/data/fundMixes.js: what the model's four stock funds really
// hold, by size and Value/Growth. Part of:  npm run update-styles
//
// U.S. funds: every stock is looked up in STOCK_STYLES (Morningstar's boxes).
// International funds have no free list of boxes, so they are worked out:
//   Size: Morningstar's own rule. In each region the biggest companies making up
//     70% of the market are Large, the next 20% Mid, the rest Small.
//   Value/Growth: MSCI's value and growth lists (in both = half each). Canada and
//     small companies are not on those: there it depends on whether one of
//     Dimensional's two value funds owns the stock, at the rate the same test
//     gives for U.S. stocks, whose boxes are known.
import { writeFileSync } from 'node:fs';
import { STOCK_STYLES } from '../src/data/stockStyles.js';
import { canonicalTicker } from '../src/utils/ticker.js';

const cells = line => [...line.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map(m => (m[1] ?? m[2]).trim());

/** The newest daily holdings file Dimensional has for a fund. */
async function dimensional(ticker) {
  for (let back = 0; back < 8; back++) {
    const day = new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
    const resp = await fetch(`https://tools-blob.dimensional.com/etf/${day.replaceAll('-', '')}/${ticker}.csv`);
    if (!resp.ok) continue;
    const [head, ...rows] = (await resp.text()).split(/\r?\n/).filter(Boolean).map(cells);
    const at = k => head.indexOf(k);
    const list = rows.map(c => ({ symbol: c[at('ticker')], name: c[at('description')], isin: c[at('isin')], value: +c[at('market_value')] || 0 }))
      .filter(h => h.isin && h.value > 0);
    if (list.length < 200) throw new Error(`${ticker}: only ${list.length} stocks`);
    return Object.assign(list, { day });
  }
  throw new Error(`${ticker}: no holdings file in the last week`);
}

async function ishares(id) {
  const resp = await fetch(`https://www.ishares.com/us/products/${id}/x/latest-holdings.csv`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const lines = (await resp.text()).split(/\r?\n/);
  const start = lines.findIndex(l => /^"?Ticker/.test(l));
  if (!resp.ok || start < 0) throw new Error(`iShares ${id}: no holdings table`);
  return lines.slice(start + 1).map(cells).filter(c => c[3] === 'Equity')
    .map(c => ({ symbol: c[0], name: c[1], value: +c[4].replace(/,/g, '') || 0, country: c[9] }));
}

const COUNTRY = { AU: 'Australia', AT: 'Austria', BE: 'Belgium', CA: 'Canada', CH: 'Switzerland', DE: 'Germany', DK: 'Denmark', ES: 'Spain', FI: 'Finland', FR: 'France', GB: 'United Kingdom', HK: 'Hong Kong', IE: 'Ireland', IL: 'Israel', IT: 'Italy', JP: 'Japan', NL: 'Netherlands', NO: 'Norway', NZ: 'New Zealand', PT: 'Portugal', SE: 'Sweden', SG: 'Singapore' };
const region = c => (['Canada', 'Japan'].includes(c) ? c : ['Australia', 'Hong Kong', 'New Zealand', 'Singapore'].includes(c) ? 'Asia' : 'Europe');
const code = s => s.replace(/[^A-Z0-9]/gi, '').toUpperCase();
const LEGAL = /\b(LTD|LIMITED|PLC|INC|CORP|CORPORATION|CO|COMPANY|SA|AG|NV|SE|AB|ASA|OYJ|SPA|A\/S|AS|HOLDINGS?|GROUP|GRP|THE|CLASS|REGISTERED|SHS|ORD|ADR|SPONSORED|SPON|REG|KGAA|PCL|COMMON|STOCK|[A-Z]|DR|NPV)\b/g;
const word = s => s.toUpperCase().replace(/[.,'()&/-]/g, ' ').replace(LEGAL, ' ').replace(/\s+/g, '');

/** Finds a Dimensional holding in an iShares list: ticker and country, else name. */
function finder(list) {
  const byCode = new Map(list.map(h => [`${code(h.symbol)}|${h.country}`, h]));
  const byName = new Map(list.map(h => [word(h.name), h]));
  return h => byCode.get(`${code(h.symbol.replace(/ [A-Z]{1,2}$/, ''))}|${COUNTRY[h.isin.slice(0, 2)]}`) || byName.get(word(h.name));
}

const BOXES = ['Large Value', 'Large Growth', 'Mid Value', 'Mid Growth', 'Small Value', 'Small Growth'];
function mix(holdings, sizeOf, valueShare) {
  const box = Object.fromEntries(BOXES.map(b => [b, 0]));
  let total = 0;
  for (const h of holdings) {
    const size = sizeOf(h);
    if (!size) continue;
    total += h.value;
    box[`${size} Value`] += h.value * valueShare(h, size);
    box[`${size} Growth`] += h.value * (1 - valueShare(h, size));
  }
  const counted = total / holdings.reduce((s, h) => s + h.value, 0);
  if (counted < 0.95) throw new Error(`only ${(counted * 100).toFixed(1)}% of a fund could be sorted`);
  // Whole hundredths of a percent that add to exactly 100%, or a holding would gain or lose dollars
  const parts = BOXES.map(b => Math.round(box[b] / total * 1e4));
  parts[0] += 1e4 - parts.reduce((s, p) => s + p, 0);
  return Object.fromEntries(BOXES.map((b, i) => [b, parts[i] / 1e4]));
}

const [DFAU, DXUV, DFAI, DXIV, DFLV, DFSV, DFIV, DISV, market, msciValue, msciGrowth] = await Promise.all([
  ...['DFAU', 'DXUV', 'DFAI', 'DXIV', 'DFLV', 'DFSV', 'DFIV', 'DISV'].map(dimensional),
  ishares(286762), ishares(239628), ishares(239622),
]);

const style = h => STOCK_STYLES[canonicalTicker(h.symbol.replace(/ US$/, ''))]?.split(' ');
const usSize = h => style(h)?.[1];
const usValue = h => ({ Value: 1, Blend: 0.5, Growth: 0 })[style(h)[2]];

const sizes = new Map();
for (const r of ['Europe', 'Japan', 'Canada', 'Asia']) {
  const list = market.filter(h => region(h.country) === r).sort((a, b) => b.value - a.value);
  const total = list.reduce((s, h) => s + h.value, 0);
  let above = 0;
  for (const h of list) {
    sizes.set(h, above < 0.7 * total ? 'Large' : above < 0.9 * total ? 'Mid' : 'Small');
    above += h.value;
  }
}
const inMarket = finder(market), inValue = finder(msciValue), inGrowth = finder(msciGrowth);
const cheap = new Set([...DFLV, ...DFSV, ...DFIV, ...DISV].map(h => h.isin));
const rate = new Map();
for (const size of ['Large', 'Mid', 'Small']) for (const owned of [true, false]) {
  const same = DFAU.filter(h => usSize(h) === size && cheap.has(h.isin) === owned);
  rate.set(`${size} ${owned}`, same.reduce((s, h) => s + h.value * usValue(h), 0) / same.reduce((s, h) => s + h.value, 0));
}
const guessValue = (h, size) => rate.get(`${size} ${cheap.has(h.isin)}`);
// Not in the market fund at all: too small for it
const intlSize = h => sizes.get(inMarket(h)) ?? 'Small';
const intlValue = (h, size) => {
  const v = inValue(h), g = inGrowth(h);
  if (v || g) return v && g ? 0.5 : v ? 1 : 0;
  return guessValue(h, size);
};

const mixes = {
  DFAU: mix(DFAU, usSize, usValue), DXUV: mix(DXUV, usSize, usValue),
  DFAI: mix(DFAI, intlSize, intlValue), DXIV: mix(DXIV, intlSize, intlValue),
};

if (process.argv.includes('--check')) {
  for (const [t, m] of Object.entries(mixes)) console.log(t, JSON.stringify(m));
  for (const [t, list] of [['DFAI', DFAI], ['DXIV', DXIV]]) {
    const total = list.reduce((s, h) => s + h.value, 0);
    const lost = list.filter(h => !inMarket(h)).sort((a, b) => b.value - a.value);
    console.log(t, 'not in market list', (lost.reduce((s, h) => s + h.value, 0) / total * 100).toFixed(1) + '%', lost.slice(0, 10).map(h => `${h.symbol}/${h.name} ${(h.value / total * 100).toFixed(2)}`).join('; '));
    const flagged = list.filter(h => inValue(h) || inGrowth(h)).reduce((s, h) => s + h.value, 0) / total;
    console.log(t, 'on MSCI value/growth lists', (flagged * 100).toFixed(1) + '%');
  }
  console.log('rates', JSON.stringify([...rate]));
  // DXUV was not used to set the rates, so this shows how close the guess comes
  console.log('DXUV by the guess', JSON.stringify(mix(DXUV, usSize, guessValue)));
} else {
  writeFileSync(new URL('../src/data/fundMixes.js', import.meta.url), `// GENERATED by scripts/update-fund-mixes.mjs. Do not edit by hand.
// What the model's stock funds hold, by size and Value/Growth (Core counted half each).
export const FUND_MIXES_AS_OF = '${DFAU.day}';

export const FUND_MIXES = {
${Object.entries(mixes).map(([t, m]) => `  ${t}: { ${BOXES.map(b => `'${b}': ${m[b]}`).join(', ')} },`).join('\n')}
};
`);
  console.log(`Fund mixes as of ${DFAU.day}`);
}
