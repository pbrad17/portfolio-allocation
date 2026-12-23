import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { boot, dropFiles, pdfText, sessionJson, ROW } from './helpers.js';

const h = (ticker, over = {}) => ({
  ticker, securityName: `${ticker} Fund`, style: 'Cash', quantity: 1000, price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});
const load = (page, accounts) => dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts }) }]);
const tab = (page, name) => page.click(`nav button:has-text("${name}")`);
const note = (page, ticker) => page.getByRole('textbox', { name: `Note for ${ticker}` });
const aside = page => page.getByRole('table', { name: 'Set Aside' }).locator('tbody tr');
async function save(page) {
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  return readFile(await (await download).path(), 'utf8');
}

test('a note typed on Accounts shows on Trades and Notes, and is saved', async ({ page }) => {
  await boot(page);
  await load(page, [{ id: 1, name: 'Joint', managed: true, holdings: [h('VTI', { proposedChange: -500 }), h('VOO')] }]);
  await tab(page, 'Accounts');
  await expect(note(page, 'VTI')).toHaveCount(0);
  await page.locator(`${ROW(1)} button[title^="Add a note"]`).click();
  await expect(note(page, 'VTI')).toBeFocused();
  await page.keyboard.type('Trimming tech exposure');
  await tab(page, 'Trades');
  await expect(page.locator('table')).toContainText('Trimming tech exposure');
  await tab(page, 'Notes');
  await expect(page.locator('table tbody tr')).toHaveCount(1);
  await expect(page.locator('table tbody tr')).toContainText('Joint');
  await note(page, 'VTI').fill('Trimming');

  const saved = await save(page); // while still typing
  expect(JSON.parse(saved).accounts[0].holdings.map(x => x.note)).toEqual(['Trimming', undefined]);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: saved }]);
  await expect(note(page, 'VTI')).toHaveValue('Trimming');

  await note(page, 'VTI').fill('');
  await page.getByRole('heading', { name: 'Notes' }).click();
  await expect(page.getByText('No notes yet')).toBeVisible();
});

test('the Set Aside table takes notes and can be put in order, which is saved', async ({ page }) => {
  await boot(page);
  await load(page, [
    { id: 1, name: 'His IRA', managed: true, holdings: [h('VTI'), h('SWTXX', { excluded: true })] },
    { id: 2, name: 'Joint', managed: true, holdings: [h('SNSXX', { excluded: true })] },
    { id: 3, name: 'Her IRA', managed: true, holdings: [h('SWTXX', { excluded: true })] },
  ]);
  await tab(page, 'Summary');
  await expect(aside(page)).toHaveText([/SWTXX.*His/, /SNSXX/, /SWTXX.*Her/]);
  await note(page, 'SNSXX').fill('Vacation Fund');
  await aside(page).nth(2).getByTitle('Move Up').click();
  await expect(aside(page)).toHaveText([/SWTXX.*His/, /SWTXX.*Her/, /SNSXX/]);
  await expect(note(page, 'SNSXX')).toHaveValue('Vacation Fund');
  await aside(page).nth(0).evaluate(row => row.scrollIntoView({ block: 'center' })); // both rows on screen
  await aside(page).nth(2).locator('td').first().dragTo(aside(page).nth(0).locator('td').first());
  await expect(aside(page)).toHaveText([/SNSXX/, /SWTXX.*His/, /SWTXX.*Her/]);

  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: await save(page) }]);
  await expect(aside(page)).toHaveText([/SNSXX/, /SWTXX.*His/, /SWTXX.*Her/]);
});

test('only notes marked Show in PDF are printed', async ({ page }) => {
  const { dialogs } = await boot(page);
  await load(page, [{ id: 1, name: 'Joint', managed: true, holdings: [
    h('VTI', { proposedChange: -500, note: 'SecretLogic' }), h('VOO', { proposedChange: 200, note: 'PublicLogic', noteInPdf: true }),
    h('SNSXX', { excluded: true, note: 'VacationFund' }), h('SWTXX', { excluded: true, note: 'SecretAside' }),
  ] }]);
  await tab(page, 'Notes');
  await page.locator('tr', { hasText: 'SNSXX' }).getByRole('checkbox', { name: 'Show in PDF' }).check();
  await tab(page, 'PDF Report');
  await page.locator('label').filter({ hasText: /^Trades/ }).locator('input').first().check();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download/ }).click()]);
  const text = pdfText(await readFile(await download.path()));
  expect(dialogs.join()).not.toContain('PDF report failed');
  expect(text).not.toContain('Secret');
  expect(text.match(/VacationFund/g).length).toBeGreaterThanOrEqual(3); // Summary, Positions, account page
  expect(text.match(/PublicLogic/g)).toHaveLength(2); // account page and Trades
});

test('holdings without a purchase date can be treated as long-term', async ({ page }) => {
  await boot(page);
  await load(page, [{ id: 1, name: 'Joint', managed: true, taxStatus: 'taxable', holdings: [h('VTI', { costBasis: 400, proposedChange: -1000 })] }]);
  await tab(page, 'Summary');
  await expect(page.getByText('$600 unknown term')).toBeVisible();
  await tab(page, 'Assumptions');
  await page.getByRole('checkbox', { name: 'Treat Holdings Without a Purchase Date as Long-Term' }).check();
  await tab(page, 'Summary');
  await expect(page.getByText('$600 long-term, all assumed')).toBeVisible();
  await tab(page, 'Trades');
  await expect(page.getByText('$600 LT*')).toBeVisible();
  await expect(page.getByText('* Assumed long-term')).toBeVisible();
  expect(JSON.parse(await save(page)).assumptions.assumeLongTerm).toBe(true);
});
