import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const h = (ticker, style, quantity) => ({
  ticker, securityName: `${ticker} Fund`, style, quantity, price: 1,
  costBasis: 0, acquiredDate: '', proposedChange: 0,
});

const SESSION = sessionJson({
  accounts: [{
    id: 1, name: 'Views', managed: true, sweepToCash: false,
    holdings: [
      h('DFAU', 'Domestic Large Blend', 500), h('DXUV', 'Domestic Mid Value', 100),
      h('DFAI', 'Foreign Large Blend', 150), h('DXIV', 'Foreign Small Value', 50),
      h('DFCF', 'Investment Grade', 200),
    ],
  }],
});

test('the Summary opens in the model view and switches to the condensed one', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await boot(page);
  await dropFiles(page, [{ name: 's.json', content: SESSION, mime: 'application/json' }]);
  const tab = name => page.click(`nav button:has-text("${name}")`);
  const cells = async name => page.getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) }).innerText();

  await tab('Summary');
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const condensed = page.getByRole('button', { name: 'Condensed', exact: true });
  await expect(model).toHaveAttribute('aria-pressed', 'true');
  expect(await cells('U.S. All Cap Value')).toContain('$100\t');
  expect(await cells('International All Cap Value')).toContain('$50\t');
  expect(await cells('Grand Total')).toMatch(/100\.0%/);
  await expect(page.locator('#summary-pie-chart').filter({ hasText: 'U.S. All Cap Value' }).first()).toBeAttached();
  await expect(page.locator('body')).not.toContainText('Foreign');

  // the rebalancing check and the Positions tab follow the same switch
  await tab('Analysis');
  await expect(page.getByRole('cell', { name: 'International All Cap Value', exact: true })).toBeVisible();
  await tab('Positions');
  await expect(page.getByRole('cell', { name: 'U.S. All Cap Value', exact: true })).toBeVisible();

  // same names, with value folded in
  await tab('Summary');
  await condensed.click();
  expect(await cells('International All Cap')).toContain('20.0%');
  expect(await cells('Global Intermediate Bonds')).toContain('20.0%');
  await expect(page.getByRole('cell', { name: 'U.S. All Cap Value', exact: true })).toHaveCount(0);

  // remembered after a reload; no client data goes with it
  await page.reload();
  await tab('Summary');
  await expect(condensed).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('bp-summary-view'))).toBe('condensed');

  // 'standard' was saved for everyone by the old default, so it is not a choice
  await page.evaluate(() => localStorage.setItem('bp-summary-view', 'standard'));
  await page.reload();
  await tab('Summary');
  await expect(model).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Target $ can be hidden and moved like any other column, and joins a saved layout', async ({ page }) => {
  // A layout saved before the column existed, with one column hidden
  await page.addInitScript(() => localStorage.getItem('bp-summary-columns') || localStorage.setItem('bp-summary-columns', JSON.stringify({
    order: ['portfolioDollar', 'portfolioPct', 'overallDollar', 'overallPct', 'targetPct', 'reallocation', 'difference'], hidden: ['overallPct'],
  })));
  await boot(page);
  await dropFiles(page, [{ name: 's.json', content: SESSION, mime: 'application/json' }]);
  await page.click('nav button:has-text("Summary")');
  const heads = async () => (await page.locator('table thead th').allInnerTexts()).map(t => t.trim());
  expect(await heads()).toEqual(['Category', 'Portfolio $', 'Portfolio %', 'Overall $', 'Target $', 'Target %', 'Reallocation $', 'Difference %']);
  const cells = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Grand Total', exact: true }) }).getByRole('cell');
  await expect(cells.nth(4)).toHaveText('$1,000');

  await page.click('button:has-text("Columns")');
  const box = page.locator('label').filter({ hasText: 'Target $' }).locator('input[type=checkbox]');
  const row = page.locator('label span', { hasText: 'Target $' }).locator('xpath=ancestor::div[1]');
  await row.getByTitle('Move Up').click(); // past the hidden Overall %
  await row.getByTitle('Move Up').click();
  expect((await heads()).indexOf('Target $')).toBe(3);
  await box.uncheck();
  expect(await heads()).not.toContain('Target $');
  await page.reload();
  await page.click('nav button:has-text("Summary")');
  expect(await heads()).not.toContain('Target $');
});

test('all columns fit beside the chart with every name on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page);
  const big = JSON.parse(SESSION);
  big.accounts[0].holdings = big.accounts[0].holdings.map(x => ({ ...x, quantity: x.quantity * 30000 }));
  await dropFiles(page, [{ name: 's.json', content: JSON.stringify(big), mime: 'application/json' }]);
  await page.click('nav button:has-text("Summary")');
  const table = await page.locator('table').boundingBox();
  const chart = await page.locator('#summary-pie-chart').filter({ hasText: 'Asset Allocation' }).boundingBox();
  expect(chart.x).toBeGreaterThanOrEqual(table.x + table.width);
  const heights = await page.locator('table tbody td:first-child').evaluateAll(cells => cells.map(c => c.offsetHeight));
  expect(Math.max(...heights)).toBeLessThan(45);
});
