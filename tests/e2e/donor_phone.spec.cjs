/* Donors on a phone (< 600px, owner 2026-12-12): header, send line, one-line rows (name · DM · calendar · star),
   a name opens the donor sheet, all 10 lists as tiles in front, ⋯ holds the send tools, Messages has no tiles. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');

const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 419;
test.use({ baseURL: `http://127.0.0.1:${port}` });
let server;
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (let i = 0; i < 12; i++)
    await api(port, '/donors', {
      action: 'add',
      name: 'Phone donor ' + i,
      phone: '+92301' + (2000000 + i),
    });
});
test.afterAll(() => server?.kill());

for (const [width, height] of [
  [390, 646],
  [360, 640],
])
  test(`phone donors: one screen, 44px taps, sheet, lists in front ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors/all');
    const shell = page.locator('#donorsPage.gl-dp .donor-shell');
    await expect(shell).toBeVisible();
    await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
    // No sideways scroll; at least 8 donors show without scrolling
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const shown = await page.evaluate(() => {
      const box = document.getElementById('donorTable').getBoundingClientRect();
      return [...document.querySelectorAll('#donorRows .donor-row')].filter((r) => {
        const b = r.getBoundingClientRect();
        return b.top >= box.top - 1 && b.bottom <= box.bottom + 1;
      }).length;
    });
    expect(shown).toBeGreaterThanOrEqual(8);
    // Every tap target is 44px wide and 38px+ high (rows are 38px: owner asked for more names per screen), and the 10 lists are all in front
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '#dpHead button, #donorSendImportant, .donor-row:first-child > :is(.donor-dm, .donor-today, .donor-star)',
        ),
      ]
        .map((b) => [b.id || b.className, b.getBoundingClientRect()])
        .filter(([, r]) => r.width && (r.width < 44 || r.height < 38))
        .map(([n]) => n),
    );
    expect(small).toEqual([]);
    for (const tab of [
      'all',
      'important',
      'today',
      'top',
      'not_contacted',
      'donated',
      'volunteers',
      'giki',
      'fast',
      'lse',
    ]) {
      const t = page.locator(`.donor-tabs [data-tab="${tab}"]`);
      await expect(t).toBeVisible();
      const b = await t.boundingBox();
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      expect(b.height).toBeGreaterThanOrEqual(38);
    }
    // A name opens the sheet and leaves the star as it was
    const row = page.locator('#donorRows .donor-row').first();
    const star = row.locator('.donor-star');
    const pressed = await star.getAttribute('aria-pressed');
    await row.locator('.donor-name').click();
    const sheet = page.locator('.dp-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'DM now' })).toBeVisible();
    await expect(star).toHaveAttribute('aria-pressed', pressed);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toBeHidden();
    // The calendar adds the donor to today's list
    const cal = row.locator('.donor-today');
    const before = await cal.getAttribute('data-on');
    await cal.click();
    await expect(cal).not.toHaveAttribute('data-on', before || '');
    await cal.click();
    // ⋯ shows the send tools
    await page.locator('#dpMore').click();
    const panel = page.locator('#donorNavMore .compact-nav-panel');
    await expect(panel.getByRole('button', { name: 'Test DM' })).toBeVisible();
    await expect(panel.getByRole('switch', { name: 'Auto' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'DM all…' })).toBeVisible();
    await page.locator('#dpMore').click();
    // A tile switches the list and the title follows
    await page.locator('.donor-tabs [data-tab="giki"]').click();
    await expect(page.locator('#dpTitle')).toContainText('Giki');
    await page.locator('.donor-tabs [data-tab="all"]').click();
    await expect(page.locator('#dpTitle')).toContainText('Donors');
    // Messages is its own clean screen: no header, list tiles or send line; its Back returns to the list
    await page.locator('#dpMsgs').click();
    await expect(page.locator('#donorMessages')).toBeVisible();
    for (const sel of ['#dpHead', '.donor-tabs [data-tab="all"]', '.donor-bottom'])
      await expect(page.locator('#donorsPage ' + sel)).toBeHidden();
    await page.locator('#donorMessages .bank-back-bottom').click();
    await expect(page.locator('#dpTitle')).toContainText('Donors');
    await expect(page.locator('.donor-tabs [data-tab="all"]')).toBeVisible();
  });

/* Paused / stopped (owner, 2026-12-13): "DMs paused · Resume now" stays in front while paused; the second bar,
   "Stopped: 15 of 20 sent", is news only: ten seconds after you press something, then it steps aside. */
test('phone donors: Resume stays in front while paused, the Stopped bar only shows just after you act', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 780 });
  const job = {
    state: 'Stopped',
    paused: true,
    sent: 15,
    original_total: 20,
    total: 20,
    pending: 5,
    resumable: 5,
    scope: 'important',
    id: 'calm1',
    updated_at: 1,
    receipts: [],
  };
  await page.route(/\/donor-delivery$/, (route) => route.fulfill({ json: job }));
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors');
  const resume = page.locator('#donorResumeStatus');
  const stopped = page.locator('#donorProgress');
  await expect(resume).toBeVisible();
  await expect(resume).toContainText('DMs paused · 15 of 20 sent · 5 left');
  await expect(page.getByRole('button', { name: 'Resume now' })).toBeVisible();
  await expect(stopped).toBeHidden(); // the same news twice is clutter
  // pressing Pause / Resume / Restart is the moment to see it: the bar shows, then goes
  await page.evaluate(() => document.getElementById('donorStop').click());
  await expect(stopped).toBeVisible();
  await expect(stopped).toBeHidden({ timeout: 13000 });
  await expect(resume).toBeVisible();
  // rows are 38px and a donor list shows many names at once
  const rows = await page.evaluate(() => {
    const t = document.getElementById('donorTable').getBoundingClientRect();
    return [...document.querySelectorAll('#donorRows .donor-row')].filter(
      (r) => r.getBoundingClientRect().bottom <= t.bottom + 1,
    ).length;
  });
  expect(rows).toBeGreaterThanOrEqual(9);
  expect((await page.locator('.donor-row').first().boundingBox()).height).toBeCloseTo(38, 0);
});
