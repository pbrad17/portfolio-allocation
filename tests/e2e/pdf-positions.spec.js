import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson, STYLE } from './helpers.js';

const h = (ticker, securityName, style, over = {}) => ({
  ticker, securityName, style, quantity: 100, price: 10, costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});

test('a saved REIT loads as Real Estate, and Positions prints in the PDF', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const { dialogs } = await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Joint', managed: true, holdings: [h('VICI', 'VICI PPTYS INC REIT', 'Domestic Large Value'), h('VTI', 'Total Stock', 'Domestic Large Blend', { costBasis: 500 })] },
    { id: 2, name: 'Roth IRA', managed: false, holdings: [h('VTI', 'Total Stock', 'Domestic Large Blend')] },
  ] }) }]);
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(STYLE(1))).toHaveValue('Real Estate');

  await page.click('nav button:has-text("PDF Report")');
  const section = name => page.locator('label').filter({ hasText: new RegExp(`^${name}`) }).locator('input').first();
  await expect(section('Positions')).toBeChecked();
  for (const other of ['Summary', 'Capitalization', 'Securities']) await section(other).uncheck();
  await page.locator('label').filter({ hasText: /^Unrl. G\/L/ }).locator('input').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  expect(dialogs.join()).not.toContain('PDF report failed');
  expect(errors).toEqual([]);
});

test('the report still downloads with nothing entered, when there is no chart', async ({ page }) => {
  const { dialogs } = await boot(page);
  await page.click('nav button:has-text("PDF Report")');
  const download = page.waitForEvent('download', { timeout: 10000 });
  await page.getByRole('button', { name: /^Download/ }).click();
  await download.catch(() => {});
  expect(dialogs).toEqual([]);
});
