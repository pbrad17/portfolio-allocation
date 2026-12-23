# Portfolio Allocation Tool — Project Context

Client-portfolio allocation worksheet for a wealth advisor (CFP/EA) serving
high-net-worth households. He uses it live with real client data: enters or
imports holdings across many accounts, compares the household against model
target allocations, proposes trades, and generates a client-facing PDF.
Accuracy is the top product value — a wrong price or classification reaches
a real client. UX bar is "experienced lead designer": features must not
degrade existing layouts, especially the PDF.

## Authoritative references (read before non-trivial work)

- **Change log / decisions**: `C:\Users\bradf\OneDrive\Documents\Projects\Claude\ClaudeCodingProjects\FinancialPlanningApps\PortfolioAllocationWorksheetApp\CLAUDE_PROJECT_MEMORY.md`
  — newest-first entries. PREPEND a new entry for every shipped change
  (what/why/verification/commit hash). Advisor decisions recorded there are
  binding until he says otherwise.
- **Official target model**: `C:\Users\bradf\OneDrive\Documents\Projects\Claude\Portfolio Allocation\Source Templates\Official Client Workbook Template Updated March 2026 - FINAL UPDATES DRAFT.xlsx`
  → "Investment ETF model" sheet, "Hemington Model Allocations" grid.
  `src/data/targetProfiles.js` is GENERATED from it — regenerate by script,
  never hand-edit the numbers.
- Real test sessions (JSON exports): Andrews Family / Smith Family sit beside
  the change log in the OneDrive folder above, and the advisor's own saves are
  in `OneDrive\Documents\Projects\Claude\Tool Outputs\Portfolio Allocation`
  (newest in `OneDrive\Documents\Personal\Finance & Investing`) — all small,
  5-ish accounts. The standard stress case (Jay & Angie Norman — $26.9M,
  14 accounts, 457 holdings, ~123 CUSIP-ticker muni bonds) is NO LONGER on
  this machine; ask the advisor to re-export it before any scale/PDF
  pagination work.

## Stack & architecture

React 19 + Vite + Tailwind 4, deployed on Vercel
(portfolio-allocation-eight.vercel.app). Two serverless functions in `api/`
hit Yahoo Finance: `quotes.js` (price/name/date per symbol) and `lookup.js`
(price + name + style classification via Morningstar category, name
heuristics, and equity metadata; also expense ratios). NOTE: bare
`npm run dev` has no `/api` — quote dots show red locally; `vercel dev`
(needs login) or a proxy fixes it.

- `src/AppContext.jsx` — all state. Accounts/holdings, resolve chain,
  live-quote layer (`fetchLiveQuote` on every ticker entry + `quoteStatus`
  freshness map), `lookupSessionHolding` (cross-account autofill, backed by
  `src/utils/sessionLookup.js`), reorder,
  `importAccounts(accounts, 'add'|'replace')`, session load. Holdings: ticker,
  securityName, style, quantity, price, costBasis (TOTAL $; 0 = unknown),
  acquiredDate, proposedChange.
- `src/data/styleMapping.js` — styles/categories/sections; `regionBucket`
  (region-only equity bucketing — the Database audit deliberately ignores
  size and value/growth deltas); `TARGET_ROLLUP`
  (single source of truth: Municipal Bonds rolls into the Investment Grade
  target; rollup children render as indented "incl." sub-rows with own $/%
  and null target fields — totals and pie use own/main-row logic to avoid
  double-counting).
- `src/data/tickerDb.js` — ~900 static entries (name/style/snapshot price).
  Prices there are PLACEHOLDERS ONLY; live quotes overwrite immediately.
- `src/data/stockStyles.js` — GENERATED, never hand-edit: today's Morningstar style box for ~2,000
  U.S. stocks, read from the holdings of five iShares funds that track Morningstar's style
  indexes. It replaces the typed U.S. styles in TICKER_DB (except KO) and comes before the
  price-ratio guess in `api/lookup.js`. Styles drift: run `npm run update-styles` every few
  months. Stocks outside those funds keep their typed or guessed style. `StyleCheck` on the
  Accounts tab lists held stocks whose saved style differs; nothing changes until he clicks.
- `src/data/categoryMap.js` — Morningstar category → style, plus regex and
  fund-name fallback classifiers. `src/utils/nameSimilarity.js` powers the
  name-drift audit.
- `src/utils/calculations.js` — summary/target math (incl. rollup),
  capitalization (cap split 50/30/20, Value/Growth 60/40 per the model's
  value tilt), gains: `getUnrealizedGain`, `getRealizedGain` (average-cost,
  sells only), `isLongTerm` (IRS MORE-than-one-year; anniversary day = ST),
  `getGainSummary`.
- `src/utils/analytics.js` + `components/AnalysisPanel.jsx` — its own tab, so
  no existing layout or the PDF is disturbed: rebalancing tolerance bands
  (the 5/25 rule — breach on whichever of 5pp absolute / 25% relative is
  TIGHTER; the relative band is what catches small sleeves), household
  concentration on post-trade values, wash-sale exposure in the proposal
  (a repurchase inside an IRA escalates to PERMANENT per Rev. Rul. 2008-5),
  asset-location review, and projected income.
- `src/utils/householdPositions.js` + `components/PositionsPanel.jsx` —
  Positions tab: ONE ROW PER SECURITY summed
  across every account, which the account-organized Accounts tab cannot
  show. Grouped by ticker, falling back to security name so a no-symbol bond
  still consolidates; a row with neither is counted in the household total and
  DISCLOSED, never dropped. Keeps cash (household cash is a headline number)
  but never calls cash the largest holding. Per-position tax-location split
  from `taxStatus`, expandable per-account lots, and conflict flags where one
  security is styled / priced / named differently in different accounts — a
  style conflict means the Summary is splitting it across sleeves. Cash is
  EXEMPT from the price check (stored as dollars x price 1, but an import can
  land as 1 x balance; a cash unit price cannot go stale). Values always come
  from each lot's own quantity x price, so the page ties out to the Summary
  exactly: its household figure equals the Summary's Overall grand total and
  its managed figure equals the Portfolio one. Basis follows the usual rule —
  a gain covering only some lots is marked `*`, no basis at all is an em-dash.
  Deliberately separate from `getConcentration` in analytics.js, which drops
  cash and answers a different question.
- `src/utils/pieGeometry.js` — pure slice/wall math for the 3D summary pie.
  The visible side wall is the FRONT rim only (angles 0..π); walls are
  depth-sorted so nearer ones paint last. Slices run biggest to smallest, clockwise, and
  EVERY slice has a label (advisor preferences 2026-12-22); under 3% the
  percentage sits on the name's own line. `layoutPie` turns the pie back from 12
  o'clock only as far as it takes to keep the label lines short, and makes the
  chart taller when one side is too full, so none is cut. On screen the pie is larger and the
  blank margins are cropped (`contentBox`); the PDF copy keeps its own size. NOTE: `PieChartWidget` is always
  mounted (hidden) for PDF capture, so a throw in it blanks the whole app.
- `src/utils/importTable.js` — shared import core (header located under
  custodian preambles, column synonyms, Schwab/Fidelity quirks, TICKER_DB
  backfill). Schwab Advisor Center's `Symbol/CUSIP` header is accepted. Rows
  are tied out to the custodian's own market value (never stored): bonds
  quoted per $100 of face are saved as face/100 units (with no market value to
  check, a CUSIP held in the thousands near par is read that way, with a warning), the `Cash & Cash
  Investments` row becomes `$$$$` (Advisor Center has no such row: its cash is
  read from the totals block above the header, and added only if that brings
  the rows closer to Total Account Value), and any money that was skipped or
  disagrees comes back in `warnings`, which SessionControls shows BEFORE the
  import lands. This app's own exports are exempt (their Market Value is
  computed). `importAccounts` runs `classifyImported` (sessionLookup.js) so a
  fresh export keeps corrected names/styles, then looks up unknown tickers.
  `csv.js` (no exceljs in its graph — keep it that way; its
  chunk is 1.7kB vs excel's 940kB) and `excel.js` build on it. Both are
  dynamic imports from `SessionControls.jsx` (Export ▾ / Import ▾ dropdowns,
  Add-vs-Replace modal). `SessionControls` also owns the app-wide file-drop
  overlay: window drag listeners gated on `dataTransfer.types` containing
  'Files' (so row/tab reorder DnD is untouched), an enter/leave depth counter,
  a `pointer-events-none` overlay, and one merged Add-vs-Replace decision for a
  multi-file drop.
- `src/utils/updateAccounts.js` — the import window's third choice, Update: refreshes
  accounts from a newer custodian file. The file wins on quantity, price and cost
  basis; the session wins on names, styles, exclusions, proposed trades, order and
  account settings. Dropping a file on an account in the drop screen picks it outright;
  otherwise `matchAccounts` suggests one (name, then number anywhere in the file name or
  above the holdings, then overlap of holdings), the advisor can change it, and `mergeHoldings` draws the
  same preview that is then applied. Holdings missing from the file are removed and
  named first; a row with no quantity (an idea) stays. A managed account kept as one
  row takes the file's total. The as-of date moves to today. `keepFullSell` makes a
  Sell All follow the position's value, on live price refreshes too.
- `outputFileName` (formatting.js) names EVERY file the app saves: "Norman -
  Portfolio Save File - 12.22.26.json" (advisor's format: last name, what it is,
  today's date, " - " between).
- `src/utils/tradeList.js` + `components/TradesPanel.jsx` — Trades tab: every
  proposed change as an order, sells first, with cash after trades, oversell
  and cash-shortfall warnings, and a CSV download. `$$$$` is cash, never an
  order; CUSIPs get no share count. The PDF has a Trades section (default OFF,
  last in the order) printing the same `getTradeList`; its Est. Gain column and
  taxable-gain line appear only when the Sell G/L column switch is on.
- `src/utils/priceStatus.js` — which held tickers have a live price (drives the
  price bar, which claims a date only when all of them do) and `isUsdQuote`:
  a quote in another currency is NEVER used as dollars (status `foreign`).
- `src/utils/sessionFile.js` — `sessionProblem` checks a whole session file
  BEFORE anything loads; `loadSession` starts from blank, never from the
  previous client's values.
- `src/utils/formatting.js` — `parseAmount` for typed money (unreadable text
  keeps the old value, never 0) and `todayIso` for today's date. Never use
  `toISOString()` for a calendar date: it is UTC, tomorrow in a US evening.
- `getClassificationGaps` (calculations.js) — holdings with no style and custom
  securities not summing to 100%, stated on the Summary, PDF tab and PDF.
- `src/utils/unsavedChanges.js` + `useUnsavedChanges.js` — counts edits since
  the last session export/load; live-quote prices do not count. Memory only.
- `src/components/PdfPanel.jsx` — @react-pdf/renderer. The Positions section
  (default ON) prints `getHouseholdPositions` and shares the Securities column
  toggles, so its gain column is off by default too. It
  opens with the tab's headline figures and follows the tab's sort (never its
  filters, so the total always ties out). The chart is trimmed of its empty
  margins (`utils/pdfChart.js`) and sized to the space left on page 1. Hard-won layout
  rules: rows are `wrap={false}`; left cells get `cellGutter` padding;
  securities font auto-sizes by column count (`holdingsFontSize`); the
  summary pie is measured-and-scaled to stay on page 1; gain columns are
  toggles, default OFF. Account page headers add `Basis: / Unrealized:` only
  when a gain toggle is on AND that account has basis — it must stay ONE line
  or pagination shifts. All tab options persist via `src/utils/pdfOptions.js`
  (`bp-pdf-report-options`), always merged over `PDF_OPTION_DEFAULTS`.

## UI conventions

`src/index.css` holds a polish layer below the theme tokens: tabular figures
on every `table th/td` (never per-component — a missed numeric column is
visible), `:focus-visible` accent rings, per-theme `--panel-shadow`, quiet
scrollbars, and short transitions. **All motion sits behind
`prefers-reduced-motion`.** Panels are `bg-dark-bg border border-border
rounded-lg` with `shadow-[var(--panel-shadow)]`. Nothing in the polish layer
changes box sizes, which is what keeps the PDF out of scope.

**Title Case** for titles, headings, buttons, labels, table headers and field
prompts, in the app and the PDF ("Held in More Than One Account"); small joining
words (in, to, or, and) stay lowercase. Sentences, notes and tooltips stay in
sentence case. The advisor's top design preference, but not an absolute rule.

Each account header has "+ Add Holding" (adds the row FIRST; the bottom button
adds it last) and "Clear Trades" (this account only; confirms, then becomes
"Undo Clear" until he leaves the account). In e2e tests pick `.first()` or
`.last()`, since both add buttons share a name.

## Domain conventions (binding)

- Classification confidence: 'high' / 'review' (amber unverified dot) /
  'manual' (composite funds → Custom Security on Assumptions tab).
- Ticker resolve precedence: customSecurities → **existing session holding**
  (any account — carries the advisor's manual corrections) → override
  (audit-accepted) → TICKER_DB → resolved → live /api/lookup. The session hop
  copies securityName/style/price ONLY; quantity, costBasis, acquiredDate and
  proposedChange are position-specific and never travel.
- Equity value/growth classification needs CORROBORATION: P/B and forward P/E
  each vote (dividend yield votes Value only), and the answer leaves Blend only
  when the available signals agree. One rich multiple alone is a Blend — this
  is what keeps mega caps like Alphabet out of the Growth box.
- Ultrashort ETFs (JPST, MINT) classify as **Cash** by advisor convention.
  Treasury bill funds (BIL, SGOV, SHV) are **Short Duration Bonds** (2026-12-22;
  he left the pick to us, and T-bills are not inflation-protected). Treasury
  money market funds stay Cash. DFSD-style short-term bond funds are **Short Duration Bonds**
  (which has a dedicated target — it replaced High Yield's slot; High Yield
  is a standalone 0%-target sleeve; TIPS is 0 for 95/5→70/30 per the model).
- Midstream Energy is for pipeline partnerships (Morningstar "Energy Limited
  Partnership"); general energy funds are sector equity like any other sector.
- KO stays Large Core (stored Large Blend) by the 2026-12-22 decision, although the fund data now
  puts it in Large Value. PayPal is Mid Value on Morningstar's own page (checked 2026-12-22).
- Cost basis 0/blank = UNKNOWN → render em-dash, never a fake $0 gain.
  'average cost basis' (per-share) must NEVER map to costBasis (total).
- Per-account `taxStatus` ('taxable' | 'deferred' | 'free', `data/accountTax.js`,
  inferred from the account name as a DEFAULT the advisor can override).
  Anything presenting a realized gain as a TAX consequence must read
  `getGainSummary(...).taxable` — a sell inside an IRA/401(k)/Roth realizes
  nothing taxable. Unrealized gain is still shown everywhere: there it is
  performance, not tax. Holding-period math takes the session's as-of date,
  never `new Date()`.
- Missing data is reported as MISSING, never as zero — expense ratios,
  dividend yields, and cost basis all follow this.
- A page that models only part of the portfolio must SAY SO. The
  Capitalization page covers the Domestic/Foreign style box only; its
  `coverage` block names and prices the equity it excludes (Emerging Markets,
  Real Estate, Other Equity, composites) on both the tab and the PDF.
- REITs (Yahoo industry starting "REIT") are **Real Estate**, never a style box
  (`correctStyle` in sessionLookup.js enforces it on session load and import, by
  TICKER_DB or the word REIT in the name, because old files store the old style);
  real estate SERVICES companies (CBRE, CSGP) stay in their style box. Funds
  Morningstar calls Short-Term Bond / Short Government are Short Duration Bonds.
- `src/utils/pdfColumns.js` — `fitColumns` sizes the PDF Securities and Positions
  columns from their real contents and gives the spare room to the name, so a
  security stays on one line. A name slightly too long shrinks (never below 85%);
  a longer one wraps. Never cut a name.
- `src/utils/properName.js` — all-caps custodian names get normal capitalization
  on import and session load; each word is spelled as in TICKER_DB. A name with
  any small letter is left alone, except that Yahoo's "The Charles Schwab Family
  of Funds - " is always dropped from the front of a Schwab money fund.
- Tabs are grouped Inputs / Review / Output (`TAB_GROUPS` in `App.jsx`); a new tab
  goes in one of those groups. The per-account tab is labelled **Accounts** (its id and
  component are still `securities`); the PDF section is still "Securities".
- `src/utils/ticker.js` — share classes: Schwab `BRK/B`, Yahoo `BRK-B`, stored
  as `BRK.B`. `NO NUMBER` is Schwab's symbol for EVERY third-party-reported
  private investment: match those by name, default Other Alternatives, no quote.
  Never key anything on that symbol alone (import, grouping, concentration, wash
  sales). Files saved before 2026-12-22 can hold several under one borrowed name:
  `repairPrivateNames` (sessionLookup.js) puts them right on load and says so.
- Separately managed accounts are entered as ONE row ("MUNISMA", "AB Muni SMA
  Account") standing for many securities. `isManagedAccount` (`ticker.js`) finds
  them by "SMA" / "separately managed" in the name, or a ticker of 6+ characters
  that starts or ends with SMA. They count in every total but are never a single
  position: no concentration flag, largest holding, wash-sale warning, share
  count, price or expense lookup.
- EM domicile: Morningstar framework + advisor override (HK/Macau = EM).
- Summary views (`summaryView`: 'model' (default) | 'condensed', UI preference in
  `bp-summary-view`; a stored 'standard' is the old default, read as model). Both
  use the grid's names; condensed folds value into All Cap. The model view uses the Hemington grid's rows, order and
  names, with U.S. and International Value as their OWN asset classes (not
  sub-rows). EVERY Domestic / Foreign holding with a Value style counts there
  (advisor decision 2026-12-22), single stocks included. One switch drives the
  Summary, pie, PDF, rebalancing check, Positions sleeves and custom-security
  field names, through `summarySections` / `displayName` / `sleeveOf` in
  `styleMapping.js`. In `targetProfiles.js` the `Domestic Value` /
  `Foreign Value` targets are PART OF Domestic / Foreign, never on top of them;
  in a custom security's allocations they are separate shares.
- Summary Target $ is Target % of the MANAGED total, so Target $ less Portfolio $ is
  Reallocation $. On screen the pie shrinks (to 440px) before it drops below the table.
- The app says "International"; the STORED style and category stay "Foreign"
  (saved sessions and caches depend on it). Show styles through `displayName`,
  read our own exports back through `canonicalStyle`. Same idea for "U.S." (stored
  "Domestic") and "Core" (stored "Blend", also shown for funds): the Accounts dropdown lists
  "U.S. Large Core" and so on, grouped by the grid's asset classes (`STYLE_GROUPS`).
- A holding can be EXCLUDED from the allocation (`excluded: true`, the eye button on
  the Accounts tab) without being deleted. `allocationAccounts` (calculations.js)
  drops it from the Summary, targets, Capitalization, rebalancing bands and
  Positions' managed total. It still counts in its account, the household total,
  Trades, concentration, wash sales and income. Every page it is missing from
  says so through `getExcludedNote`. A Replace import keeps the mark when the
  account name and ticker match (`carryExclusions`), and names any it could not.
- Accounts rows are kept light so a 120+ holding account opens fast: `StyleSelect`
  builds its list only on hover or focus (e2e tests must `page.focus(STYLE(n))`
  before `selectOption`), and rows past `FIRST_ROWS` render deferred.
- Session JSON is v1.5 (v1.5 added per-account taxStatus); keep `loadSession` backward-compatible.

## Client-data constraint (BINDING)

Client data must NEVER be persisted on the public site — that is what Export
Session is for (the .json lives on the firm's servers). Accounts, holdings,
client name and balances stay in React state only. localStorage holds nothing
client-identifying: tickers/names/styles/prices plus UI preferences. Keep it
that way. The advisor also rejected File System Access API autosave (DLP /
browser-policy risk on a mapped firm drive), so the agreed persistence design
is: beforeunload guard + Ctrl+S quick-export + unsaved-count indicator (all
built) + opt-in sessionStorage crash recovery (NOT built: browsers can write
sessionStorage to the local profile on disk, so confirm with the advisor).

## Working practices

- `npm test` (vitest, unit) and `npm run e2e` (Playwright, `channel: 'msedge'`,
  auto-starts the dev server, /api mocked). `npm run verify` runs
  build + unit + e2e. ADD TESTS WITH EVERY CHANGE — this suite is the
  regression net.
- Verify like the cloud sessions did: build + tests + a browser pass when UI
  changed; test against the Norman session for realistic scale. All-green
  before commit. Measure the lint baseline (`git stash`) rather than assuming
  it — the rule is no NEW problems, not zero problems.
- Pre-existing lint errors (PieChartWidget, PdfPanel unused useEffect,
  categoryMap escape) are known; don't chase them inside feature commits.
- Deploy = commit → push master → Vercel auto-deploy → verify prod bundle
  hash matches local, then a concrete prod behavior check.
- Never "clean up" generated data files by hand (targetProfiles.js).

## Ideas Not Built Yet

The advisor asked for this list (2026-12-22): anything either of us raises that is
not built goes here, and comes off when it ships or he drops it.

**Asked for by the advisor**
- PDF statement import: accounts held away and prospects, where a statement is all
  there is. Must work across the major custodians (Fidelity, Schwab, Vanguard, J.P.
  Morgan), not be built around one. They are real text PDFs, not scans; one can hold
  several accounts. He will not share one showing account numbers. Read it in the
  browser, never on a server.

**Suggested by Claude, never answered**
- Coca-Cola: keep Large Core, or follow the data to Large Value.
- World stock funds (ACWI, VT, VTWAX) are stored as U.S. Large Core though they hold foreign
  stocks; better as Custom Securities with a U.S./International split.
- Built-in tickers that no longer trade (BK, DFS, FI, JNPR, K, WBA and others): remove or rename.
- Suggested trades: turn the drift figures into proposed trades he can accept or edit.
- Wash-sale warnings on the Trades tab (today only on Analysis).
- Faster opening: load the PDF code only when it is needed (main bundle is 2.1 MB).
- Cleanup: `recharts` is installed but unused, the CUSIP check exists in several
  places, and `npm audit` lists advisories (the exceljs chain has no simple fix).
- Shorten a full account number to its last four when a file is added as a new
  account, so it cannot reach a save file or a PDF.

**Parked or declined**
- Individual-bond auto-populate by CUSIP: no free feed; needs custodian data or a
  paid service.
- Crash recovery: he said to leave it for now (2026-12-22); it could leave client
  data on the computer's disk.

**To check with real data**
- Update from a real Schwab export that still shows its account number: where Schwab
  puts the number is unknown.
- In the Norman save: name the 18-unit "Unidentified Private Investment" in Jay's
  Rollover IRA; VTWNX, if still held, should be a Custom
  Security.
