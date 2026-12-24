import { test, expect } from '@playwright/test';
import { boot, dropFiles, CSV_A, TICKER } from './helpers.js';

// Publishing an update removes the old version's files, so a page left open
// cannot download any more of the app.
const publishUpdate = page => page.route(/\/(utils\/(csv|excel)|assets\/(csv|excel)-[^/]*)\.js/, r => r.fulfill({ status: 404, body: '' }));

test('a CSV still imports on a page left open while the app was updated', async ({ page }) => {
  const { dialogs } = await boot(page);
  await publishUpdate(page);
  await dropFiles(page, [{ name: 'schwab.csv', mime: 'text/csv', content: CSV_A }]);
  await page.click('nav button:has-text("Accounts")');
  await expect(page.locator(TICKER(1))).toHaveValue('VTI');
  expect(dialogs).toEqual([]);
});

test('an Excel file that cannot be read for that reason says to refresh, not that it has no holdings', async ({ page }) => {
  const { dialogs } = await boot(page);
  await publishUpdate(page);
  await dropFiles(page, [{ name: 'schwab.xlsx', content: 'x' }]);
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toContain('updated since you opened this page');
  expect(dialogs[0]).not.toContain('No holdings found');
});
