import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

const heads = async (page, nth = 0) => (await page.locator('table').nth(nth).locator('thead th').allInnerTexts()).map(t => t.trim());
const item = (page, label) => page.locator('[data-reorder]').filter({ hasText: label });
const load = async page => {
  await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson() }]);
};

for (const { tab, first, dragged, target, before, after } of [
  { tab: 'Summary', first: 'Category', dragged: 'Target %', target: 'Portfolio $',
    before: ['Category', 'Portfolio $', 'Portfolio %'], after: ['Category', 'Target %', 'Portfolio $'] },
  { tab: 'Capitalization', first: 'Style', dragged: 'Difference %', target: 'Current $',
    before: ['Style', 'Current $', 'Current %'], after: ['Style', 'Difference %', 'Current $'] },
]) {
  test(`${tab} columns can be dragged into order, and the buttons still work`, async ({ page }) => {
    await load(page);
    await page.click(`nav button:has-text("${tab}")`);
    expect((await heads(page)).slice(0, 3)).toEqual(before);
    await page.click('button:has-text("Columns")');
    await item(page, dragged).dragTo(item(page, target));
    expect((await heads(page)).slice(0, 3)).toEqual(after);
    // and back down again, past the column it now sits above
    await item(page, dragged).getByTitle('Move Down').click();
    expect((await heads(page)).slice(0, 3)).toEqual([first, target, dragged]);
    await page.reload();
    await page.click(`nav button:has-text("${tab}")`);
    expect((await heads(page)).slice(0, 3)).toEqual([first, target, dragged]);
    await page.click('button:has-text("Columns")');
    await page.click('button:has-text("Reset")');
    expect((await heads(page)).slice(0, 3)).toEqual(before);
  });
}

test('PDF sections and Capitalization columns can be dragged, and the report still builds', async ({ page }) => {
  await load(page);
  await page.click('nav button:has-text("PDF Report")');
  const list = label => page.locator(`xpath=//p[contains(text(),"${label}")]/following-sibling::div[1]`).locator('[data-reorder]');
  const labels = async l => (await list(l).allInnerTexts()).map(t => t.split('\n')[0].trim());
  await page.setViewportSize({ width: 1280, height: 1600 }); // a scroll mid-press cancels the drag
  await list('Reorder Sections').filter({ hasText: 'Accounts' }).dragTo(list('Reorder Sections').filter({ hasText: 'Summary' }));
  expect((await labels('Reorder Sections'))[0]).toBe('Accounts');
  await list('Capitalization Page').filter({ hasText: 'Target %' }).dragTo(list('Capitalization Page').filter({ hasText: 'Current $' }));
  expect((await labels('Capitalization Page')).slice(0, 2)).toEqual(['Target %', 'Current $']);
  await list('Accounts Pages').filter({ hasText: 'Mkt Value' }).dragTo(list('Accounts Pages').filter({ hasText: 'Ticker' }));
  await list('Positions Page').filter({ hasText: 'Location' }).dragTo(list('Positions Page').filter({ hasText: 'Security' }));
  await page.reload();
  await page.click('nav button:has-text("PDF Report")');
  expect((await labels('Capitalization Page')).slice(0, 2)).toEqual(['Target %', 'Current $']);
  expect((await labels('Accounts Pages')).slice(0, 3)).toEqual(['Mkt Value', 'Ticker', 'Security']);
  expect((await labels('Positions Page')).slice(0, 3)).toEqual(['Ticker', 'Location', 'Security']);
  // one switch for a column covers both pages, and columns that always print cannot be turned off
  await list('Accounts Pages').filter({ hasText: 'Price' }).locator('input').uncheck();
  await expect(list('Positions Page').filter({ hasText: 'Price' }).locator('input')).not.toBeChecked();
  await expect(list('Accounts Pages').filter({ hasText: 'Style' }).locator('input')).toBeDisabled();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download/ }).click();
  await download;
});

test('Capitalization shows Combined first and keeps a few columns close together', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bp-cap-columns', JSON.stringify({ hidden: ['changeDollar', 'postDollar', 'postPct'] })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await load(page);
  await page.click('nav button:has-text("Capitalization")');
  expect(await page.locator('h3').allInnerTexts()).toEqual(['Combined Equity', 'U.S. Equity', 'International Equity']);
  for (const table of await page.locator('table').all()) expect((await table.boundingBox()).width).toBeLessThan(650);
});
