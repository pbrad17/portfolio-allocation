import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const h = (ticker, quantity) => ({ ticker, securityName: ticker, style: 'Domestic Large Blend', quantity, price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0 });

test('the expense table sorts by any column', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => localStorage.setItem('bp-expense-ratios', JSON.stringify({
    AAA: { name: 'Zeta Fund', expenseRatio: 0.001, instrumentType: 'ETF' },
    BBB: { name: 'Alpha Fund', expenseRatio: 0.01, instrumentType: 'ETF' },
    CCC: { name: 'Mid Fund', expenseRatio: 0.002, instrumentType: 'ETF' },
  })));
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [{ id: 1, name: 'A', managed: true, holdings: [h('AAA', 9000), h('BBB', 500), h('CCC', 6000), { ...h('MUNISMA', 4000), securityName: 'AB Muni SMA' }] }] }) }]);
  await page.click('nav button:has-text("Expenses")');

  const order = async () => (await page.locator('table tbody tr td:first-child').allInnerTexts());
  const sortBy = name => page.getByRole('columnheader', { name }).getByRole('button').click();
  expect(await order()).toEqual(['CCC', 'AAA', 'BBB', 'Total']); // highest annual cost first
  await sortBy('Market Value');
  expect(await order()).toEqual(['AAA', 'CCC', 'BBB', 'Total']);
  await sortBy('Expense Ratio');
  expect(await order()).toEqual(['BBB', 'CCC', 'AAA', 'Total']);
  await sortBy('Expense Ratio');
  expect(await order()).toEqual(['AAA', 'CCC', 'BBB', 'Total']);
  await sortBy('Name');
  expect(await order()).toEqual(['BBB', 'CCC', 'AAA', 'Total']);
  await expect(page.getByText(/separately managed accounts/i)).toContainText('$4,000');
});
