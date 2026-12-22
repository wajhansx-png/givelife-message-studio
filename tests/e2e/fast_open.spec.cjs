/* Opening is quick on a slow line (owner, 2026-12-22): app files stay on the phone until they change, and the Donors page
   shows the list this phone saw last while the fresh one is on its way (its DM buttons rest until then). */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');

const PORT = 4692;
const base = `http://127.0.0.1:${PORT}`;
test.use({ viewport: { width: 412, height: 683 }, hasTouch: true, isMobile: true });
let server;
test.beforeAll(async () => (server = await startOwnServer(PORT)));
test.afterAll(() => server?.kill());
test.beforeEach(({ page }) =>
  page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY),
);

test('every app file is linked with its fingerprint and kept; a wrong or missing one is asked again', async ({
  request,
}) => {
  for (const at of ['/new', '/giki']) {
    const html = await (await request.get(base + at)).text();
    const links = [...html.matchAll(/(?:src|href)="(\/[\w-]+\.(?:js|css)[^"]*)"/g)].map(
      (m) => m[1],
    );
    expect(links.length).toBeGreaterThan(20);
    for (const l of links) {
      expect(l).toMatch(/\?v=[0-9a-f]{16}$/);
      const r = await request.get(base + l);
      expect(r.status(), l).toBe(200);
      expect(r.headers()['cache-control'], l).toContain('immutable');
    }
  }
  for (const l of ['/app.js', '/app.js?v=0000000000000000', '/new-ui.css?v=1'])
    expect((await request.get(base + l)).headers()['cache-control']).toBe('no-cache');
  expect((await request.get(base + '/new')).headers()['cache-control']).toBe('no-cache');
});

test('Donors: the last list shows at once, DM rests until the fresh list is here', async ({
  page,
}) => {
  let hold = null;
  await page.route(
    (u) => u.pathname === '/donors',
    async (r) => {
      if (hold) await hold;
      await r.continue().catch(() => {});
    },
  );
  let go;
  hold = new Promise((z) => (go = z));
  await page.goto(base + '/new#/donors');
  // the very first time there is no list yet: it says so, with the short tab names in two rows
  await expect(page.locator('#donorRows')).toContainText('Loading donors');
  await expect(page.locator('[data-tab="not_contacted"]')).toHaveText('Not DMed');
  const tops = await page.evaluate(() => [
    ...new Set(
      [...document.querySelectorAll('.donor-tabs [data-tab]')].map((b) =>
        Math.round(b.getBoundingClientRect().top),
      ),
    ),
  ]);
  expect(tops).toHaveLength(2);
  go();
  await expect(page.locator('.donor-row').first()).toBeVisible();
  const n = await page.locator('.donor-row').count();
  // again: the list is there before the server answers
  hold = new Promise((z) => (go = z));
  await page.reload();
  await expect(page.locator('.donor-row')).toHaveCount(n);
  const dm = () =>
    page
      .locator('.donor-dm')
      .first()
      .evaluate((b) => getComputedStyle(b).pointerEvents);
  expect(await dm()).toBe('none');
  go();
  await expect.poll(dm).toBe('auto');
});
