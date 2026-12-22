import { test, expect } from '@playwright/test';
import { boot, dropFiles, enterTicker, setNum, sessionJson, TICKER, PRICE, CHANGE } from './helpers.js';

const holding = (over = {}) => ({
  ticker: 'VTI', securityName: 'Vanguard Total Stock Market ETF', style: 'Domestic Large Blend',
  quantity: 10, price: 300, costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});
const twoAccounts = (over = {}) => sessionJson({
  accounts: [{ id: 1, name: 'Joint', holdings: [holding()] }, { id: 2, name: 'Roth IRA', holdings: [holding()] }], ...over,
});
const load = (page, content) => dropFiles(page, [{ name: 's.json', content, mime: 'application/json' }]);
const tab = (page, name) => page.click(`nav button:has-text("${name}")`);
const bar = page => page.locator('[data-testid="price-status"]');

test('pasted dollar amounts are read, and nonsense leaves the old value', async ({ page }) => {
  await boot(page);
  await tab(page, 'Securities');
  await setNum(page, CHANGE(1), '($5,000)');
  await expect(page.locator(CHANGE(1))).toHaveValue('-5,000.00');
  await setNum(page, CHANGE(1), 'five');
  await expect(page.locator(CHANGE(1))).toHaveValue('-5,000.00');
  await setNum(page, CHANGE(1), '');
  await expect(page.locator(CHANGE(1))).toHaveValue('');
});

test.describe('in the evening', () => {
  test.use({ timezoneId: 'America/Chicago' });
  test('a new session is dated today', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-21T20:30:00-06:00'));
    await boot(page);
    await expect(page.locator('input[type=date]')).toHaveValue('2026-12-21');
  });
});

test('a damaged session file changes nothing', async ({ page }) => {
  const { dialogs } = await boot(page);
  await load(page, sessionJson());
  await expect(page.locator('p', { hasText: 'Dropped Session Client' })).toBeVisible();
  await load(page, JSON.stringify({ assumptions: { clientName: 'Other Client' }, accounts: [{ id: 1, name: 'Z' }] }));
  await expect.poll(() => dialogs.at(-1)).toContain('Nothing was changed');
  await expect(page.locator('p', { hasText: 'Dropped Session Client' })).toBeVisible();
});

test('loading a session carries nothing over from the last client', async ({ page }) => {
  await boot(page);
  await load(page, sessionJson({ customSecurities: { MIX: { name: 'First client fund', allocations: { Domestic: 1 } } } }));
  await expect(page.locator('p', { hasText: 'Dropped Session Client' })).toBeVisible();
  await load(page, sessionJson({ assumptions: {}, customSecurities: undefined }));
  await expect(page.locator('input[placeholder="Enter client name..."]')).toHaveValue('');
  await tab(page, 'Securities');
  await expect(page.locator('option', { hasText: 'First client fund' })).toHaveCount(0);
});

test('the price bar only claims a date once held prices are live', async ({ page }) => {
  await boot(page, { quotes: { VTI: { price: 321, name: 'Vanguard Total Stock Market ETF', date: '2026-12-21' } } });
  await expect(bar(page)).not.toContainText('Prices as of');
  await load(page, sessionJson());
  await expect(bar(page)).toContainText('No live price for VTI');
  await page.click('button:has-text("Refresh Prices")');
  await expect(bar(page)).toContainText('Prices as of December 21, 2026');

  await page.unroute('**/api/quotes*');
  await page.route('**/api/quotes*', r => r.fulfill({ status: 500, body: '' }));
  await page.click('button:has-text("Refresh Prices")');
  await expect(bar(page)).toContainText('No live price for VTI');
  await page.waitForTimeout(900);
  await expect(page.locator('button', { hasText: /unsaved change/ })).toHaveCount(0);
});

test('a price in another currency is never used as dollars', async ({ page }) => {
  await boot(page, { quotes: { 'SHOP.TO': { price: 249.51, name: 'SHOPIFY INC', date: '2026-12-21', currency: 'CAD' } } });
  await load(page, sessionJson({ accounts: [{ id: 1, name: 'Joint', holdings: [holding({ ticker: 'SHOP.TO', securityName: 'Shopify', price: 180 })] }] }));
  await tab(page, 'Securities');
  await page.click('button:has-text("Refresh Prices")');
  await expect(page.locator('[title*="CAD"]')).toBeVisible();
  await expect(page.locator(PRICE(1))).toHaveValue('180.00');
  await expect(bar(page)).toContainText('No live price for SHOP.TO');
});

test('looking up a new foreign ticker does not fill in its price', async ({ page }) => {
  await boot(page);
  await page.unroute('**/api/lookup*');
  await page.route('**/api/lookup*', r => r.fulfill({ json: { 'ZZZ.TO': {
    name: 'Zed Co', price: 50, currency: 'CAD', style: 'Foreign Large Blend', confidence: 'review', instrumentType: 'EQUITY' } } }));
  await tab(page, 'Securities');
  await enterTicker(page, TICKER(1), 'ZZZ.TO');
  await expect(page.locator('[title*="CAD"]')).toBeVisible();
  await expect(page.locator(PRICE(1))).toHaveValue('');
});

test('holdings without a style are called out before the report goes out', async ({ page }) => {
  await boot(page);
  await load(page, sessionJson({ accounts: [{ id: 1, name: 'Joint', holdings: [holding(), holding({ ticker: 'MYST', style: '' })] }] }));
  for (const name of ['Summary', 'PDF Report']) {
    await tab(page, name);
    await expect(page.getByText(/MYST \(\$3,000\) has no style/)).toBeVisible();
  }
});

test('removing an account or a filled-in row asks first', async ({ page }) => {
  await boot(page);
  await load(page, twoAccounts());
  await tab(page, 'Securities');
  page.removeAllListeners('dialog');
  const asked = [];
  let answer = false;
  page.on('dialog', d => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });

  await page.click('button:has-text("Remove Account")');
  await page.click('button[title="Remove holding"]');
  await expect(page.locator(TICKER(1))).toHaveValue('VTI');
  await expect(page.getByText('2 accounts')).toBeVisible();
  expect(asked).toHaveLength(2);
  expect(asked[0]).toContain('Joint');
  expect(asked[1]).toContain('VTI');

  // An untouched row has nothing to lose
  await page.click('button:has-text("+ Add Holding")');
  await page.locator('button[title="Remove holding"]').nth(1).click();
  await expect(page.locator('button[title="Remove holding"]')).toHaveCount(1);
  expect(asked).toHaveLength(2);

  answer = true;
  await page.click('button:has-text("Remove Account")');
  await expect(page.getByText('1 account', { exact: false }).first()).toBeVisible();
  await expect(page.locator('button:has-text("Remove Account")')).toHaveCount(0);
});

test('a failed PDF says so', async ({ page }) => {
  const { dialogs } = await boot(page);
  await tab(page, 'PDF Report');
  await page.evaluate(() => { HTMLCanvasElement.prototype.toDataURL = () => { throw new Error('forced'); }; });
  await page.click('button:has-text("Download ")');
  await expect.poll(() => dialogs.at(-1)).toContain('PDF report failed');
});
