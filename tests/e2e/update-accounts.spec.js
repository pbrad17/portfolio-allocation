import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson, CHANGE, NAME, QTY, STYLE, TICKER } from './helpers.js';

const h = (ticker, quantity, price, over = {}) => ({
  ticker, securityName: `My ${ticker}`, style: 'Real Estate', quantity, price, costBasis: 100, acquiredDate: '', proposedChange: 0, ...over,
});
const session = sessionJson({ accounts: [
  { id: 1, name: 'Angie - Trust *6561', managed: true, holdings: [h('VTI', 100, 300, { proposedChange: -30000 }), h('VOO', 10, 500), h('BND', 50, 70, { proposedChange: 700 })] },
  { id: 2, name: 'Jay - IRA *3886', managed: true, holdings: [h('VXUS', 5, 60)] },
] });
const csv = ['"Positions for account Trust ...561 as of 12/22/2026"', '""', '"Symbol","Description","Quantity","Price","Cost Basis"',
  '"BND","BND FUND","55","$72.00","$3,900.00"', '"VTI","VANGUARD TTL","104","$310.00","$21,000.00"', '"VTEB","TAX EXEMPT","20","$50.00","$990.00"'].join('\n');

test('a fresh export updates its account and keeps the work done there', async ({ page }) => {
  // The live price differs from the file's: Sell All has to follow it
  await boot(page, { quotes: { VTI: { price: 312, currency: 'USD', name: 'My VTI' } } });
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: session }]);
  await expect(page.getByText('Dropped Session Client |')).toBeVisible();
  await dropFiles(page, [{ name: 'positions.csv', mime: 'text/csv', content: csv }]);

  await expect(page.getByLabel('Account to update from Trust ...561')).toHaveValue('1');
  await expect(page.getByText('Not in the file, will be removed: VOO')).toBeVisible();
  await expect(page.getByText('New: VTEB')).toBeVisible();
  await expect(page.getByText('2 proposed trades kept')).toBeVisible();
  await page.click('button:has-text("Update 1 Account")');

  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(TICKER(1))).toHaveValue('VTI');
  await expect(page.locator(QTY(1))).toHaveValue(/^104/);
  await expect(page.locator(NAME(1))).toHaveValue('My VTI');
  await expect(page.locator(STYLE(1))).toHaveValue('Real Estate');
  await expect(page.locator(CHANGE(1))).toHaveValue(/^-32,448/);
  await expect(page.locator(TICKER(2))).toHaveValue('BND');
  await expect(page.locator(CHANGE(2))).toHaveValue(/^700/);
  await expect(page.locator(TICKER(3))).toHaveValue('VTEB');
  await expect(page.locator('button:has-text("Jay - IRA *3886")')).toHaveCount(1);
  await expect(page.locator('button:has-text("Trust ...561")')).toHaveCount(0);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  expect((await download).suggestedFilename()).toMatch(/^Client - Portfolio Save File - \d+\.\d+\.\d\d\.json$/);
});

test('the suggested account can be changed to a new one', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: session }]);
  await expect(page.getByText('Dropped Session Client |')).toBeVisible();
  await dropFiles(page, [{ name: 'positions.csv', mime: 'text/csv', content: csv }]);
  await page.getByLabel('Account to update from Trust ...561').selectOption({ label: 'Add as a New Account' });
  await expect(page.locator('button:has-text("Update 1 Account")')).toHaveCount(0);
  await page.click('button:has-text("Add to Existing")');
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator('button:has-text("Trust ...561")')).toHaveCount(1);
  await expect(page.locator(QTY(1))).toHaveValue(/^100/);
});

test('a file dropped on an account updates that account, whatever the file says', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: session }]);
  await expect(page.getByText('Dropped Session Client |')).toBeVisible();
  await dropFiles(page, [{ name: 'positions.csv', mime: 'text/csv', content: csv }], { onAccount: 'Jay - IRA' });
  await expect(page.getByLabel('Account to update from Trust ...561')).toHaveValue('2');
  await expect(page.getByText('Not in the file, will be removed: VXUS')).toBeVisible();
  await expect(page.locator('text=Drop to Import')).toHaveCount(0);
});

test('a full account number is used for matching and never saved', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: session }]);
  await expect(page.getByText('Dropped Session Client |')).toBeVisible();
  const content = ['Account 99993886', 'Symbol,Quantity,Price', 'VXUS,6,61'].join('\n');
  await dropFiles(page, [{ name: 'positions.csv', mime: 'text/csv', content }]);
  await page.click('button:has-text("Update 1 Account")');
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const saved = await (await import('node:fs/promises')).readFile(await (await download).path(), 'utf8');
  expect(JSON.parse(saved).accounts[1].holdings[0].quantity).toBe(6);
  expect(saved).not.toContain('99993886');
});
