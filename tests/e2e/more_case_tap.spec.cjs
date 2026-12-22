/* Phone More sheet: the "Case" row opens the case list on ONE tap, and the list shows above the sheet. The list was put
   in <body>, behind the modal sheet, so a tap seemed to do nothing (owner, 2026-12-20: "it doesn't open on single click");
   a hidden "Case" word also took 35px on the left. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2971;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, hasTouch: true });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

async function openMore(page) {
  await page.setViewportSize({ width: 412, height: 860 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  const more = page.locator('button.ui2-tab', { hasText: /^More$/ }).first();
  await expect(more).toBeVisible();
  await page.waitForTimeout(500);
  await more.tap();
  await expect(page.locator('#ui2Sheet')).toHaveJSProperty('open', true);
}

for (const [name, at] of [
  ['the word Case (left edge)', 0.06],
  ['the middle', 0.5],
  ['the right edge', 0.94],
])
  test(`one tap on ${name} of the Case row opens the case list`, async ({ page }) => {
    await openMore(page);
    const box = await page.locator('#ui2Sheet .ui2-case').boundingBox();
    await page.touchscreen.tap(box.x + box.width * at, box.y + box.height / 2);
    await expect(page.locator('.case-pop')).toBeVisible();
    // really on top: the sheet is above the page, so a list left in <body> opens hidden behind it
    const top = await page.evaluate(() => {
      const r = document.querySelector('.case-pop').getBoundingClientRect();
      const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!e?.closest('.case-pop');
    });
    expect(top).toBe(true);
  });

test('the Case row has no dead strip: the case select covers all of it', async ({ page }) => {
  await openMore(page);
  const r = await page.evaluate(() => {
    const t = document.querySelector('#ui2Sheet .ui2-case').getBoundingClientRect();
    const s = document.querySelector('#ui2Sheet .ui2-case select').getBoundingClientRect();
    return { left: Math.round(s.left - t.left), right: Math.round(t.right - s.right) };
  });
  expect(r.left).toBeLessThanOrEqual(1);
  expect(r.right).toBeLessThanOrEqual(1);
});
