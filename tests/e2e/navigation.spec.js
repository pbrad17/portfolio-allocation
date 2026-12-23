import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

test('tabs are grouped by what they are for, and every one opens', async ({ page }) => {
  await boot(page);
  const groups = { Inputs: ['Assumptions', 'Accounts', 'Database'], Review: ['Summary', 'Positions', 'Capitalization', 'Analysis', 'Expenses', 'Notes'], Output: ['Trades', 'PDF Report'] };
  for (const [name, tabs] of Object.entries(groups)) {
    const buttons = page.getByRole('group', { name }).getByRole('button');
    await expect(buttons).toHaveText(tabs);
    for (const tab of tabs) {
      await buttons.filter({ hasText: tab }).click();
      await expect(page.locator('nav [aria-current="page"]')).toHaveText(tab);
    }
  }
});

test('an older save with all-caps names opens with proper capitalization', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [{ id: 1, name: 'A', managed: true, holdings: [{ ticker: 'AAPL', securityName: 'APPLE INC', style: 'Domestic Large Blend', quantity: 1, price: 10 }] }] }) }]);
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator('table tbody tr:nth-child(1) td:nth-child(3) input')).toHaveValue('Apple Inc');
});
