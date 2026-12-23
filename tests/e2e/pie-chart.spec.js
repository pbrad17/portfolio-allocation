import { test, expect } from '@playwright/test';
import { boot, dropFiles, enterTicker, sessionJson, setNum, TICKER, QTY } from './helpers.js';
import { STYLE_TO_CATEGORY } from '../../src/data/styleMapping.js';

// Extruded walls are filled with a darkened rgb() string; top faces keep the
// palette's hex. That is enough to tell them apart in the rendered SVG.
const walls = page => page.locator('#summary-pie-chart svg path[fill^="rgb"]');
const tops = page => page.locator('#summary-pie-chart svg path[fill^="#"]');

async function addHolding(page, row, ticker, qty) {
  if (row > 1) await page.locator('button:has-text("+ Add Holding")').last().click();
  await enterTicker(page, TICKER(row), ticker);
  await setNum(page, QTY(row), String(qty));
}

test.describe('summary pie chart', () => {
  // REGRESSION: a single 100% slice used to render with no side wall at all —
  // its start and end angle normalize to the same value, so the old
  // wrap-around branch produced nothing and the pie looked flat.
  test('a single 100% slice still renders its 3D wall', async ({ page }) => {
    await boot(page, { quotes: {} });
    await page.click('nav button:has-text("Accounts")');
    await addHolding(page, 1, 'VTI', 1000);

    await page.click('button:has-text("Summary")');
    await expect(page.locator('#summary-pie-chart svg')).toBeVisible();
    await expect(tops(page)).toHaveCount(1);
    expect(await walls(page).count()).toBeGreaterThan(0);
  });

  test('renders one top face per category and walls only for the front rim', async ({ page }) => {
    await boot(page, { quotes: {} });
    await page.click('nav button:has-text("Accounts")');
    await addHolding(page, 1, 'VTI', 1000);    // Domestic
    await addHolding(page, 2, 'VXUS', 1000);   // Foreign
    await addHolding(page, 3, 'VTEB', 1000);   // Municipal Bonds
    await addHolding(page, 4, 'BND', 1000);    // Investment Grade

    await page.click('button:has-text("Summary")');
    const topCount = await tops(page).count();
    const wallCount = await walls(page).count();
    expect(topCount).toBeGreaterThanOrEqual(4);
    // Only the front half of the rim is extruded, so there must be fewer
    // walls than slices — the old code drew a wall for back-facing slices too
    expect(wallCount).toBeGreaterThan(0);
    expect(wallCount).toBeLessThanOrEqual(topCount);
  });

  test('no path contains a NaN coordinate', async ({ page }) => {
    await boot(page, { quotes: {} });
    await page.click('nav button:has-text("Accounts")');
    await addHolding(page, 1, 'VTI', 1000);
    await addHolding(page, 2, 'BND', 1);   // a very thin slice

    await page.click('button:has-text("Summary")');
    const ds = await page.locator('#summary-pie-chart svg path').evaluateAll(
      els => els.map(e => e.getAttribute('d'))
    );
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) expect(d).not.toMatch(/NaN|Infinity|undefined/);
  });

  test('every asset class gets a whole label, biggest first', async ({ page }) => {
    await boot(page, { quotes: {} });
    // One style per category, each about a quarter smaller than the last
    const styles = Object.values(Object.fromEntries(Object.entries(STYLE_TO_CATEGORY).map(([s, c]) => [c, s])));
    const holdings = styles.map((style, i) => ({
      ticker: `ZZ${i}`, securityName: `Made Up ${i}`, style, quantity: Math.round(100000 * 0.72 ** i) + 150,
      price: 1, costBasis: 0, acquiredDate: '', proposedChange: 0,
    }));
    await dropFiles(page, [{ name: 's.json', mime: 'application/json', content: sessionJson({ accounts: [{ id: 1, name: 'A', managed: true, holdings }] }) }]);
    await page.click('nav button:has-text("Summary")');
    await expect(tops(page).nth(10)).toBeVisible();

    const { labels, cut } = await page.locator('#summary-pie-chart svg').evaluate(svg => {
      const frame = svg.viewBox.baseVal;
      const texts = [...svg.querySelectorAll('text')];
      return {
        labels: [...svg.querySelectorAll('g')].map(g => parseFloat(g.textContent.match(/([\d.]+)%$/)[1])),
        cut: texts.filter(el => {
          const b = el.getBBox();
          return b.x < frame.x || b.y < frame.y || b.x + b.width > frame.x + frame.width || b.y + b.height > frame.y + frame.height;
        }).map(el => el.textContent),
      };
    });
    expect(labels).toHaveLength(await tops(page).count());
    expect(labels).toEqual([...labels].sort((a, b) => b - a));
    expect(cut).toEqual([]);
  });

  test('visual check', async ({ page }, testInfo) => {
    await boot(page, { quotes: {} });
    await page.click('nav button:has-text("Accounts")');
    await addHolding(page, 1, 'VTI', 1200);
    await addHolding(page, 2, 'VXUS', 800);
    await addHolding(page, 3, 'VWO', 400);
    await addHolding(page, 4, 'VTEB', 900);
    await addHolding(page, 5, 'BND', 700);
    await addHolding(page, 6, 'VNQ', 300);

    await page.click('button:has-text("Summary")');
    await page.waitForTimeout(400);
    const shot = await page.locator('#summary-pie-chart').screenshot();
    await testInfo.attach('pie-chart', { body: shot, contentType: 'image/png' });
    expect(shot.length).toBeGreaterThan(1000);
  });
});
