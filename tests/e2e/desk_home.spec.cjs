/* Computer home (owner, 2026-12-22, the approved picture): case box in the side bar, the message in the middle of the
   screen with what goes with it and ‹ N of M ›, and three send buttons with their own last-time line. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY, api } = require('./own_server.cjs');
const PORT =
  Number(process.env.GIVELIFE_TEST_PORT || 3003) +
  1380 +
  Number(process.env.TEST_WORKER_INDEX || 0);
const base = `http://127.0.0.1:${PORT}`;
let server;
test.beforeAll(async () => {
  server = await startOwnServer(PORT);
});
test.afterAll(() => server?.kill());

async function open(page, width = 1280, height = 593) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto(base + '/new');
  await page.waitForSelector('.ui2-tab[data-tab="more"]', { state: 'attached' });
  await expect(page.locator('#ui2SetupCase .cl-why')).not.toBeEmpty();
}
const box = (page, sel) => page.locator(sel).first().boundingBox();

for (const [w, h] of [
  [900, 560],
  [1024, 640],
  [1280, 593],
  [1920, 890],
  [2560, 1300],
])
  test(`${w}x${h}: everything is on the screen, big enough and in its place`, async ({ page }) => {
    await open(page, w, h);
    const parts = [
      '.ui2-tab[data-tab="case"]',
      '#leftChip',
      '#ui2SetupCase',
      '.ui2-tab[data-tab="message"]',
      '.ui2-tab[data-tab="donors"]',
      '.ui2-tab[data-tab="chat"]',
      '.ui2-tab[data-tab="giki"]',
      '.ui2-tab[data-tab="settings"]',
      '.ui2-tab[data-tab="more"]',
      '#ui2RailHide',
      '.ui2-status-row #whatsappConnection',
      '.ui2-status-row #auto',
      '#ui2PicturesMain',
      '.ui2-rewrite',
      '#homeNext',
      '#ui2GroupPicker',
      '.test-row',
      '#btnGivelife',
    ];
    for (const sel of parts) {
      const b = await box(page, sel);
      expect(b, sel).not.toBeNull();
      expect(b.height, sel + ' height').toBeGreaterThanOrEqual(39.5);
      expect(b.width, sel + ' width').toBeGreaterThanOrEqual(39.5);
      expect(b.y + b.height, sel + ' below the screen').toBeLessThanOrEqual(h + 1);
      expect(b.x + b.width, sel + ' right of the screen').toBeLessThanOrEqual(w + 1);
    }
    const msg = await box(page, '#groupPreview');
    if (w >= 1280) expect(Math.abs(msg.x + msg.width / 2 - w / 2)).toBeLessThanOrEqual(2);
    // in this order, top to bottom: status, message, tools, send buttons
    const y = async (sel) => (await box(page, sel)).y;
    expect(await y('.ui2-status-row')).toBeLessThan(msg.y);
    expect(await y('#ui2GnavMain')).toBeGreaterThanOrEqual(msg.y + msg.height);
    expect(await y('#btnGivelife')).toBeGreaterThan(await y('#ui2GnavMain'));
    // the three send buttons are one line, one height; the old boxes are gone
    const [t, g, s] = [
      await box(page, '#ui2GroupPicker'),
      await box(page, '.test-row'),
      await box(page, '#btnGivelife'),
    ];
    expect(Math.abs(t.y - s.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.height - s.height)).toBeLessThanOrEqual(1);
    expect(t.x + t.width).toBeLessThan(g.x);
    expect(g.x + g.width).toBeLessThan(s.x);
    for (const gone of ['#ui2Today', '#ui2SendFiles', '#ui2VerRow'])
      await expect(page.locator(gone)).toBeHidden();
  });

test('"Donors" is never cut by the number of people to DM', async ({ page }) => {
  await open(page, 900, 700);
  for (const width of [900, 1099, 1100, 1366, 1600, 1920]) {
    await page.setViewportSize({ width, height: 700 });
    for (const count of ['7 to DM', '412 to DM', '1240 to DM']) {
      const r = await page.locator('.ui2-tab[data-tab="donors"]').evaluate((tab, text) => {
        const [name, n] = [tab.querySelector('span'), tab.querySelector('.ui2-todm')];
        n.textContent = text;
        const right = (e) => e.getBoundingClientRect().right;
        return {
          cut: name.scrollWidth - name.clientWidth,
          gap: n.getBoundingClientRect().left - right(name),
          end: right(tab) - right(n),
        };
      }, count);
      expect(r.cut, `${width} ${count}`).toBeLessThanOrEqual(0);
      expect(r.gap, `${width} ${count}: air between them`).toBeGreaterThanOrEqual(3.5);
      expect(r.end, `${width} ${count}: inside the button`).toBeGreaterThanOrEqual(2);
    }
  }
});

test('the pencil changes the money left right there, never in Chat', async ({ page }) => {
  await open(page);
  await page.locator('#leftChip').click();
  const sheet = page.locator('dialog[open]').filter({ hasText: 'Amount still needed' });
  await expect(sheet).toBeVisible();
  await sheet.locator('input').fill('59500');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#leftChip')).toContainText('59,500');
  await expect(page.locator('#groupPreview')).toContainText('59,500');
  expect(await page.evaluate(() => Nav.path())).not.toBe('chat');
  await api(PORT, '/case-run', { action: 'left', left: 25000 });
});

test('the case box: its last row opens Case setup, from any page', async ({ page }) => {
  await open(page);
  await page.locator('.ui2-tab[data-tab="donors"]').click();
  await expect(page.locator('#donorsPage')).toBeVisible();
  const row = await box(page, '#ui2SetupCase');
  await page.mouse.click(row.x + row.width / 2, row.y + row.height / 2);
  await expect(page.locator('#suPage')).toBeVisible();
  await expect(page.locator('#suGo')).toBeVisible();
});

test('Poster opens the poster and files screen; closing it comes straight back', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('#ui2PicturesMain')).toContainText('Poster');
  await page.locator('#ui2PicturesMain').click();
  await expect(page.locator('#posterDialog')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#posterDialog')).toBeHidden();
  expect(await page.evaluate(() => Nav.path())).toBe('');
});

test('Timer & groups opens above the send buttons', async ({ page }) => {
  await open(page);
  await page.locator('#ui2GroupPicker').click();
  const send = await box(page, '#btnGivelife');
  await expect(page.locator('#tmSheet')).toBeVisible();
  await page.waitForTimeout(250); // it slides in
  const panel = await box(page, '#tmSheet');
  expect(panel.y).toBeGreaterThanOrEqual(0);
  expect(Math.abs(panel.x + panel.width - send.x - send.width)).toBeLessThanOrEqual(1);
  expect(panel.y + panel.height).toBeLessThanOrEqual(send.y);
});

test('narrower than 900px the phone and tablet screens are as before', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('body')).not.toHaveClass(/ui2-desk/);
  await expect(page.locator('.ui2-status-row #leftChip')).toHaveCount(1);
  await expect(page.locator('.ui2-status-row #ui2SetupCase')).toHaveCount(1);
  await expect(page.locator('#ui2PicturesMain')).toContainText('Pictures');
  await expect(page.locator('#groupPreview #ui2GnavMain, #card #ui2GnavMain')).toHaveCount(1);
  await page.setViewportSize({ width: 1280, height: 593 });
  await expect(page.locator('body')).toHaveClass(/ui2-desk/);
  await expect(page.locator('#ui2Tabs > #leftChip')).toHaveCount(1);
});
