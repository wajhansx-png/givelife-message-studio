/* Donors: the Sorted tab (owner, 2026-12-16): everyone, the biggest amount written in the name first ("Ali 10k"),
   nobody with an amount last. A new donor joins it by itself. It has the same options as the other tabs (star, DM,
   Today, Top) and its own "DM Sorted" that sends in that order. The start request is stubbed: fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1616;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
const PEOPLE = [
  ['Ali SortT 10k', '923001230001'],
  ['Zain SortT 5k', '923001230002'],
  ['Aiman SortT 1.5k', '923001230003'],
  ['Aiman SortT 1.5k', '923001230004'], // the same name and amount twice
  ['Hamza SortT 10k', '923001230005'],
  ['Nina SortT no amount', '923001230006'],
  ['Omar SortT 2 lakh', '923001230007'],
];
const SORTED = [
  'Omar SortT 2 lakh',
  'Ali SortT 10k',
  'Hamza SortT 10k',
  'Zain SortT 5k',
  'Aiman SortT 1.5k',
  'Aiman SortT 1.5k',
  'Nina SortT no amount',
];
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (const [name, phone] of PEOPLE) await api(port, '/donors', { action: 'add', name, phone });
});
test.afterAll(() => server?.kill());
const mine = (items) => items.map((d) => d.name).filter((n) => n.includes('SortT'));

test('the server sorts by the amount in the name, no amount last, and counts everyone', async () => {
  const r = await api(port, '/donors?tab=sorted');
  expect(mine(r.items)).toEqual(SORTED);
  expect(r.counts.sorted).toBe(r.items.length);
  const amount = (n) => r.items.find((d) => d.name === n).name_amount;
  expect(amount('Omar SortT 2 lakh')).toBe(200000);
  expect(amount('Aiman SortT 1.5k')).toBe(1500);
  expect(amount('Nina SortT no amount')).toBeNull();
  // everybody without an amount is after everybody with one
  const flags = r.items.map((d) => d.name_amount == null);
  expect(flags.join()).toBe([...flags].sort((a, b) => Number(a) - Number(b)).join());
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
  await page.goto('/new#/donors/sorted');
  await expect(page.locator('.donor-row').first()).toBeVisible();
  return posts;
};
/* Every donor row on screen. The list draws in chunks, so scroll to the end until the last row is there. */
const listed = async (page) => {
  const rows = page.locator('#donorRows .donor-row .donor-name');
  const total = Number(await page.locator('#donorTotal').textContent());
  for (let i = 0; i < 40 && (await rows.count()) < total; i++) {
    await page.locator('#donorTable').evaluate((t) => (t.scrollTop = t.scrollHeight));
    await page.waitForTimeout(100);
  }
  return rows.evaluateAll((els) => els.map((e) => e.textContent.trim()));
};

for (const [w, h] of [
  [360, 740],
  [820, 1100],
  [1440, 900],
])
  test(`donors ${w}x${h}: the Sorted tab shows the list in order, with a count, and no cut words`, async ({
    page,
  }) => {
    await open(page, w, h, false);
    const tab = page.locator('#donorsPage .donor-tabs [data-tab="sorted"]');
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(tab).toContainText('Sorted');
    expect(mine((await listed(page)).map((name) => ({ name })))).toEqual(SORTED);
    // every tab label is whole (nothing cut) and the page does not scroll sideways
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('#donorsPage .donor-tabs [data-tab]')]
        .filter((b) => b.dataset.tab !== 'messages' && b.getBoundingClientRect().width)
        .map((b) => b.querySelector('.tab-name') || b)
        .filter((n) => n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.textContent),
    );
    if (w < 800) expect(cut).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  });

test('a person in Sorted has the same options as in All (star, DM, Today, Top)', async ({
  page,
}) => {
  await open(page, 1440, 900, false);
  const row = () => page.locator('#donorRows .donor-row', { hasText: 'Ali SortT 10k' }).first();
  const options = () =>
    row().evaluate((r) =>
      [...r.querySelectorAll('button, summary, a, input')].map(
        (b) => b.getAttribute('aria-label') || b.className || b.tagName,
      ),
    );
  const inSorted = await options();
  expect(inSorted.length).toBeGreaterThan(4);
  await page.locator('#donorsPage .donor-tabs [data-tab="all"]').click();
  await expect(row()).toBeVisible();
  // the only extra thing in Sorted is the ≡ that moves a donor (tests/e2e/sorted_drag.spec.cjs)
  expect(inSorted.filter((o) => o.startsWith('Move '))).toHaveLength(1);
  expect(await options()).toEqual(inSorted.filter((o) => !o.startsWith('Move ')));
});

test('a new donor, and a renamed one, land in the right place by themselves', async ({ page }) => {
  await open(page, 1440, 900, false);
  await api(port, '/donors', { action: 'add', name: 'Newbie SortT 7.5k', phone: '923001239999' });
  await page.reload();
  await expect(page.locator('.donor-row').first()).toBeVisible();
  expect(mine((await listed(page)).map((name) => ({ name })))).toEqual([
    'Omar SortT 2 lakh',
    'Ali SortT 10k',
    'Hamza SortT 10k',
    'Newbie SortT 7.5k',
    'Zain SortT 5k',
    'Aiman SortT 1.5k',
    'Aiman SortT 1.5k',
    'Nina SortT no amount',
  ]);
  // the + Add button of the page: the donor appears in Sorted at once
  await page.evaluate(() => document.getElementById('donorAdd').click()); // the Add button of the toolbar does this
  await page.locator('#donorNewName').fill('Button SortT 3k');
  await page.locator('#donorNewPhone').fill('923001239998');
  await page.locator('#donorAddSave').click();
  await expect
    .poll(async () => (await listed(page)).indexOf('Button SortT 3k'))
    .toBe((await listed(page)).indexOf('Zain SortT 5k') + 1);
  // a rename moves the row
  const id = (await api(port, '/donors?tab=all')).items.find(
    (d) => d.name === 'Nina SortT no amount',
  ).id;
  await api(port, '/donors', { action: 'update', id, name: 'Nina SortT 99k' });
  await page.reload();
  await expect(page.locator('.donor-row').first()).toBeVisible();
  const after = await listed(page);
  // 99k is less than 2 lakh and more than 10k: second in our list
  expect(after.indexOf('Nina SortT 99k')).toBe(after.indexOf('Omar SortT 2 lakh') + 1);
});

for (const [w, h] of [
  [360, 740],
  [1440, 900],
])
  test(`donors ${w}x${h}: DM Sorted sends to everyone with a number, in the Sorted order`, async ({
    page,
  }) => {
    // somebody who already donated is left out, like in DM all
    const zain = (await api(port, '/donors?tab=all')).items.find((d) => d.name === 'Zain SortT 5k');
    await api(port, '/donors', { action: 'update', id: zain.id, donated: true, amount: 1000 });
    const posts = await open(page, w, h, true);
    const dm = page.locator('#donorSendImportant');
    await expect(dm).toHaveText('DM Sorted');
    await expect(dm).toBeEnabled();
    await dm.click();
    await expect(page.locator('#batchStart')).toBeEnabled();
    await page.locator('#batchStart').click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].scope).toBe('selected');
    const all = (await api(port, '/donors?tab=sorted')).items;
    const byId = Object.fromEntries(all.map((d) => [d.id, d.name]));
    const sent = posts[0].ids.map((i) => byId[i]);
    expect(sent).toEqual(
      all
        .filter((d) => d.has_number && !d.donated)
        .map((d) => d.name)
        .slice(0, sent.length),
    );
    expect(sent).not.toContain('Zain SortT 5k');
    // the biggest amount in the name goes first among ours
    const ours = mine(sent.map((name) => ({ name })));
    expect(ours.indexOf('Omar SortT 2 lakh')).toBeLessThan(ours.indexOf('Ali SortT 10k'));
    expect(ours.indexOf('Hamza SortT 10k')).toBeLessThan(ours.indexOf('Aiman SortT 1.5k'));
  });
