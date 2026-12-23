import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson, setNum, ROW, STYLE, QTY, CHANGE } from './helpers.js';

const h = (ticker, quantity, price, extra = {}) => ({
  ticker, securityName: `${ticker} Fund`, style: 'Domestic Large Blend', quantity, price,
  costBasis: 0, acquiredDate: '', proposedChange: 0, ...extra,
});
const load = async (page, account) => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json',
    content: sessionJson({ accounts: [{ id: 1, name: 'Trust', managed: true, ...account }] }) }]);
  await page.click('nav button:has-text("Accounts")');
};
const sellAll = (page, n) => page.locator(ROW(n)).getByRole('button', { name: /^Sell all/ });

test('Sell all proposes the full value as a sell, sweeps to cash, and undoes', async ({ page }) => {
  await load(page, { sweepToCash: true, holdings: [
    h('$$$$', 500, 1, { style: 'Cash' }), h('VTI', 10.123, 33.337), h('VOO', 0, 50),
  ] });
  await expect(sellAll(page, 1)).toHaveCount(0); // cash is not sold
  await expect(sellAll(page, 3)).toBeDisabled(); // nothing to sell

  await setNum(page, CHANGE(2), '-5');
  await sellAll(page, 2).click();
  await expect(page.locator(CHANGE(2))).toHaveValue('-337.47');
  await expect(page.locator(`${ROW(2)} td:nth-child(11)`)).toHaveText('$0');
  await expect(page.locator(CHANGE(1))).toHaveValue('337.47');
  await expect(sellAll(page, 2)).toHaveAttribute('aria-pressed', 'true');

  await page.click('nav button:has-text("Trades")');
  await expect(page.locator('tr', { hasText: 'VTI' }).first()).toContainText('10.12');

  await page.click('nav button:has-text("Accounts")');
  await sellAll(page, 2).click();
  await expect(page.locator(CHANGE(2))).toHaveValue('');
  await expect(page.locator(CHANGE(1))).toHaveValue('');
});

test('a changed position is no longer a full sell until Sell all is clicked again', async ({ page }) => {
  await load(page, { holdings: [h('VTI', 100, 10)] });
  await sellAll(page, 1).click();
  await setNum(page, QTY(1), '120');
  await expect(sellAll(page, 1)).toHaveAttribute('aria-pressed', 'false');
  await sellAll(page, 1).click();
  await expect(page.locator(CHANGE(1))).toHaveValue('-1,200.00');
});

test('a large account shows every row, and each style list opens in full', async ({ page }) => {
  await load(page, { holdings: Array.from({ length: 80 }, (_, i) => h(`T${i}`, 1, 1)) });
  await expect(page.locator('table tbody tr')).toHaveCount(80);
  await expect(page.locator(STYLE(80))).toHaveValue('Domestic Large Blend');
  await page.locator(STYLE(80)).focus();
  await expect(page.locator(`${STYLE(80)} option`, { hasText: 'Real Estate' })).toHaveCount(1);
  await page.selectOption(STYLE(80), 'Real Estate');
  await expect(page.locator(STYLE(80))).toHaveValue('Real Estate');
});
