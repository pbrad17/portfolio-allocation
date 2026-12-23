import { describe, it, expect } from 'vitest';
import { importFromCsv, buildAccountCsv } from '../../src/utils/csv';
import { exportToExcel, importFromExcel } from '../../src/utils/excel';
import { getMarketValue } from '../../src/utils/calculations';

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
    expect(h).toMatchObject({ ticker: 'SPAXX', quantity: 8000, price: 1, style: 'Cash' });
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
