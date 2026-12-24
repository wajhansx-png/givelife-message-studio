/* The server is away for some seconds at every update. A screen opened in that moment fills by itself as soon as the
   server is back ("Loading…" for ever, or an empty Donors list, before). Whatever sends or changes goes once, never again. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const { story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 137;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, viewport: { width: 390, height: 844 } });
test.beforeAll(async () => {
  server = await startOwnServer(port);
  const made = await fetch(`http://127.0.0.1:${port}/case-setup`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'new', text: story('Ayaan', 20000), again: true }),
  });
  expect(made.ok).toBe(true);
});
test.afterAll(() => server?.kill());

/* what the host answers while the app restarts: its own page, or nothing at all */
const AWAY = [
  { status: 502, contentType: 'text/html', body: '<html>502 Bad Gateway</html>' },
  { status: 502, body: '' },
];
const start = async (page) => {
  const net = { away: false, posts: [] };
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  let n = 0;
  await page.route(
    (u) =>
      !/\.(js|css|woff2?|png|ico|svg|json|webmanifest)$/.test(u.pathname) && u.pathname !== '/new',
    (route) => {
      const r = route.request();
      if (net.away && r.method() === 'POST') net.posts.push(new URL(r.url()).pathname);
      return net.away ? route.fulfill(AWAY[n++ % 2]) : route.fallback();
    },
  );
  await page.goto('/new');
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun?.id?.());
  return net;
};
const SCREENS = {
  'Case setup': [
    (page) => page.evaluate(() => window.CaseSetup.open({})),
    (page) => page.locator('#suPage').getByText('Ayaan').first(),
  ],
  Message: [
    (page) => page.evaluate(() => void (location.hash = '#/preview')),
    (page) => page.locator('#focusFormatted').getByText(/Ayaan/).first(),
  ],
  Donors: [
    (page) => page.locator('.ui2-tab[data-tab="donors"]').click(),
    (page) => page.locator('#donorRows .donor-row').first(),
  ],
  Report: [
    (page) => page.evaluate(() => document.querySelector('.report-open').click()),
    (page) => page.locator('.auto-card').first(),
  ],
};
for (const [name, [open, there]] of Object.entries(SCREENS))
  test(`${name} opened while the server restarts fills by itself`, async ({ page }) => {
    const net = await start(page);
    net.away = true;
    await open(page);
    await page.waitForTimeout(2500);
    await expect(there(page)).toBeHidden();
    net.away = false;
    await expect(there(page)).toBeVisible({ timeout: 9000 });
  });

test('Case setup says "No internet" and loads when it is back', async ({ page, context }) => {
  await start(page);
  await context.setOffline(true);
  await page.evaluate(() => window.CaseSetup.open({}));
  await expect(page.locator('#suPage')).toContainText('No internet');
  await context.setOffline(false);
  await expect(page.locator('#suPage').getByText('Ayaan').first()).toBeVisible({ timeout: 9000 });
});

test('what changes or sends is asked once, never again', async ({ page }) => {
  const net = await start(page);
  net.away = true;
  const said = await page.evaluate(() =>
    fetch('/send-custom', { method: 'POST', body: '{}' }).then(
      () => 'answered',
      (e) => e.message,
    ),
  );
  expect(said).toContain('check WhatsApp before retrying');
  await page.waitForTimeout(3000);
  expect(net.posts.filter((p) => p === '/send-custom')).toHaveLength(1);
});
