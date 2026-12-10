/* Donors: separate Giki, Fast and LSE (Lahore School of Economics) tabs (owner, 2026-12-10: "for fastians gikians make
   separate tabs like Top, and add exact matching people"). A donor is in the tab when the whole word Giki / Fast / LSE
   (or Gikian / Fastian) is in the name:
   "Haris Giki 1500" yes, "Breakfast Club" no. Fake WhatsApp / no real sending. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1414;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await startOwnServer(port);
  const people = [
    ['Haris Giki 1500', '923001110001'],
    ['Muarij Donor Giki', '923001110002'],
    ['GIKIAN Bilal', '923001110003'],
    ['Sara Fast', '923001110004'],
    ['Ali Fastian', '923001110005'],
    ['Breakfast Club', '923001110006'],
    ['Fasting Zain', '923001110007'],
    ['Ahmad Plain', '923001110008'],
    ['Zara LSE 2000', '923001110009'],
    ['Umar lse', '923001110010'],
    ['Else Where', '923001110011'],
    ['Falsely Named', '923001110012'],
  ];
  for (const [name, phone] of people) await api(port, '/donors', { action: 'add', name, phone });
});
test.afterAll(() => server?.kill());

test('the server lists exactly the whole-word matches, and counts them', async () => {
  const giki = await api(port, '/donors?tab=giki');
  expect(giki.items.map((d) => d.name).sort()).toEqual(
    ['GIKIAN Bilal', 'Haris Giki 1500', 'Muarij Donor Giki'].sort(),
  );
  const fast = await api(port, '/donors?tab=fast');
  expect(fast.items.map((d) => d.name).sort()).toEqual(['Ali Fastian', 'Sara Fast'].sort());
  expect(giki.counts.giki).toBe(3);
  expect(giki.counts.fast).toBe(2);
  const lse = await api(port, '/donors?tab=lse'); // LSE = Lahore School of Economics: the whole word only
  expect(lse.items.map((d) => d.name).sort()).toEqual(['Umar lse', 'Zara LSE 2000'].sort());
  expect(lse.counts.lse).toBe(2);
  const all = await api(port, '/donors?tab=all');
  for (const n of ['Breakfast Club', 'Fasting Zain', 'Ahmad Plain', 'Else Where', 'Falsely Named'])
    expect(all.items.find((d) => d.name === n).school, n).toBe('');
});

for (const [w, h] of [
  [320, 640],
  [412, 891],
  [1280, 720],
])
  test(`donors ${w}x${h}: Giki and Fast tabs next to Top, with counts, showing only the matching people`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors/all');
    const tabs = page.locator('#donorsPage .donor-tabs');
    await expect(tabs.locator('[data-tab="giki"]')).toHaveCount(1);
    const order = await tabs
      .locator('[role="tab"]')
      .evaluateAll((els) => els.map((e) => e.dataset.tab));
    expect(order.indexOf('giki')).toBe(order.indexOf('top') + 1); // right after Top
    expect(order.indexOf('fast')).toBe(order.indexOf('top') + 2);
    expect(order.indexOf('lse')).toBe(order.indexOf('top') + 3);
    await expect(tabs.locator('[data-tab="giki"] .tab-count')).toHaveText('3');
    await expect(tabs.locator('[data-tab="fast"] .tab-count')).toHaveText('2');
    await expect(tabs.locator('[data-tab="lse"] .tab-count')).toHaveText('2');
    await tabs.locator('[data-tab="giki"]').scrollIntoViewIfNeeded();
    const b = await tabs.locator('[data-tab="giki"]').boundingBox();
    expect(b.height, 'easy to hit').toBeGreaterThanOrEqual(40);
    await tabs.locator('[data-tab="giki"]').click();
    await expect(page).toHaveURL(/#\/donors\/giki$/);
    const names = () =>
      page
        .locator('#donorRows .donor-name')
        .evaluateAll((els) => els.map((e) => e.textContent.trim()));
    await expect.poll(async () => (await names()).length).toBe(3);
    expect((await names()).sort()).toEqual([
      'GIKIAN Bilal',
      'Haris Giki 1500',
      'Muarij Donor Giki',
    ]);
    await expect(tabs.locator('[data-tab="giki"]')).toHaveAttribute('aria-selected', 'true');
    await tabs.locator('[data-tab="fast"]').scrollIntoViewIfNeeded();
    await tabs.locator('[data-tab="fast"]').click();
    await expect.poll(async () => (await names()).length).toBe(2);
    expect((await names()).sort()).toEqual(['Ali Fastian', 'Sara Fast']);
    await tabs.locator('[data-tab="lse"]').scrollIntoViewIfNeeded();
    await tabs.locator('[data-tab="lse"]').click();
    await expect.poll(async () => (await names()).length).toBe(2);
    expect((await names()).sort()).toEqual(['Umar lse', 'Zara LSE 2000']);
    await tabs.locator('[data-tab="fast"]').scrollIntoViewIfNeeded();
    await tabs.locator('[data-tab="fast"]').click();
    await expect.poll(async () => (await names()).length).toBe(2);
    // a refresh on the address returns to the same tab
    await page.reload();
    await expect(page.locator('#donorsPage .donor-tabs [data-tab="fast"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  });
