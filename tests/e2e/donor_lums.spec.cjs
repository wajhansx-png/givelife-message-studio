/* Donors: a LUMS tab (owner, 2026-12-21: "create lums tab where lums students go, already added ones as well").
   Same rules as Giki / Fast / LSE: a donor is in it when the whole word LUMS (or Lumsian / Lumsite, or the full name
   Lahore University of Management Sciences) is in the saved name. Donors saved long ago move in by themselves.
   Fake WhatsApp / no real sending. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1516;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
const LUMS = [
  'Ali LUMS 5k',
  'Hira Lahore University of Management Sciences',
  'Sara Lumsian',
  'umar lums',
];
test.beforeAll(async () => {
  server = await startOwnServer(port);
  const people = [
    ['Ali LUMS 5k', '923001110001'],
    ['Sara Lumsian', '923001110002'],
    ['umar lums', '923001110003'],
    ['Hira Lahore University of Management Sciences', '923001110004'],
    ['Columns Shop', '923001110005'], // "lums" inside another word is not LUMS
    ['Lahore University Only', '923001110006'], // not the whole name
    ['Haris Giki 1500', '923001110007'],
    ['Zara LSE 2000', '923001110008'],
    ['Ahmad Plain', '923001110009'],
  ];
  for (const [name, phone] of people) await api(port, '/donors', { action: 'add', name, phone });
});
test.afterAll(() => server?.kill());

test('the server lists exactly the LUMS people, counts them, and the other tabs are untouched', async () => {
  const lums = await api(port, '/donors?tab=lums');
  expect(lums.items.map((d) => d.name).sort()).toEqual([...LUMS].sort());
  expect(lums.counts.lums).toBe(4);
  expect(lums.counts.giki).toBe(1);
  expect(lums.counts.lse).toBe(1);
  const all = await api(port, '/donors?tab=all');
  for (const n of ['Columns Shop', 'Lahore University Only', 'Ahmad Plain'])
    expect(all.items.find((d) => d.name === n).school, n).toBe('');
  // an old donor renamed into LUMS joins by itself, and leaves when the word goes
  const plain = all.items.find((d) => d.name === 'Ahmad Plain');
  await api(port, '/donors', { action: 'update', id: plain.id, name: 'Ahmad Plain LUMS' });
  expect((await api(port, '/donors?tab=lums')).counts.lums).toBe(5);
  await api(port, '/donors', { action: 'update', id: plain.id, name: 'Ahmad Plain' });
  expect((await api(port, '/donors?tab=lums')).counts.lums).toBe(4);
});

const open = async (page, w, h, stub) => {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  page.on('dialog', (d) => d.accept());
  const posts = [];
  if (stub)
    await page.route('**/donor-delivery', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      posts.push(r.request().postDataJSON());
      return r.fulfill({ json: { reply: 'Stubbed: nothing was sent.' } });
    });
  await page.goto('/new#/donors/all');
  await expect(page.locator('.donor-row').first()).toBeVisible();
  return posts;
};
const goTab = async (page, tab) => {
  const b = page.locator(`#donorsPage .donor-tabs [data-tab="${tab}"]`);
  await b.scrollIntoViewIfNeeded();
  await b.click();
  await expect(b).toHaveAttribute('aria-selected', 'true');
};

for (const [w, h] of [
  [320, 640],
  [360, 740],
  [390, 844],
  [768, 1024],
  [1280, 720],
  [1440, 900],
])
  test(`donors ${w}x${h}: LUMS tab after LSE, with its count, only the LUMS people, DM LUMS`, async ({
    page,
  }) => {
    const posts = await open(page, w, h, true);
    const tabs = page.locator('#donorsPage .donor-tabs');
    const order = await tabs
      .locator('[role="tab"]')
      .evaluateAll((els) => els.map((e) => e.dataset.tab));
    expect(order.indexOf('lums')).toBe(order.indexOf('lse') + 1);
    await expect(tabs.locator('[data-tab="lums"] .tab-count')).toHaveText('4');
    await expect(tabs.locator('[data-tab="lums"]')).toHaveAttribute(
      'aria-label',
      /^LUMS donors \(Lahore University of Management Sciences\) \(4\)$/,
    );
    await goTab(page, 'lums');
    await expect(page).toHaveURL(/#\/donors\/lums$/);
    const names = () =>
      page
        .locator('#donorRows .donor-name')
        .evaluateAll((els) => els.map((e) => e.textContent.trim()));
    await expect.poll(async () => (await names()).length).toBe(4);
    // the name may be cut with … on a phone: match on the start of each name
    const shown = await names();
    for (const n of LUMS)
      expect(shown.some((s) => n.startsWith(s.replace(/…$/, '').trim()))).toBe(true);
    // the tab is a real button: tall enough, on screen, the page does not scroll sideways
    const b = await tabs.locator('[data-tab="lums"]').boundingBox();
    expect(b.height, 'easy to hit').toBeGreaterThanOrEqual(40);
    expect(b.x).toBeGreaterThanOrEqual(-1);
    expect(b.x + b.width).toBeLessThanOrEqual(w + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    // on a phone the seven tiles of row 1 never overlap each other
    if (w < 600) {
      const boxes = await tabs
        .locator(
          '[data-tab="sorted"], [data-tab="donated"], [data-tab="volunteers"], [data-tab="giki"], [data-tab="fast"], [data-tab="lse"], [data-tab="lums"]',
        )
        .evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return [r.x, r.y, r.right, r.bottom];
          }),
        );
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const [a, c] = [boxes[i], boxes[j]];
          const apart =
            a[2] <= c[0] + 2 || c[2] <= a[0] + 2 || a[3] <= c[1] + 2 || c[3] <= a[1] + 2; // 2px: the picked tile sits 1px higher
          expect(apart, `tiles ${i} and ${j} overlap`).toBe(true);
        }
    }
    // DM LUMS sends to the LUMS people only (stubbed: nothing is sent)
    const dm = page.locator('#donorSendImportant');
    await expect(dm).toHaveText('DM LUMS');
    await expect(dm).toBeEnabled();
    await expect(dm).toHaveAttribute('data-ui2-count', '4');
    await dm.click();
    await expect(page.locator('#batchAudience')).toContainText('4 not contacted yet');
    await page.locator('#batchStart').click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].scope).toBe('selected');
    const ids = (await api(port, '/donors?tab=lums')).items.map((d) => d.id).sort();
    expect([...posts[0].ids].sort()).toEqual(ids);
    expect(posts[0].limit).toBe(4);
    // a refresh on the address returns to the same tab
    await page.reload();
    await expect(page.locator('#donorsPage .donor-tabs [data-tab="lums"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

test('phone: LUMS red on the dot and on the tab number', async ({ page }) => {
  await open(page, 390, 844, false);
  await goTab(page, 'lums');
  const row = page.locator('#donorRows .donor-row', { hasText: 'Sara Lumsian' }).first();
  await expect(row).toHaveAttribute('data-school', 'lums');
  const dot = await row
    .locator('.donor-name')
    .evaluate((n) => getComputedStyle(n, '::after').backgroundColor);
  expect(dot).toBe('rgb(255, 107, 122)');
  await goTab(page, 'giki'); // not selected any more: the number wears the LUMS colour
  const colour = await page
    .locator('#donorsPage .donor-tabs [data-tab="lums"] .tab-count')
    .evaluate((e) => getComputedStyle(e).color);
  expect(colour).toBe('rgb(255, 107, 122)');
});

test('wide screen: the LUMS tab is in the side list and the list never scrolls at 1440x900', async ({
  page,
}) => {
  await open(page, 1440, 900, false);
  const fits = await page
    .locator('#donorsPage .donor-tabs')
    .evaluate((t) => t.scrollHeight <= t.clientHeight + 1);
  expect(fits, 'all 12 tabs fit').toBe(true);
  await goTab(page, 'lums');
  await expect(page.locator('#donorSendImportant')).toContainText('DM LUMS');
});
