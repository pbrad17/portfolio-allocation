import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson, setNum, TICKER, CHANGE, ROW } from './helpers.js';

const h = (ticker, proposedChange) => ({
  ticker, securityName: `${ticker} Fund`, style: 'Domestic Large Blend', quantity: 100, price: 10,
  costBasis: 0, acquiredDate: '', proposedChange,
});
async function load(page, account) {
  const app = await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Trust', managed: true, ...account },
    { id: 2, name: 'IRA', managed: true, holdings: [h('BND', -50)] },
  ] }) }]);
  await page.click('nav button:has-text("Accounts")');
  return app;
}
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('the top Add Holding button puts a blank row first, ready to type', async ({ page }) => {
  await load(page, { holdings: Array.from({ length: 60 }, (_, i) => h(`T${i}`, 0)) });
  await expect(button(page, '+ Add Holding')).toHaveCount(2);
  await button(page, '+ Add Holding').first().click();
  await expect(page.locator(TICKER(1))).toBeFocused();
  await expect(page.locator(TICKER(1))).toHaveValue('');
  await expect(page.locator(TICKER(2))).toHaveValue('T0');
  await button(page, '+ Add Holding').last().click();
  await expect(page.locator('table tbody tr')).toHaveCount(62);
  await expect(page.locator(TICKER(62))).toHaveValue('');
});

test('Clear Trades asks first, clears only this account, and can be undone', async ({ page }) => {
  const { dialogs } = await load(page, { sweepToCash: true, holdings: [h('$$$$', 300), h('VTI', -1000), h('VOO', 700)] });
  await button(page, 'Clear Trades').click();
  expect(dialogs.at(-1)).toContain('Clear all 2 proposed trades in Trust?');
  for (const n of [1, 2, 3]) await expect(page.locator(CHANGE(n))).toHaveValue('');
  await expect(page.locator(`${ROW(2)} td:nth-child(11)`)).toHaveText('$1,000');

  await button(page, 'Undo Clear').click();
  await expect(page.locator(CHANGE(1))).toHaveValue('300.00');
  await expect(page.locator(CHANGE(2))).toHaveValue('-1,000.00');
  await expect(page.locator(CHANGE(3))).toHaveValue('700.00');

  await button(page, 'Clear Trades').click();
  await page.locator('button[title="IRA"]').click();
  await expect(page.locator(CHANGE(1))).toHaveValue('-50.00');
});

test('saying no to Clear Trades keeps every trade', async ({ page }) => {
  await load(page, { holdings: [h('VTI', -1000), h('VOO', 0)] });
  page.removeAllListeners('dialog');
  page.on('dialog', d => d.dismiss());
  await button(page, 'Clear Trades').click();
  await expect(page.locator(CHANGE(1))).toHaveValue('-1,000.00');
  await setNum(page, CHANGE(1), '0');
  await expect(button(page, 'Clear Trades')).toBeDisabled();
});
