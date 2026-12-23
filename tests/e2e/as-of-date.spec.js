import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const offer = page => page.getByRole('button', { name: 'Update the As of Date to Today' });
const old = { clientName: 'Sample Client', asOfDate: '2026-07-30', targetProfile: '75/25' };
const load = (page, assumptions) => dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ assumptions }) }]);

test('new prices under an old date offer to move the date', async ({ page }) => {
  await boot(page, { quotes: { VTI: { price: 321, name: 'Vanguard Total Stock Market ETF', date: '2026-08-14' } } });
  await load(page, old);
  await expect(page.locator('text=As of 7/30/2026').first()).toBeVisible();
  await expect(offer(page)).toHaveCount(0); // the file's own prices still match its date
  await page.click('button:has-text("Refresh Prices")');
  await expect(page.locator('text=/Prices are newer than the As of Date/')).toBeVisible();
  await offer(page).click();
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`; });
  await expect(page.locator(`text=As of ${today}`).first()).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
});

test('prices no newer than the date offer nothing', async ({ page }) => {
  await boot(page, { quotes: { VTI: { price: 321, name: 'Vanguard Total Stock Market ETF', date: '2026-07-30' } } });
  await load(page, old);
  await page.click('button:has-text("Refresh Prices")');
  await expect(page.locator('text=$3,210').first()).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
});
