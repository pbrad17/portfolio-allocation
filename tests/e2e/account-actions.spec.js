import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson, setNum, TICKER, CHANGE, QTY, ROW } from './helpers.js';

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

const dialog = page => page.getByRole('dialog', { name: 'Book Trades' });
const tickers = page => page.locator('table tbody tr td:nth-child(2) input').evaluateAll(els => els.map(e => e.value));

test('Book Trades moves shares and cash as filled, keeps unplaced trades, and can be undone', async ({ page }) => {
  await load(page, { sweepToCash: true, holdings: [h('$$$$', 800), h('VTI', -1000), h('VOO', -500), h('BND', 700)] });
  await button(page, 'Book Trades').click();
  await expect(dialog(page)).toContainText('Position removed');
  await setNum(page, '[aria-label="VOO quantity"]', '4');
  await setNum(page, '[aria-label="VOO price"]', '101');
  await page.getByLabel('BND was placed').uncheck();
  await button(page, 'Book 2 Trades').click();
  await expect(dialog(page)).toHaveCount(0);

  await expect.poll(() => tickers(page)).toEqual(['$$$$', 'VOO', 'BND']);
  await expect(page.locator(QTY(1))).toHaveValue('2,404.00');
  await expect(page.locator(CHANGE(1))).toHaveValue('-700.00');
  await expect(page.locator(QTY(2))).toHaveValue('96.00');
  await expect(page.locator(CHANGE(2))).toHaveValue('');
  await expect(page.locator(CHANGE(3))).toHaveValue('700.00');

  await button(page, 'Undo Booking').click();
  await expect.poll(() => tickers(page)).toEqual(['$$$$', 'VTI', 'VOO', 'BND']);
  await expect(page.locator(QTY(1))).toHaveValue('100.00');
  await expect(page.locator(CHANGE(2))).toHaveValue('-1,000.00');
  await expect(button(page, 'Undo Booking')).toHaveCount(0);
});

test('Book Trades adds a missing cash row, still offers undo, and refuses more shares than are held', async ({ page }) => {
  await load(page, { holdings: [h('VTI', -300)] });
  await button(page, 'Book Trades').click();
  await setNum(page, '[aria-label="VTI quantity"]', '101');
  await expect(dialog(page)).toContainText('Only 100.00 held');
  await expect(button(page, 'Book 1 Trade')).toBeDisabled();
  await setNum(page, '[aria-label="VTI quantity"]', '3');
  await button(page, 'Book 1 Trade').click();
  await expect.poll(() => tickers(page)).toEqual(['$$$$', 'VTI']);
  await expect(page.locator(QTY(1))).toHaveValue('30.00');
  await expect(button(page, 'Undo Booking')).toBeVisible();
  // Once something else is edited, undoing would lose it
  await setNum(page, QTY(2), '8');
  await expect(button(page, 'Undo Booking')).toHaveCount(0);
  await expect(button(page, 'Book Trades')).toBeDisabled();
});

test('Book Trades adds a buy typed on a new row to the position already held', async ({ page }) => {
  await load(page, { holdings: [h('$$$$', 0), h('VTI', 0), { ...h('VTI', 200), quantity: 0 }] });
  await button(page, 'Book Trades').click();
  await expect(dialog(page)).toContainText('Added to the 100.00 held');
  await button(page, 'Book 1 Trade').click();
  await expect.poll(() => tickers(page)).toEqual(['$$$$', 'VTI']);
  await expect(page.locator(QTY(2))).toHaveValue('120.00');
  await button(page, 'Undo Booking').click();
  await expect.poll(() => tickers(page)).toEqual(['$$$$', 'VTI', 'VTI']);
});
