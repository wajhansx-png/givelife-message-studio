/* Desktop: Settings and the More sheet leave the left menu showing beside them. A tap on Donors (or any menu item) there
   closes the sheet and opens the page; it used to only close the sheet, so Donors looked "not clickable". Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2951;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const tab = (page, name) =>
  page.locator('button.ui2-tab', { hasText: new RegExp('^' + name + '$') }).first();
async function tap(page, name) {
  const b = await tab(page, name).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); // a real click at the button's place
}
async function start(page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(tab(page, 'Donors')).toBeVisible();
  await page.waitForTimeout(500);
}

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
])
  for (const from of ['Settings', 'More'])
    test(`${width}px: with ${from} open, a tap on Donors opens Donors and Back goes home`, async ({
      page,
    }) => {
      await start(page, width, height);
      await tap(page, from);
      await expect(page.locator('dialog[open]:not(#donorsPage)').first()).toBeVisible();
      await tap(page, 'Donors');
      await expect(page.locator('#donorsPage')).toHaveJSProperty('open', true);
      await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
      await expect(page.locator('#set')).not.toHaveJSProperty('open', true);
      await expect(page.locator('dialog.ui2-sheet[open]')).toHaveCount(0);
      // Back is one step: straight home, not back into the sheet
      await page.goBack();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    });

test('a tap on an empty spot of the menu strip does nothing (Settings stays, no page opens)', async ({
  page,
}) => {
  await start(page);
  await tap(page, 'Settings');
  await expect(page.locator('#set')).toHaveJSProperty('open', true);
  await page.mouse.click(100, 650); // between Notes and Settings: no menu button there
  await page.waitForTimeout(500);
  await expect(page.locator('#set')).toHaveJSProperty('open', true);
  await expect(page.locator('#donorsPage')).not.toHaveJSProperty('open', true);
});
