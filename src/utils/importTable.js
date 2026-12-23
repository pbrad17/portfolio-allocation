// Shared holdings-import core used by BOTH the Excel (.xlsx) and CSV
// importers. Works on plain rows: an array of rows, each row an array of
// cell values (string | number | Date | exceljs rich objects).
//
// Responsibilities:
//   - locate the header row anywhere in the first 10 rows (custodian files
//     open with preamble like "Positions for account ... as of ...")
//   - map columns via header synonyms (Schwab and Fidelity layouts verified)
//   - parse messy values ($1,234.56, (123.45) negatives, "--", "n/a")
//   - group rows into accounts by Account Name/Number column when present
//   - skip totals/disclaimer/pending rows; backfill name+style from TICKER_DB
//   - tie every row out to the custodian's own market value, and report
//     anything that does not agree (see `warnings`)

import { TICKER_DB } from '../data/tickerDb';
import { formatCurrency } from './formatting';
import { properName } from './properName';
import { canonicalTicker } from './ticker';
import { canonicalStyle } from '../data/styleMapping';

// Header synonyms, matched case-insensitively after trimming.
// NOTE: 'average cost basis' is deliberately ABSENT — it is per-share
// (Fidelity), while costBasis in this app is the TOTAL dollar basis.
export const HEADER_SYNONYMS = {
  ticker:         ['ticker', 'symbol', 'ticker symbol'],
  securityName:   ['security name', 'name', 'description', 'security', 'security description', 'fund name'],
  style:          ['investment style', 'style'],
  quantity:       ['quantity', 'shares', 'qty', 'units', 'share quantity', 'quantity of shares', 'qty (quantity)'],
  price:          ['price', 'last price', 'market price', 'share price', 'current price', 'price per share'],
  // The custodian's own figure: used to tie rows out, never stored
  marketValue:    ['market value', 'mkt val', 'mkt value', 'mkt val (market value)', 'current value'],
  costBasis:      ['cost basis', 'basis', 'total cost', 'cost', 'cost basis total', 'total cost basis', 'adjusted cost basis'],
  acquiredDate:   ['acquired date', 'acquisition date', 'purchase date', 'date acquired', 'acquired', 'open date', 'purchased'],
  proposedChange: ['proposed change', 'change', 'proposed'],
  accountName:    ['account', 'account name'],
  accountNumber:  ['account number', 'account #', 'acct number'],
};

// Row labels that are not holdings (totals, custodian noise)
const TOTAL_LABELS = new Set(['total', 'totals', 'grand total', 'account total', 'positions total']);
const SKIP_TICKER_VALUES = new Set([...TOTAL_LABELS, 'pending activity', 'symbol']);

// Schwab reports the cash balance as a label with only a market value
const CASH_ROW_RE = /^cash (&|and) cash investments?$/i;

// Advisor Center instead reports it in a totals block above the header row:
// a row of labels with the amounts on the row beneath.
function preambleAmount(rows, headerRowIndex, labelRe) {
  for (let r = 0; r < headerRowIndex - 1; r++) {
    const col = (rows[r] || []).findIndex(cell => labelRe.test(cellToText(cell).trim()));
    if (col >= 0) return parseNumberCell(rows[r + 1][col]);
  }
  return 0;
}

// Schwab Advisor Center heads the ticker column "Symbol/CUSIP" (bonds carry a
// CUSIP there). Reduce any symbol-and-CUSIP header to its symbol half.
function headerText(cell) {
  return cellToText(cell).trim().toLowerCase().replace(/\s+/g, ' ')
    .replace(/^cusip ?(\/|or|&) ?(?=symbol|ticker)/, '')
    .replace(/^(symbol|ticker) ?(\/|or|&|\() ?cusip ?#?\)?$/, '$1');
}

const CUSIP_RE = /^(?=.*\d)[A-Z0-9]{9}$/;

// Do two dollar amounts agree, allowing for prices rounded to the cent?
function agrees(a, b, tolerance = 0.005) {
  return Math.abs(a - b) <= Math.max(1, Math.abs(b) * tolerance);
}

// Turn the custodian's quantity / price / value into the quantity and price
// this app stores, where value is always quantity x price.
function normalizeAmounts(quantity, price, value, isCash) {
  if (!value || agrees(quantity * price, value)) return { quantity, price };
  // Bonds are quoted per $100 of face, so 50,000 face at 101.50 is stored as
  // 500 units. The 5% leaves room for accrued interest in the custodian value.
  if (agrees((quantity * price) / 100, value, 0.05)) return { quantity: quantity / 100, price };
  // Cash and money market rows often carry nothing but a value
  if (isCash && !quantity) return { quantity: value, price: 1 };
  return { quantity, price };
}

// With no custodian value to check, a CUSIP held in the thousands at a price
// near par is a bond quoted per $100 of face, unless its cost disagrees.
function isFaceAmount(ticker, quantity, price, costBasis) {
  return CUSIP_RE.test(ticker) && quantity >= 1000 && price >= 20 && price <= 200
    && !(costBasis > (quantity * price) / 10);
}

// 'last price change' must not beat 'last price' — synonyms are exact-match
// per cell, so order within a row decides ties; prefer the FIRST match per
// field (Fidelity puts Last Price before Last Price Change).

export function cellToText(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(r => r.text).join('');
    if (v.text != null) return String(v.text);
    if (v.result != null) return String(v.result);
    return '';
  }
  return String(v);
}

export function parseNumberCell(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && typeof v.result === 'number') return v.result;
  const text = cellToText(v).trim();
  if (!text || /^(--|-|n\/a|na)$/i.test(text)) return 0;
  const cleaned = text.replace(/[$,()%\s]/g, m => (m === '(' ? '-' : ''));
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

export function parseDateCell(v) {
  if (v == null || v === '') return '';
  let d = null;
  if (v instanceof Date) d = v;
  else if (typeof v === 'object' && v.result instanceof Date) d = v.result;
  else {
    const text = cellToText(v).trim();
    if (!text || /^(--|n\/a|na)$/i.test(text)) return '';
    const parsed = new Date(text);
    if (!isNaN(parsed.getTime())) d = parsed;
  }
  if (!d) return '';
  // Excel/ISO dates come in as UTC midnight — use UTC parts
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Locate the header row + column map within the first 10 rows.
// Returns { headerRowIndex, colMap } or null when no ticker column found.
export function findHeaderRow(rows) {
  const maxScan = Math.min(10, rows.length);
  for (let r = 0; r < maxScan; r++) {
    const colMap = {};
    (rows[r] || []).forEach((cell, idx) => {
      const text = headerText(cell);
      if (!text) return;
      for (const [field, synonyms] of Object.entries(HEADER_SYNONYMS)) {
        if (colMap[field] == null && synonyms.includes(text)) {
          colMap[field] = idx;
        }
      }
    });
    if (colMap.ticker != null) {
      // This app's own exports carry a computed Market Value that goes stale
      // when a quantity is edited in the file, so it cannot check anything.
      const ownExport = (rows[r] || []).some(cell => headerText(cell) === 'post value');
      if (ownExport) delete colMap.marketValue;
      return { headerRowIndex: r, colMap, ownExport };
    }
  }
  return null;
}

// Parse a plain-rows table into accounts of holdings.
// Returns { accounts: [{ name, managed, holdings }], rowCount, warnings } —
// accounts have NO ids; AppContext.importAccounts assigns them on insert.
// `warnings` are sentences for the advisor: money in the file that did not
// make it into the import, or made it in at a different amount.
export function tableToAccounts(rows, defaultAccountName) {
  const header = findHeaderRow(rows);
  if (!header) return null;
  const { headerRowIndex, colMap, ownExport } = header;

  // Custodian preambles often name the account better than the file name
  // does — e.g. Schwab: "Positions for account Individual ...789 as of ..."
  let accountFromPreamble = null;
  for (let r = 0; r < headerRowIndex; r++) {
    for (const cell of rows[r] || []) {
      const m = cellToText(cell).match(/for account\s+(.+?)\s+as of/i);
      if (m) { accountFromPreamble = m[1].trim().replace(/[,"]+$/, ''); break; }
    }
    if (accountFromPreamble) break;
  }
  if (accountFromPreamble) defaultAccountName = accountFromPreamble;

  const groups = new Map(); // account name -> holdings[]
  const warnings = [];
  let importedValue = 0;
  const accountTotal = preambleAmount(rows, headerRowIndex, /^total account value$/i);
  const cashTotal = preambleAmount(rows, headerRowIndex, /^total cash (&|and) cash investments?$/i);
  let reportedTotal = accountTotal || null;

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const get = (field) => (colMap[field] != null ? row[colMap[field]] : null);

    // Fidelity money markets export as "SPAXX**" — strip marker asterisks
    let rawTicker = canonicalTicker(cellToText(get('ticker')).trim().toUpperCase().replace(/\*+$/, ''));
    let name = cellToText(get('securityName')).trim();
    if (!rawTicker && !name) continue;
    const marketValue = parseNumberCell(get('marketValue'));
    if (CASH_ROW_RE.test(rawTicker || name)) {
      rawTicker = '$$$$';
      name = 'Cash';
    }
    if (SKIP_TICKER_VALUES.has(rawTicker.toLowerCase())) {
      if (TOTAL_LABELS.has(rawTicker.toLowerCase())) reportedTotal = marketValue;
      else if (marketValue) warnings.push(`${rawTicker} of ${formatCurrency(marketValue)} was not imported.`);
      continue;
    }
    // Custodian trailer rows: long disclaimer text in the first column with
    // no other data — skip anything with no ticker and no quantity/price
    if (!rawTicker && !parseNumberCell(get('quantity')) && !parseNumberCell(get('price'))) {
      if (marketValue) warnings.push(`${name} at ${formatCurrency(marketValue)} was not imported: it has no symbol, quantity or price.`);
      continue;
    }

    let style = canonicalStyle(cellToText(get('style')).trim());
    let securityName = properName(name, rawTicker);
    const dbEntry = TICKER_DB[rawTicker];
    if (dbEntry) {
      if (!securityName) securityName = dbEntry.name;
      if (!style) style = dbEntry.style;
    }
    if (!style && /\bmoney market\b/i.test(securityName)) style = 'Cash';

    const amounts = normalizeAmounts(
      parseNumberCell(get('quantity')), parseNumberCell(get('price')), marketValue, style === 'Cash');
    const costBasis = parseNumberCell(get('costBasis'));
    const faceAmount = !ownExport && !marketValue && isFaceAmount(rawTicker, amounts.quantity, amounts.price, costBasis);
    if (faceAmount) amounts.quantity /= 100;
    const value = amounts.quantity * amounts.price;
    if (faceAmount) {
      warnings.push(`${rawTicker} has no market value in the file. It was read as a bond priced per $100 of face, worth ${formatCurrency(value)}.`);
    }
    importedValue += value;
    if (marketValue && !agrees(value, marketValue, amounts.quantity === parseNumberCell(get('quantity')) ? 0.005 : 0.05)) {
      warnings.push(`${rawTicker || name} came in at ${formatCurrency(value)}, but the file values it at ${formatCurrency(marketValue)}.`);
    }

    const holding = {
      ticker: rawTicker,
      securityName,
      style,
      ...amounts,
      costBasis: costBasis > 0 ? costBasis : 0,
      acquiredDate: parseDateCell(get('acquiredDate')),
      proposedChange: parseNumberCell(get('proposedChange')),
    };

    // Account grouping: prefer Account Name over Account Number (Fidelity
    // carries both); fall back to the sheet/file-derived default.
    const acctName =
      (colMap.accountName != null && cellToText(get('accountName')).trim()) ||
      (colMap.accountNumber != null && cellToText(get('accountNumber')).trim()) ||
      defaultAccountName;
    if (!groups.has(acctName)) groups.set(acctName, []);
    groups.get(acctName).push(holding);
  }

  // Add the cash only if that brings the rows closer to the account's total:
  // a cash or money market row may already hold it.
  if (cashTotal && (!accountTotal
    || Math.abs(importedValue + cashTotal - accountTotal) < Math.abs(importedValue - accountTotal))) {
    if (groups.size > 1) {
      warnings.push(`Cash of ${formatCurrency(cashTotal)} was not imported: the file does not say which account holds it.`);
    } else {
      const [acctName = defaultAccountName] = groups.keys();
      groups.set(acctName, [{
        ticker: '$$$$', securityName: 'Cash', style: 'Cash', quantity: cashTotal, price: 1,
        costBasis: 0, acquiredDate: '', proposedChange: 0,
      }, ...(groups.get(acctName) || [])]);
      importedValue += cashTotal;
    }
  }

  const accounts = [];
  let rowCount = 0;
  for (const [acctName, holdings] of groups) {
    if (holdings.length > 0) {
      accounts.push({ name: acctName, managed: true, holdings });
      rowCount += holdings.length;
    }
  }
  // The lines above the holdings may give the account number. Only used to
  // suggest which account to update; importAccounts never stores it.
  if (accounts.length === 1) accounts[0].source = rows.slice(0, headerRowIndex).flat().map(cellToText).join(' ');
  // Rows can all agree and the file still hold money we never saw
  if (reportedTotal && accounts.length === 1 && warnings.length === 0 && !agrees(importedValue, reportedTotal, 0.01)) {
    warnings.push(`${accounts[0].name} came in at ${formatCurrency(importedValue)}, but the file's total is ${formatCurrency(reportedTotal)}.`);
  }
  return { accounts, rowCount, warnings };
}
