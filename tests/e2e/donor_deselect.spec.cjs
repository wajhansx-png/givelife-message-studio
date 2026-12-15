/* Deselect all on the Important, Top donors and Donated tabs: the same chip, one confirm, then the tab is empty.
   Fake WhatsApp only: nothing is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 623;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

async function seed() {
  for (const [name, phone] of [
    ['Deselect One', '03001119001'],
    ['Deselect Two', '03001119002'],
  ]) {
    const r = await api(port, '/donors', { action: 'add', name, phone });
    const id = r.donor.id;
    await api(port, '/donors', { action: 'update', id, important: true });
    await api(port, '/donors', { action: 'update', id, top_donor: true });
    await api(port, '/donors', { action: 'update', id, donated: true, amount: 1000 });
  }
}

for (const width of [390, 1280])
  test(`Top donors and Donated have Deselect all at ${width}px`, async ({ page }) => {
    await seed();
    await page.setViewportSize({ width, height: width < 900 ? 800 : 900 });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    page.on('dialog', (d) => d.accept());
    for (const [tab, flag] of [
      ['top', 'top_donor'],
      ['donated', 'donated'],
    ]) {
      await page.goto('/new#/donors/' + tab);
      await expect(page.locator('.donor-row').first()).toBeVisible();
      if (width < 600)
        await page.locator('#dpMore').click(); // phone: ⋯ in the header
      else if (width < 900) await page.locator('#donorNavMore > summary').click();
      else if (!(await page.locator('#ui2Options').evaluate((d) => d.open)))
        await page.locator('#ui2Options > summary').click(); // computer: the ⋯ menu in the title row
      const chip = page.locator('#donorDeselectAll');
      await expect(chip).toBeVisible();
      await expect(chip).toHaveText(/^Deselect all \d+$/);
      await expect(page.locator('#donorHideSent')).toBeHidden(); // the Important-only chip stays out
      const box = await chip.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(width < 900 ? 44 : 28);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      await chip.click();
      await expect
        .poll(async () => (await api(port, '/donors')).items.filter((d) => d[flag]).length)
        .toBe(0);
    }
    const left = (await api(port, '/donors')).items.filter((d) => d.important).length;
    expect(left).toBeGreaterThan(0); // Top donors off keeps the star
  });
test('Donated tab: unmarking one donor takes that row out of the tab at once', async ({ page }) => {
  await seed();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/donated');
  const rows = page.locator('.donor-row');
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  // Computer: the row has no status column; the name menu has the line Unmark donated.
  await rows.first().locator('.donor-identity').click();
  await rows.first().locator('.donor-menu-status').click();
  await expect(rows).toHaveCount(before - 1);
});

test('computer: Deselect is a visible tool in Top and Important, and every row has a Top button', async ({
  page,
}) => {
  await seed();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  page.on('dialog', (d) => d.accept());
  const tool = page.locator('#donorDeselectTool');
  await page.goto('/new#/donors/all');
  await expect(page.locator('.donor-row').first()).toBeVisible();
  await expect(page.locator('.donor-row .donor-top-btn').first()).toBeVisible(); // in every tab, not only on hover
  const row = await page.locator('.donor-row').first().boundingBox();
  const dm = await page.locator('.donor-row .donor-dm').first().boundingBox();
  const top = await page.locator('.donor-row .donor-top-btn').first().boundingBox();
  expect(dm.x).toBeGreaterThan(row.x + row.width * 0.25); // DM, Today and Top sit in the middle of the row
  expect(top.x + top.width).toBeLessThan(row.x + row.width * 0.85);
  await page.goto('/new#/donors/important');
  await expect(tool).toBeVisible();
  await expect(tool).toHaveAccessibleName(/^Deselect all \d+/);
  await page.goto('/new#/donors/top');
  await expect(tool).toBeVisible();
  const before = (await api(port, '/donors')).items.filter((d) => d.top_donor).length;
  expect(before).toBeGreaterThan(0);
  await tool.click();
  await expect
    .poll(async () => (await api(port, '/donors')).items.filter((d) => d.top_donor).length)
    .toBe(0);
  await expect(tool).toBeHidden(); // nothing left to deselect
  await page.goto('/new#/donors/all');
  const btn = page.locator('.donor-row .donor-top-btn').first();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await btn.click();
  await expect(page.locator('.donor-row .donor-top-btn').first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
