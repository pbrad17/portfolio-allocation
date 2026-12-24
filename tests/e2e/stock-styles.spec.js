import { test, expect } from '@playwright/test';
import { boot, dropFiles, enterTicker, sessionJson, STYLE, TICKER } from './helpers.js';

const h = (ticker, style) => ({ ticker, securityName: ticker, style, quantity: 10, price: 10, costBasis: 0, acquiredDate: '', proposedChange: 0 });

test('PayPal fills in as U.S. Mid Value, from a list grouped by asset class', async ({ page }) => {
  await boot(page);
  await page.click('nav button:has-text("Accounts")');
  await enterTicker(page, TICKER(1), 'PYPL');
  await expect(page.locator(STYLE(1))).toHaveValue('Domestic Mid Value');
  await page.focus(STYLE(1));
  expect(await page.locator(`${STYLE(1)} optgroup`).evaluateAll(g => g.map(x => x.label))).toEqual([
    'U.S. All Cap', 'U.S. All Cap Value', 'International All Cap', 'International All Cap Value', 'Other Equities', 'Fixed Income', 'Alternatives']);
  expect(await page.locator(`${STYLE(1)} optgroup`).first().locator('option').allTextContents()).toEqual([
    'U.S. Large Core', 'U.S. Large Growth', 'U.S. Mid Core', 'U.S. Mid Growth', 'U.S. Small Core', 'U.S. Small Growth']);
  expect(await page.locator(`${STYLE(1)} optgroup`).last().locator('option').allTextContents()).toEqual([
    'Commodities', 'Hedge Funds', 'Midstream Energy', 'Private Equity', 'Other Alternatives']);
});

test('a saved file with old stock styles offers the current ones and changes nothing by itself', async ({ page }) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [{ id: 1, name: 'A', managed: true, holdings: [h('PYPL', 'Domestic Large Blend'), h('VTI', 'Domestic Large Blend')] }] }) }]);
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(STYLE(1))).toHaveValue('Domestic Large Blend');
  await expect(page.getByText('1 stock is styled differently')).toBeVisible();
  await page.click('button:has-text("Use Current Styles")');
  await expect(page.locator(STYLE(1))).toHaveValue('Domestic Mid Value');
  await expect(page.locator(STYLE(2))).toHaveValue('Domestic Large Blend');
  await expect(page.getByText('styled differently')).toHaveCount(0);
});
