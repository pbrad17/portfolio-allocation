import { test, expect } from '@playwright/test';
import { boot, dropFiles, CSV_A } from './helpers.js';

const NAME = 'table tbody tr:nth-child(1) td:nth-child(3) input';

test('importing never drops or replaces "Account 1" when its only holding has no ticker', async ({ page }) => {
  await boot(page);
  await page.click('nav button:has-text("Accounts")');
  await page.fill(NAME, 'Family Note');
  await page.keyboard.press('Tab');
  await dropFiles(page, [{ name: 'a.csv', mime: 'text/csv', content: CSV_A }]);
  await page.click('button:has-text("Add to Existing")');
  await expect(page.locator('button:has-text("Drop Test Brokerage")')).toHaveCount(1);
  await page.locator('button:has-text("Account 1")').first().click();
  await expect(page.locator(NAME)).toHaveValue('Family Note');
});
