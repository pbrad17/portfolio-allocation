import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const h = (ticker, proposedChange, over = {}) => ({
  ticker, securityName: `${ticker} Fund`, style: 'Domestic Large Blend', quantity: 100, price: 10,
  costBasis: 0, acquiredDate: '', proposedChange, ...over,
});
const section = (page, name) => page.locator('label').filter({ hasText: new RegExp(`^${name}`) }).locator('input').first();

async function openPdfTab(page, holdings) {
  const app = await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Trust', managed: true, holdings },
  ] }) }]);
  await page.click('nav button:has-text("PDF Report")');
  return app;
}

test('Trades is off until ticked, then prints on its own', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // One of everything the page words differently: a full sell, an oversell, a buy, no price
  const { dialogs } = await openPdfTab(page, [
    h('VTI', -1000, { costBasis: 400 }), h('VOO', -1500), h('BND', 5000), h('PRIV', 200, { price: 0 }),
  ]);
  await expect(section(page, 'Trades')).not.toBeChecked();
  await section(page, 'Trades').check();
  for (const other of ['Summary', 'Positions', 'Capitalization', 'Securities']) await section(page, other).uncheck();
  // The gain switch must stay reachable with Trades alone
  await page.locator('label').filter({ hasText: /^Sell G\/L/ }).locator('input').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download/ }).click();
  await download;
  expect(dialogs.join()).not.toContain('PDF report failed');
  expect(errors).toEqual([]);
});

test('Trades says when there is nothing to print', async ({ page }) => {
  await openPdfTab(page, [h('VTI', 0)]);
  await expect(page.getByText('(no trades proposed yet)')).toBeVisible();
});
