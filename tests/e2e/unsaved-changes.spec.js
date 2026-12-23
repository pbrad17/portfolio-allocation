import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { boot, dropFiles, enterTicker, sessionJson, TICKER, QTY } from './helpers.js';

const badge = page => page.locator('button', { hasText: /unsaved change/ });
const client = page => page.locator('input[placeholder="Enter client name..."]');

test('counts edits and clears on Ctrl+S, including the field still being typed', async ({ page }) => {
  await boot(page);
  await expect(badge(page)).toHaveCount(0);
  await client(page).pressSequentially('Sample Client');
  await expect(badge(page)).toHaveText('1 unsaved change');

  await page.click('nav button:has-text("Accounts")');
  await enterTicker(page, TICKER(1), 'VTI');
  await page.click(QTY(1));
  await page.fill(QTY(1), '42');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const saved = JSON.parse(await readFile(await dl.path(), 'utf8'));
  expect(saved.assumptions.clientName).toBe('Sample Client');
  expect(saved.accounts[0].holdings[0].quantity).toBe(42);
  await expect(badge(page)).toHaveCount(0);
  await page.waitForTimeout(900);
  await expect(badge(page)).toHaveCount(0);
});

test('a loaded session starts clean and a price refresh does not count', async ({ page }) => {
  await boot(page, { quotes: { VTI: { price: 321, name: 'Vanguard Total Stock Market ETF', date: '2026-07-30' } } });
  await dropFiles(page, [{ name: 's.json', content: sessionJson(), mime: 'application/json' }]);
  await page.click('button:has-text("Refresh Prices")');
  await expect(page.locator('text=$3,210').first()).toBeVisible();
  await page.waitForTimeout(900);
  await expect(badge(page)).toHaveCount(0);
});

test('leaving asks first only when there is something to lose', async ({ page }) => {
  const { dialogs } = await boot(page);
  await page.click('h1');
  await page.reload();
  expect(dialogs).toEqual([]);
  await client(page).pressSequentially('X');
  await page.reload();
  expect(dialogs).toHaveLength(1);
});

test('loading a session over unsaved work can be declined', async ({ page }) => {
  await boot(page);
  await client(page).pressSequentially('Keep Me');
  page.removeAllListeners('dialog');
  page.once('dialog', d => d.dismiss());
  await dropFiles(page, [{ name: 's.json', content: sessionJson(), mime: 'application/json' }]);
  await page.waitForTimeout(400);
  await expect(client(page)).toHaveValue('Keep Me');
});

test('no client data reaches browser storage', async ({ page }) => {
  await boot(page);
  await client(page).pressSequentially('Private Household');
  await expect(badge(page)).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain('Private Household');
});
