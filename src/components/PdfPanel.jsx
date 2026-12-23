import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Document, Page, Text, View, StyleSheet, pdf, Image,
} from '@react-pdf/renderer';
import html2canvas from 'html2canvas';
import { useAppContext } from '../AppContext';
import { TARGET_PROFILES } from '../data/targetProfiles';
import { displayName, summarySections } from '../data/styleMapping';
import {
  CAP_NOTE, CAP_TARGET_NOTE,
  getSummaryData, getSectionTotal, getCapitalizationData, getClassificationGaps,
  getExcluded, isEquityHolding,
  getAccountTotal, getMarketValue, getPostValue, isListed,
  hasKnownBasis, getUnrealizedGain, getRealizedGain, getGainSummary,
} from '../utils/calculations';
import { getHouseholdPositions, isCashTicker, sortPositions } from '../utils/householdPositions';
import { readPositionsView } from '../utils/positionsView';
import { contentBounds, fitChart } from '../utils/pdfChart';
import { fitColumns } from '../utils/pdfColumns';
import { formatCurrency, formatPercent, formatPrice, formatQuantity, formatDate, outputFileName } from '../utils/formatting';
import { computeExpenseData, readExpenseCache } from '../utils/expenses';
import { getTradeList } from '../utils/tradeList';
import { ASSUMED_NOTE, termSplit, termTag } from '../utils/gainTerms';
import { NO_SYMBOL } from '../utils/ticker';
import { moveKey } from '../utils/moveKey';
import ReorderList from './ReorderList';
import { isSheltered, taxStatusLabel } from '../data/accountTax';
import { loadPdfOptions, savePdfOptions, clearPdfOptions } from '../utils/pdfOptions';

const PALETTES = {
  dark: {
    titleBg: '#1A2E3D', darkBg: '#1E3242', altBg: '#243A4A',
    sectionBg: '#2A4F65', headerBg: '#345B72', accent: '#F5A623',
    steelBlue: '#5B8FA8', text: '#FFFFFF', border: '#3D6B8E',
    positive: '#9BB55E', negative: '#E88D4F',
  },
  light: {
    titleBg: '#F0F4F8', darkBg: '#FFFFFF', altBg: '#E8EDF2',
    sectionBg: '#D0DAE4', headerBg: '#B8C8D8', accent: '#D4890A',
    steelBlue: '#4A7A94', text: '#1A2E3D', border: '#B0C4D8',
    positive: '#6B8F2E', negative: '#C5652A',
  },
};

function makeStyles(c) {
  return StyleSheet.create({
    page: { backgroundColor: c.titleBg, padding: 30, fontFamily: 'Helvetica', color: c.text },
    header: { backgroundColor: c.sectionBg, padding: 12, marginBottom: 16, borderLeftWidth: 3, borderLeftColor: c.accent },
    title: { fontSize: 16, fontWeight: 'bold', color: c.text },
    subtitle: { fontSize: 9, color: c.steelBlue, marginTop: 3 },
    sectionTitle: { fontSize: 11, fontWeight: 'bold', color: c.steelBlue, backgroundColor: c.sectionBg, padding: 5, marginTop: 8, borderLeftWidth: 2, borderLeftColor: c.steelBlue },
    tableHeader: { flexDirection: 'row', backgroundColor: c.headerBg, paddingVertical: 4, paddingHorizontal: 4 },
    th: { fontSize: 7, fontWeight: 'bold', color: c.text },
    row: { flexDirection: 'row', paddingVertical: 3, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: c.border },
    rowAlt: { backgroundColor: c.altBg },
    rowEven: { backgroundColor: c.darkBg },
    totalRow: { flexDirection: 'row', paddingVertical: 4, paddingHorizontal: 4, borderTopWidth: 1.5, borderTopColor: c.accent, backgroundColor: c.darkBg },
    cell: { fontSize: 7, color: c.text },
    cellAccent: { fontSize: 7, color: c.accent, fontWeight: 'bold' },
    chartImg: { alignSelf: 'center', marginVertical: 10 },
  });
}

const stylesCache = {
  dark: makeStyles(PALETTES.dark),
  light: makeStyles(PALETTES.light),
};

const ALL_SUM_COLS = [
  { key: 'category', label: 'Category', width: 40, align: 'left', toggleable: false },
  { key: 'portfolioDollar', label: 'Portfolio $', width: 16, align: 'right', toggleable: true },
  { key: 'portfolioPct', label: 'Portfolio %', width: 14, align: 'right', toggleable: true },
  { key: 'overallDollar', label: 'Overall $', width: 16, align: 'right', toggleable: true },
  { key: 'overallPct', label: 'Overall %', width: 14, align: 'right', toggleable: true },
  { key: 'targetDollar', label: 'Target $', width: 16, align: 'right', toggleable: true },
  { key: 'targetPct', label: 'Target %', width: 14, align: 'right', toggleable: true },
  { key: 'reallocation', label: 'Reallocation $', width: 18, align: 'right', toggleable: true },
  { key: 'difference', label: 'Difference %', width: 16, align: 'right', toggleable: true },
];

// Default order of the toggleable Summary columns (Category is locked first)
const DEFAULT_SUM_COL_ORDER = ALL_SUM_COLS.filter(c => c.toggleable).map(c => c.key);

const ALL_HOLD_COLS = [
  { key: 'ticker', label: 'Ticker', width: 8, align: 'left', toggleable: true },
  { key: 'security', label: 'Security', width: 18, align: 'left', text: true, toggleable: false },
  { key: 'style', label: 'Style', width: 16, align: 'left', text: true, toggleable: false },
  { key: 'qty', label: 'Qty', width: 8, align: 'right', toggleable: true },
  { key: 'price', label: 'Price', width: 8, align: 'right', toggleable: true },
  { key: 'mktValue', label: 'Mkt Value', width: 12, align: 'right', toggleable: false },
  // Capital-gain columns (default OFF — reports look identical unless enabled)
  { key: 'costBasis', label: 'Cost Basis', width: 11, align: 'right', toggleable: true },
  { key: 'unrealized', label: 'Unrl. G/L', width: 11, align: 'right', toggleable: true },
  { key: 'realized', label: 'Sell G/L', width: 10, align: 'right', toggleable: true, title: 'Estimated gain realized by proposed sells (LT/ST tagged when acquisition dates are entered)' },
  { key: 'change', label: 'Change', width: 10, align: 'right', toggleable: true },
  { key: 'postValue', label: 'Post Value', width: 12, align: 'right', toggleable: true },
  { key: 'pctAcct', label: '% Acct', width: 8, align: 'right', toggleable: true },
];

// One row per security across every account. The on/off switches are the
// Accounts pages' own (`toggle`), so one switch, gains above all, covers both.
const ALL_POS_COLS = [
  { key: 'ticker', toggle: 'ticker', label: 'Ticker', width: 9, align: 'left' },
  { key: 'name', label: 'Security', width: 20, align: 'left', text: true },
  { key: 'category', label: 'Asset Class', width: 15, align: 'left', text: true },
  { key: 'accounts', label: 'Accts', width: 5, align: 'right' },
  { key: 'qty', toggle: 'qty', label: 'Qty', width: 10, align: 'right' },
  { key: 'price', toggle: 'price', label: 'Price', width: 8, align: 'right' },
  { key: 'current', label: 'Mkt Value', width: 11, align: 'right' },
  { key: 'change', toggle: 'change', label: 'Change', width: 10, align: 'right' },
  { key: 'postValue', toggle: 'postValue', label: 'Post Value', width: 11, align: 'right' },
  { key: 'unrealized', toggle: 'unrealized', label: 'Unrl. G/L', width: 11, align: 'right' },
  { key: 'pct', label: '% Hhld', width: 7, align: 'right' },
  { key: 'location', label: 'Location', width: 10, align: 'left', min: 44 },
];

const SECTIONS = {
  summary: 'Summary', positions: 'Positions', capitalization: 'Capitalization',
  securities: 'Accounts', expenses: 'Expenses', trades: 'Trades',
};

// Every option on this tab, at its shipped default. Also the merge target for
// whatever localStorage hands back, so adding or removing a column here is
// enough — stored copies from older versions adapt (see utils/pdfOptions).
const PDF_OPTION_DEFAULTS = {
  includeSections: {
    summary: true,
    positions: true,
    capitalization: true,
    securities: true,
    expenses: false, // advisor opts in
    trades: false,
  },
  includeColumns: {
    ticker: true,
    qty: true,
    price: true,
    // Capital-gain columns are opt-in so existing reports look unchanged
    costBasis: false,
    unrealized: false,
    realized: false,
    change: true,
    postValue: true,
    pctAcct: true,
  },
  includeSummaryColumns: {
    portfolioDollar: true,
    portfolioPct: true,
    overallDollar: true,
    overallPct: true,
    targetDollar: true,
    targetPct: true,
    reallocation: true,
    difference: true,
  },
  includeCapColumns: {
    currentDollar: true,
    currentPct: true,
    changeDollar: true,
    postDollar: true,
    postPct: true,
    targetPct: true,
    difference: true,
  },
  sectionOrder: ['summary', 'positions', 'capitalization', 'securities', 'expenses', 'trades'],
  summaryColOrder: DEFAULT_SUM_COL_ORDER,
  holdColOrder: ALL_HOLD_COLS.map(c => c.key),
  posColOrder: ALL_POS_COLS.map(c => c.key),
  capColOrder: ['currentDollar', 'currentPct', 'changeDollar', 'postDollar', 'postPct', 'targetPct', 'difference'],
};

function getVisibleSumCols(includeSummaryColumns, summaryColOrder) {
  const order = ['category', ...(summaryColOrder || DEFAULT_SUM_COL_ORDER)];
  const visible = order
    .map(key => ALL_SUM_COLS.find(c => c.key === key))
    .filter(c => c && (!c.toggleable || includeSummaryColumns[c.key]));
  const totalW = visible.reduce((s, c) => s + c.width, 0);
  return visible.map(c => ({ ...c, width: `${((c.width / totalW) * 100).toFixed(1)}%` }));
}

// The gain column follows the Sell G/L switch, like the Accounts pages'
const ALL_TRADE_COLS = [
  { key: 'action', label: 'Action', width: 8, align: 'left' },
  { key: 'ticker', label: 'Ticker', width: 10, align: 'left' },
  { key: 'name', label: 'Security', width: 34, align: 'left', text: true },
  { key: 'amount', label: 'Amount', width: 13, align: 'right' },
  { key: 'shares', label: 'Est. Shares', width: 13, align: 'right' },
  { key: 'price', label: 'Price', width: 11, align: 'right' },
  { key: 'gain', label: 'Est. Gain', width: 15, align: 'right' },
];

// The key of the switch that hides a column, or null when it always prints
const switchOf = col => col.toggle ?? (col.toggleable ? col.key : null);
const inOrder = (columns, order) => order.map(key => columns.find(c => c.key === key));

function getVisibleCols(includeColumns, columns, order) {
  return inOrder(columns, order).filter(c => !switchOf(c) || includeColumns[switchOf(c)]);
}

// The text of every cell, for fitColumns to measure
const cellTexts = (cols, getters, ...args) => Object.fromEntries(
  cols.map(c => [c.key, getters[c.key]?.(...args) ?? ''])
);

// Adaptive type size for the securities table: every column keeps breathing
// room as more columns are enabled, instead of the text crowding together.
// 9 or fewer columns matches the original look exactly.
function holdingsFontSize(colCount) {
  if (colCount <= 9) return 7;
  if (colCount <= 11) return 6.5;
  return 6;
}

// Gains read as signed figures in the account header ("+$1,204,880") so the
// direction is unmistakable next to the neutral Total and Basis values.
// formatCurrency already carries the minus sign for losses.
function signedCurrency(value) {
  return (value > 0.005 ? '+' : '') + formatCurrency(value);
}

// Horizontal gutter so left-aligned text (long security names especially)
// never runs into the next column. Right-aligned numeric cells get a small
// left inset for the same reason on wrap.
function cellGutter(align, gap) {
  return align === 'left' ? { paddingRight: 6, paddingLeft: gap || 0 } : { paddingLeft: 3 };
}

const ALL_CAP_COLS = [
  { key: 'style', label: 'Style', width: 18, align: 'left', toggleable: false },
  { key: 'currentDollar', label: 'Current $', width: 13, align: 'right', toggleable: true },
  { key: 'currentPct', label: 'Current %', width: 10, align: 'right', toggleable: true },
  { key: 'changeDollar', label: 'Change $', width: 12, align: 'right', toggleable: true },
  { key: 'postDollar', label: 'Post $', width: 13, align: 'right', toggleable: true },
  { key: 'postPct', label: 'Post %', width: 10, align: 'right', toggleable: true },
  { key: 'targetPct', label: 'Target %', width: 10, align: 'right', toggleable: true },
  { key: 'difference', label: 'Diff %', width: 14, align: 'right', toggleable: true },
];

function getVisibleCapCols(includeCapColumns, capColOrder) {
  const visible = ['style', ...capColOrder.filter(k => includeCapColumns[k])].map(k => ALL_CAP_COLS.find(c => c.key === k));
  const totalW = visible.reduce((s, c) => s + c.width, 0);
  return visible.map(c => ({ ...c, width: `${((c.width / totalW) * 100).toFixed(1)}%` }));
}

/** A note reaches the client only when it is marked to. */
const printedNote = h => (h.noteInPdf && h.note) || '';

function SummaryDoc({ assumptions, summaryRows, summaryTotal, overallTotal, classificationGaps, sections, capData, accounts, chartImage, theme, includeSections, includeColumns, includeSummaryColumns, includeCapColumns, showZeroRows, sectionOrder, summaryColOrder, capColOrder, holdColOrder, posColOrder, expenseData, expenseCacheEmpty, positions }) {
  const excluded = getExcluded(accounts);
  const excludedEquity = getExcluded(accounts.filter(a => a.managed !== false), isEquityHolding);
  const c = PALETTES[theme] || PALETTES.light;
  const s = stylesCache[theme] || stylesCache.light;
  // Sub-rows (e.g. Municipal Bonds under Investment Grade) are already
  // inside their parent's combined figures — totals sum main rows only
  const mainRows = summaryRows.filter(r => !r.subRow);
  const grandTotal = {
    portfolioDollar: summaryTotal,
    portfolioPct: mainRows.reduce((s, r) => s + r.portfolioPct, 0),
    overallDollar: overallTotal,
    overallPct: mainRows.reduce((s, r) => s + r.overallPct, 0),
    targetDollar: mainRows.reduce((s, r) => s + r.targetDollar, 0),
    targetPct: mainRows.reduce((s, r) => s + r.targetPct, 0),
    reallocation: mainRows.reduce((s, r) => s + r.reallocation, 0),
    difference: mainRows.reduce((s, r) => s + r.portfolioPct, 0) - mainRows.reduce((s, r) => s + r.targetPct, 0),
  };

  const sumCols = getVisibleSumCols(includeSummaryColumns, summaryColOrder);

  const capCols = getVisibleCapCols(includeCapColumns, capColOrder);

  // The Note column is there only when a note is marked Show in PDF. Off the
  // account pages the account's share goes to the name.
  const excludedCols = (rows, withAccount = true) => {
    const [ticker, name, account, value, note] = rows.some(printedNote) ? [11, 29, 22, 12, 26] : [13, 40, 32, 15, 0];
    return [
      { key: 'ticker', label: 'Ticker', width: ticker, align: 'left' },
      { key: 'name', label: 'Security', width: withAccount ? name : name + account, align: 'left' },
      { key: 'account', label: 'Account', width: withAccount ? account : 0, align: 'left' },
      { key: 'value', label: 'Amount', width: value, align: 'right' },
      { key: 'note', label: 'Note', width: note, align: 'left' },
    ].filter(col => col.width > 0);
  };

  /** Holdings set aside, in a small table. Row height is EXCLUDED_ROW_H. */
  function renderExcluded(rows, title = 'Set Aside, Not Counted in This Allocation', withAccount = true) {
    if (rows.length === 0) return null;
    const columns = excludedCols(rows, withAccount);
    const line = (key, row, style, bold) => (
      <View key={key} style={[s.row, { paddingVertical: 1.5 }, style]}>
        {columns.map(col => (
          <Text key={col.key} style={[s.cell, { fontSize: 6.5, width: `${col.width}%`, textAlign: col.align }, cellGutter(col.align, col.key === 'note' ? 8 : 0), bold ? { fontWeight: 'bold' } : {}]}>{row[col.key]}</Text>
        ))}
      </View>
    );
    return (
      <View style={{ marginTop: 8 }} wrap={false}>
        <Text style={{ fontSize: 7, fontWeight: 'bold', color: c.steelBlue, marginBottom: 2, paddingHorizontal: 4 }}>{title}</Text>
        {line('head', Object.fromEntries(columns.map(col => [col.key, col.label])), { backgroundColor: c.headerBg }, true)}
        {rows.map((r, i) => line(i, { ...r, value: formatCurrency(r.value), note: printedNote(r) }, i % 2 === 0 ? s.rowEven : s.rowAlt))}
        {rows.length > 1 && line('total', { ticker: 'Total', value: formatCurrency(rows.reduce((sum, r) => sum + r.value, 0)) }, { backgroundColor: c.darkBg }, true)}
      </View>
    );
  }

  const CAP_GROUPS = [
    { label: 'Large', indices: [0, 1] },
    { label: 'Mid', indices: [2, 3] },
    { label: 'Small', indices: [4, 5] },
  ];

  function diffColor(val) {
    if (val == null) return undefined;
    if (val > 0.0001) return c.positive;
    if (val < -0.0001) return c.negative;
    return undefined;
  }

  // Rollup child rows (Municipal / Short Duration Bonds) carry null target
  // fields — they count toward the Investment Grade target instead
  const sumValGetters = {
    category: (row) => row.label,
    portfolioDollar: (row) => formatCurrency(row.portfolioDollar),
    portfolioPct: (row) => formatPercent(row.portfolioPct),
    overallDollar: (row) => formatCurrency(row.overallDollar),
    overallPct: (row) => formatPercent(row.overallPct),
    targetDollar: (row) => (row.targetDollar == null ? '—' : formatCurrency(row.targetDollar)),
    targetPct: (row) => (row.targetPct == null ? '—' : formatPercent(row.targetPct)),
    reallocation: (row) => (row.reallocation == null ? '—' : formatCurrency(row.reallocation)),
    difference: (row) => (row.difference == null ? '—' : formatPercent(row.difference)),
  };

  function renderSumRow(row, idx) {
    const diffC = diffColor(row.difference);
    const subStyle = row.subRow ? { color: c.steelBlue } : {};
    return (
      <View key={row.category} style={[s.row, idx % 2 === 0 ? s.rowEven : s.rowAlt]} wrap={false}>
        {sumCols.map(col => (
          <Text key={col.key} style={[s.cell, { width: col.width, textAlign: col.align }, cellGutter(col.align), subStyle, col.key === 'category' && row.subRow ? { paddingLeft: 14 } : {}, col.key === 'difference' && diffC ? { color: diffC } : {}]}>
            {col.key === 'category' && row.subRow ? `incl. ${row.label}` : sumValGetters[col.key](row)}
          </Text>
        ))}
      </View>
    );
  }

  function renderTotalRow(label, data) {
    const diffC = diffColor(data.difference);
    return (
      <View style={s.totalRow} wrap={false}>
        {sumCols.map(col => (
          <Text key={col.key} style={[col.key === 'category' ? s.cellAccent : s.cell, { width: col.width, textAlign: col.align }, cellGutter(col.align), col.key === 'difference' && diffC ? { color: diffC } : {}]}>
            {col.key === 'category' ? label : sumValGetters[col.key](data)}
          </Text>
        ))}
      </View>
    );
  }

  function renderCapSection(title, section) {
    const allRows = section.rows;
    const compact = { paddingVertical: 2, paddingHorizontal: 4 };

    function sumCapGroup(indices) {
      return indices.reduce(
        (acc, i) => {
          const r = allRows[i];
          if (r) {
            acc.currentDollar += r.currentDollar;
            acc.currentPct += r.currentPct;
            acc.changeDollar += r.changeDollar;
            acc.postDollar += r.postDollar;
            acc.postPct += r.postPct;
            acc.targetPct += r.targetPct;
          }
          return acc;
        },
        { currentDollar: 0, currentPct: 0, changeDollar: 0, postDollar: 0, postPct: 0, targetPct: 0 }
      );
    }

    const capValGetters = {
      style: (r) => r.style,
      currentDollar: (r) => formatCurrency(r.currentDollar),
      currentPct: (r) => formatPercent(r.currentPct),
      changeDollar: (r) => formatCurrency(r.changeDollar),
      postDollar: (r) => formatCurrency(r.postDollar),
      postPct: (r) => formatPercent(r.postPct),
      targetPct: (r) => formatPercent(r.targetPct),
      difference: (r) => formatPercent(r.difference),
    };

    function renderCapRow(data, rowStyle) {
      return capCols.map(col => (
        <Text key={col.key} style={[s.cell, { width: col.width, textAlign: col.align }, cellGutter(col.align), col.key === 'style' ? { color: rowStyle?.labelColor } : {}, col.key === 'difference' ? { color: diffColor(data.difference) } : {}, rowStyle?.bold ? { fontWeight: 'bold' } : {}]}>
          {capValGetters[col.key](data)}
        </Text>
      ));
    }

    return (
      <View key={title}>
        <Text style={[s.sectionTitle, { fontSize: 9, padding: 3, marginTop: 4 }]}>{title}</Text>
        <View style={[s.tableHeader, compact]}>
          {capCols.map(col => <Text key={col.key} style={[s.th, { width: col.width, textAlign: col.align }, cellGutter(col.align)]}>{col.label}</Text>)}
        </View>
        {CAP_GROUPS.map(group => {
          const groupRows = group.indices.map(i => allRows[i]).filter(r => r && (showZeroRows ? true : (r.currentDollar !== 0 || r.postDollar !== 0)));
          if (groupRows.length === 0) return null;
          const subtotal = sumCapGroup(group.indices);
          const subtotalDiff = subtotal.postPct - subtotal.targetPct;
          const subtotalData = { ...subtotal, style: `${group.label} Total`, difference: subtotalDiff };
          return (
            <View key={group.label}>
              {/* Group header */}
              <View style={[s.row, { backgroundColor: c.sectionBg }, compact]}>
                <Text style={[s.cell, { fontWeight: 'bold', color: c.steelBlue }]}>{group.label}</Text>
              </View>
              {/* Data rows */}
              {groupRows.map((r, i) => (
                <View key={r.style} style={[s.row, i % 2 === 0 ? s.rowEven : s.rowAlt, compact]}>
                  {renderCapRow(r, {})}
                </View>
              ))}
              {/* Subtotal row */}
              <View style={[s.row, { borderTopWidth: 0.5, borderTopColor: c.border, backgroundColor: c.darkBg }, compact]}>
                {renderCapRow(subtotalData, { bold: true, labelColor: c.steelBlue })}
              </View>
            </View>
          );
        })}
        <View style={[s.totalRow, compact]}>
          {renderCapRow(
            { style: 'Total', currentDollar: section.currentTotal, currentPct: section.currentTotalPct, changeDollar: section.changeTotal, postDollar: section.postTotal, postPct: section.postTotalPct, targetPct: section.targetTotalPct, difference: section.postTotalPct - section.targetTotalPct },
            { bold: true, labelColor: c.accent }
          )}
        </View>
      </View>
    );
  }

  function renderSummaryPage() {
    // Size the chart to the space left under the table so it stays on page
    // one instead of being pushed to its own page when many asset classes
    // are in use. Estimates use the same pt sizes as the styles above.
    const renderedRows = summaryRows.filter(r => r.portfolioDollar || r.overallDollar || r.targetPct);
    const hasRollupRows = summaryRows.some(r => r.rollsInto && (r.portfolioDollar || r.overallDollar));
    const PAGE_USABLE = 732;         // LETTER 792pt minus 30pt padding top+bottom
    const HEADER_H = 73;             // title block + margin
    const TABLE_HEADER_H = 16.5;
    const SECTION_H = 49.2;          // section title + section total row
    const ROW_H = 14.9;
    const GRAND_TOTAL_H = 18;
    const ROLLUP_NOTE_H = hasRollupRows ? 14 : 0;
    const EXCLUDED_ROW_H = 11.5;
    // Lines past the first, for the longest cell: about 1.5 letters to each 1% of width
    const asideCols = excludedCols(excluded);
    const extraLines = e => Math.max(...asideCols.map(({ key, width }) => (key === 'value' ? 1
      : (key === 'note' ? printedNote(e) : e[key]).split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(part.length / (width * 1.5))), 0)))) - 1;
    const EXCLUDED_H = excluded.length === 0 ? 0 : 19 + EXCLUDED_ROW_H * (1 + excluded.length + (excluded.length > 1 ? 1 : 0)
      + excluded.reduce((n, e) => n + extraLines(e), 0));
    const GAP_NOTES_H = classificationGaps.reduce((h, note) => h + 4 + 9 * Math.max(2, Math.ceil(note.length / 150)), 0);
    const estUsed = HEADER_H + TABLE_HEADER_H + sections.length * SECTION_H + renderedRows.length * ROW_H + GRAND_TOTAL_H + ROLLUP_NOTE_H + GAP_NOTES_H + EXCLUDED_H;
    const available = PAGE_USABLE - estUsed - 24; // chart margins + safety

    return (
      <Page size="LETTER" style={s.page} key="summary">
        <View style={s.header}>
          <Text style={s.title}>Portfolio Allocation Report</Text>
          <Text style={s.subtitle}>
            {assumptions.clientName} | As of {formatDate(assumptions.asOfDate)} | Target: {assumptions.targetProfile}
          </Text>
        </View>

        <View style={s.tableHeader}>
          {sumCols.map(col => <Text key={col.label} style={[s.th, { width: col.width, textAlign: col.align }, cellGutter(col.align)]}>{col.label}</Text>)}
        </View>

        {sections.map(sec => {
          const sectionRows = summaryRows.filter(r => sec.categories.includes(r.category) && (r.portfolioDollar || r.overallDollar || r.targetPct));
          const sectionTotal = getSectionTotal(summaryRows, sec.categories);
          return (
            <View key={sec.name}>
              <Text style={s.sectionTitle}>{sec.name}</Text>
              {sectionRows.map((r, i) => renderSumRow(r, i))}
              {renderTotalRow(`${sec.name} Total`, sectionTotal)}
            </View>
          );
        })}
        {renderTotalRow('Grand Total', grandTotal)}

        {hasRollupRows && (
          <Text style={{ fontSize: 6.5, color: c.steelBlue, marginTop: 4, paddingHorizontal: 4 }}>
            The {displayName('Investment Grade')} row includes Municipal Bonds; the indented "incl." row breaks out the municipal portion and is not double-counted in totals.
          </Text>
        )}

        {classificationGaps.map(gap => (
          <Text key={gap} style={{ fontSize: 6.5, color: c.steelBlue, marginTop: 4, paddingHorizontal: 4 }}>{gap}</Text>
        ))}

        {renderExcluded(excluded)}

        {chartImage && <Image src={chartImage.src} style={[s.chartImg, fitChart(chartImage.width, chartImage.height, available)]} />}
      </Page>
    );
  }

  function renderCapitalizationPage() {
    return (
      <Page size="LETTER" style={[s.page, { padding: 25 }]} key="capitalization">
        <View style={[s.header, { padding: 8, marginBottom: 10 }]}>
          <Text style={[s.title, { fontSize: 14 }]}>Equity Capitalization Breakdown</Text>
          <Text style={s.subtitle}>{assumptions.clientName} | {formatDate(assumptions.asOfDate)}</Text>
        </View>
        {renderCapSection('Combined Equity', capData.combined)}
        {renderCapSection('U.S. Equity', capData.domestic)}
        {renderCapSection('International Equity', capData.foreign)}
        {/* Percentages here are shares of style-boxed equity. If any equity
            has no style box (Emerging Markets, Real Estate, composites), the
            page has to say so rather than let the 100% total imply coverage
            it does not have. */}
        <Text style={{ fontSize: 6.5, color: c.steelBlue, marginTop: 6, paddingHorizontal: 4 }}>
          {CAP_NOTE}
          {includeCapColumns.targetPct || includeCapColumns.difference ? ` ${CAP_TARGET_NOTE}` : ''}
          {capData.coverage && !capData.coverage.complete
            ? ` This page covers ${formatCurrency(capData.coverage.styledPost)} of ` +
              `${formatCurrency(capData.coverage.totalEquityPost)} in equities (${formatPercent(capData.coverage.coveragePct)}). ` +
              `Not included, because they have no size or Value/Growth style: ` +
              capData.coverage.excluded.map(e => `${displayName(e.category)} ${formatCurrency(e.post)}`).join(', ') +
              `. These appear on the Summary page.`
            : ''}
        </Text>
        {renderExcluded(excludedEquity)}
      </Page>
    );
  }

  function renderSecuritiesPages() {
    const shownCols = getVisibleCols(includeColumns, ALL_HOLD_COLS, holdColOrder);
    const fs = holdingsFontSize(shownCols.length);
    const gainColsOn = includeColumns.costBasis || includeColumns.unrealized || includeColumns.realized;
    const valGetters = {
      ticker: (h) => h.ticker,
      security: (h) => h.securityName || (h.ticker ? '' : 'Unnamed Holding'),
      style: (h) => displayName(h.style),
      qty: (h) => h.quantity ? h.quantity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00',
      price: (h) => h.price ? '$' + h.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '$0.00',
      mktValue: (h) => formatCurrency(getMarketValue(h)),
      costBasis: (h) => (hasKnownBasis(h) ? formatCurrency(h.costBasis) : '—'),
      unrealized: (h) => {
        const u = getUnrealizedGain(h);
        return u == null ? '—' : formatCurrency(u);
      },
      // Realized gain is a TAX estimate. Inside an IRA / 401(k) / Roth there
      // is no taxable event, so the cell stays blank rather than printing a
      // number the client could mistake for a tax liability.
      realized: (h, _acctTotal, sheltered) => {
        const r = sheltered ? null : getRealizedGain(h, assumptions.asOfDate, assumptions.assumeLongTerm);
        if (r == null) return '';
        return `${formatCurrency(r.amount)}${termTag(r)}`;
      },
      change: (h) => formatCurrency(h.proposedChange || 0),
      postValue: (h) => formatCurrency(getPostValue(h)),
      pctAcct: (h, acctTotal) => formatPercent(acctTotal > 0 ? getPostValue(h) / acctTotal : 0),
    };
    // Gain amounts read green/orange like the Difference column does
    function gainColor(h, key, sheltered) {
      let v = null;
      if (key === 'unrealized') v = getUnrealizedGain(h);
      if (key === 'realized') v = sheltered ? null : (getRealizedGain(h, assumptions.asOfDate, assumptions.assumeLongTerm)?.amount ?? null);
      if (v == null) return {};
      if (v > 0.005) return { color: c.positive };
      if (v < -0.005) return { color: c.negative };
      return {};
    }
    // Managed accounts first (in their current relative order), then unmanaged
    const orderedAccounts = [
      ...accounts.filter(a => a.managed !== false),
      ...accounts.filter(a => a.managed === false),
    ];
    // One set of widths for every account page
    const { columns: visCols, fontSize } = fitColumns(shownCols, orderedAccounts.flatMap(a => a.holdings
      .filter(isListed)
      .map(h => cellTexts(shownCols, valGetters, h, getAccountTotal(a.holdings), isSheltered(a)))), { fontSize: fs });
    return orderedAccounts.filter(a => a.holdings.some(isListed)).map(acct => {
      const acctTotal = getAccountTotal(acct.holdings);
      const unmanaged = acct.managed === false;
      const aside = getExcluded([acct]);
      const accountNotes = acct.holdings.filter(h => printedNote(h) && !aside.some(r => r.id === h.id));
      const sheltered = isSheltered(acct);
      const gains = gainColsOn ? getGainSummary([acct], assumptions.asOfDate, assumptions.assumeLongTerm) : null;
      const showGainsLine = gains && (gains.sellCount > 0 || gains.sellsWithoutBasis > 0 || gains.positionsWithBasis > 0);
      // Basis / unrealized in the page header, but only when the advisor
      // asked for gain reporting AND this account actually has basis entered
      // — an account with none keeps the original one-value subtitle rather
      // than printing a meaningless "Basis: $0". Stays a single line so the
      // header block height (and therefore pagination) is unchanged.
      const showHeaderGains = !!gains && gains.positionsWithBasis > 0;
      const basisTotal = showHeaderGains
        ? acct.holdings.reduce((sum, h) => sum + (hasKnownBasis(h) ? h.costBasis : 0), 0)
        : 0;
      const headerGainColor = !showHeaderGains ? undefined
        : gains.unrealized > 0.005 ? c.positive
        : gains.unrealized < -0.005 ? c.negative
        : undefined;
      const basisCoverage = showHeaderGains && gains.positionsWithoutBasis > 0
        ? ` (basis on ${gains.positionsWithBasis} of ${gains.positionsWithBasis + gains.positionsWithoutBasis} positions)`
        : '';
      return (
        <Page key={acct.id} size="LETTER" style={s.page}>
          <View style={s.header}>
            <Text style={s.title}>{acct.name}</Text>
            <Text style={s.subtitle}>
              {`Total: ${formatCurrency(acctTotal)}${unmanaged ? ' — Unmanaged' : ''}${sheltered ? ` — ${taxStatusLabel(acct)}` : ''}`}
              {showHeaderGains ? `  |  Basis: ${formatCurrency(basisTotal)}  |  Unrealized: ` : ''}
              {showHeaderGains
                ? <Text style={headerGainColor ? { color: headerGainColor } : {}}>{signedCurrency(gains.unrealized)}</Text>
                : ''}
              {basisCoverage}
            </Text>
          </View>
          <View style={s.tableHeader}>
            {visCols.map(col => (
              <Text key={col.key} style={[s.th, { fontSize: fs, width: col.width, textAlign: col.align }, cellGutter(col.align, col.gap)]}>{col.label}</Text>
            ))}
          </View>
          {acct.holdings.filter(isListed).map((h, i) => (
            // wrap={false}: a holding row is an unbreakable unit — multi-line
            // security names previously split across page boundaries
            <View key={h.id || i} style={[s.row, i % 2 === 0 ? s.rowEven : s.rowAlt]} wrap={false}>
              {visCols.map(col => (
                <Text key={col.key} style={[s.cell, { fontSize: fontSize(col, valGetters[col.key](h, acctTotal, sheltered)), width: col.width, textAlign: col.align }, cellGutter(col.align, col.gap), gainColor(h, col.key, sheltered)]}>
                  {valGetters[col.key](h, acctTotal, sheltered)}
                </Text>
              ))}
            </View>
          ))}
          {renderExcluded(aside, 'Set Aside: Included in This Account, Not Counted in the Allocation', false)}
          {accountNotes.length > 0 && (
            <View style={{ marginTop: 8, paddingHorizontal: 4 }}>
              <Text style={{ fontSize: 7, fontWeight: 'bold', color: c.steelBlue, marginBottom: 2 }}>Notes</Text>
              {accountNotes.map((h, i) => (
                <Text key={h.id || i} style={{ fontSize: 7, color: c.text, marginBottom: 2 }}>
                  <Text style={{ fontWeight: 'bold' }}>{h.ticker && h.ticker !== NO_SYMBOL && !isCashTicker(h.ticker) ? h.ticker : h.securityName}</Text>: {printedNote(h)}
                </Text>
              ))}
            </View>
          )}
          {includeColumns.realized && gains.realizedAssumedLT !== 0 && !sheltered && (
            <Text style={{ fontSize: 7, color: c.steelBlue, marginTop: 6, paddingHorizontal: 4 }}>{ASSUMED_NOTE}</Text>
          )}
          {showGainsLine && (
            <View style={{ marginTop: 6, paddingHorizontal: 4 }} wrap={false}>
              {gains.positionsWithBasis > 0 && (
                <Text style={{ fontSize: 7, color: c.steelBlue, marginBottom: 2 }}>
                  Unrealized Gain/Loss: {formatCurrency(gains.unrealized)}
                  {gains.positionsWithoutBasis > 0
                    ? ` (cost basis entered on ${gains.positionsWithBasis} of ${gains.positionsWithBasis + gains.positionsWithoutBasis} positions)`
                    : ''}
                </Text>
              )}
              {sheltered ? (
                (gains.sellCount > 0 || gains.sellsWithoutBasis > 0) && (
                  <Text style={{ fontSize: 7, color: c.steelBlue }}>
                    {taxStatusLabel(acct)} account — proposed sells realize no taxable gain.
                    {' '}Gain/loss shown is performance only.
                  </Text>
                )
              ) : (
                (gains.sellCount > 0 || gains.sellsWithoutBasis > 0) && (
                  <Text style={{ fontSize: 7, color: c.steelBlue }}>
                    Proposed sells realize est. {formatCurrency(gains.realized)}
                    {(gains.realizedLT !== 0 || gains.realizedST !== 0)
                      ? ` (${termSplit(gains)})`
                      : ''}
                    {gains.sellsWithoutBasis > 0
                      ? ` — ${gains.sellsWithoutBasis} proposed sell${gains.sellsWithoutBasis > 1 ? 's' : ''} missing cost basis, not included`
                      : ''}
                  </Text>
                )
              )}
            </View>
          )}
        </Page>
      );
    });
  }

  const statLine = (label, value) => (
    <View key={label} style={{ flexDirection: 'row', marginBottom: 3 }}>
      <Text style={{ fontSize: 9, color: c.steelBlue, width: 170 }}>{label}</Text>
      <Text style={{ fontSize: 9, color: c.text, fontWeight: 'bold' }}>{value}</Text>
    </View>
  );

  function renderPositionsPages() {
    const { largest } = positions;
    const lotCount = positions.positions.reduce((n, p) => n + p.lotCount, 0);
    const shownCols = getVisibleCols(includeColumns, ALL_POS_COLS, posColOrder);
    const fs = holdingsFontSize(shownCols.length);
    const taxColors = { taxable: c.steelBlue, deferred: c.accent, free: c.positive };
    const valGetters = {
      ticker: p => p.ticker,
      name: p => p.name,
      category: p => p.category,
      accounts: p => p.accountCount,
      qty: p => formatQuantity(p.quantity),
      price: p => (p.price == null ? 'varies' : '$' + formatPrice(p.price)),
      current: p => formatCurrency(p.currentValue),
      change: p => formatCurrency(p.proposedChange),
      postValue: p => formatCurrency(p.postValue),
      pct: p => formatPercent(p.pct),
      unrealized: p => (p.unrealizedGain == null ? '—' : formatCurrency(p.unrealizedGain) + (p.basisComplete ? '' : '*')),
    };
    const cell = (p, col) => {
      const box = [{ width: col.width }, cellGutter(col.align, col.gap)];
      if (col.key === 'location') {
        return (
          <View key={col.key} style={[...box, { paddingLeft: 6, paddingTop: 1 }]}>
            <View style={{ flexDirection: 'row', height: 5 }}>
              {Object.keys(taxColors).filter(k => p.postValue > 0 && p.byTax[k] > 0).map(k => (
                <View key={k} style={{ width: `${(p.byTax[k] / p.postValue) * 100}%`, backgroundColor: taxColors[k] }} />
              ))}
            </View>
          </View>
        );
      }
      const color = col.key === 'unrealized' ? diffColor(p.unrealizedGain) : undefined;
      return (
        <Text key={col.key} style={[s.cell, { fontSize: fontSize(col, valGetters[col.key](p)), textAlign: col.align }, ...box, color ? { color } : {}]}>
          {valGetters[col.key](p)}
        </Text>
      );
    };
    const totals = {
      name: 'Household Total',
      current: formatCurrency(positions.currentTotal),
      change: formatCurrency(positions.total - positions.currentTotal),
      postValue: formatCurrency(positions.total),
      pct: formatPercent(positions.total > 0 ? 1 : 0),
    };
    const { columns: cols, fontSize } = fitColumns(
      shownCols, positions.positions.map(p => cellTexts(shownCols, valGetters, p)), { fontSize: fs, totals }
    );
    const showsGains = includeColumns.unrealized;
    const footNotes = [
      showsGains && positions.positions.some(p => p.lotsWithBasis > 0 && !p.basisComplete)
        && '* Covers only the holdings whose cost basis is known.',
      showsGains && positions.positions.some(p => p.lotsWithBasis === 0 && !p.isCash)
        && 'A dash means no cost basis is on file.',
      positions.unidentified.count > 0
        && `The total includes ${formatCurrency(positions.unidentified.value)} in ${positions.unidentified.count} holding${positions.unidentified.count === 1 ? '' : 's'} with no symbol or name, not listed above.`,
    ].filter(Boolean);
    return (
      <Page size="LETTER" style={s.page} key="positions">
        <View style={s.header}>
          <Text style={s.title}>Household Positions</Text>
          <Text style={s.subtitle}>
            {assumptions.clientName} | As of {formatDate(assumptions.asOfDate)}
          </Text>
        </View>
        <View style={{ marginBottom: 12 }}>
          {statLine('Securities Held', `${positions.securityCount} (${lotCount} positions across accounts)`)}
          {statLine('Held in More Than One Account', positions.multiAccountCount)}
          {largest && statLine('Largest Holding', `${largest.ticker || largest.name} ${formatPercent(largest.pct)} (${formatCurrency(largest.postValue)})`)}
          {statLine('Cash Across Accounts', `${formatCurrency(positions.cashValue)}${positions.total > 0 ? ` (${formatPercent(positions.cashValue / positions.total)} of household)` : ''}`)}
          {statLine('Household Value', formatCurrency(positions.total))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 3 }}>
          {[['taxable', 'Taxable'], ['deferred', 'Tax-Deferred'], ['free', 'Tax-Free']].map(([k, label]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 12 }}>
              <View style={{ width: 10, height: 5, backgroundColor: taxColors[k], marginRight: 4 }} />
              <Text style={{ fontSize: 7, color: c.steelBlue }}>{label}</Text>
            </View>
          ))}
        </View>
        <View style={s.tableHeader} fixed>
          {cols.map(col => (
            <Text key={col.key} style={[s.th, { fontSize: fs, width: col.width, textAlign: col.align }, cellGutter(col.align, col.gap), col.key === 'location' ? { paddingLeft: 6 } : {}]}>{col.label}</Text>
          ))}
        </View>
        {positions.positions.map((p, i) => (
          <View key={p.key} style={[s.row, i % 2 === 0 ? s.rowEven : s.rowAlt]} wrap={false}>
            {cols.map(col => cell(p, col))}
          </View>
        ))}
        <View style={s.totalRow} wrap={false}>
          {cols.map(col => (
            <Text key={col.key} style={[s.cellAccent, { fontSize: fs, width: col.width, textAlign: col.align }, cellGutter(col.align, col.gap)]}>{totals[col.key] || ''}</Text>
          ))}
        </View>
        {footNotes.length > 0 && <View style={{ marginTop: 8 }} wrap={false}>
          {footNotes.map(note => (
            <Text key={note} style={{ fontSize: 7, color: c.steelBlue, marginBottom: 2 }}>{note}</Text>
          ))}
        </View>}
        {renderExcluded(excluded, 'Set Aside: Included Above, Not Counted in the Allocation')}
      </Page>
    );
  }

  function renderExpensesPage() {
    const { funds, totals, excluded, uncheckedCount, asOf } = expenseData;

    const expCols = [
      { key: 'ticker', label: 'Ticker', width: '10%', align: 'left' },
      { key: 'name', label: 'Fund', width: '42%', align: 'left' },
      { key: 'marketValue', label: 'Market Value', width: '16%', align: 'right' },
      { key: 'erDisplay', label: 'Expense Ratio', width: '14%', align: 'right' },
      { key: 'annualCost', label: 'Est. Annual Cost', width: '18%', align: 'right' },
    ];
    const expValGetters = {
      ticker: (f) => f.ticker,
      name: (f) => f.name || '',
      marketValue: (f) => formatCurrency(f.marketValue),
      erDisplay: (f) => f.erDisplay,
      annualCost: (f) => formatCurrency(f.annualCost),
    };

    const footNotes = [];
    if (excluded.length > 0) {
      footNotes.push(`No expense data available: ${excluded.map(f => f.ticker).join(', ')} — excluded from averages.`);
    }
    if (uncheckedCount > 0) {
      footNotes.push(`${uncheckedCount} holding${uncheckedCount === 1 ? '' : 's'} not yet checked.`);
    }
    if (asOf) {
      footNotes.push(`Expense data as of ${formatDate(asOf.slice(0, 10))}.`);
    }
    footNotes.push('Expense ratios: Morningstar data via Yahoo Finance (net where available).');

    return (
      <Page size="LETTER" style={s.page} key="expenses">
        <View style={s.header}>
          <Text style={s.title}>Fund Expense Analysis</Text>
          <Text style={s.subtitle}>
            {assumptions.clientName} | As of {formatDate(assumptions.asOfDate)}
          </Text>
        </View>

        {funds.length === 0 ? (
          <Text style={[s.cell, { fontSize: 9 }]}>
            {expenseCacheEmpty
              ? 'No expense data fetched.'
              : 'No funds with expense ratio data among the current holdings.'}
          </Text>
        ) : (
          <View>
            {/* Stat lines */}
            <View style={{ marginBottom: 12 }}>
              {statLine('Fund Assets Analyzed', `${formatCurrency(totals.fundAssets)} (${funds.length} fund${funds.length === 1 ? '' : 's'} with expense data)`)}
              {statLine('Weighted Avg Expense Ratio', totals.weightedAvgDisplay)}
              {statLine('Est. Annual Fund Expenses', formatCurrency(totals.totalAnnualCost))}
            </View>

            {/* Fund table */}
            <View style={s.tableHeader}>
              {expCols.map(col => (
                <Text key={col.key} style={[s.th, { width: col.width, textAlign: col.align }]}>{col.label}</Text>
              ))}
            </View>
            {funds.map((f, i) => (
              <View key={f.ticker} style={[s.row, i % 2 === 0 ? s.rowEven : s.rowAlt]} wrap={false}>
                {expCols.map(col => (
                  <Text key={col.key} style={[s.cell, { width: col.width, textAlign: col.align }]}>
                    {expValGetters[col.key](f)}
                  </Text>
                ))}
              </View>
            ))}
            <View style={s.totalRow}>
              <Text style={[s.cellAccent, { width: '10%', textAlign: 'left' }]}>Total</Text>
              <Text style={[s.cell, { width: '42%' }]} />
              <Text style={[s.cell, { width: '16%', textAlign: 'right' }]}>{formatCurrency(totals.fundAssets)}</Text>
              <Text style={[s.cell, { width: '14%', textAlign: 'right' }]}>{totals.weightedAvgDisplay}</Text>
              <Text style={[s.cell, { width: '18%', textAlign: 'right' }]}>{formatCurrency(totals.totalAnnualCost)}</Text>
            </View>

            {/* Footnotes */}
            <View style={{ marginTop: 10 }}>
              {footNotes.map((note, i) => (
                <Text key={i} style={{ fontSize: 7, color: c.steelBlue, marginBottom: 2 }}>{note}</Text>
              ))}
            </View>
          </View>
        )}
      </Page>
    );
  }

  function renderTradesPages() {
    const list = getTradeList(accounts, assumptions.asOfDate, assumptions.assumeLongTerm);
    const showGain = includeColumns.realized;
    const tradeCols = ALL_TRADE_COLS.filter(col => col.key !== 'gain' || showGain);
    const valGetters = {
      action: t => (t.side === 'buy' ? 'Buy' : t.full ? 'Sell All' : 'Sell'),
      ticker: t => t.ticker || '—',
      name: t => (t.name || '—') + (t.oversold > 0 ? ` (${formatCurrency(t.oversold)} more than the position holds)` : ''),
      amount: t => formatCurrency(t.amount),
      shares: t => (t.shares == null ? '—' : formatQuantity(t.shares)),
      price: t => (t.price > 0 ? '$' + formatPrice(t.price) : '—'),
      gain: (t, account) => {
        if (t.side === 'buy') return '';
        if (account.sheltered) return 'Not Taxable';
        if (!t.gain) return '—';
        return formatCurrency(t.gain.amount) + termTag(t.gain);
      },
    };
    const { columns: cols, fontSize } = fitColumns(
      tradeCols, list.accounts.flatMap(a => a.trades.map(t => cellTexts(tradeCols, valGetters, t, a))), { fontSize: 7 }
    );
    const taxable = getGainSummary(accounts, assumptions.asOfDate, assumptions.assumeLongTerm).taxable;
    const missingBasis = list.accounts.flatMap(a => a.trades).filter(t => t.gainUnknown).length;
    const row = (t, i, account) => (
      <View key={t.id} style={[s.row, i % 2 === 0 ? s.rowEven : s.rowAlt]} wrap={false}>
        {cols.map(col => {
          const text = valGetters[col.key](t, account);
          const color = col.key === 'action' ? (t.side === 'sell' ? c.negative : c.positive) : c.text;
          return <Text key={col.key} style={[s.cell, { width: col.width, textAlign: col.align, fontSize: fontSize(col, text), color }, cellGutter(col.align)]}>{text}{col.key === 'name' && printedNote(t) ? <Text style={{ fontSize: 6.5, color: c.steelBlue }}>{`\n${printedNote(t)}`}</Text> : null}</Text>;
        })}
      </View>
    );
    return (
      <Page size="LETTER" style={s.page} key="trades">
        <View style={s.header}>
          <Text style={s.title}>Proposed Trades</Text>
          <Text style={s.subtitle}>
            {assumptions.clientName} | As of {formatDate(assumptions.asOfDate)}
          </Text>
        </View>
        {list.tradeCount === 0 ? <Text style={[s.cell, { fontSize: 9 }]}>No trades proposed.</Text> : (
          <View>
            <View style={{ marginBottom: 6 }}>
              {statLine('Orders', `${list.tradeCount} in ${list.accounts.length} account${list.accounts.length === 1 ? '' : 's'}`)}
              {statLine('Total Sells', formatCurrency(list.sells))}
              {statLine('Total Buys', formatCurrency(list.buys))}
              {showGain && statLine('Est. Taxable Gain', (taxable.sellCount > 0 ? formatCurrency(taxable.realized) : '—')
                + (missingBasis > 0 ? ` (${missingBasis} sell${missingBasis === 1 ? '' : 's'} missing cost basis, not included)` : ''))}
            </View>
            {list.accounts.map(a => (
              <View key={a.id}>
                {/* Kept with its first row, so a heading never ends a page */}
                <View wrap={false}>
                  <Text style={s.sectionTitle}>{a.name}</Text>
                  <Text style={{ fontSize: 8, color: c.steelBlue, backgroundColor: c.sectionBg, borderLeftWidth: 2, borderLeftColor: c.steelBlue, paddingHorizontal: 5, paddingBottom: 5 }}>
                    {a.taxLabel} | Sells {formatCurrency(a.sells)} | Buys {formatCurrency(a.buys)} |{' '}
                    {a.cashAfter < -1
                      ? <Text style={{ color: c.negative, fontWeight: 'bold' }}>Short {formatCurrency(-a.cashAfter)} of Cash</Text>
                      : `Cash After ${formatCurrency(a.cashAfter)}`}
                  </Text>
                  <View style={s.tableHeader}>
                    {cols.map(col => <Text key={col.key} style={[s.th, { width: col.width, textAlign: col.align }, cellGutter(col.align)]}>{col.label}</Text>)}
                  </View>
                  {row(a.trades[0], 0, a)}
                </View>
                {a.trades.slice(1).map((t, i) => row(t, i + 1, a))}
              </View>
            ))}
            <Text style={{ fontSize: 7, color: c.steelBlue, marginTop: 8 }}>
              Share counts are estimates at the price shown. A dash there means the order is entered by dollar or face amount.
              {showGain && ' A dash under Est. Gain means no cost basis is on file.'}
              {showGain && list.accounts.some(a => a.trades.some(t => t.gain?.assumed)) && ` ${ASSUMED_NOTE}`}
            </Text>
          </View>
        )}
      </Page>
    );
  }

  const pageRenderers = {
    summary: renderSummaryPage,
    positions: renderPositionsPages,
    capitalization: renderCapitalizationPage,
    securities: renderSecuritiesPages,
    expenses: renderExpensesPage,
    trades: renderTradesPages,
  };

  return (
    <Document>
      {sectionOrder.filter(key => includeSections[key]).map(key => pageRenderers[key]())}
    </Document>
  );
}

/** One page's columns: check them on or off, and drag them into order. */
function ColumnPicker({ page, columns, checked, onToggle, setOrder, note }) {
  return (
    <div className="bg-dark-bg rounded-lg p-4 border border-border">
      <p className="text-sm text-steel-blue mb-3">{`Select and Reorder Columns for ${page}:`}</p>
      <ReorderList
        items={columns}
        onMove={(key, toKey) => setOrder(prev => moveKey(prev, key, toKey))}
        rowClassName="py-1 px-2 bg-alt-bg border border-border"
      >
        {col => {
          const key = switchOf(col);
          return (
            <label className={`flex items-center gap-2 flex-1 group ${key ? 'cursor-pointer' : ''}`} title={col.title}>
              <input type="checkbox" checked={key ? checked[key] : true} disabled={!key} onChange={() => onToggle(key)} className="accent-accent" />
              <span className={`text-sm ${key ? 'group-hover:text-accent transition-colors' : 'text-text-primary/50'}`}>{col.label}</span>
            </label>
          );
        }}
      </ReorderList>
      <p className="text-xs text-text-primary/40 mt-2">{note}</p>
    </div>
  );
}

export default function PdfPanel() {
  const { accounts, assumptions, theme, showZeroRows, customSecurities, summaryView } = useAppContext();
  const targetProfile = TARGET_PROFILES[assumptions.targetProfile] || {};
  const [generating, setGenerating] = useState(false);

  // This panel unmounts on every tab change, so the options live in
  // localStorage and are restored (merged over the current defaults) on mount.
  const [restored] = useState(() => loadPdfOptions(PDF_OPTION_DEFAULTS));
  const [includeSections, setIncludeSections] = useState(restored.includeSections);
  const [includeColumns, setIncludeColumns] = useState(restored.includeColumns);
  const [includeSummaryColumns, setIncludeSummaryColumns] = useState(restored.includeSummaryColumns);
  const [includeCapColumns, setIncludeCapColumns] = useState(restored.includeCapColumns);
  const [sectionOrder, setSectionOrder] = useState(restored.sectionOrder);
  const [summaryColOrder, setSummaryColOrder] = useState(restored.summaryColOrder);
  const [capColOrder, setCapColOrder] = useState(restored.capColOrder);
  const [holdColOrder, setHoldColOrder] = useState(restored.holdColOrder);
  const [posColOrder, setPosColOrder] = useState(restored.posColOrder);

  useEffect(() => {
    savePdfOptions({
      includeSections, includeColumns, includeSummaryColumns,
      includeCapColumns, sectionOrder, summaryColOrder, capColOrder, holdColOrder, posColOrder,
    });
  }, [includeSections, includeColumns, includeSummaryColumns, includeCapColumns, sectionOrder, summaryColOrder, capColOrder, holdColOrder, posColOrder]);

  const resetOptions = () => {
    clearPdfOptions();
    setIncludeSections({ ...PDF_OPTION_DEFAULTS.includeSections });
    setIncludeColumns({ ...PDF_OPTION_DEFAULTS.includeColumns });
    setIncludeSummaryColumns({ ...PDF_OPTION_DEFAULTS.includeSummaryColumns });
    setIncludeCapColumns({ ...PDF_OPTION_DEFAULTS.includeCapColumns });
    setSectionOrder([...PDF_OPTION_DEFAULTS.sectionOrder]);
    setSummaryColOrder([...PDF_OPTION_DEFAULTS.summaryColOrder]);
    setCapColOrder([...PDF_OPTION_DEFAULTS.capColOrder]);
    setHoldColOrder([...PDF_OPTION_DEFAULTS.holdColOrder]);
    setPosColOrder([...PDF_OPTION_DEFAULTS.posColOrder]);
  };

  const toggleSection = (key) => {
    setIncludeSections(prev => ({ ...prev, [key]: !prev[key] }));
  };
  const toggleColumn = (key) => {
    setIncludeColumns(prev => ({ ...prev, [key]: !prev[key] }));
  };
  const toggleSummaryColumn = (key) => {
    setIncludeSummaryColumns(prev => ({ ...prev, [key]: !prev[key] }));
  };
  const toggleCapColumn = (key) => {
    setIncludeCapColumns(prev => ({ ...prev, [key]: !prev[key] }));
  };
  // Read once per mount (the panel remounts on every tab visit, and the
  // cache is only written from the Expenses tab). Drives the UI hint;
  // handleGenerate re-reads fresh at generation time.
  const expenseCacheEmptyUi = useMemo(() => Object.keys(readExpenseCache()).length === 0, []);

  const noTrades = getTradeList(accounts, assumptions.asOfDate).tradeCount === 0;

  const anySelected = Object.values(includeSections).some(Boolean);

  const { rows: summaryRows, total: summaryTotal, overallTotal } = useMemo(
    () => getSummaryData(accounts, targetProfile, customSecurities, summaryView),
    [accounts, targetProfile, customSecurities, summaryView]
  );

  const classificationGaps = useMemo(
    () => getClassificationGaps(accounts, customSecurities),
    [accounts, customSecurities]
  );

  // Capitalization PDF page reflects managed accounts only
  const capData = useMemo(
    () => getCapitalizationData(accounts.filter(a => a.managed !== false), targetProfile, customSecurities),
    [accounts, targetProfile, customSecurities]
  );

  const sections = summarySections(summaryView);

  const fileName = outputFileName(assumptions.clientName, 'Portfolio Report', 'pdf');

  const handleGenerate = useCallback(async () => {
    setGenerating(true);
    try {
      // Capture pie chart from DOM
      let chartImage = null;
      const el = document.getElementById('summary-pie-chart');
      if (el) {
        const canvas = await html2canvas(el, { backgroundColor: null, scale: 3 });
        // No holdings means no chart, and a canvas with no size
        const box = canvas.width > 0 && canvas.height > 0 && contentBounds(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (box) {
          const trimmed = document.createElement('canvas');
          const margin = 12; // labels flush with the edge lose a sliver in print
          trimmed.width = box.width + 2 * margin;
          trimmed.height = box.height + 2 * margin;
          trimmed.getContext('2d').drawImage(canvas, margin - box.x, margin - box.y);
          chartImage = { src: trimmed.toDataURL('image/png'), width: trimmed.width, height: trimmed.height };
        }
      }

      // Expense data: re-read the cache at generation time so the PDF
      // always reflects the latest fetch from the Expenses tab. Numbers
      // come from the same computeExpenseData the tab renders.
      const erCache = readExpenseCache();
      const expenseData = computeExpenseData(accounts, erCache);
      const expenseCacheEmpty = Object.keys(erCache).length === 0;

      // Every position, in the order the Positions tab shows them
      const household = getHouseholdPositions(accounts, { asOf: assumptions.asOfDate, view: summaryView });
      const { sortKey, sortDir } = readPositionsView();

      // Generate PDF blob
      const blob = await pdf(
        <SummaryDoc
          assumptions={assumptions}
          summaryRows={summaryRows}
          summaryTotal={summaryTotal}
          overallTotal={overallTotal}
          classificationGaps={classificationGaps}
          sections={sections}
          capData={capData}
          accounts={accounts}
          chartImage={includeSections.summary ? chartImage : null}
          theme={theme}
          includeSections={includeSections}
          includeColumns={includeColumns}
          includeSummaryColumns={includeSummaryColumns}
          includeCapColumns={includeCapColumns}
          showZeroRows={showZeroRows}
          sectionOrder={sectionOrder}
          summaryColOrder={summaryColOrder}
          capColOrder={capColOrder}
          holdColOrder={holdColOrder}
          posColOrder={posColOrder}
          expenseData={expenseData}
          expenseCacheEmpty={expenseCacheEmpty}
          positions={{ ...household, positions: sortPositions(household.positions, sortKey, sortDir) }}
        />
      ).toBlob();

      // Trigger download
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('PDF generation failed:', e);
      alert(`PDF report failed: ${e?.message || e}`);
    }
    setGenerating(false);
  }, [summaryView, accounts, assumptions, summaryRows, summaryTotal, overallTotal, classificationGaps, sections, capData, theme, fileName, includeSections, includeColumns, includeSummaryColumns, includeCapColumns, showZeroRows, sectionOrder, summaryColOrder, capColOrder, holdColOrder, posColOrder]);

  return (
    <div>
      <div className="flex items-center justify-between gap-4 mb-4 max-w-4xl">
        <h2 className="text-xl font-bold text-accent">Generate PDF Report</h2>
        <button
          onClick={resetOptions}
          className="text-xs text-steel-blue hover:text-accent underline-offset-2 hover:underline transition-colors"
          title="Restore the shipped defaults for sections, columns and ordering"
        >
          Reset to Defaults
        </button>
      </div>

      <div className="space-y-4 max-w-4xl">
        {/* Section selection */}
        <div className="bg-dark-bg rounded-lg p-4 border border-border">
          <p className="text-sm text-steel-blue mb-3">Select Sections to Include in the Report:</p>
          <div className="space-y-2">
            {[
              { key: 'summary', label: 'Summary', desc: `Household rollup table + pie chart (${summaryView === 'model' ? 'Model' : 'Condensed'} view, set on the Summary tab)` },
              { key: 'positions', label: 'Positions', desc: 'Each security once, in the order sorted on the Positions tab' },
              { key: 'capitalization', label: 'Capitalization', desc: 'Equity style breakdown (Combined / U.S. / International) — managed accounts' },
              { key: 'securities', label: SECTIONS.securities, desc: 'Per-account holdings detail' },
              { key: 'expenses', label: 'Expenses', desc: 'Fund expense ratios and estimated annual costs', hint: expenseCacheEmptyUi ? '(fetch expense ratios on the Expenses tab first)' : null },
              { key: 'trades', label: 'Trades', desc: 'Every proposed trade as an order, account by account', hint: noTrades ? '(no trades proposed yet)' : null },
            ].map(({ key, label, desc, hint }) => (
              <label key={key} className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={includeSections[key]}
                  onChange={() => toggleSection(key)}
                  className="accent-accent mt-0.5"
                />
                <div>
                  <span className="text-sm font-medium group-hover:text-accent transition-colors">{label}</span>
                  {hint && <span className="text-xs text-negative/80 ml-2">{hint}</span>}
                  <span className="block text-xs text-text-primary/50">{desc}</span>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Section order */}
        {(() => {
          const visibleOrder = sectionOrder.filter(key => includeSections[key]);
          if (visibleOrder.length < 2) return null;
          return (
        <div className="bg-dark-bg rounded-lg p-4 border border-border">
          <p className="text-sm text-steel-blue mb-3">Reorder Sections in the PDF:</p>
          <ReorderList
            items={visibleOrder.map(key => ({ key }))}
            onMove={(key, toKey) => setSectionOrder(prev => moveKey(prev, key, toKey))}
            rowClassName="py-1.5 px-3 bg-alt-bg border border-border"
          >
            {({ key }) => <span className="text-sm flex-1">{SECTIONS[key]}</span>}
          </ReorderList>
        </div>
          );
        })()}

        {/* Column selection boxes */}
        {(includeSections.summary || includeSections.positions || includeSections.capitalization || includeSections.securities || includeSections.trades) && (
          <div className="grid sm:grid-cols-2 gap-4">
            {includeSections.summary && (
              <ColumnPicker page="Summary Page" columns={inOrder(ALL_SUM_COLS, summaryColOrder)} checked={includeSummaryColumns}
                onToggle={toggleSummaryColumn} setOrder={setSummaryColOrder}
                note="Category is always included and locked as the first column." />
            )}
            {includeSections.positions && (
              <ColumnPicker page="Positions Page" columns={inOrder(ALL_POS_COLS, posColOrder)} checked={includeColumns}
                onToggle={toggleColumn} setOrder={setPosColOrder}
                note="Grayed columns always print. The others switch on and off together with the same column on the Accounts pages." />
            )}
            {(includeSections.securities || includeSections.trades) && (
              <ColumnPicker page="Accounts Pages" columns={inOrder(ALL_HOLD_COLS, holdColOrder)} checked={includeColumns}
                onToggle={toggleColumn} setOrder={setHoldColOrder}
                note="Security, Style, and Mkt Value always print. Text gets smaller as columns are added so everything stays readable. Gain columns add a per-account gains summary; Sell G/L also adds estimated gains to the Trades page." />
            )}
            {includeSections.capitalization && (
              <ColumnPicker page="Capitalization Page" columns={inOrder(ALL_CAP_COLS, capColOrder)} checked={includeCapColumns}
                onToggle={toggleCapColumn} setOrder={setCapColOrder}
                note="Style is always included and locked as the first column." />
            )}
          </div>
        )}

        {/* Download button */}
        <div className="bg-dark-bg rounded-lg p-4 border border-border">
          <button
            onClick={handleGenerate}
            disabled={generating || !anySelected}
            className="px-4 py-2 bg-accent/80 border border-accent text-title-bg text-sm font-semibold rounded hover:bg-accent disabled:opacity-50"
          >
            {generating ? 'Generating PDF...' : `Download ${fileName}`}
          </button>
          {!anySelected && (
            <p className="text-negative text-xs mt-2">Select at least one section to generate the report.</p>
          )}
          {includeSections.summary && classificationGaps.map(gap => (
            <p key={gap} className="text-negative text-xs mt-2">{gap} The report will say so.</p>
          ))}
        </div>

        <div className="text-xs text-text-primary/40">
          The report will include a cover header on the first page regardless of section selection.
          These options are remembered on this browser between visits — use Reset to Defaults to start over.
        </div>
      </div>
    </div>
  );
}
