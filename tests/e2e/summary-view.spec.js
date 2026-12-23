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
