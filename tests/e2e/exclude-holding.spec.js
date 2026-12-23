import { test, expect } from '@playwright/test';
import { boot, dropFiles, enterTicker, sessionJson, NAME, ROW, TICKER } from './helpers.js';

const h = (ticker, securityName, style, quantity) => ({
  ticker, securityName, style, quantity, price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0,
});
const session = sessionJson({ accounts: [{ id: 1, name: 'Trust', managed: true, holdings: [
  h('VTI', 'Total Stock', 'Domestic Large Blend', 100000), h('SNSXX', 'Schwab U.S. Treasury Money Fund', 'Cash', 75000),
] }] });
const tab = (page, name) => page.click(`nav button:has-text("${name}")`);
const exclude = (page, n) => page.locator(`${ROW(n)} button[title^="Exclude from"]`);
const include = (page, n) => page.locator(`${ROW(n)} button[title^="Excluded from"]`);

test('an excluded holding leaves the Summary but stays on Accounts and Positions', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: session }]);
  await tab(page, 'Accounts');
  await exclude(page, 2).click();
  await expect(include(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('tfoot')).toContainText('$175,000');
  await expect(page.locator('tfoot')).toContainText('$75,000 is excluded from the allocation');

  await tab(page, 'Summary');
  await expect(page.getByRole('table', { name: 'Set Aside' }).locator('tbody tr')).toHaveText(/^SNSXX.*Trust\$75,000$/);
  await expect(page.locator('tfoot')).toContainText('$100,000');
  await tab(page, 'Positions');
  await expect(page.locator('tr', { hasText: 'SNSXX' }).first()).toContainText('Not in Allocation');

  await tab(page, 'Accounts');
  await include(page, 2).click();
  await tab(page, 'Summary');
  await expect(page.locator('tfoot')).toContainText('$175,000');
});

test('the choice is saved in the session file and survives a fresh custodian import', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: session }]);
  await tab(page, 'Accounts');
  await exclude(page, 2).click();
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const saved = JSON.parse(await (await import('node:fs/promises')).readFile(await (await download).path(), 'utf8'));
  expect(saved.accounts[0].holdings.map(x => x.excluded)).toEqual([undefined, true]);

  await dropFiles(page, [{ name: 'p.csv', content: [
    '"Positions for account Trust as of 07/30/2026"', '""', '"Symbol","Description","Quantity","Price"',
    '"SNSXX","SCHWAB US TREASURY MONEY","75100","$1.00"', '"VTI","TOTAL STOCK","100000","$1.00"',
  ].join('\n') }]);
  await page.getByRole('button', { name: /^Replace/ }).click();
  await expect(page.locator(TICKER(1))).toHaveValue('SNSXX');
  await expect(include(page, 1)).toBeVisible();
  await expect(exclude(page, 2)).toBeVisible();
});

test('a Schwab fund name remembered by the browser is shortened when typed', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bp-resolved-securities', JSON.stringify({
    SNSXX: { name: 'The Charles Schwab Family of Funds - Schwab U.S. Treasury Money Fund', style: 'Cash', price: 1, verified: true },
  })));
  await boot(page);
  await tab(page, 'Accounts');
  await enterTicker(page, TICKER(1), 'SNSXX');
  await expect(page.locator(NAME(1))).toHaveValue('Schwab U.S. Treasury Money Fund');
});
