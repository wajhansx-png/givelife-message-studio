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
    if (width < 900) {
      // Phone: one icon on the row, no menu.
      await expect(row.locator('.donor-today')).toBeVisible();
      const box = await row.locator('.donor-today').boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await row.locator('.donor-today').click();
    } else {
      // Computer: the calendar icon at the end of the row is the same one-tap button.
      await expect(row.locator('.donor-today')).toBeVisible();
      await row.locator('.donor-today').click();
    }
    await expect
      .poll(async () => (await api(port, '/donors?tab=today')).items.map((d) => d.name))
      .toEqual(['Today One']);
    await page.goto('/new#/donors/today');
    await expect(page.locator('.donor-row')).toHaveCount(1);
    await expect(page.locator('#donorSendImportant')).toHaveText('DM Today');
    await expect(page.locator('#donorSendAll')).toHaveJSProperty('hidden', false); // like the other tabs
    if (width < 900) {
      // Phone: the icon on the row turns into ✕ in this tab.
      await expect(page.locator('.donor-row .donor-today .dt-x')).toBeVisible();
      await page.locator('.donor-row .donor-today').click();
    } else {
      // Computer: the same row icon takes the person off the list.
      await page.locator('.donor-row .donor-today').click();
    }
    await expect(page.locator('.donor-row')).toHaveCount(0);
    await expect(page.locator('#donorSendImportant')).toBeDisabled();
  });

test('DM N people sends the whole list as one selected batch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  const ids = [];
  for (const [name, phone] of [
    ['Batch One', '03001117001'],
    ['Batch Two', '03001117002'],
  ])
    ids.push((await api(port, '/donors', { action: 'add', name, phone })).donor.id);
  await api(port, '/donors', { action: 'today_clear' });
  await api(port, '/donors', { action: 'today_add', ids });
  const posts = [];
  await page.route('**/donor-delivery', (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    posts.push(r.request().postDataJSON());
    return r.fulfill({ json: { reply: 'Stubbed: nothing was sent.' } });
  });
  await page.goto('/new#/donors/today');
  await expect(page.locator('.donor-row')).toHaveCount(2);
  await expect(page.locator('#donorSendImportant')).toHaveText('DM Today');
  await page.locator('#donorSendImportant').click();
  await expect(page.locator('#batchAudience')).toContainText('2 not contacted yet');
  await page.locator('#batchStart').click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].scope).toBe('selected');
  expect([...posts[0].ids].sort()).toEqual([...ids].sort());
  await api(port, '/donors', { action: 'today_clear' });
});

test('To DM today: a person with no number shows Add #, and is not counted in DM N people', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await api(port, '/donors', { action: 'today_clear' });
  const id = (await api(port, '/donors', { action: 'add', name: 'No Number Yet' })).donor.id;
  await api(port, '/donors', { action: 'today_add', ids: [id] });
  await page.goto('/new#/donors/today');
  const row = page.locator('.donor-row', { hasText: 'No Number Yet' });
  await expect(row.locator('.donor-dm')).toHaveText('Add #');
  await expect(row.locator('.donor-dm')).toHaveAttribute('data-mobile-label', 'Add #');
  await expect(page.locator('#donorSendImportant')).toHaveText('DM Today');
  await expect(page.locator('#donorSendImportant')).toBeDisabled();
  await api(port, '/donors', { action: 'today_clear' });
});

test('To DM today: the DM button sits next to the name on a tablet', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  const id = (
    await api(port, '/donors', { action: 'add', name: 'Near Name', phone: '03001115001' })
  ).donor.id;
  await api(port, '/donors', { action: 'today_add', ids: [id] });
  await page.goto('/new#/donors/today');
  const row = page.locator('.donor-row', { hasText: 'Near Name' });
  await expect(row).toBeVisible();
  const name = await row.locator('.donor-name').boundingBox();
  const dm = await row.locator('.donor-dm').boundingBox();
  expect(dm.x - (name.x + name.width)).toBeLessThan(120);
  await api(port, '/donors', { action: 'today_clear' });
});

// Computer: solid blue. Phone / tablet: soft blue, so the main DM button stays the only solid blue (eye comfort).
// Phone (< 600px, owner 2026-12-13 picture): DM is the soft blue pill, a sent row is one green tick (no word).
test('phone: DM is a blue pill, a sent row is a green tick', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await api(port, '/donors', { action: 'add', name: 'Grey Sent', phone: '03001114002' });
  await page.goto('/new#/donors/all');
  const row = page.locator('.donor-row', { hasText: 'Grey Sent' });
  await expect(row).toBeVisible();
  const dm = row.locator('.donor-dm');
  const pill = () =>
    dm.evaluate((b) => {
      const a = getComputedStyle(b, '::after');
      return [a.backgroundColor, a.color, a.content].join(' | ');
    });
  expect(await pill()).toBe('rgba(61, 139, 255, 0.22) | rgb(134, 185, 255) | "DM"');
  await row.evaluate((r) => {
    r.dataset.sent = 'true';
    r.dataset.delivery = 'Sent';
  });
  await expect.poll(pill).toBe('rgba(0, 0, 0, 0) | rgb(79, 211, 155) | "✓"');
  expect((await dm.boundingBox()).height).toBeGreaterThanOrEqual(37.5); // the row is 38px high
});
for (const [width, bg, fg] of [
  [768, 'rgba(10, 132, 255, 0.15)', 'rgb(77, 163, 255)'],
  [1280, 'rgba(0, 0, 0, 0)', 'rgb(48, 209, 88)'], // computer: a sent row goes quiet and green, the word says Sent ✓
])
  test(`a sent DM button is quiet blue/green at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await api(port, '/donors', { action: 'add', name: 'Blue Sent', phone: '03001114001' });
    await page.goto('/new#/donors/all');
    const row = page.locator('.donor-row', { hasText: 'Blue Sent' });
    await expect(row).toBeVisible();
    const dm = row.locator('.donor-dm');
    expect(await dm.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe(bg);
    await row.evaluate((r) => ((r.dataset.delivery = 'Sent'), (r.dataset.sent = 'true')));
    await expect.poll(() => dm.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(bg);
    expect(await dm.evaluate((b) => getComputedStyle(b).color)).toBe(fg);
    if (width < 900) expect((await dm.boundingBox()).height).toBeGreaterThanOrEqual(37.5); // the row is 38px high
  });

test('phone: a today tap changes only its icon (no redraw, no scroll), and Donated still saves after it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  for (let i = 0; i < 30; i++)
    await api(port, '/donors', {
      action: 'add',
      name: 'Still ' + i,
      phone: '0300555' + (4100 + i),
    });
  await api(port, '/donors', { action: 'today_clear' });
  await page.goto('/new#/donors/all');
  await page.locator('.donor-row').nth(20).waitFor();
  await page.evaluate(() => (document.getElementById('donorTable').scrollTop = 400));
  const row = page.locator('.donor-row').nth(15);
  await row.evaluate((r) => (window.__row = r));
  const y = (await row.boundingBox()).y;
  const today = row.locator('.donor-today');
  for (const label of ['Take off', 'Add to', 'Take off']) {
    await today.click();
    await expect(today).toHaveAttribute('aria-label', new RegExp('^' + label));
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__row.isConnected)).toBe(true); // same row, not redrawn
    expect(await page.evaluate(() => document.getElementById('donorTable').scrollTop)).toBe(400);
    expect(Math.round((await row.boundingBox()).y)).toBe(Math.round(y));
  }
  // The next edit of this person is not refused as stale.
  await row.locator('.donor-name').click(); // phone: a name opens the donor sheet
  await page.locator('.dp-sheet').getByRole('switch', { name: 'Donated' }).click();
  await expect(row.locator('.donor-status')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.donor-notice')).not.toContainText('changed since');
  await api(port, '/donors', { action: 'today_clear' });
});
