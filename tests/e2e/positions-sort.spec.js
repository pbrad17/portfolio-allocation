import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const h = (ticker, proposedChange) => ({
  ticker, securityName: ticker, style: 'Domestic Large Blend', quantity: 100, price: 10, costBasis: 0, acquiredDate: '', proposedChange,
});

test('Positions sorts by the Proposed column', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Joint', managed: true, holdings: [h('VTI', 0), h('VOO', -400), h('VEA', 300)] },
  ] }) }]);
  await page.click('nav button:has-text("Positions")');
  const tickers = page.locator('table tbody tr td:nth-child(2)');
  await page.getByRole('button', { name: 'Proposed' }).click();
  await expect(tickers).toHaveText(['VEA', 'VOO', 'VTI']);
  await page.getByRole('button', { name: 'Proposed' }).click();
  await expect(tickers).toHaveText(['VOO', 'VEA', 'VTI']);
});
