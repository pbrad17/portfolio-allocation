import {
  STYLE_TO_CATEGORY, SUMMARY_SECTIONS, TARGET_ROLLUP, VALUE_SLEEVES,
  displayName, sleeveOf, summarySections,
} from '../data/styleMapping';
import { isSheltered } from '../data/accountTax';
import { FUND_MIXES, FUND_MIXES_AS_OF } from '../data/fundMixes';
import { formatCurrency, formatDate, formatPercent } from './formatting';
import { canonicalTicker } from './ticker';

export function getMarketValue(holding) {
  return (holding.quantity || 0) * (holding.price || 0);
}

export function getPostValue(holding) {
  return getMarketValue(holding) + (holding.proposedChange || 0);
}

/** Anything but a blank row: a private note or a bond may have no ticker. */
export function isListed(holding) {
  return !!(holding.ticker || holding.securityName || getMarketValue(holding) || getPostValue(holding));
}

export function getAccountTotal(holdings) {
  return holdings.reduce((sum, h) => sum + getPostValue(h), 0);
}

// ---------------------------------------------------------------------------
// Excluded holdings
//
// A holding the advisor set aside (`excluded`: money earmarked for something
// else) stays in its account and on Positions, but is left out of everything
// measured against the target allocation. Whatever leaves it out says so.
// ---------------------------------------------------------------------------

/** The accounts as the allocation sees them: without excluded holdings. */
export function allocationAccounts(accounts) {
  return accounts.map(a => (a.holdings.some(h => h.excluded)
    ? { ...a, holdings: a.holdings.filter(h => !h.excluded) } : a));
}

/** What is left out, in the advisor's order (new ones last). `matters` can narrow it. */
export function getExcluded(accounts, matters = () => true) {
  return accounts.flatMap(a => a.holdings
    .filter(h => h.excluded && matters(h) && Math.abs(getPostValue(h)) >= 0.005)
    .map(h => ({
      ticker: h.ticker || '', name: h.securityName || (h.ticker ? '' : 'Unnamed Holding'), account: a.name, value: getPostValue(h),
      id: h.id, accountId: a.id, note: h.note, noteInPdf: h.noteInPdf, order: h.asideOrder,
    })))
    .sort((x, y) => (x.order ?? Infinity) - (y.order ?? Infinity) || 0); // two with no order stay as they are
}

// ---------------------------------------------------------------------------
// Cost basis / capital gains
//
// costBasis is the TOTAL dollar basis for the position (not per share) and is
// OPTIONAL: 0/blank means "unknown" — every gain function returns null in
// that case so the UI can render an em-dash instead of a fake $0 gain.
// acquiredDate (ISO string, optional) drives the short/long-term split.
// ---------------------------------------------------------------------------

const CASH_TICKER_RE = /^\$+$/;

export function hasKnownBasis(holding) {
  return (holding.costBasis || 0) > 0;
}

export function getUnrealizedGain(holding) {
  if (!hasKnownBasis(holding)) return null;
  return getMarketValue(holding) - holding.costBasis;
}

// Coerce an as-of value to a local-midnight Date. Accepts a Date or the
// 'YYYY-MM-DD' string the Assumptions tab stores; anything unusable falls back
// to today so a blank as-of date never breaks the gain columns.
export function toAsOfDate(asOf) {
  if (asOf instanceof Date && !isNaN(asOf.getTime())) return asOf;
  if (typeof asOf === 'string' && asOf) {
    const parsed = new Date(asOf + 'T00:00:00');
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

// true = long-term (held MORE than 1 year), false = short-term, null =
// unknown date. IRS rule: a sale on or before the one-year anniversary of
// the acquisition date is short-term; long-term starts the day after.
//
// asOf defaults to today but callers should pass the session's as-of date:
// a report run for a past quarter must classify holding periods as of THAT
// date, not as of whenever the PDF happens to be generated.
export function isLongTerm(acquiredDate, asOf = new Date()) {
  if (!acquiredDate) return null;
  const d = new Date(acquiredDate + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const oneYearLater = new Date(d);
  oneYearLater.setFullYear(oneYearLater.getFullYear() + 1);
  // Compare calendar days, not timestamps — the anniversary day itself is ST
  const asOfRef = toAsOfDate(asOf);
  const asOfDay = new Date(asOfRef.getFullYear(), asOfRef.getMonth(), asOfRef.getDate());
  return asOfDay > oneYearLater;
}

// Estimated realized gain if the proposed sell is executed, using the
// average-cost method: the sold fraction of market value carries the same
// fraction of total basis. Returns null unless this row is a sell
// (proposedChange < 0) with a known basis and positive market value.
// assumeLongTerm is the advisor's setting for holdings with no purchase date;
// a date on file always wins, and `assumed` marks where the setting was used.
export function getRealizedGain(holding, asOf, assumeLongTerm = false) {
  const mv = getMarketValue(holding);
  const change = holding.proposedChange || 0;
  if (change >= 0 || mv <= 0 || !hasKnownBasis(holding)) return null;
  const fraction = Math.min(1, -change / mv);
  const term = isLongTerm(holding.acquiredDate, asOf); // true LT / false ST / null unknown
  const assumed = term === null && !!assumeLongTerm;
  return {
    amount: fraction * (mv - holding.costBasis),
    fraction,
    term: assumed ? true : term,
    assumed,
  };
}

// Household-level gain rollup across accounts (managed + unmanaged alike —
// capital gains are a tax question, not a management-scope question).
//
// TAX AWARENESS: the top-level realized/unrealized fields keep their original
// meaning (every account, so nothing that already consumes them changes), and
// the summary additionally carries `taxable` and `sheltered` splits. Anything
// presenting a realized figure as a TAX consequence must read `.taxable` —
// a sell inside an IRA or 401(k) realizes nothing the client will ever be
// taxed on, and reporting it as a capital gain is simply wrong.
export function getGainSummary(accounts, asOf, assumeLongTerm = false) {
  const bucket = () => ({
    unrealized: 0,
    realized: 0,
    realizedLT: 0,
    realizedAssumedLT: 0, // the part of realizedLT with no purchase date
    realizedST: 0,
    realizedUnknownTerm: 0,
    sellCount: 0,
    positionsWithBasis: 0,
  });
  const summary = {
    unrealized: 0,
    positionsWithBasis: 0,
    positionsWithoutBasis: 0, // non-cash positions with value but no basis
    realized: 0,
    realizedLT: 0,
    realizedAssumedLT: 0, // the part of realizedLT with no purchase date
    realizedST: 0,
    realizedUnknownTerm: 0,
    sellCount: 0,
    sellsWithoutBasis: 0, // proposed sells whose gain can't be estimated
    taxable: bucket(),
    sheltered: bucket(),
    shelteredAccountCount: 0,
  };
  for (const acct of accounts) {
    const side = isSheltered(acct) ? summary.sheltered : summary.taxable;
    if (isSheltered(acct)) summary.shelteredAccountCount += 1;
    for (const h of acct.holdings) {
      const isCash = CASH_TICKER_RE.test(h.ticker || '');
      const mv = getMarketValue(h);
      const unrealized = getUnrealizedGain(h);
      if (unrealized != null) {
        summary.unrealized += unrealized;
        summary.positionsWithBasis += 1;
        side.unrealized += unrealized;
        side.positionsWithBasis += 1;
      } else if (!isCash && mv > 0) {
        summary.positionsWithoutBasis += 1;
      }
      const realized = getRealizedGain(h, asOf, assumeLongTerm);
      if (realized != null) {
        summary.realized += realized.amount;
        summary.sellCount += 1;
        side.realized += realized.amount;
        side.sellCount += 1;
        if (realized.assumed) { summary.realizedAssumedLT += realized.amount; side.realizedAssumedLT += realized.amount; }
        if (realized.term === true) { summary.realizedLT += realized.amount; side.realizedLT += realized.amount; }
        else if (realized.term === false) { summary.realizedST += realized.amount; side.realizedST += realized.amount; }
        else { summary.realizedUnknownTerm += realized.amount; side.realizedUnknownTerm += realized.amount; }
      } else if (!isCash && (h.proposedChange || 0) < 0 && mv > 0 && !hasKnownBasis(h)) {
        summary.sellsWithoutBasis += 1;
      }
    }
  }
  return summary;
}

export function getPortfolioTotal(accounts) {
  return accounts.reduce((sum, acct) => sum + getAccountTotal(acct.holdings), 0);
}

// Sum post values by category for a set of accounts. The value sleeves stand
// alone only in the model view; otherwise they fold into Domestic / Foreign.
function getCategoryTotals(accounts, customSecurities, view) {
  const categoryTotals = {};
  const add = (category, value) => {
    const cat = view === 'model' ? category : VALUE_SLEEVES[category] || category;
    categoryTotals[cat] = (categoryTotals[cat] || 0) + value;
  };
  for (const acct of accounts) {
    for (const h of acct.holdings) {
      const postVal = getPostValue(h);
      if (h.style && h.style.startsWith('Custom: ')) {
        const csTicker = h.style.slice(8);
        const cs = customSecurities[csTicker];
        if (cs) {
          for (const [cat, pct] of Object.entries(cs.allocations)) {
            add(cat, postVal * pct);
          }
        } else {
          add('Other Equity', postVal);
        }
      } else {
        add(sleeveOf(h.style) || 'Other Equity', postVal);
      }
    }
  }
  return categoryTotals;
}

// Where getCategoryTotals has to guess or comes up short, in sentences for the
// Summary, the PDF tab and the PDF itself.
export function getClassificationGaps(accounts, customSecurities = {}) {
  const unstyled = { names: new Set(), value: 0 };
  const customValues = {};
  for (const h of allocationAccounts(accounts).flatMap(a => a.holdings)) {
    const value = getPostValue(h);
    if (Math.abs(value) < 0.005) continue;
    const custom = h.style?.startsWith('Custom: ') ? h.style.slice(8) : null;
    if (custom && customSecurities[custom]) {
      customValues[custom] = (customValues[custom] || 0) + value;
    } else if (custom || !STYLE_TO_CATEGORY[h.style]) {
      unstyled.names.add(h.ticker || h.securityName || 'an unnamed holding');
      unstyled.value += value;
    }
  }

  const gaps = [];
  const names = [...unstyled.names];
  if (names.length > 0) {
    const list = names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '');
    gaps.push(`${list} (${formatCurrency(unstyled.value)}) ${names.length === 1 ? 'has' : 'have'} no style, so ${names.length === 1 ? 'it counts' : 'they count'} as Other Equity.`);
  }
  for (const [ticker, value] of Object.entries(customValues)) {
    const split = Object.values(customSecurities[ticker].allocations).reduce((s, pct) => s + pct, 0);
    if (Math.abs(split - 1) < 0.0005) continue;
    gaps.push(`${ticker} is split ${formatPercent(split)} across categories instead of 100%, so ${formatCurrency(Math.abs(1 - split) * value)} is ${split < 1 ? 'left out' : 'counted twice'}.`);
  }
  return gaps;
}

// Portfolio columns / targets / reallocation are computed on the managed
// basis (accounts where managed !== false); Overall columns include every
// account. `total` keeps its old meaning (managed total) for compatibility.
export function getSummaryData(allAccounts, targetProfile, customSecurities = {}, view = 'condensed') {
  const accounts = allocationAccounts(allAccounts);
  const managedAccounts = accounts.filter(a => a.managed !== false);
  const total = getPortfolioTotal(managedAccounts);
  const overallTotal = getPortfolioTotal(accounts);

  const categoryTotals = getCategoryTotals(managedAccounts, customSecurities, view);
  const overallCategoryTotals = getCategoryTotals(accounts, customSecurities, view);

  const rows = [];
  const allCategories = summarySections(view).flatMap(s => s.categories);

  for (const cat of allCategories) {
    const portfolioDollar = categoryTotals[cat] || 0;
    const portfolioPct = total > 0 ? portfolioDollar / total : 0;
    const overallDollar = overallCategoryTotals[cat] || 0;
    const overallPct = overallTotal > 0 ? overallDollar / overallTotal : 0;

    // Target rollup: child categories (e.g. Municipal Bonds → Investment
    // Grade) render as INDENTED SUB-ROWS under their parent: they display
    // their own $ / % for visibility but carry no target columns, and the
    // parent row displays the COMBINED position so its Portfolio % reads
    // consistently against its target. Section/grand totals and the pie
    // chart must not double-count: totals skip subRow rows (the parent's
    // combined figures already include them), and the pie uses the own*
    // fields so parent and child appear as separate, non-overlapping slices.
    if (TARGET_ROLLUP[cat]) {
      rows.push({
        category: cat,
        label: displayName(cat),
        subRow: true,
        portfolioDollar,
        portfolioPct,
        overallDollar,
        overallPct,
        ownPortfolioPct: portfolioPct,
        ownOverallPct: overallPct,
        targetDollar: null,
        targetPct: null,
        reallocation: null,
        difference: null,
        rollsInto: TARGET_ROLLUP[cat],
      });
      continue;
    }

    const children = Object.keys(TARGET_ROLLUP).filter(child => TARGET_ROLLUP[child] === cat);
    const combinedDollar = portfolioDollar + children.reduce((s, child) => s + (categoryTotals[child] || 0), 0);
    const combinedPct = total > 0 ? combinedDollar / total : 0;
    const combinedOverallDollar = overallDollar + children.reduce((s, child) => s + (overallCategoryTotals[child] || 0), 0);
    const combinedOverallPct = overallTotal > 0 ? combinedOverallDollar / overallTotal : 0;

    // Domestic / Foreign targets include their value sleeve, so take it back
    // out where that sleeve has a row of its own
    const valueTarget = view === 'model' ? targetProfile[`${cat} Value`] || 0 : 0;
    const targetPct = (targetProfile[cat] || 0) - valueTarget;
    const reallocation = total > 0 ? (targetPct - combinedPct) * total : 0;
    const difference = combinedPct - targetPct;

    rows.push({
      category: cat,
      label: displayName(cat),
      // Display values: combined when this category has rollup children
      portfolioDollar: children.length > 0 ? combinedDollar : portfolioDollar,
      portfolioPct: children.length > 0 ? combinedPct : portfolioPct,
      overallDollar: children.length > 0 ? combinedOverallDollar : overallDollar,
      overallPct: children.length > 0 ? combinedOverallPct : overallPct,
      // Own-only values (pie chart slices, breakdowns)
      ownPortfolioPct: portfolioPct,
      ownOverallPct: overallPct,
      targetDollar: targetPct * total,
      targetPct,
      reallocation,
      difference,
      ...(children.length > 0 ? { includesRollup: children } : {}),
    });
  }

  return { rows, total, overallTotal };
}

export function getSectionTotal(rows, categories) {
  return categories.reduce(
    (acc, cat) => {
      const row = rows.find(r => r.category === cat);
      // Sub-rows are already inside their parent's combined figures —
      // adding them again would double-count
      if (row && !row.subRow) {
        acc.portfolioDollar += row.portfolioDollar;
        acc.portfolioPct += row.portfolioPct;
        acc.overallDollar += row.overallDollar;
        acc.overallPct += row.overallPct;
        acc.targetDollar += row.targetDollar;
        acc.targetPct += row.targetPct;
        acc.reallocation += row.reallocation;
        acc.difference += row.difference;
      }
      return acc;
    },
    { portfolioDollar: 0, portfolioPct: 0, overallDollar: 0, overallPct: 0, targetDollar: 0, targetPct: 0, reallocation: 0, difference: 0 }
  );
}

// Equity that does NOT carry a style box.
//
// The capitalization page only models the 18 Domestic/Foreign size x
// value-growth combinations. Emerging Markets, Real Estate and Other Equity
// are equity but have no size/style axis in this model, and a composite
// custom security is split across categories rather than boxed. All of it was
// simply absent from the page while the total row still read "Total ... 100%",
// which implies a coverage the page does not have. This quantifies the gap so
// both the tab and the PDF can state it.
const EQUITY_CATEGORIES = new Set([...SUMMARY_SECTIONS.Equities, ...Object.keys(VALUE_SLEEVES)]);
const BOXED_CATEGORIES = new Set(['Domestic', 'Foreign']);

/** Could this holding belong on the capitalization page? */
export const isEquityHolding = h => !STYLE_TO_CATEGORY[h.style] || EQUITY_CATEGORIES.has(STYLE_TO_CATEGORY[h.style]);

function getEquityCoverage(accounts, customSecurities, styledCurrent, styledPost) {
  const buckets = new Map();
  const add = (category, current, post) => {
    const entry = buckets.get(category) || { category, current: 0, post: 0 };
    entry.current += current;
    entry.post += post;
    buckets.set(category, entry);
  };

  for (const acct of accounts) {
    for (const h of acct.holdings) {
      const current = getMarketValue(h);
      const post = getPostValue(h);
      if (current === 0 && post === 0) continue;

      const cs = h.style?.startsWith('Custom: ') && customSecurities?.[h.style.slice(8)];
      if (cs) {
        // Only the equity slice of a composite counts as missing equity
        let equityShare = 0;
        for (const [cat, pct] of Object.entries(cs.allocations || {})) {
          if (EQUITY_CATEGORIES.has(cat)) equityShare += pct;
        }
        if (equityShare > 0) add('Custom securities', current * equityShare, post * equityShare);
        continue;
      }

      const category = STYLE_TO_CATEGORY[h.style];
      // No style, or a deleted custom security: the Summary counts it as Other Equity
      if (!category) { add('Unclassified', current, post); continue; }
      if (!EQUITY_CATEGORIES.has(category) || BOXED_CATEGORIES.has(category)) continue;
      add(category, current, post);
    }
  }

  const excluded = [...buckets.values()].sort((a, b) => b.post - a.post);
  const excludedCurrent = excluded.reduce((s, e) => s + e.current, 0);
  const excludedPost = excluded.reduce((s, e) => s + e.post, 0);
  const totalEquityPost = styledPost + excludedPost;

  return {
    styledCurrent,
    styledPost,
    excluded,
    excludedCurrent,
    excludedPost,
    totalEquityCurrent: styledCurrent + excludedCurrent,
    totalEquityPost,
    // Share of household equity this page actually represents
    coveragePct: totalEquityPost > 0 ? styledPost / totalEquityPost : 1,
    complete: excludedPost === 0 && excludedCurrent === 0,
  };
}

/** What the page shows, in plain words, for the tab and the PDF. */
export const CAP_NOTE = 'Percentages are shares of U.S. and International stocks, not of the whole portfolio.';
export const CAP_TARGET_NOTE = 'Targets reflect the stock funds in the model portfolio.';
/** The method behind the targets: shown on hover in the app only. */
export const CAP_TARGET_DETAIL = 'Targets are the size and Value/Growth mix of the model\'s stock funds ' +
  `(DFAU, DXUV, DFAI, DXIV) as of ${formatDate(FUND_MIXES_AS_OF)}. Those four funds are split by what they hold; ` +
  'every other holding counts by its one style, with Core counted half as Value and half as Growth.';

export function getCapitalizationData(allAccounts, targetProfile, customSecurities = {}) {
  const accounts = allocationAccounts(allAccounts);
  const total = getPortfolioTotal(accounts);

  const domesticPrefix = 'Domestic';
  const foreignPrefix = 'Foreign';
  const caps = ['Large', 'Mid', 'Small'];
  const vgStyles = ['Value', 'Growth'];

  // All styles including Blend (for aggregation)
  const allStylesFor = (prefix) => caps.flatMap(cap =>
    ['Value', 'Blend', 'Growth'].map(s => `${prefix} ${cap} ${s}`)
  );
  // Output styles (Value/Growth only, 6 rows)
  const outputStylesFor = (prefix) => caps.flatMap(cap =>
    vgStyles.map(s => `${prefix} ${cap} ${s}`)
  );

  const domesticAllStyles = allStylesFor(domesticPrefix);
  const foreignAllStyles = allStylesFor(foreignPrefix);
  const domesticOutputStyles = outputStylesFor(domesticPrefix);
  const foreignOutputStyles = outputStylesFor(foreignPrefix);

  function calcSection(allStyles, outputStyles, sectionTarget, valueTarget, coreFund, valueFund) {
    const prefix = allStyles[0].split(' ')[0]; // Domestic or Foreign
    const currentByStyle = {};
    const postByStyle = {};

    for (const acct of accounts) {
      for (const h of acct.holdings) {
        if (allStyles.includes(h.style)) {
          // A model fund counts by what it holds, any other holding by its one style
          const mix = FUND_MIXES[canonicalTicker(h.ticker)];
          const parts = mix ? Object.entries(mix).map(([box, share]) => [`${prefix} ${box}`, share]) : [[h.style, 1]];
          for (const [style, share] of parts) {
            currentByStyle[style] = (currentByStyle[style] || 0) + getMarketValue(h) * share;
            postByStyle[style] = (postByStyle[style] || 0) + getPostValue(h) * share;
          }
        }
      }
    }

    // Split Blend 50/50 into Value and Growth
    for (const cap of caps) {
      const blendKey = `${prefix} ${cap} Blend`;
      const valueKey = `${prefix} ${cap} Value`;
      const growthKey = `${prefix} ${cap} Growth`;
      const blendCurrent = currentByStyle[blendKey] || 0;
      const blendPost = postByStyle[blendKey] || 0;
      if (blendCurrent || blendPost) {
        currentByStyle[valueKey] = (currentByStyle[valueKey] || 0) + blendCurrent / 2;
        currentByStyle[growthKey] = (currentByStyle[growthKey] || 0) + blendCurrent / 2;
        postByStyle[valueKey] = (postByStyle[valueKey] || 0) + blendPost / 2;
        postByStyle[growthKey] = (postByStyle[growthKey] || 0) + blendPost / 2;
      }
    }

    const currentTotal = outputStyles.reduce((s, st) => s + (currentByStyle[st] || 0), 0);
    const postTotal = outputStyles.reduce((s, st) => s + (postByStyle[st] || 0), 0);

    // Targets: the model's core and value funds, each by what it really holds
    // (advisor decision 2026-12-22, replacing a typed 50/30/20 and 60/40)
    const rows = outputStyles.map(style => {
      const box = style.replace(`${prefix} `, '');
      const targetPct = (sectionTarget - valueTarget) * FUND_MIXES[coreFund][box] + valueTarget * FUND_MIXES[valueFund][box];

      const currentDollar = currentByStyle[style] || 0;
      const postDollar = postByStyle[style] || 0;
      const currentPct = total > 0 ? currentDollar / total : 0;
      const postPct = total > 0 ? postDollar / total : 0;
      const difference = postPct - targetPct;

      return {
        style: style.replace('Domestic ', '').replace('Foreign ', ''),
        fullStyle: style,
        currentDollar,
        currentPct,
        changeDollar: postDollar - currentDollar,
        postDollar,
        postPct,
        targetPct,
        difference,
      };
    });

    return {
      rows,
      currentTotal,
      postTotal,
      changeTotal: postTotal - currentTotal,
      currentTotalPct: total > 0 ? currentTotal / total : 0,
      postTotalPct: total > 0 ? postTotal / total : 0,
      targetTotalPct: sectionTarget,
    };
  }

  const domesticTarget = targetProfile['Domestic'] || 0;
  const foreignTarget = targetProfile['Foreign'] || 0;

  const domestic = calcSection(domesticAllStyles, domesticOutputStyles, domesticTarget, targetProfile['Domestic Value'] || 0, 'DFAU', 'DXUV');
  const foreign = calcSection(foreignAllStyles, foreignOutputStyles, foreignTarget, targetProfile['Foreign Value'] || 0, 'DFAI', 'DXIV');

  // Recompute all percentages relative to total equity (not full portfolio)
  const currentEquityTotal = domestic.currentTotal + foreign.currentTotal;
  const postEquityTotal = domestic.postTotal + foreign.postTotal;
  const equityTargetTotal = domesticTarget + foreignTarget;

  function applyEquityPcts(section, sectionTarget) {
    for (const row of section.rows) {
      row.currentPct = currentEquityTotal > 0 ? row.currentDollar / currentEquityTotal : 0;
      row.postPct = postEquityTotal > 0 ? row.postDollar / postEquityTotal : 0;
      row.targetPct = equityTargetTotal > 0 ? row.targetPct / equityTargetTotal : 0;
      row.difference = row.postPct - row.targetPct;
    }
    section.currentTotalPct = currentEquityTotal > 0 ? section.currentTotal / currentEquityTotal : 0;
    section.postTotalPct = postEquityTotal > 0 ? section.postTotal / postEquityTotal : 0;
    section.targetTotalPct = equityTargetTotal > 0 ? sectionTarget / equityTargetTotal : 0;
  }

  applyEquityPcts(domestic, domesticTarget);
  applyEquityPcts(foreign, foreignTarget);

  // Combined
  const combinedRows = domestic.rows.map((dRow, i) => {
    const fRow = foreign.rows[i];
    const currentDollar = dRow.currentDollar + fRow.currentDollar;
    const postDollar = dRow.postDollar + fRow.postDollar;
    const currentPct = dRow.currentPct + fRow.currentPct;
    const postPct = dRow.postPct + fRow.postPct;
    const targetPct = dRow.targetPct + fRow.targetPct;
    return {
      style: dRow.style,
      currentDollar,
      currentPct,
      changeDollar: dRow.changeDollar + fRow.changeDollar,
      postDollar,
      postPct,
      targetPct,
      difference: postPct - targetPct,
    };
  });

  const combined = {
    rows: combinedRows,
    currentTotal: domestic.currentTotal + foreign.currentTotal,
    postTotal: domestic.postTotal + foreign.postTotal,
    changeTotal: domestic.changeTotal + foreign.changeTotal,
    currentTotalPct: domestic.currentTotalPct + foreign.currentTotalPct,
    postTotalPct: domestic.postTotalPct + foreign.postTotalPct,
    targetTotalPct: equityTargetTotal > 0 ? 1 : 0,
  };

  return {
    domestic,
    foreign,
    combined,
    portfolioTotal: total,
    // Every percentage above is a share of STYLE-BOXED equity. `coverage`
    // says how much equity that actually is.
    coverage: getEquityCoverage(
      accounts, customSecurities,
      domestic.currentTotal + foreign.currentTotal,
      domestic.postTotal + foreign.postTotal
    ),
  };
}
