/* To DM today: add a person from the ··· menu, see them in the tab, take them off. Nothing is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 641;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

for (const width of [390, 1280])
  test(`To DM today at ${width}px`, async ({ page }) => {
    for (const [name, phone] of [
      ['Today One', '03001118001'],
      ['Today Two', '03001118002'],
    ])
      await api(port, '/donors', { action: 'add', name, phone });
    await api(port, '/donors', { action: 'today_clear' });
    await page.setViewportSize({ width, height: width < 900 ? 800 : 900 });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    page.on('dialog', (d) => d.accept());
    await page.goto('/new#/donors/all');
    const row = page.locator('.donor-row', { hasText: 'Today One' });
    await row.locator('summary').click();
    await row.getByRole('button', { name: 'Add to To DM today' }).click();
    await expect
      .poll(async () => (await api(port, '/donors?tab=today')).items.map((d) => d.name))
      .toEqual(['Today One']);
    await page.goto('/new#/donors/today');
    await expect(page.locator('.donor-row')).toHaveCount(1);
    await expect(page.locator('#donorSendImportant')).toHaveText('DM 1 person');
    await expect(page.locator('#donorSendAll')).toBeHidden();
    if (width < 900) {
      // Like Top: on a phone the chip is hidden and the ··· menu does it.
      await page.locator('.donor-row summary').click();
      await page.getByRole('button', { name: 'Take off To DM today' }).click();
    } else {
      await page.locator('.donor-row').hover();
      await page.locator('.donor-row .donor-top-chip').click();
    }
    await expect(page.locator('.donor-row')).toHaveCount(0);
    await expect(page.locator('#donorSendImportant')).toBeDisabled();
  });
