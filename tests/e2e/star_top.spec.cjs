/* The star adds a donor to Top donors, last, in the order they were starred (owner, 2026-12-17): star one = it is 1st,
   star another = it is 2nd. Starred again, the donor leaves Top donors and Important. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2901;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
const NAMES = ['Star Aamir', 'Star Bilal', 'Star Chand'];
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (const [i, name] of NAMES.entries())
    await api(port, '/donors', { action: 'add', name, phone: '03005570' + String(100 + i) });
});
test.afterAll(() => server?.kill());
const top = async () =>
  (await api(port, '/donors?tab=top')).items
    .map((d) => d.name)
    .filter((n) => n.startsWith('Star '));
const star = (page, name) =>
  page.locator('#donorRows .donor-row', { hasText: name }).first().locator('.donor-star');

for (const [w, h] of [
  [386, 641],
  [1440, 900],
])
  test(`the star adds to Top donors in the order it is tapped, and again takes them off at ${w}`, async ({
    page,
  }) => {
    // each size starts clean
    for (const d of (await api(port, '/donors?tab=all')).items)
      if (d.important)
        await api(port, '/donors', {
          action: 'update',
          id: d.id,
          important: false,
          top_donor: false,
        });
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors/all');
    await expect(star(page, 'Star Aamir')).toBeVisible();
    // Chand first, then Aamir, then Bilal
    for (const name of ['Star Chand', 'Star Aamir', 'Star Bilal']) {
      await star(page, name).click();
      await expect(star(page, name)).toHaveAttribute('aria-pressed', 'true');
    }
    await expect.poll(top).toEqual(['Star Chand', 'Star Aamir', 'Star Bilal']);
    const imp = (await api(port, '/donors?tab=important')).items.map((d) => d.name);
    for (const name of NAMES) expect(imp).toContain(name);
    // the Top tab shows them in that order, numbered 1, 2, 3
    await page.locator('#donorsPage .donor-tabs [data-tab="top"]').click();
    const rows = page.locator('#donorRows .donor-row .donor-name');
    await expect(rows.first()).toHaveText('Star Chand');
    await expect(rows.first()).toHaveAttribute('data-rank', '1');
    // starred again: out of Top donors and Important
    await star(page, 'Star Aamir').click();
    await expect.poll(top).toEqual(['Star Chand', 'Star Bilal']);
    expect((await api(port, '/donors?tab=important')).items.map((d) => d.name)).not.toContain(
      'Star Aamir',
    );
  });
