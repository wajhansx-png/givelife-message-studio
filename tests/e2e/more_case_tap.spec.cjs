/* The case line is the one door to the case page: it opens on ONE tap, wherever it is tapped, and the page is on top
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
  test(`one tap on the ${name} of the case line opens the case page`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 860 });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    const line = page.locator('#ui2SetupCase');
    await expect(line).toBeVisible();
    await page.waitForTimeout(500);
    const box = await line.boundingBox();
    await page.touchscreen.tap(box.x + box.width * at, box.y + box.height / 2);
    await expect(page.locator('#suPage[data-at="home"]')).toBeVisible();
    await expect(page.locator('#suGo')).toBeVisible();
    const top = await page.evaluate(
      () => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#suPage'),
    );
    expect(top).toBe(true);
  });
