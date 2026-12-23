import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { test, expect } from '@playwright/test';
import { boot, dropFiles, sessionJson } from './helpers.js';

/** The words printed in a PDF: its text is hex strings in compressed streams. */
function pdfText(buffer) {
  const raw = buffer.toString('latin1');
  return [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map(m => {
    let page;
    try { page = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return ''; }
    return [...page.matchAll(/\[(.*?)\] TJ/g)]
      .map(t => [...t[1].matchAll(/<([0-9a-f]+)>/gi)].map(x => Buffer.from(x[1], 'hex').toString('latin1')).join(''))
      .join('\n');
  }).join('\n');
}

const h = (ticker, securityName, quantity, over = {}) => ({
  ticker, securityName, style: 'Other Equity', quantity, price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0, ...over,
});

test('account pages list holdings that have no ticker', async ({ page }) => {
  const { dialogs } = await boot(page);
  await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [
    { id: 1, name: 'Joint', managed: true, holdings: [h('VTI', 'Total Stock', 1000), h('', 'Private Note', 7000), h('', '', 2000), h('', '', 0)] },
    { id: 2, name: 'Notes Only', managed: true, holdings: [h('', 'Family Loan', 4000)] },
  ] }) }]);
  await page.click('nav button:has-text("PDF Report")');
  const section = name => page.locator('label').filter({ hasText: new RegExp(`^${name}`) }).locator('input').first();
  for (const other of ['Summary', 'Capitalization', 'Positions']) await section(other).uncheck();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download/ }).click()]);
  const text = pdfText(await readFile(await download.path()));
  expect(dialogs.join()).not.toContain('PDF report failed');
  expect(text).toContain('Total Stock');
  for (const words of ['Private Note', '$7,000', '$2,000', 'Notes Only', 'Family Loan']) expect(text).toContain(words);
  expect(text.match(/Unnamed Holding/g)).toHaveLength(1); // the blank row stays out
});
