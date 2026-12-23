import { useMemo } from 'react';
import { AppProvider, useAppContext } from './AppContext';
import { formatDate, todayIso } from './utils/formatting';
import { getPriceStatus } from './utils/priceStatus';
import AssumptionsPanel from './components/AssumptionsPanel';
import SecuritiesPanel from './components/SecuritiesPanel';
import PositionsPanel from './components/PositionsPanel';
import SummaryPanel from './components/SummaryPanel';
import CapitalizationPanel from './components/CapitalizationPanel';
import AnalysisPanel from './components/AnalysisPanel';
import TradesPanel from './components/TradesPanel';
import PdfPanel from './components/PdfPanel';
import DatabasePanel from './components/DatabasePanel';
import ExpensesPanel from './components/ExpensesPanel';
import NotesPanel from './components/NotesPanel';
import SessionControls from './components/SessionControls';
import PieChartWidget from './components/PieChartWidget';

const TAB_GROUPS = [
  { name: 'Inputs', tabs: [
    { id: 'assumptions', label: 'Assumptions' },
    { id: 'securities', label: 'Accounts' },
    { id: 'database', label: 'Database' },
  ] },
  { name: 'Review', tabs: [
    { id: 'summary', label: 'Summary' },
    { id: 'positions', label: 'Positions' },
    { id: 'capitalization', label: 'Capitalization' },
    { id: 'analysis', label: 'Analysis' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'notes', label: 'Notes' },
  ] },
  { name: 'Output', tabs: [
    { id: 'trades', label: 'Trades' },
    { id: 'pdf', label: 'PDF Report' },
  ] },
];

function ThemeToggle() {
  const { theme, toggleTheme } = useAppContext();
  return (
    <button
      onClick={toggleTheme}
      className="p-2 rounded-lg bg-dark-bg/50 border border-border hover:border-accent transition-colors"
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      )}
    </button>
  );
}

function priceMessage({ held, unpriced, date }) {
  if (held === 0) return 'No live prices loaded yet (Yahoo Finance).';
  if (unpriced.length > 0) {
    const more = unpriced.length > 3 ? ` and ${unpriced.length - 3} more` : '';
    return `No live price for ${unpriced.slice(0, 3).join(', ')}${more} — check ${unpriced.length === 1 ? 'it' : 'them'} before generating a report.`;
  }
  const day = date ? new Date(date + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'today';
  return `Prices as of ${day} (per Yahoo Finance) — update prices as needed before generating report.`;
}

function AppContent() {
  const { activeTab, setActiveTab, assumptions, setAssumptions, accounts, quoteStatus, priceLoading, refreshPrices } = useAppContext();
  const prices = useMemo(() => getPriceStatus(accounts, quoteStatus), [accounts, quoteStatus]);
  const pricesConfirmed = prices.held > 0 && prices.unpriced.length === 0;

  return (
    <div className="min-h-screen bg-title-bg text-text-primary">
      {/* Header */}
      <div className="bg-section-bg border-b-2 border-accent px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <svg width="32" height="32" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="2.5" fill="none" />
                <path d="M24 4 A20 20 0 0 1 44 24 L24 24 Z" fill="var(--theme-accent)" opacity="0.85" />
                <path d="M44 24 A20 20 0 0 1 14 41.3 L24 24 Z" fill="var(--theme-steel-blue)" opacity="0.85" />
                <path d="M14 41.3 A20 20 0 0 1 24 4 L24 24 Z" fill="var(--theme-header-bg)" opacity="0.85" />
              </svg>
              <h1 className="text-2xl font-bold tracking-wide">Portfolio Allocation Tool</h1>
            </div>
            {assumptions.clientName && (
              <p className="text-steel-blue text-sm mt-1">
                {assumptions.clientName} | As of {formatDate(assumptions.asOfDate)} | Target: {assumptions.targetProfile}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <a
              href="https://planning-tool-belt.vercel.app"
              className="p-2 rounded-lg bg-dark-bg/50 border border-border hover:border-accent transition-colors"
              title="Back to Tool Belt"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
              </svg>
            </a>
            <SessionControls />
            <ThemeToggle />
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="bg-dark-bg border-b border-border flex overflow-x-auto">
        {TAB_GROUPS.map(group => (
          <div key={group.name} role="group" aria-label={group.name} className="shrink-0 border-r border-border last:border-r-0">
            <div aria-hidden="true" className="px-4 pt-2 text-[10px] font-semibold uppercase tracking-wider text-steel-blue">{group.name}</div>
            <div className="flex">
              {group.tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={activeTab === tab.id ? 'page' : undefined}
                  className={`relative px-4 pt-1.5 pb-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    activeTab === tab.id
                      ? 'bg-header-bg text-accent'
                      : 'text-text-primary/70 hover:text-text-primary hover:bg-alt-bg'
                  }`}
                >
                  {tab.label}
                  {/* Underline as an absolute element so switching tabs doesn't
                      shift the label by the 2px border it used to add */}
                  <span
                    className={`absolute left-0 right-0 bottom-0 h-0.5 bg-accent transition-opacity ${
                      activeTab === tab.id ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Price notice */}
      <div className="bg-alt-bg/50 border-b border-border-light px-6 py-2 text-xs text-steel-blue flex items-center gap-3">
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${priceLoading ? 'bg-accent animate-pulse' : pricesConfirmed ? 'bg-positive' : 'bg-amber-400'}`}
          aria-hidden="true"
        />
        <span data-testid="price-status" title={prices.unpriced.join(', ') || undefined}>
          {priceLoading ? 'Updating Prices...' : priceMessage(prices)}
        </span>
        <button
          onClick={refreshPrices}
          disabled={priceLoading}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded border border-steel-blue/40 hover:bg-steel-blue/10 hover:border-steel-blue transition-colors disabled:opacity-50"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className={priceLoading ? 'bp-spin' : ''} aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" />
          </svg>
          {priceLoading ? 'Refreshing...' : 'Refresh Prices'}
        </button>
        {!priceLoading && prices.date > assumptions.asOfDate && (
          <>
            <span className="text-accent">Prices are newer than the As of Date ({formatDate(assumptions.asOfDate)}).</span>
            <button
              onClick={() => setAssumptions(prev => ({ ...prev, asOfDate: todayIso() }))}
              className="px-2 py-0.5 rounded border border-accent/40 text-accent hover:bg-accent/10 transition-colors"
            >
              Update the As of Date to Today
            </button>
          </>
        )}
      </div>

      {/* Content — keyed so each tab fades in rather than snapping */}
      <div key={activeTab} className="p-6 bp-panel-enter">
        {activeTab === 'assumptions' && <AssumptionsPanel />}
        {activeTab === 'securities' && <SecuritiesPanel />}
        {activeTab === 'positions' && <PositionsPanel />}
        {activeTab === 'summary' && <SummaryPanel />}
        {activeTab === 'capitalization' && <CapitalizationPanel />}
        {activeTab === 'analysis' && <AnalysisPanel />}
        {activeTab === 'trades' && <TradesPanel />}
        {activeTab === 'expenses' && <ExpensesPanel />}
        {activeTab === 'notes' && <NotesPanel />}
        {activeTab === 'pdf' && <PdfPanel />}
        {activeTab === 'database' && <DatabasePanel />}
      </div>

      {/* Hidden pie chart for PDF capture (always in DOM) */}
      {activeTab !== 'summary' && <PieChartWidget visible={false} />}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
