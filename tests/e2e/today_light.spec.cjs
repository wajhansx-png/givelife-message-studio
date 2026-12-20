/* A donor picked for To DM today shows a lighter row in the other tabs, so the owner sees who is picked. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2931;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

for (const [width, height] of [
  [1440, 900],
  [390, 800],
])
  test(`${width}px: the Today button lights the row in All, and not in the To DM today tab`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors/all');
    const rows = page.locator('#donorRows .donor-row');
    await expect(rows.first()).toBeVisible();
    const bg = (i) => rows.nth(i).evaluate((e) => getComputedStyle(e).backgroundColor);
    const plain = await bg(1);
    await rows.nth(0).locator('.donor-today').click({ force: true });
    await expect(rows.nth(0)).toHaveAttribute('data-today', 'true');
    await expect.poll(() => bg(0)).not.toBe(plain);
    expect(await bg(1)).toBe(plain); // the others stay as they were
    // taking it off puts the row back
    await rows.nth(0).locator('.donor-today').click({ force: true });
    await expect(rows.nth(0)).toHaveAttribute('data-today', 'false');
    await expect.poll(() => bg(0)).toBe(plain);
    // after a reload the picked donor is still lit (the server keeps it)
    await rows.nth(0).locator('.donor-today').click({ force: true });
    await expect.poll(async () => (await api(port, '/donors?tab=today')).items.length).toBe(1);
    await page.reload();
    await expect(rows.first()).toBeVisible();
    await expect(page.locator('#donorRows .donor-row[data-today="true"]')).toHaveCount(1);
    // in the To DM today tab everyone is picked: no light row there
    await page.goto('/new#/donors/today');
    await expect(rows.first()).toBeVisible();
    expect(await bg(0)).not.toBe('rgb(58, 58, 60)');
    await api(port, '/donors', { action: 'today_clear' });
  });
