/* Phone More sheet: Switch case opens the list of cases on ONE tap, wherever it is tapped, and the list is on top
   (owner, 2026-12-20: "it doesn't open on single click"). Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2971;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, hasTouch: true });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

for (const [name, at] of [
  ['left edge', 0.06],
  ['middle', 0.5],
  ['right edge', 0.94],
])
  test(`one tap on the ${name} of Switch case opens the list of cases`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 860 });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    const more = page.locator('button.ui2-tab', { hasText: /^More$/ }).first();
    await expect(more).toBeVisible();
    await page.waitForTimeout(500);
    await more.tap();
    const tile = page.locator('#ui2Sheet button', { hasText: 'Switch case' });
    await expect(tile).toBeVisible();
    const box = await tile.boundingBox();
    await page.touchscreen.tap(box.x + box.width * at, box.y + box.height / 2);
    await expect(page.locator('#suTitle')).toHaveText('Cases');
    await expect(page.locator('#ui2Sheet')).toBeHidden();
    await expect(page.locator('.su-cs').first()).toBeVisible(); // the list comes a moment after its title
    const top = await page.evaluate(() => {
      const r = document.querySelector('.su-cs').getBoundingClientRect();
      return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#suPage');
    });
    expect(top).toBe(true);
  });
