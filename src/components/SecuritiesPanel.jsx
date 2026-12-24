import { useState, useRef, useMemo, useDeferredValue } from 'react';
import { useAppContext } from '../AppContext';
import { TICKER_DB } from '../data/tickerDb';
import { STYLE_GROUPS, displayName, sleeveOf } from '../data/styleMapping';
import { STOCK_STYLES_AS_OF } from '../data/stockStyles';
import { outdatedStockStyles } from '../utils/sessionLookup';
import {
  getMarketValue, getPostValue, getAccountTotal,
  getUnrealizedGain, getRealizedGain, getGainSummary, hasKnownBasis, isLongTerm,
} from '../utils/calculations';
import { formatCurrency, formatPercent, todayIso } from '../utils/formatting';
import { termSplit, termTag } from '../utils/gainTerms';
import NoteField from './NoteField';
import NumericInput from './NumericInput';
import BookTradesDialog from './BookTradesDialog';
import { bookTrades, sameHoldings, unbookTrades } from '../utils/bookTrades';
import { isFetchableTicker } from '../utils/expenses';
import { canonicalTicker } from '../utils/ticker';
import { isCashTicker } from '../utils/householdPositions';
import { getTaxStatus, isSheltered, taxStatusLabel, TAX_STATUSES, TAX_STATUS_OPTIONS } from '../data/accountTax';

// Pixel widths sized to the original compact inputs; Security Name (no width)
// absorbs the remaining table width. First column is the drag handle.
const HOLDING_COLS = [
  { label: '', key: 'drag',   width: '28px',  align: 'left' },
  { label: 'Ticker',          width: '100px', align: 'left',  sort: h => h.ticker },
  { label: 'Security Name',   width: '280px', align: 'left',  sort: h => h.securityName },
  { label: 'Investment Style', width: '196px', align: 'left',  sort: h => h.style },
  { label: 'Quantity',        width: '112px', align: 'right', sort: h => h.quantity || 0, numeric: true },
  { label: 'Price',           width: '112px', align: 'right', sort: h => h.price || 0, numeric: true },
  { label: 'Market Value',    width: '110px', align: 'right', sort: h => getMarketValue(h), numeric: true },
  { label: 'Cost Basis',      width: '118px', align: 'right', sort: h => h.costBasis || 0, numeric: true },
  { label: 'Unrl. G/L',       width: '104px', align: 'right', sort: h => getUnrealizedGain(h), numeric: true },
  { label: 'Proposed Change', width: '130px', align: 'right', sort: h => h.proposedChange || 0, numeric: true },
  { label: 'Post Value',      width: '110px', align: 'right', sort: h => getPostValue(h), numeric: true },
  { label: '% of Acct',       width: '72px',  align: 'right', sort: h => getPostValue(h), numeric: true },
  { label: '', key: 'actions', width: '272px', align: 'left' },
];

// Freshness dot next to the price input. No entry in quoteStatus = the price
// came from the static DB snapshot and has never been confirmed live.
function PriceFreshnessDot({ status, hasPrice }) {
  if (status?.status === 'loading') {
    return <span className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-2 rounded-full bg-steel-blue animate-pulse" title="Fetching live quote..." />;
  }
  if (status?.status === 'live') {
    return (
      <span
        className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-2 rounded-full bg-positive"
        title={`Live Yahoo Finance quote${status.date ? ` — as of ${status.date}` : ''}`}
      />
    );
  }
  if (status?.status === 'foreign') {
    return (
      <span
        className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-2 rounded-full bg-negative"
        title={`Yahoo quotes this listing in ${status.currency}, so its price was not used. Make sure the price here is in US dollars.`}
      />
    );
  }
  if (status?.status === 'failed') {
    return (
      <span
        className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-2 rounded-full bg-negative"
        title="No live quote available — this price may be stale. Verify the ticker or click Refresh Prices to retry."
      />
    );
  }
  if (hasPrice) {
    return (
      <span
        className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-2 rounded-full bg-amber-400"
        title="Static snapshot price — not yet confirmed against a live quote. Click Refresh Prices."
      />
    );
  }
  return null;
}

const stroke = d => <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />;
const EYE = 'M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10ZM12.3 10a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0Z';
const ICONS = {
  eye: stroke(EYE),
  eyeOff: stroke(`${EYE}M3.5 16.5l13-13`),
  note: stroke('M4 3.5h12v9l-4 4H4zM12 16.5v-4h4M7 7.5h6M7 10.5h3'),
  sparkle: <path d="M15.98 1.804a1 1 0 0 0-1.96 0l-.24 1.192a1 1 0 0 1-.784.784l-1.192.238a1 1 0 0 0 0 1.962l1.192.238a1 1 0 0 1 .784.785l.238 1.192a1 1 0 0 0 1.962 0l.238-1.192a1 1 0 0 1 .785-.785l1.192-.238a1 1 0 0 0 0-1.962l-1.192-.238a1 1 0 0 1-.785-.784l-.238-1.192ZM6.949 5.684a1 1 0 0 0-1.898 0l-.683 2.051a1 1 0 0 1-.633.633l-2.051.683a1 1 0 0 0 0 1.898l2.051.684a1 1 0 0 1 .633.632l.683 2.051a1 1 0 0 0 1.898 0l.683-2.051a1 1 0 0 1 .633-.633l2.051-.683a1 1 0 0 0 0-1.898l-2.051-.683a1 1 0 0 1-.633-.633L6.95 5.684ZM13.949 13.684a1 1 0 0 0-1.898 0l-.184.551a1 1 0 0 1-.632.633l-.551.183a1 1 0 0 0 0 1.898l.551.183a1 1 0 0 1 .633.633l.183.551a1 1 0 0 0 1.898 0l.184-.551a1 1 0 0 1 .632-.633l.551-.183a1 1 0 0 0 0-1.898l-.551-.184a1 1 0 0 1-.633-.632l-.183-.551Z" />,
  up: stroke('M5 12.5l5-5 5 5'),
  down: stroke('M5 7.5l5 5 5-5'),
  remove: stroke('M5.5 5.5l9 9M14.5 5.5l-9 9'),
};

function RowButton({ icon, tone, title, pressed, ...props }) {
  return (
    <button
      {...props}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      className={`w-7 h-7 flex items-center justify-center rounded border border-transparent transition-colors disabled:opacity-25 disabled:pointer-events-none ${tone}`}
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-[18px] h-[18px]" aria-hidden="true">
        {icon}
      </svg>
    </button>
  );
}

// The full list is about 35 choices. Building it for every row made a large
// account slow to open, so a row holds only its own style until it is used.
function StyleSelect({ value, onChange, customSecurities }) {
  const [ready, setReady] = useState(false);
  const load = () => setReady(true);
  const groups = STYLE_GROUPS.filter(g => ready || g.styles.includes(value));
  const custom = Object.entries(customSecurities).filter(([t]) => ready || `Custom: ${t}` === value);
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      onPointerEnter={load}
      onFocus={load}
      className="w-56 bg-dark-bg border border-border text-text-primary px-1 py-1 rounded text-xs focus:outline-none focus:border-accent"
    >
      <option value="">Select Style...</option>
      {groups.map(g => (
        <optgroup key={g.label} label={g.label}>
          {g.styles.filter(s => ready || s === value).map(s => (
            <option key={s} value={s} className="bg-dark-bg">{displayName(s)}</option>
          ))}
        </optgroup>
      ))}
      {custom.length > 0 && (
        <optgroup label="Custom Securities">
          {custom.map(([t, cs]) => (
            <option key={`custom-${t}`} value={`Custom: ${t}`} className="bg-dark-bg">
              Custom: {t}{cs.name ? ` - ${cs.name}` : ''}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

function HoldingRow({ holding, accountId, accountTotal, isFirst, isLast, sweepOn, sheltered, dragProps }) {
  const {
    assumptions,
    updateHolding, removeHolding, moveHolding,
    customSecurities, addCustomSecurity, updateCustomSecurity,
    resolvedSecurities, resolveTicker, verifyResolved, lookupSessionHolding,
    nameAlerts, dismissNameAlert, setDbOverride,
    quoteStatus, fetchLiveQuote,
  } = useAppContext();
  const [notFound, setNotFound] = useState(false);
  const [lookupState, setLookupState] = useState(null); // null | 'loading' | 'composite'
  const [justVerified, setJustVerified] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  // Row is only draggable while the pointer is down on the grip handle, so
  // text selection inside the inputs keeps working normally.
  const [dragReady, setDragReady] = useState(false);

  const ticker = holding.ticker?.toUpperCase().trim();
  const isQuotable = !!ticker && isFetchableTicker(ticker);
  const dbEntry = ticker ? TICKER_DB[ticker] : null;
  const csEntry = ticker ? customSecurities[ticker] : null;
  const isCustomStyle = holding.style?.startsWith('Custom: ');
  const resolvedEntry = ticker ? resolvedSecurities[ticker] : null;
  const showUnverified = !!resolvedEntry && !resolvedEntry.verified && !notFound && lookupState !== 'loading';
  const nameAlertLiveName = ticker ? nameAlerts?.[ticker] : undefined;

  const handleVerify = () => {
    verifyResolved(ticker);
    setJustVerified(true);
    setTimeout(() => setJustVerified(false), 1500);
  };

  const handleNameAlert = (e) => {
    if (e.shiftKey) {
      // Shift+Click: dismiss without applying — this exact mismatch stays quiet
      dismissNameAlert(ticker);
      return;
    }
    const apply = window.confirm(
      `Yahoo reports "${nameAlertLiveName}" for ${ticker}.\n\n` +
      `OK — apply the live name (updates this holding and stores a database override).\n` +
      `Cancel — leave everything as-is.`
    );
    if (apply) {
      updateHolding(accountId, holding.id, 'securityName', nameAlertLiveName);
      setDbOverride(ticker, { name: nameAlertLiveName });
      dismissNameAlert(ticker);
    }
  };

  // The sparkle shows on every complete row: bright when there's something to
  // save (unknown ticker, or modified name/style), dimmed when the row matches
  // the database (clicking converts it to a custom security anyway).
  const rowComplete = !!(ticker && holding.securityName && holding.style);
  const hasUnsavedCustom = (() => {
    if (!rowComplete) return false;
    if (isCustomStyle) {
      // Already saved as custom — highlight if name was edited since last save
      return !!csEntry && holding.securityName !== csEntry.name;
    }
    if (!dbEntry) {
      // Unknown ticker with name and style filled in
      return true;
    }
    // Known ticker with modified name or style
    return holding.securityName !== dbEntry.name || holding.style !== dbEntry.style;
  })();

  const handleSaveCustom = () => {
    const category = isCustomStyle
      ? Object.keys(csEntry?.allocations || {})[0] || 'Other Equity'
      : sleeveOf(holding.style) || 'Other Equity';
    if (!customSecurities[ticker]) {
      addCustomSecurity(ticker);
    }
    updateCustomSecurity(ticker, {
      name: holding.securityName,
      allocations: { [category]: 1.0 },
    });
    if (!isCustomStyle) {
      updateHolding(accountId, holding.id, 'style', `Custom: ${ticker}`);
    }
  };

  const mv = getMarketValue(holding);
  const pv = getPostValue(holding);
  const pctOfAccount = accountTotal > 0 ? pv / accountTotal : 0;
  const unrealized = getUnrealizedGain(holding);
  // Realized gain is a TAX estimate — suppress it entirely inside sheltered
  // accounts rather than showing a number that has no tax meaning.
  const realized = sheltered ? null : getRealizedGain(holding, assumptions.asOfDate, assumptions.assumeLongTerm);
  const unrealizedPct = unrealized != null && holding.costBasis > 0 ? unrealized / holding.costBasis : null;
  const holdingTerm = sheltered ? null : isLongTerm(holding.acquiredDate, assumptions.asOfDate);
  const isCashRow = /^\$+$/.test(ticker || '');
  const sellingAll = mv > 0 && holding.proposedChange === -mv;

  const handleTickerBlur = async () => {
    const ticker = canonicalTicker(holding.ticker.toUpperCase().trim());
    updateHolding(accountId, holding.id, 'ticker', ticker);
    setNotFound(false);
    setLookupState(null);
    if (!ticker) return;

    const cs = customSecurities[ticker];
    if (cs) {
      updateHolding(accountId, holding.id, 'securityName', cs.name);
      updateHolding(accountId, holding.id, 'style', `Custom: ${ticker}`);
      fetchLiveQuote(ticker); // custom securities still get a live price
      return;
    }
    // Another row in the session already holds this ticker — reuse it. That
    // row reflects any manual corrections the advisor made (renamed ADRs,
    // reclassified funds, CUSIP bonds typed in by hand), which the static
    // database doesn't know about. Security fields only: quantity, cost
    // basis, acquisition date and proposed change stay position-specific.
    const sessionMatch = lookupSessionHolding(ticker, holding.id);
    if (sessionMatch) {
      if (sessionMatch.securityName) updateHolding(accountId, holding.id, 'securityName', sessionMatch.securityName);
      if (sessionMatch.style) updateHolding(accountId, holding.id, 'style', sessionMatch.style);
      if (sessionMatch.price != null) updateHolding(accountId, holding.id, 'price', sessionMatch.price);
      // The copied price is as stale as the row it came from — confirm it
      // live so the freshness dot means the same thing on every row.
      fetchLiveQuote(ticker);
      return;
    }

    const known = resolvedSecurities[ticker];
    if (known?.override) {
      // Audit-accepted override wins over the static DB
      if (known.name != null) updateHolding(accountId, holding.id, 'securityName', known.name);
      if (known.style != null) updateHolding(accountId, holding.id, 'style', known.style);
      if (known.price != null) updateHolding(accountId, holding.id, 'price', known.price);
      fetchLiveQuote(ticker);
      return;
    }
    const info = TICKER_DB[ticker];
    if (info) {
      updateHolding(accountId, holding.id, 'securityName', info.name);
      updateHolding(accountId, holding.id, 'style', info.style);
      updateHolding(accountId, holding.id, 'price', info.price);
      // The static DB price is only an instant placeholder — always confirm
      // with a live quote so known tickers (e.g. UNH) never sit on a stale
      // snapshot price. The quote also updates this row when it lands.
      fetchLiveQuote(ticker);
      return;
    }
    if (known) {
      updateHolding(accountId, holding.id, 'securityName', known.name);
      updateHolding(accountId, holding.id, 'style', known.style);
      updateHolding(accountId, holding.id, 'price', known.price);
      fetchLiveQuote(ticker);
      return;
    }

    // Unknown ticker — try a live lookup (Yahoo + Morningstar classification)
    setLookupState('loading');
    const result = await resolveTicker(ticker);
    setLookupState(null);
    if (!result) {
      setNotFound(true);
      return;
    }
    if (result.confidence === 'manual' || !result.style) {
      // Composite fund (target-date / allocation) — needs a Custom Security
      if (result.name) updateHolding(accountId, holding.id, 'securityName', result.name);
      if (result.price) updateHolding(accountId, holding.id, 'price', result.price);
      setLookupState('composite');
      return;
    }
    updateHolding(accountId, holding.id, 'securityName', result.name);
    updateHolding(accountId, holding.id, 'style', result.style);
    updateHolding(accountId, holding.id, 'price', result.price);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleTickerBlur();
  };

  const handleRemove = () => {
    const label = ticker || holding.securityName;
    const hasContent = label || holding.quantity || holding.proposedChange;
    if (hasContent && !window.confirm(`Remove ${label || 'this holding'} (${formatCurrency(mv)})? This cannot be undone.`)) return;
    removeHolding(accountId, holding.id);
  };

  return (
    <tr
      className={`border-b border-border-light hover:bg-alt-bg/50 ${holding.excluded ? 'bg-accent/10' : ''} ${dragProps?.isDropTarget ? 'border-t-2 border-t-accent' : ''} ${dragProps?.isDragging ? 'opacity-40' : ''}`}
      draggable={dragReady}
      onDragStart={e => { dragProps?.onDragStart?.(e); }}
      onDragEnd={() => { setDragReady(false); dragProps?.onDragEnd?.(); }}
      onDragOver={dragProps?.onDragOver}
      onDrop={dragProps?.onDrop}
    >
      <td className="px-1 py-1 text-center">
        <span
          onMouseDown={() => setDragReady(true)}
          onMouseUp={() => setDragReady(false)}
          className="cursor-grab active:cursor-grabbing text-steel-blue/50 hover:text-steel-blue select-none text-sm leading-none"
          title="Drag to reorder"
        >
          ⠿
        </span>
      </td>
      <td className="px-2 py-1">
        <div className="relative">
          <input
            type="text"
            value={holding.ticker}
            onChange={e => updateHolding(accountId, holding.id, 'ticker', e.target.value)}
            onBlur={handleTickerBlur}
            onKeyDown={handleKeyDown}
            className="w-20 bg-input-teal/20 border border-border text-text-primary px-2 py-1 rounded text-sm focus:outline-none focus:border-accent"
            placeholder="Ticker"
          />
          {lookupState === 'loading' && (
            <span
              className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-steel-blue animate-pulse"
              title="Looking up security..."
            />
          )}
          {lookupState === 'composite' && (
            <span
              className="absolute -top-1 -right-1 text-negative text-xs cursor-help"
              title="This is a composite fund (target-date / allocation). Define it as a Custom Security on the Assumptions tab."
            >
              *
            </span>
          )}
          {notFound && lookupState !== 'composite' && (
            <span className="absolute -top-1 -right-1 text-negative text-xs">*</span>
          )}
          {showUnverified && !justVerified && lookupState !== 'composite' && (
            <button
              onClick={handleVerify}
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 hover:bg-amber-300 cursor-pointer"
              title={`Unverified: auto-classified${resolvedEntry?.category ? ` from Morningstar category "${resolvedEntry.category}"` : ''} via Yahoo as "${resolvedEntry?.style}". Click to confirm.`}
            />
          )}
          {justVerified && (
            <span
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-positive"
              title="Classification confirmed"
            />
          )}
          {nameAlertLiveName != null && (
            <button
              onClick={handleNameAlert}
              className="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full bg-negative hover:opacity-75 cursor-pointer"
              title={`Name mismatch: Yahoo reports "${nameAlertLiveName}" for this ticker — verify the security. Click to review/apply; Shift+Click to dismiss.`}
            />
          )}
        </div>
      </td>
      <td className="px-2 py-1">
        <input
          type="text"
          value={holding.securityName || ''}
          onChange={e => updateHolding(accountId, holding.id, 'securityName', e.target.value)}
          className="w-full bg-transparent border border-transparent text-text-primary/80 px-2 py-1 rounded text-sm hover:border-border focus:border-accent focus:bg-input-teal/20 focus:outline-none"
          placeholder="Security Name"
        />
        {(holding.note || noteOpen) && (
          <NoteField
            accountId={accountId}
            holdingId={holding.id}
            label={ticker || holding.securityName || 'This Holding'}
            note={holding.note}
            inPdf={holding.noteInPdf}
            autoFocus={noteOpen}
            onDone={() => setNoteOpen(false)}
          />
        )}
      </td>
      <td className="px-2 py-1">
        <StyleSelect
          value={holding.style}
          onChange={v => updateHolding(accountId, holding.id, 'style', v)}
          customSecurities={customSecurities}
        />
      </td>
      <td className="px-2 py-1">
        <NumericInput
          value={holding.quantity}
          onChange={v => updateHolding(accountId, holding.id, 'quantity', v)}
          className="w-24 block ml-auto bg-input-teal/20 border border-border text-text-primary px-2 py-1 rounded text-sm text-right focus:outline-none focus:border-accent"
          placeholder="0.00"
        />
      </td>
      <td className="px-2 py-1">
        <div className="relative w-24 ml-auto">
          <NumericInput
            value={holding.price}
            onChange={v => updateHolding(accountId, holding.id, 'price', v)}
            className="w-24 block bg-input-teal/20 border border-border text-text-primary px-2 py-1 rounded text-sm text-right focus:outline-none focus:border-accent"
            placeholder="0.00"
          />
          {isQuotable && (
            <PriceFreshnessDot status={quoteStatus[ticker]} hasPrice={(holding.price || 0) > 0} />
          )}
        </div>
      </td>
      <td className="px-2 py-1 text-sm text-right">{formatCurrency(mv)}</td>
      <td className="px-2 py-1">
        {!isCashRow && (
          <div>
            <NumericInput
              value={holding.costBasis}
              onChange={v => updateHolding(accountId, holding.id, 'costBasis', v)}
              className="w-24 block ml-auto bg-input-teal/20 border border-border text-text-primary px-2 py-1 rounded text-sm text-right focus:outline-none focus:border-accent"
              placeholder="—"
            />
            {hasKnownBasis(holding) && (
              <input
                type="date"
                value={holding.acquiredDate || ''}
                onChange={e => updateHolding(accountId, holding.id, 'acquiredDate', e.target.value)}
                className="w-24 block ml-auto mt-0.5 bg-transparent border border-transparent text-text-primary/50 px-1 rounded text-[10px] text-right hover:border-border focus:border-accent focus:outline-none"
                title="Acquisition date (optional) — enables the short-term vs long-term split on realized gain estimates"
              />
            )}
          </div>
        )}
      </td>
      <td className="px-2 py-1 text-sm text-right">
        {unrealized == null ? (
          <span
            className="text-text-primary/30"
            title={isCashRow ? undefined : 'No cost basis entered — unrealized gain/loss unavailable'}
          >
            {isCashRow ? '' : '—'}
          </span>
        ) : (
          <span
            className={unrealized > 0.005 ? 'text-positive' : unrealized < -0.005 ? 'text-negative' : ''}
            title={
              `Unrealized ${unrealized >= 0 ? 'gain' : 'loss'}: ${formatCurrency(unrealized)}` +
              (unrealizedPct != null ? ` (${formatPercent(unrealizedPct)})` : '') +
              (holdingTerm != null ? ` — ${holdingTerm ? 'long-term' : 'short-term'} if sold today` : '') +
              (realized != null ? `\nProposed sell realizes ≈ ${formatCurrency(realized.amount)} (${realized.assumed ? 'long-term, assumed: no purchase date' : realized.term === true ? 'long-term' : realized.term === false ? 'short-term' : 'holding period unknown'})` : '')
            }
          >
            {formatCurrency(unrealized)}
            {realized != null && (
              <span className="block text-[10px] text-text-primary/50 leading-tight">
                Sell: {formatCurrency(realized.amount)}{termTag(realized)}
              </span>
            )}
          </span>
        )}
      </td>
      <td
        className="px-2 py-1"
        title={sweepOn && holding.ticker === '$$$$'
          ? 'Auto-swept: offsets the other proposed changes in this account. Editing this value turns the sweep off.'
          : undefined}
      >
        <NumericInput
          value={holding.proposedChange}
          onChange={v => updateHolding(accountId, holding.id, 'proposedChange', v)}
          className={`w-28 block ml-auto border text-text-primary px-2 py-1 rounded text-sm text-right focus:outline-none focus:border-accent ${
            sweepOn && holding.ticker === '$$$$'
              ? 'bg-accent/10 border-accent/40 italic'
              : 'bg-input-teal/20 border-border'
          }`}
          placeholder="0.00"
        />
      </td>
      <td className="px-2 py-1 text-sm text-right">{formatCurrency(pv)}</td>
      <td className="px-2 py-1 text-sm text-right">{formatPercent(pctOfAccount)}</td>
      <td className="px-2 py-1">
        <div className="flex items-center gap-1">
          {isCashRow ? <span className="w-[60px]" /> : (
            <button
              onClick={() => updateHolding(accountId, holding.id, 'proposedChange', sellingAll ? 0 : -mv)}
              disabled={!(mv > 0)}
              aria-pressed={sellingAll}
              title={sellingAll
                ? 'The full value is proposed as a sell. Click to clear it.'
                : `Propose selling the full ${formatCurrency(mv)}`}
              className={`w-[60px] h-7 rounded border text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-25 disabled:pointer-events-none ${
                sellingAll
                  ? 'border-negative bg-negative/20 text-negative'
                  : 'border-steel-blue/40 text-steel-blue hover:border-negative/50 hover:bg-negative/15 hover:text-negative'
              }`}
            >
              Sell All
            </button>
          )}
          <RowButton
            onClick={() => updateHolding(accountId, holding.id, 'excluded', !holding.excluded)}
            pressed={!!holding.excluded}
            tone={holding.excluded ? 'border-accent bg-accent/20 text-accent' : 'text-steel-blue hover:border-steel-blue/50 hover:bg-steel-blue/15'}
            title={holding.excluded
              ? 'Excluded from the allocation (Summary, chart, rebalancing). Still counted in this account and on Positions. Click to count it again.'
              : 'Exclude from the allocation (Summary, chart, rebalancing). It stays in this account and on Positions.'}
            icon={holding.excluded ? ICONS.eyeOff : ICONS.eye}
          />
          <RowButton
            onClick={e => (holding.note ? e.currentTarget.closest('tr').querySelector('textarea').focus() : setNoteOpen(true))}
            tone={`hover:border-steel-blue/50 hover:bg-steel-blue/15 ${holding.note ? 'text-accent' : 'text-steel-blue'}`}
            title={holding.note ? 'Edit the note on this holding' : 'Add a note: why it is held, set aside, bought or sold'}
            icon={ICONS.note}
          />
          {rowComplete ? (
            <RowButton
              onClick={handleSaveCustom}
              tone={`hover:border-accent/50 hover:bg-accent/15 ${hasUnsavedCustom ? 'text-accent' : 'text-accent/50 hover:text-accent'}`}
              title={hasUnsavedCustom
                ? 'Save to custom securities'
                : 'Convert to a custom security (edit its multi-asset allocations on the Assumptions tab)'}
              icon={ICONS.sparkle}
            />
          ) : <span className="w-7" />}
          <RowButton
            onClick={() => moveHolding(accountId, holding.id, -1)}
            disabled={isFirst}
            tone="text-steel-blue hover:border-steel-blue/50 hover:bg-steel-blue/15"
            title="Move Up"
            icon={ICONS.up}
          />
          <RowButton
            onClick={() => moveHolding(accountId, holding.id, 1)}
            disabled={isLast}
            tone="text-steel-blue hover:border-steel-blue/50 hover:bg-steel-blue/15"
            title="Move Down"
            icon={ICONS.down}
          />
          <RowButton
            onClick={handleRemove}
            tone="text-negative hover:border-negative/50 hover:bg-negative/15"
            title="Remove Holding"
            icon={ICONS.remove}
          />
        </div>
      </td>
    </tr>
  );
}

// Rows drawn before the first paint; more than fit on a screen
const FIRST_ROWS = 30;

function AccountTab({ account }) {
  // The rest of a large account follows right after, so switching feels instant
  const rowCount = useDeferredValue(account.holdings.length, FIRST_ROWS);
  const { addHolding, setHoldings, setProposedChanges, renameAccount, removeAccount, accounts, toggleSweep, toggleManaged, sortHoldings, reorderHolding, setAccountTaxStatus, assumptions } = useAppContext();
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(account.name);
  // Last sort applied via header click: { label, ascending } — indicator only;
  // the sort physically reorders holdings (Excel-style), so manual moves remain valid.
  const [lastSort, setLastSort] = useState(null);
  // Row drag-and-drop state (indexes into account.holdings)
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  const [clearedChanges, setClearedChanges] = useState(null); // for Undo Clear
  const [booking, setBooking] = useState(false); // the Book Trades window
  const [booked, setBooked] = useState(null); // { before, after }, for Undo Booking
  const rowsRef = useRef(null);

  const handleAddAtTop = () => {
    addHolding(account.id, true);
    requestAnimationFrame(() => rowsRef.current?.querySelector('input')?.focus());
  };

  const changed = account.holdings.filter(h => h.proposedChange);
  const trades = changed.filter(h => !isCashTicker(h.ticker));
  const canUndoBooking = !!booked && sameHoldings(booked.after, account.holdings);
  const canUndoClear = !!clearedChanges && changed.length === 0;

  const handleClearTrades = () => {
    if (canUndoClear) {
      setProposedChanges(account.id, clearedChanges);
      setClearedChanges(null);
      return;
    }
    // The cash row only offsets the trades, so it is not counted as one
    const count = trades.length;
    const what = count === 0 ? 'the proposed cash change' : count === 1 ? 'the 1 proposed trade' : `all ${count} proposed trades`;
    if (!window.confirm(`Clear ${what} in ${account.name}?\n\nHoldings are not changed. You can undo this until you leave this account.`)) return;
    setClearedChanges(Object.fromEntries(changed.map(h => [h.id, h.proposedChange])));
    setProposedChanges(account.id, {});
  };

  const handleBook = (fills) => {
    const after = bookTrades(account.holdings, fills, { sweep: account.sweepToCash, today: todayIso() });
    setHoldings(account.id, after);
    setBooked({ before: account.holdings, after });
    setClearedChanges(null); // they belong to the holdings before booking
    setBooking(false);
  };

  const handleUndoBooking = () => {
    setHoldings(account.id, unbookTrades(booked.before, account.holdings));
    setBooked(null);
  };

  const handleSort = (col) => {
    if (!col.sort) return;
    // First click: text A→Z, numbers high→low. Click again to flip.
    const defaultAsc = !col.numeric;
    const ascending = lastSort?.label === col.label ? !lastSort.ascending : defaultAsc;
    sortHoldings(account.id, col.sort, ascending);
    setLastSort({ label: col.label, ascending });
  };
  const accountTotal = getAccountTotal(account.holdings);
  const marketTotal = account.holdings.reduce((s, h) => s + getMarketValue(h), 0);
  const changeTotal = account.holdings.reduce((s, h) => s + (h.proposedChange || 0), 0);
  const excludedTotal = getAccountTotal(account.holdings.filter(h => h.excluded));
  const isBalanced = Math.abs(changeTotal) < 0.005;
  const basisTotal = account.holdings.reduce((s, h) => s + (hasKnownBasis(h) ? h.costBasis : 0), 0);
  const gains = getGainSummary([account], assumptions.asOfDate, assumptions.assumeLongTerm);
  const sheltered = isSheltered(account);
  const taxStatus = getTaxStatus(account);

  const handleRemoveAccount = () => {
    const count = account.holdings.filter(h => h.ticker || h.securityName).length;
    if (count > 0 && !window.confirm(
      `Remove ${account.name} and its ${count} holding${count === 1 ? '' : 's'} (${formatCurrency(marketTotal)})? This cannot be undone.`
    )) return;
    removeAccount(account.id);
  };

  const saveName = () => {
    renameAccount(account.id, editName || account.name);
    setEditing(false);
  };

  return (
    <div>
      {/* Account header */}
      <div className="flex items-center gap-3 mb-3 flex-wrap bg-dark-bg border border-border rounded-lg px-3 py-2 shadow-[var(--panel-shadow)]">
        {editing ? (
          <input
            autoFocus
            value={editName}
            onChange={e => setEditName(e.target.value)}
            onBlur={saveName}
            onKeyDown={e => e.key === 'Enter' && saveName()}
            className="bg-input-teal/20 border border-accent text-text-primary px-2 py-1 rounded text-lg font-semibold"
          />
        ) : (
          <h3
            className="text-lg font-semibold text-accent cursor-pointer hover:underline"
            onClick={() => { setEditName(account.name); setEditing(true); }}
          >
            {account.name}
          </h3>
        )}
        <span className="text-sm text-steel-blue">
          Total <span className="text-text-primary font-semibold tabular-nums">{formatCurrency(accountTotal)}</span>
        </span>
        <span className="w-px h-4 bg-border" aria-hidden="true" />
        <label
          className="flex items-center gap-1.5 text-sm text-text-primary/60 cursor-pointer"
          title="When on, the account's $$$$ cash row automatically offsets all other proposed changes — sells add to cash, buys draw it down. Editing the cash row's change manually turns the sweep off."
        >
          <input
            type="checkbox"
            checked={!!account.sweepToCash}
            onChange={() => toggleSweep(account.id)}
            className="accent-accent"
          />
          Sweep to Cash
        </label>
        <label
          className="flex items-center gap-1.5 text-sm text-text-primary/60 cursor-pointer"
          title="Managed accounts count toward Portfolio columns and targets; unmanaged accounts appear only in Overall columns and are listed last on the PDF."
        >
          <input
            type="checkbox"
            checked={account.managed !== false}
            onChange={() => toggleManaged(account.id)}
            className="accent-accent"
          />
          Managed
        </label>
        <label
          className="flex items-center gap-1.5 text-sm text-text-primary/60"
          title={TAX_STATUSES[taxStatus].note + ' Guessed from the account name; change it if the registration differs.'}
        >
          Tax
          <select
            value={taxStatus}
            onChange={e => setAccountTaxStatus(account.id, e.target.value)}
            className="bg-dark-bg border border-border text-text-primary px-1 py-1 rounded text-xs focus:outline-none focus:border-accent"
          >
            {TAX_STATUS_OPTIONS.map(o => (
              <option key={o.key} value={o.key} className="bg-dark-bg">{o.label}</option>
            ))}
          </select>
        </label>
        <button
          onClick={handleAddAtTop}
          className="ml-auto px-3 py-1 bg-steel-blue/20 border border-steel-blue text-steel-blue text-sm rounded hover:bg-steel-blue/30 transition-colors"
          title="Add a blank row at the top of this account"
        >
          + Add Holding
        </button>
        {canUndoBooking && (
          <button
            onClick={handleUndoBooking}
            className="px-3 py-1 text-sm rounded border border-accent bg-accent/15 text-accent hover:bg-accent/25 transition-colors"
            title="Put the holdings, cash and proposed trades back as they were before booking"
          >
            Undo Booking
          </button>
        )}
        {(trades.length > 0 || !canUndoBooking) && (
          <button
            onClick={() => setBooking(true)}
            disabled={trades.length === 0}
            className="px-3 py-1 text-sm rounded border border-steel-blue/40 text-steel-blue hover:border-accent/60 hover:bg-accent/10 hover:text-accent transition-colors disabled:opacity-40 disabled:pointer-events-none"
            title="After the trades are placed: add and remove the shares and move the cash (shows you first)"
          >
            Book Trades
          </button>
        )}
        <button
          onClick={handleClearTrades}
          disabled={changed.length === 0 && !canUndoClear}
          className={`px-3 py-1 text-sm rounded border transition-colors disabled:opacity-40 disabled:pointer-events-none ${
            canUndoClear
              ? 'border-accent bg-accent/15 text-accent hover:bg-accent/25'
              : 'border-steel-blue/40 text-steel-blue hover:border-negative/50 hover:bg-negative/10 hover:text-negative'
          }`}
          title={canUndoClear ? 'Put the cleared trades back' : 'Set every proposed change in this account back to zero (asks first)'}
        >
          {canUndoClear ? 'Undo Clear' : 'Clear Trades'}
        </button>
        {accounts.length > 1 && (
          <button
            onClick={handleRemoveAccount}
            className="px-2 py-1 rounded border border-transparent text-negative/70 hover:text-negative hover:border-negative/40 hover:bg-negative/10 text-sm transition-colors"
            title="Remove this account and all of its holdings"
          >
            Remove Account
          </button>
        )}
      </div>

      {booking && <BookTradesDialog account={account} onBook={handleBook} onCancel={() => setBooking(false)} />}

      {/* Holdings table */}
      <div className="overflow-x-auto">
        <table className="text-sm" style={{ tableLayout: 'fixed', width: 'max-content' }}>
          <colgroup>
            {HOLDING_COLS.map(col => (
              <col key={col.key || col.label} style={{ width: col.width }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-header-bg">
              {HOLDING_COLS.map(col => (
                <th
                  key={col.key || col.label}
                  onClick={() => handleSort(col)}
                  className={`px-2 py-2 text-xs font-medium text-text-primary/90 whitespace-nowrap text-${col.align} ${col.sort ? 'cursor-pointer hover:text-accent select-none' : ''}`}
                  title={col.sort ? `Sort by ${col.label} (click again to reverse)` : undefined}
                >
                  {col.label}
                  {lastSort?.label === col.label && (
                    <span className="ml-1 text-accent">{lastSort.ascending ? '▲' : '▼'}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={rowsRef}>
            {account.holdings.slice(0, rowCount).map((h, idx) => (
              <HoldingRow
                key={h.id}
                holding={h}
                accountId={account.id}
                accountTotal={accountTotal}
                isFirst={idx === 0}
                isLast={idx === account.holdings.length - 1}
                sweepOn={!!account.sweepToCash}
                sheltered={sheltered}
                dragProps={{
                  isDragging: dragIdx === idx,
                  isDropTarget: overIdx === idx && dragIdx !== null && dragIdx !== idx,
                  onDragStart: (e) => {
                    setDragIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    try { e.dataTransfer.setData('text/plain', String(idx)); } catch { /* IE */ }
                  },
                  onDragEnd: () => { setDragIdx(null); setOverIdx(null); },
                  onDragOver: (e) => {
                    if (dragIdx == null) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (overIdx !== idx) setOverIdx(idx);
                  },
                  onDrop: (e) => {
                    e.preventDefault();
                    if (dragIdx != null && dragIdx !== idx) reorderHolding(account.id, dragIdx, idx);
                    setDragIdx(null);
                    setOverIdx(null);
                  },
                }}
              />
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-accent bg-dark-bg font-semibold">
              <td colSpan={6} className="px-2 py-2 text-accent">Account Total</td>
              <td className="px-2 py-2 text-right">{formatCurrency(marketTotal)}</td>
              <td
                className="px-2 py-2 text-right"
                title={gains.positionsWithoutBasis > 0
                  ? `Cost basis entered for ${gains.positionsWithBasis} of ${gains.positionsWithBasis + gains.positionsWithoutBasis} positions — total covers entered positions only`
                  : 'Total cost basis (entered positions)'}
              >
                {basisTotal > 0 ? formatCurrency(basisTotal) : ''}
              </td>
              <td
                className={`px-2 py-2 text-right ${gains.unrealized > 0.005 ? 'text-positive' : gains.unrealized < -0.005 ? 'text-negative' : ''}`}
                title={gains.positionsWithBasis > 0
                  ? `Unrealized gain/loss across the ${gains.positionsWithBasis} position(s) with basis entered`
                    + (sheltered ? ' — performance only; this account is not taxable on gains' : '')
                  : undefined}
              >
                {gains.positionsWithBasis > 0 ? formatCurrency(gains.unrealized) : ''}
              </td>
              <td
                className={`px-2 py-2 text-right ${isBalanced ? 'text-positive' : 'text-accent'}`}
                title={isBalanced ? 'Net proposed change is zero — fully rebalanced' : 'Net proposed change — money entering (+) or leaving (−) the account'}
              >
                {formatCurrency(changeTotal)}
              </td>
              <td className="px-2 py-2 text-right">{formatCurrency(accountTotal)}</td>
              <td className="px-2 py-2 text-right">100.0%</td>
              <td></td>
            </tr>
            {excludedTotal !== 0 && (
              <tr className="bg-dark-bg/60">
                <td colSpan={HOLDING_COLS.length} className="px-2 py-1.5 text-xs text-steel-blue">
                  <span className="text-text-primary/80 font-semibold">{formatCurrency(excludedTotal)}</span> is excluded from the allocation.
                  It counts in this account, but not on the Summary.
                </td>
              </tr>
            )}
            {(gains.sellCount > 0 || gains.sellsWithoutBasis > 0) && (
              <tr className="bg-dark-bg/60">
                <td colSpan={HOLDING_COLS.length} className="px-2 py-1.5 text-xs text-steel-blue">
                  {sheltered ? (
                    // Selling inside an IRA / 401(k) / Roth realizes nothing
                    // taxable — reporting a capital gain here would be wrong.
                    <>
                      <span className="text-text-primary/80 font-semibold">{TAX_STATUSES[taxStatus].label} account</span>
                      {' '}— proposed sells realize <span className="font-semibold">no taxable gain</span>.
                      {' '}Position gain/loss is shown for performance only.
                    </>
                  ) : (
                    <>
                      Proposed sells realize ≈{' '}
                      <span className={gains.realized >= 0 ? 'text-positive font-semibold' : 'text-negative font-semibold'}>
                        {formatCurrency(gains.realized)}
                      </span>
                      {' '}in this account
                      {(gains.realizedLT !== 0 || gains.realizedST !== 0) && (
                        <> ({termSplit(gains)})</>
                      )}
                      {gains.sellsWithoutBasis > 0 && (
                        <span className="text-negative/80">
                          {' '}— {gains.sellsWithoutBasis} proposed sell{gains.sellsWithoutBasis > 1 ? 's' : ''} missing cost basis (not included)
                        </span>
                      )}
                    </>
                  )}
                </td>
              </tr>
            )}
          </tfoot>
        </table>
      </div>

      <button
        onClick={() => addHolding(account.id)}
        className="mt-3 px-4 py-1.5 bg-steel-blue/20 border border-steel-blue text-steel-blue text-sm rounded hover:bg-steel-blue/30 transition-colors"
      >
        + Add Holding
      </button>
    </div>
  );
}

// A style saved in a file, or picked months ago, does not follow the stock when
// Morningstar moves it. Say so and offer the current one; never change it unasked.
function StyleCheck() {
  const { accounts, resolvedSecurities, updateStockStyles, stylesKept, setStylesKept } = useAppContext();
  const outdated = useMemo(() => outdatedStockStyles(accounts, resolvedSecurities), [accounts, resolvedSecurities]);
  if (outdated.length === 0 || stylesKept) return null;
  const [y, m, d] = STOCK_STYLES_AS_OF.split('-');
  const button = 'px-3 py-1 rounded border border-border text-xs whitespace-nowrap hover:bg-alt-bg transition-colors';
  return (
    <div className="flex items-start gap-3 mb-4 px-3 py-2 bg-dark-bg border border-accent/50 rounded-lg text-sm">
      <details className="flex-1">
        <summary className="cursor-pointer py-0.5">
          {outdated.length === 1 ? '1 stock is' : `${outdated.length} stocks are`} styled differently from Morningstar's data of {m}/{d}/{y}. Click to see the list.
        </summary>
        <ul className="mt-2 mb-1 columns-2 text-xs text-text-primary/80">
          {outdated.map(o => (
            <li key={o.ticker}><span className="font-semibold">{o.ticker}</span>: {displayName(o.from)} → {displayName(o.to)}</li>
          ))}
        </ul>
      </details>
      <button className={`${button} text-accent font-semibold`} onClick={() => updateStockStyles(outdated)}>Use Current Styles</button>
      <button className={button} onClick={() => setStylesKept(true)}>Keep Mine</button>
    </div>
  );
}

export default function SecuritiesPanel() {
  const { accounts, addAccount, moveAccount, reorderAccount, sessionEpoch } = useAppContext();
  const householdTotal = accounts.reduce((s, a) => s + getAccountTotal(a.holdings), 0);
  const [activeAccountId, setActiveAccountId] = useState(accounts[0]?.id);
  // Account-tab drag-and-drop state (indexes into accounts)
  const [tabDragIdx, setTabDragIdx] = useState(null);
  const [tabOverIdx, setTabOverIdx] = useState(null);
  const activeAccount = accounts.find(a => a.id === activeAccountId) || accounts[0];

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 mb-2">
        <p className="text-xs text-steel-blue/70">
          {accounts.length} account{accounts.length === 1 ? '' : 's'}
          <span className="mx-1.5 opacity-40">·</span>
          Drag a tab to reorder
          <span className="mx-1.5 opacity-40">·</span>
          Ticker <span className="font-semibold text-steel-blue">$$$$</span> for cash
        </p>
        <p className="text-xs text-steel-blue/70">
          Household <span className="text-text-primary font-semibold tabular-nums">{formatCurrency(householdTotal)}</span>
        </p>
      </div>

      <StyleCheck />

      <div className="flex items-stretch gap-1.5 mb-4 flex-wrap">
        {accounts.map((a, idx) => (
          <div
            key={a.id}
            className={`flex items-center ${tabDragIdx === idx ? 'opacity-40' : ''} ${
              tabOverIdx === idx && tabDragIdx !== null && tabDragIdx !== idx ? 'border-l-2 border-accent' : ''
            }`}
            draggable
            onDragStart={e => {
              setTabDragIdx(idx);
              e.dataTransfer.effectAllowed = 'move';
              try { e.dataTransfer.setData('text/plain', String(idx)); } catch { /* IE */ }
            }}
            onDragEnd={() => { setTabDragIdx(null); setTabOverIdx(null); }}
            onDragOver={e => {
              if (tabDragIdx == null) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (tabOverIdx !== idx) setTabOverIdx(idx);
            }}
            onDrop={e => {
              e.preventDefault();
              if (tabDragIdx != null && tabDragIdx !== idx) reorderAccount(tabDragIdx, idx);
              setTabDragIdx(null);
              setTabOverIdx(null);
            }}
            title="Drag to reorder accounts"
          >
            {a.id === activeAccount?.id && idx > 0 && (
              <button
                onClick={() => moveAccount(a.id, -1)}
                className="text-steel-blue/50 hover:text-steel-blue text-xs px-0.5"
                title="Move Account Left"
              >
                &#9664;
              </button>
            )}
            {/* Name over value: the balance is the fastest way to find the
                right account in a 14-account household, and putting it in the
                tab saves a click to check. */}
            <button
              onClick={() => setActiveAccountId(a.id)}
              aria-current={a.id === activeAccount?.id ? 'true' : undefined}
              // Custodian names often differ only in a trailing "#1"/"#2",
              // which is exactly what truncation eats — always expose the
              // full name on hover.
              title={a.name}
              className={`px-3 py-1.5 text-left rounded-t border-b-2 transition-colors ${
                a.id === activeAccount?.id
                  ? 'bg-header-bg text-accent border-accent'
                  : 'bg-dark-bg text-text-primary/60 border-transparent hover:text-text-primary hover:bg-alt-bg hover:border-steel-blue/40'
              }`}
            >
              <span className="block text-sm leading-tight truncate max-w-[248px]">
                {a.name}
                {a.managed === false && (
                  <span className="ml-1 text-xs text-steel-blue/60" title="Unmanaged account">(U)</span>
                )}
              </span>
              <span className="flex items-center gap-1.5 text-[10px] leading-tight mt-0.5 opacity-70">
                <span className="tabular-nums">{formatCurrency(getAccountTotal(a.holdings))}</span>
                {isSheltered(a) && (
                  <span
                    className="px-1 rounded bg-steel-blue/20 text-steel-blue"
                    title={`${taxStatusLabel(a)} — sells realize no taxable gain`}
                  >
                    {TAX_STATUSES[getTaxStatus(a)].short}
                  </span>
                )}
              </span>
            </button>
            {a.id === activeAccount?.id && idx < accounts.length - 1 && (
              <button
                onClick={() => moveAccount(a.id, 1)}
                className="text-steel-blue/50 hover:text-steel-blue text-xs px-0.5"
                title="Move Account Right"
              >
                &#9654;
              </button>
            )}
          </div>
        ))}
        {accounts.length < 15 && (
          <button
            onClick={addAccount}
            className="px-3 py-2 text-sm text-steel-blue hover:text-accent transition-colors"
          >
            + Add Account
          </button>
        )}
      </div>

      {activeAccount && <AccountTab key={`${sessionEpoch}-${activeAccount.id}`} account={activeAccount} />}
    </div>
  );
}
