import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const h = (ticker, proposedChange) => ({
  ticker, securityName: `${ticker} Fund`, style: 'Domestic Large Blend', quantity: 100, price: 10,
  costBasis: 0, acquiredDate: '', proposedChange,
});

test('Trades can show only sells, only buys, or everything', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Trust', managed: true, holdings: [h('VTI', -1000), h('BND', 500)] },
    { id: 2, name: 'Buys Only', managed: true, holdings: [h('VOO', 200)] },
  ] }) }]);
  await page.click('nav button:has-text("Trades")');
  const tickers = async () => (await page.locator('tbody td:nth-child(2)').allInnerTexts()).map(t => t.trim());
  expect(await tickers()).toEqual(['VTI', 'BND', 'VOO']);

  await page.getByRole('button', { name: 'Sells (1)' }).click();
  expect(await tickers()).toEqual(['VTI']);
  await expect(page.locator('h3', { hasText: 'Buys Only' })).toHaveCount(0);
  // The account's own totals still describe every trade in it
  await expect(page.getByText('Buys $500')).toBeVisible();

  await page.getByRole('button', { name: 'Buys (2)' }).click();
  expect(await tickers()).toEqual(['BND', 'VOO']);
  await page.getByRole('button', { name: 'All (3)' }).click();
  expect(await tickers()).toEqual(['VTI', 'BND', 'VOO']);
});

test('a filter with nothing in it says so', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Trust', managed: true, holdings: [h('VOO', 200)] },
  ] }) }]);
  await page.click('nav button:has-text("Trades")');
  await page.getByRole('button', { name: 'Sells (0)' }).click();
  await expect(page.getByText('No sells proposed.')).toBeVisible();
});
