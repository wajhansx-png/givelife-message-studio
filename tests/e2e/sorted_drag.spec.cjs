/* Donors, Sorted tab: every donor has the ≡ handle and can be moved up or down with a real finger, like Top donors.
   The picked donor is inserted and the ones between shift by one; a long list scrolls by itself near the edge so a donor
   can be taken far; the order is saved (it wins over the amount in the name) and DM Sorted sends in it. A donor added
   later follows by its amount. Fake WhatsApp only: the start request is stubbed. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2851;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 386, height: 641 },
});
test.describe.configure({ mode: 'serial' });
const N = 45;
const NAMES = Array.from(
  { length: N },
  (_, i) => `SortDrag ${String(i + 1).padStart(2, '0')} ${50 - i}k`,
);
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (const [i, name] of NAMES.entries())
    await api(port, '/donors', { action: 'add', name, phone: '03005560' + String(100 + i) });
});
test.afterAll(() => server?.kill());
const mine = (items) => items.map((d) => d.name).filter((n) => n.startsWith('SortDrag'));
const serverNames = async () => mine((await api(port, '/donors?tab=sorted')).items);
const shown = (page) =>
  page.locator('#donorRows .donor-row .donor-name').evaluateAll((e) => e.map((x) => x.textContent));
async function open(page, stub) {
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  const posts = [];
  if (stub)
    await page.route('**/donor-delivery', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      posts.push(r.request().postDataJSON());
      return r.fulfill({ json: { reply: 'Stubbed: nothing was sent.' } });
    });
  await page.goto('/new#/donors/sorted');
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
  return posts;
}
/* a finger on the ≡ of a row: down, then through the given y positions (each a step with a short wait), then up */
async function finger(page, row, path, holdMs = 0) {
  const g = await page
    .locator('#donorRows .donor-row')
    .nth(row)
    .locator('.donor-grip')
    .boundingBox();
  const x = g.x + g.width / 2;
  const cdp = await page.context().newCDPSession(page);
  const send = (type, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });
  const y0 = g.y + g.height / 2;
  await send('touchStart', y0);
  let last = y0;
  for (const y of path(y0)) {
    for (let i = 1; i <= 10; i++) {
      await page.waitForTimeout(16);
      await send('touchMove', last + ((y - last) * i) / 10);
    }
    last = y;
  }
  await page.waitForTimeout(holdMs); // the finger stays near the edge: the list scrolls by itself
  await send('touchEnd', last);
}
const moved = (list, name, at) => {
  const out = list.filter((n) => n !== name);
  out.splice(at, 0, name);
  return out;
};

test('every row has a ≡, and a finger moves a donor up and down, inserted and saved', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
  await expect(page.locator('#donorRows .donor-row').first().locator('.donor-grip')).toBeVisible();
  expect((await serverNames()).slice(0, 3)).toEqual(NAMES.slice(0, 3)); // the amount in the name decides at first
  const first = (await shown(page)).slice(0, 6);
  // the first donor down to the 4th place (3 rows of 46px)
  await finger(page, 0, (y) => [y + 46 * 3 + 6]);
  const want = moved(NAMES, NAMES[0], 3).slice(0, 6);
  await expect.poll(async () => (await shown(page)).slice(0, 6)).toEqual(want);
  await expect.poll(async () => (await serverNames()).slice(0, 6)).toEqual(want);
  expect(first[0]).toBe(NAMES[0]);
  // the 4th (that donor) back up to the top
  await finger(page, 3, (y) => [y - 46 * 3 - 6]);
  await expect.poll(async () => (await serverNames()).slice(0, 6)).toEqual(NAMES.slice(0, 6));
});

test('near the bottom edge the list scrolls by itself, so a donor can be taken far down', async ({
  page,
}) => {
  await open(page);
  await page.waitForTimeout(800);
  const box = await page.locator('#donorTable').boundingBox();
  const before = await serverNames();
  await finger(page, 1, (y) => [box.y + box.height - 20], 2500);
  await expect.poll(async () => (await serverNames()).indexOf(NAMES[1])).toBeGreaterThan(12); // far below the first screen, in one drag
  const after = await serverNames();
  const at = after.indexOf(NAMES[1]);
  expect(after.filter((n) => n !== NAMES[1])).toEqual(before.filter((n) => n !== NAMES[1]));
  // a reload keeps it
  await page.reload();
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
  expect((await serverNames()).indexOf(NAMES[1])).toBe(at);
});

test('the dragged order wins over the amount, DM Sorted sends in it, and a later donor follows', async ({
  page,
}) => {
  const posts = await open(page, true);
  const order = await serverNames();
  await page.locator('#donorSendImportant').click();
  await expect(page.locator('#batchStart')).toBeEnabled();
  await page.locator('#batchStart').click();
  await expect.poll(() => posts.length).toBe(1);
  const all = (await api(port, '/donors?tab=sorted')).items;
  const byId = Object.fromEntries(all.map((d) => [d.id, d.name]));
  expect(mine(posts[0].ids.map((i) => ({ name: byId[i] })))).toEqual(order);
  // a donor added later, with a huge amount, follows the owner's order
  await api(port, '/donors', { action: 'add', name: 'SortDrag Late 900k', phone: '03005560999' });
  const now = await serverNames();
  expect(now.slice(0, N)).toEqual(order);
  expect(now[N]).toBe('SortDrag Late 900k');
  // and "back to the amount order" puts everything by its amount again
  await api(port, '/donors', { action: 'sorted_reset' });
  expect((await serverNames())[0]).toBe('SortDrag Late 900k');
});
