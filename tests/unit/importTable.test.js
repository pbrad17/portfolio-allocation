import { describe, it, expect } from 'vitest';
import { importFromCsv, buildAccountCsv } from '../../src/utils/csv';
import { exportToExcel, importFromExcel } from '../../src/utils/excel';
import { tableToAccounts } from '../../src/utils/importTable';
import { getMarketValue } from '../../src/utils/calculations';
import { getTradeList } from '../../src/utils/tradeList';
import { isFetchableTicker } from '../../src/utils/expenses';
import { TICKER_DB } from '../../src/data/tickerDb';

const load = (...lines) => importFromCsv(lines.join('\n'), 'Test.csv');
const rows = result => result.accounts.flatMap(a => a.holdings);

describe('ticker column header', () => {
  it.each([
    'Symbol', 'Ticker', 'Symbol/CUSIP', 'Symbol / CUSIP', 'SYMBOL/CUSIP', 'CUSIP/Symbol',
    'Symbol or CUSIP', 'Ticker/CUSIP', 'Symbol (CUSIP)', 'Symbol/ CUSIP #',
  ])('recognizes "%s"', header => {
    const [h] = rows(load(`${header},Description,Quantity,Price`, 'VTI,Vanguard Total,10,300'));
    expect(h).toMatchObject({ ticker: 'VTI', quantity: 10, price: 300 });
  });

  it('recognizes a header wrapped onto two lines in its cell', () => {
    const [h] = rows(load('"Symbol/\nCUSIP",Description,Quantity,Price', 'VTI,Vanguard Total,10,300'));
    expect(h.ticker).toBe('VTI');
  });

  it('does not mistake a lone CUSIP column for the ticker', () => {
    const [h] = rows(load('CUSIP,Symbol,Quantity,Price', '922908769,VTI,10,300'));
    expect(h.ticker).toBe('VTI');
  });

  it('finds the header under a long block of account details', () => {
    const above = Array.from({ length: 20 }, (_, i) => `"Detail ${i}","x"`);
    expect(rows(load(...above, 'Symbol/CUSIP,Description,Quantity,Price', 'VTI,Vanguard Total,10,300'))).toHaveLength(1);
  });

  it('still rejects a table with no ticker column', () => {
    expect(load('Description,Quantity,Price', 'Something,10,300')).toBeNull();
  });
});

describe('bonds quoted per $100 of face', () => {
  it('stores units of $100 so the value matches the custodian', () => {
    const result = load(
      'Symbol/CUSIP,Description,Quantity,Price,Market Value',
      '13063DGB8,CALIFORNIA ST 5% 2031,"50,000",101.50,"$50,750.00"');
    const [h] = rows(result);
    expect(h).toMatchObject({ quantity: 500, price: 101.5 });
    expect(getMarketValue(h)).toBe(50750);
    expect(result.warnings).toEqual([]);
  });

  it('allows for accrued interest inside the custodian value', () => {
    const [h] = rows(load('Symbol,Quantity,Price,Market Value', '13063DGB8,50000,101.5,51800'));
    expect(h.quantity).toBe(500);
  });

  it('leaves a row alone when quantity x price already ties out', () => {
    const [h] = rows(load('Symbol,Quantity,Price,Market Value', '13063DGB8,500,101.5,50750'));
    expect(h.quantity).toBe(500);
  });
});

describe('cash and money market rows', () => {
  it('imports the Schwab cash balance as $$$$ instead of dropping it', () => {
    const result = load(
      'Symbol,Description,Quantity,Price,Market Value',
      'VTI,Vanguard Total,10,300,"$3,000.00"',
      'Cash & Cash Investments,--,--,--,"$12,345.67"');
    expect(rows(result)[1]).toMatchObject({ ticker: '$$$$', style: 'Cash', quantity: 12345.67, price: 1 });
    expect(result.warnings).toEqual([]);
  });

  it('keeps a negative (margin) balance negative', () => {
    const h = rows(load('Symbol,Quantity,Price,Market Value', 'Cash & Cash Investments,--,--,"($500.00)"'))[0];
    expect(h.quantity).toBe(-500);
  });

  it('finds the cash label in the description when the symbol is blank', () => {
    const h = rows(load('Symbol/CUSIP,Description,Quantity,Price,Market Value', ',Cash & Cash Investments,,,"$900.00"'))[0];
    expect(h).toMatchObject({ ticker: '$$$$', quantity: 900 });
  });

  it('takes a Fidelity money market balance from its value column', () => {
    const [h] = rows(load('Symbol,Description,Quantity,Last Price,Current Value', 'SPAXX**,HELD IN MONEY MARKET,,,"$8,000.00"'));
    expect(h).toMatchObject({ ticker: '$$$$', quantity: 8000, price: 1, style: 'Cash' });
  });
});

describe('tie-out warnings', () => {
  it('reports a row whose value disagrees with the custodian', () => {
    const { warnings } = load('Symbol,Quantity,Price,Market Value', 'VTI,10,300,9000');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/VTI/);
    expect(warnings[0]).toMatch(/\$3,000/);
    expect(warnings[0]).toMatch(/\$9,000/);
  });

  it('reports a skipped row that carries money', () => {
    const { warnings } = load('Symbol,Quantity,Price,Market Value', 'VTI,10,300,3000', 'Pending Activity,,,"-$750.00"');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/Pending Activity.*-\$750/i);
  });

  it('reports a row carrying money that has no ticker, quantity or price', () => {
    const { warnings } = load('Symbol,Description,Quantity,Price,Market Value', 'VTI,V,10,300,3000', ',Annuity contract,,,4000');
    expect(warnings[0]).toMatch(/Annuity contract.*\$4,000/);
  });

  it('checks the account total', () => {
    const { warnings, accounts } = load('Symbol,Quantity,Price,Market Value', 'VTI,10,300,3000', 'Positions Total,,,5000');
    expect(accounts[0].holdings).toHaveLength(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/total.*\$5,000/i);
  });

  it('says nothing about ordinary rounding', () => {
    expect(load('Symbol,Quantity,Price,Market Value', 'VTI,10.123,300.12,3038.5').warnings).toEqual([]);
  });

  it('says nothing when the file has no value column', () => {
    expect(load('Symbol,Quantity,Price', 'VTI,10,300').warnings).toEqual([]);
  });
});

describe("this app's own exports", () => {
  const account = { name: 'Joint', holdings: [{ ticker: 'VTI', securityName: 'V', style: 'Domestic Large Blend', quantity: 10, price: 300, costBasis: 0, acquiredDate: '', proposedChange: 0 }] };

  it('ignores the computed Market Value after a quantity is edited in the CSV', () => {
    const edited = buildAccountCsv(account).replace(',10,300,', ',20,300,');
    const result = importFromCsv(edited, 'x.csv');
    expect(result.accounts[0].holdings[0].quantity).toBe(20);
    expect(result.warnings).toEqual([]);
  });

  it('round-trips through Excel with no warnings', async () => {
    const buffer = await exportToExcel({ assumptions: {}, accounts: [account] });
    const result = await importFromExcel(buffer);
    expect(result.rowCount).toBe(1);
    expect(result.warnings).toEqual([]);
  });
});

describe('bonds in a file with no market value to check against', () => {
  const bond = (quantity, price, extra = '') => load(
    `Symbol/CUSIP,Description,Quantity,Price${extra && ',Cost Basis'}`,
    `13063DGB8,CALIFORNIA ST 5% 2031,"${quantity}",${price}${extra && `,"${extra}"`}`);

  it('reads the quantity as face value and says so', () => {
    const result = bond('50,000', 101.5);
    expect(getMarketValue(rows(result)[0])).toBe(50750);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('13063DGB8');
    expect(result.warnings[0]).toContain('$50,750');
  });

  it('does the same when only that row is missing its market value', () => {
    const result = load('Symbol,Quantity,Price,Market Value', '13063DGB8,50000,101.5,--', 'VTI,10,300,3000');
    expect(rows(result)[0].quantity).toBe(500);
    expect(result.warnings).toHaveLength(1);
  });

  it('leaves the row alone when its cost says the quantity is already right', () => {
    const result = bond('1,000', 100, '95,000');
    expect(rows(result)[0].quantity).toBe(1000);
    expect(result.warnings).toEqual([]);
  });

  it('uses the cost to confirm a bond', () => {
    expect(rows(bond('50,000', 101.5, '49,800'))[0].quantity).toBe(500);
  });

  it('leaves tickers, small quantities and prices unlike a bond alone', () => {
    const result = load('Symbol,Quantity,Price', 'VTI,5000,300', '13063DGB8,500,101.5', '13063DGC6,2000,8.25');
    expect(rows(result).map(h => h.quantity)).toEqual([5000, 500, 2000]);
    expect(result.warnings).toEqual([]);
  });

  it('never rescales this app\'s own export', () => {
    const account = { name: 'Joint', holdings: [{ ticker: '13063DGB8', securityName: 'CA', style: 'Municipal Bonds', quantity: 2000, price: 101.5, costBasis: 0, proposedChange: 0 }] };
    const result = importFromCsv(buildAccountCsv(account), 'Joint.csv');
    expect(rows(result)[0].quantity).toBe(2000);
    expect(result.warnings).toEqual([]);
  });
});

describe('Schwab Advisor Center totals block above the header', () => {
  const block = (total, cash, ...lines) => load(
    '2 Records exported,,,', 'Positions for Single Account as of 12/22/2026,,,',
    'Total Account Value,Total Cash & Cash Investments,Total Short Balance,Total Market Value',
    `"${total}","${cash}",$0.00 ,"$3,000.00 "`,
    ...lines);
  const header = 'Symbol/CUSIP,Name,Quantity,Price,Market Value';
  const vti = 'VTI,Vanguard Total,10,$300.00 ,"$3,000.00 "';

  it('imports the cash as the first row', () => {
    const result = block('$3,250.50 ', '$250.50 ', header, vti);
    expect(rows(result)).toHaveLength(2);
    expect(rows(result)[0]).toMatchObject({ ticker: '$$$$', securityName: 'Cash', style: 'Cash', quantity: 250.5, price: 1 });
    expect(result.rowCount).toBe(2);
    expect(result.warnings).toEqual([]);
  });

  it('keeps the lines above the holdings, but only when the file is one account', () => {
    expect(block('$3,250.50 ', '$250.50 ', header, vti).accounts[0].source).toContain('Positions for Single Account');
    const two = load('Account 12346561', 'Account Name,Symbol,Quantity,Price', 'One,VTI,1,300', 'Two,VOO,1,500');
    expect(two.accounts.map(a => a.source)).toEqual([undefined, undefined]);
  });

  it('keeps a margin balance negative', () => {
    expect(rows(block('$2,500.00 ', '($500.00)', header, vti))[0].quantity).toBe(-500);
  });

  it('adds no row when there is no cash', () => {
    expect(rows(block('$3,000.00 ', '$0.00 ', header, vti))).toHaveLength(1);
  });

  it('does not count cash twice when the rows already include it', () => {
    const listed = rows(block('$3,250.50 ', '$250.50 ', header, vti, 'Cash & Cash Investments,--,--,--,$250.50 '));
    expect(listed).toHaveLength(2);
    const fund = rows(block('$3,250.50 ', '$250.50 ', header, vti, 'SWTXX,Schwab Municipal Money Fund,250.5,$1.00 ,$250.50 '));
    expect(fund.map(h => h.ticker)).toEqual(['VTI', 'SWTXX']);
  });

  it('checks the rows against the total account value', () => {
    expect(block('$9,250.50 ', '$250.50 ', header, vti).warnings.join()).toContain('$9,25');
  });

  it('says so when several accounts share one cash total', () => {
    const result = block('$6,250.50 ', '$250.50 ', `Account,${header}`, `One,${vti}`, `Two,${vti}`);
    expect(rows(result)).toHaveLength(2);
    expect(result.warnings.join()).toMatch(/cash.*not imported/i);
  });
});

describe('International styles in our own exports', () => {
  const accounts = [{
    id: 1, name: 'Round Trip', managed: true, holdings: [{
      ticker: 'ZZINT', securityName: 'Some Fund', style: 'Foreign Small Value', quantity: 10, price: 5,
      costBasis: 0, acquiredDate: '', proposedChange: 0,
    }],
  }];

  it('says International in the CSV and reads it back as the stored style', () => {
    const csv = buildAccountCsv(accounts[0]);
    expect(csv).toContain('International Small Value');
    expect(csv).not.toContain('Foreign');
    expect(importFromCsv(csv, 'x.csv').accounts[0].holdings[0].style).toBe('Foreign Small Value');
  });

  it('does the same through Excel, and still reads an older export', async () => {
    const buffer = await exportToExcel({ assumptions: {}, accounts });
    expect((await importFromExcel(buffer)).accounts[0].holdings[0].style).toBe('Foreign Small Value');
    const old = buildAccountCsv(accounts[0]).replace('International', 'Foreign');
    expect(importFromCsv(old, 'x.csv').accounts[0].holdings[0].style).toBe('Foreign Small Value');
  });
});

describe('two accounts with the same name', () => {
  const HEAD = 'Account Number,Account Name,Symbol,Quantity,Price,Current Value';

  it('keeps them apart by account number and shows only the last four digits', () => {
    const { accounts } = load(HEAD, 'Z11112222,Individual,VTI,10,300,3000', 'Z33334444,Individual,VTI,5,300,1500', 'Z11112222,Individual,VOO,1,500,500');
    expect(accounts.map(a => a.name)).toEqual(['Individual ...2222', 'Individual ...4444']);
    expect(accounts.map(a => a.holdings.map(h => h.quantity))).toEqual([[10, 1], [5]]);
  });

  it('reads a number the custodian already masked', () => {
    const { accounts } = load(HEAD, '...789,Individual,VTI,10,300,3000', 'XXXX-4321,Individual,VTI,5,300,1500');
    expect(accounts.map(a => a.name)).toEqual(['Individual ...789', 'Individual ...4321']);
  });

  it('leaves a name used once alone', () => {
    const { accounts } = load(HEAD, 'Z11112222,Individual,VTI,10,300,3000', 'Z33334444,Roth IRA,VTI,5,300,1500');
    expect(accounts.map(a => a.name)).toEqual(['Individual', 'Roth IRA']);
  });
});

describe('several accounts stacked in one file', () => {
  const HEAD = 'Symbol,Description,Quantity,Price,Market Value';
  const TITLE = '"Positions for All-Accounts as of 10:00 AM ET, 2026/12/23"';

  it('starts a new account at each repeated header, named by the line above it', () => {
    const { accounts, rowCount, warnings } = load(TITLE,
      'Individual ...123', HEAD, 'VTI,Vanguard Total,10,300,3000', 'Account Total,,,,3000',
      'Roth IRA ...456', HEAD, 'VOO,Vanguard 500,2,500,1000', 'Cash & Cash Investments,--,--,--,50', 'Account Total,,,,1050');
    expect(accounts.map(a => a.name)).toEqual(['Individual ...123', 'Roth IRA ...456']);
    expect(accounts.map(a => a.holdings.map(h => h.ticker))).toEqual([['VTI'], ['VOO', '$$$$']]);
    expect(rowCount).toBe(3);
    expect(warnings).toEqual([]);
  });

  it('checks each account against its own total', () => {
    const { warnings } = load(TITLE,
      'Individual ...123', HEAD, 'VTI,Vanguard Total,10,300,3000', 'Account Total,,,,9000',
      'Roth IRA ...456', HEAD, 'VOO,Vanguard 500,2,500,1000', 'Account Total,,,,1000');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('Individual ...123 came in at $3,000');
  });

  it('says so when a table has no account name above it', () => {
    const { accounts, warnings } = load(HEAD, 'VTI,Vanguard Total,10,300,3000', HEAD, 'VOO,Vanguard 500,2,500,1000');
    expect(accounts.map(a => a.name)).toEqual(['Test', 'Test 2']);
    expect(warnings.join()).toContain('Test 2');
  });

  it('does not break on a wide gap above a table', () => {
    const cells = line => line.split(',');
    const { accounts } = tableToAccounts([cells(HEAD), cells('VTI,Vanguard Total,10,300,3000'), ['Roth IRA'], ...Array(12).fill([]), cells(HEAD), cells('VOO,Vanguard 500,2,500,1000')], 'Test');
    expect(accounts.map(a => a.holdings[0].ticker)).toEqual(['VTI', 'VOO']);
  });

  it('groups by the Account column, not by header, when there is one', () => {
    const csv = (name, ticker) => buildAccountCsv({ name, holdings: [{ ticker, securityName: '', style: '', quantity: 1, price: 10 }] });
    const { accounts } = importFromCsv(csv('A', 'VTI') + csv('B', 'VOO') + csv('A', 'VEA'), 'All.csv');
    expect(accounts.map(a => [a.name, a.holdings.map(h => h.ticker)])).toEqual([['A', ['VTI', 'VEA']], ['B', ['VOO']]]);
  });
});

describe('Fidelity "Positions Open Summary" export', () => {
  const HEAD = 'Account Ending in,Short Name,Primary Account Holder,Registration,Security ID,Security Description,Market Value,Currency,Market Value (Foreign),Currency,Quantity,Last Price,Currency,Last Price (Foreign),Currency,"Today\'s G/L ($)",Total G/L ($),Total G/L (%),Cost,Currency,Cost (Foreign),Currency,% of Total';
  const line = (number, registration, id, name, value, quantity, price, cost) =>
    `${number},NICKNAME,"SAMPLE, PAT",${registration},${id},${name},"${value}",USD,,--,"${quantity}",${price},USD,,--,$1.00,-$5.00,-0.10%,"${cost}",USD,,--,10.00%`;
  const NOTES = ['', 'Important Positions Information', '', '--', '', '"The Security ID marked with a (c) indicates the core investment vehicle, used for trade settlement."'];
  const VTI = line('1234', 'Traditional IRA (IRA)', 'VTI', 'VANGUARD INDEX FDS VANGUARD TOTAL STK MK', '$30,000.00', '100.000', '$300.00000', '$20,000.00');

  it('reads the ticker, amounts and total cost, and skips the notes below', () => {
    const { accounts, rowCount, warnings } = load(HEAD, VTI, ...NOTES);
    expect(rowCount).toBe(1);
    expect(warnings).toEqual([]);
    expect(accounts[0].holdings[0]).toMatchObject({ ticker: 'VTI', quantity: 100, price: 300, costBasis: 20000 });
  });

  it('names the account by its type and last four digits, never the client or nickname', () => {
    const { accounts } = load(HEAD, VTI,
      line('5678', 'Traditional IRA (IRA)', 'VTI', 'X', '$300.00', '1.000', '$300.00000', '$200.00'),
      line('Z12349999', 'Individual (TOD)', 'VTI', 'X', '$300.00', '1.000', '$300.00000', '$200.00'));
    expect(accounts.map(a => a.name)).toEqual(['Traditional IRA ...1234', 'Traditional IRA ...5678', 'Individual (TOD) ...9999']);
  });

  it('uses the full fund name in place of the cut-off one, and keeps names it does not know', () => {
    const [known, unknown] = rows(load(HEAD, VTI, line('1234', 'Individual', 'ZZZZQ', 'SAMPLE GROWTH FUND', '$10.00', '1.000', '$10.00000', '$9.00')));
    expect(known.securityName).toBe(TICKER_DB.VTI.name);
    expect(unknown.securityName).toBe('Sample Growth Fund');
  });

  // Core cash is spendable at once; other money funds have to be sold first
  it.each(['FDRXX', 'SPAXX', 'FZFXX', 'FCASH', 'FDRXX(c)', 'QPIFQ (c)', 'FDRXX**'])('brings core cash "%s" in as the cash row, like Schwab cash', id => {
    const [h] = rows(load(HEAD, line('1234', 'Individual', id, 'FIDELITY GOVERNMENT CASH RESERVES', '$500.00', '500.000', '$1.00000', '$500.00')));
    expect(h).toMatchObject({ ticker: '$$$$', securityName: 'Cash', style: 'Cash', quantity: 500, price: 1, costBasis: 0 });
  });

  it('counts core cash as money available for trades, and never as an order', () => {
    const { accounts } = load(HEAD, VTI, line('1234', 'Traditional IRA (IRA)', 'FDRXX', 'FIDELITY GOVERNMENT CASH RESERVES', '$500.00', '500.000', '$1.00000', '$500.00'));
    accounts[0].holdings[0].proposedChange = 400;
    accounts[0].holdings[1].proposedChange = -400;
    const [account] = getTradeList(accounts, '2026-12-23').accounts;
    expect(account.trades.map(t => t.ticker)).toEqual(['VTI']);
    expect(account.cashAfter).toBe(100);
  });

  it.each(['SWVXX', 'SNSXX', 'FZDXX'])('keeps the money market fund %s as a fund', id => {
    const [h] = rows(load(HEAD, line('1234', 'Individual', id, 'SAMPLE MONEY MARKET FUND', '$500.00', '500.000', '$1.00000', '$500.00')));
    expect(h).toMatchObject({ ticker: id, style: 'Cash' });
  });

  it('stores a bond priced per $100 of face at its market value', () => {
    const [h] = rows(load(HEAD, line('1234', 'Individual', '13063DGB8', 'CALIFORNIA ST 5% 2031', '$50,750.00', '50,000.000', '$101.50000', '$50,000.00')));
    expect(getMarketValue(h)).toBeCloseTo(50750, 2);
  });

  it('still prefers a Symbol column when a file has both', () => {
    const [h] = rows(load('Security ID,Symbol,Quantity,Price', '922908769,VTI,10,300'));
    expect(h.ticker).toBe('VTI');
  });
});

describe('options, priced per share but held in contracts of 100', () => {
  const load = (...lines) => importFromCsv(lines.join('\n'), 'f.csv');
  const first = result => result.accounts[0].holdings[0];

  it.each(['SPY 01/16/2026 500.00 C', 'SPY260116C00500000', '-SPY260116P500', 'BRKB260116C500'])('reads %s at its full value', symbol => {
    const result = load('Symbol,Quantity,Price,Market Value', `${symbol},2,$5.00,"$1,000.00"`);
    expect(first(result)).toMatchObject({ quantity: 2, price: 500 });
    expect(result.warnings).toEqual([]);
  });

  it('does so without a market value, and says it did', () => {
    const result = load('Symbol,Quantity,Price', 'SPY 01/16/2026 500.00 C,2,5');
    expect(getMarketValue(first(result))).toBe(1000);
    expect(result.warnings).toEqual([expect.stringMatching(/option.*\$1,000/)]);
  });

  it('keeps a written option negative', () => {
    expect(getMarketValue(first(load('Symbol,Quantity,Price,Market Value', 'SPY 01/16/2026 500.00 C,-2,5,"($1,000.00)"')))).toBe(-1000);
  });

  it('leaves a price already per contract, a stock and a CUSIP alone', () => {
    expect(first(load('Symbol,Quantity,Price,Market Value', 'SPY260116C00500000,2,500,1000')).price).toBe(500);
    expect(first(load('Symbol,Quantity,Price', 'SPY,2,5')).price).toBe(5);
    expect(first(load('Symbol,Quantity,Price', 'F260116C9,2,5')).price).toBe(5);
  });

  it('never rescales this app\'s own export', () => {
    const account = { name: 'Joint', holdings: [{ ticker: 'SPY260116C00500000', securityName: 'SPY Call', style: 'Hedge Funds', quantity: 2, price: 500, costBasis: 0, proposedChange: 0 }] };
    const result = importFromCsv(buildAccountCsv(account), 'Joint.csv');
    expect(first(result)).toMatchObject({ quantity: 2, price: 500 });
    expect(result.warnings).toEqual([]);
  });

  it('is never given a live price, which would be per share', () => {
    expect(isFetchableTicker('SPY260116C00500000')).toBe(false);
    expect(isFetchableTicker('SPY 01/16/2026 500.00 C')).toBe(false);
    expect(isFetchableTicker('SPY')).toBe(true);
  });
});
