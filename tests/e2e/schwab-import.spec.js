import { test, expect } from '@playwright/test';
import { boot, dropFiles, enterTicker, setNum, TICKER, NAME, STYLE, QTY, PRICE } from './helpers.js';

const SAC = [
  '"Symbol/CUSIP","Description","Quantity","Price","Market Value","Cost Basis"',
  '"VTI","VANGUARD TOTAL STOCK MKT ETF","100","$300.00","$30,000.00","$20,000.00"',
  '"13063DGB8","CALIFORNIA ST 5% 2031","50,000","$101.50","$50,750.00","$50,000.00"',
  '"Cash & Cash Investments","--","--","--","$12,345.67","--"',
  '"Account Total","","--","--","$93,095.67","--"',
].join('\n');
const file = (content, name = 'Joint.csv') => ({ name, content, mime: 'text/csv' });

test('a Schwab Advisor Center export imports untouched', async ({ page }) => {
  const { dialogs } = await boot(page);
  await dropFiles(page, [file(SAC)]);
  await expect(page.locator('text=$93,096').first()).toBeVisible();
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(TICKER(2))).toHaveValue('13063DGB8');
  await expect(page.locator(QTY(2))).toHaveValue(/^500(\.00)?$/);
  await expect(page.locator(TICKER(3))).toHaveValue('$$$$');
  expect(dialogs).toEqual([]);
});

test('a file that does not tie out is stopped for review', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [file(SAC.replace('"$30,000.00"', '"$90,000.00"'))]);
  await expect(page.locator('text=Check Against the Custodian File')).toBeVisible();
  await expect(page.locator('text=/VTI came in at \\$30,000/')).toBeVisible();
  await expect(page.locator('button:has-text("Replace All Accounts")')).toHaveCount(0);
  await page.click('button:has-text("Import Anyway")');
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(TICKER(1))).toHaveValue('VTI');
});

test('replacing with a fresh export keeps a corrected style', async ({ page }) => {
  await boot(page);
  await page.click('nav button:has-text("Accounts")');
  await enterTicker(page, TICKER(1), 'VTI');
  await page.focus(STYLE(1)); // the list is built on use
  await page.selectOption(STYLE(1), 'Real Estate');
  await dropFiles(page, [file(SAC)]);
  await page.click('button:has-text("Replace All Accounts")');
  await expect(page.locator(QTY(1))).toHaveValue(/^100/);
  await expect(page.locator(STYLE(1))).toHaveValue('Real Estate');
});

test('an unknown ticker in the file is looked up', async ({ page }) => {
  await boot(page);
  await page.route('**/api/lookup*', route => route.fulfill({
    json: { ZZZZQ: { name: 'Looked Up Fund', style: 'Real Estate', price: 12, confidence: 'high' } },
  }));
  await dropFiles(page, [file('Symbol/CUSIP,Quantity,Price\nZZZZQ,10,12')]);
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(STYLE(1))).toHaveValue('Real Estate');
  await expect(page.locator(NAME(1))).toHaveValue('Looked Up Fund');
  await expect(page.locator(PRICE(1))).toHaveValue(/^12/);
});

test('the Trades tab lists proposed changes and downloads them', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [file(SAC)]);
  await page.click('button:has-text("Trades")');
  await expect(page.locator('text=No trades proposed yet')).toBeVisible();
  await page.click('nav button:has-text("Accounts")');
  await setNum(page, 'table tbody tr:nth-child(1) td:nth-child(10) input', -15000);
  await page.click('button:has-text("Trades")');
  const row = page.locator('table tbody tr').first();
  await expect(row).toContainText('Sell');
  await expect(row).toContainText('≈ 50.00');
  await expect(row).toContainText('$5,000');
  await expect(page.locator('text=Cash After $27,346')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Download trade list')]);
  expect(dl.suggestedFilename()).toMatch(/^Trade List - \d+\.\d+\.\d\d\.csv$/);
});

test('a Fidelity Positions Open Summary imports untouched, with its tax treatment', async ({ page }) => {
  const { dialogs } = await boot(page);
  await dropFiles(page, [file([
    'Account Ending in,Short Name,Primary Account Holder,Registration,Security ID,Security Description,Market Value,Currency,Quantity,Last Price,Cost',
    '1234,NICKNAME,"SAMPLE, PAT",Traditional IRA (IRA),VTI,VANGUARD INDEX FDS VANGUARD TOTAL STK MK,"$30,000.00",USD,100.000,$300.00000,"$20,000.00"',
    '', 'Important Positions Information',
  ].join('\n'), 'Positions Open Summary for XXXXX1234.csv')]);
  await expect(page.locator('text=$30,000').first()).toBeVisible();
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(TICKER(1))).toHaveValue('VTI');
  await expect(page.locator('text=Traditional IRA ...1234').first()).toBeVisible();
  await expect(page.locator('select').filter({ hasText: 'Tax-Deferred' }).first()).toHaveValue('deferred');
  await expect(page.locator('text=SAMPLE, PAT')).toHaveCount(0);
  expect(dialogs).toEqual([]);
});
