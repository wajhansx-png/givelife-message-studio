/* Top donors: hold ≡ and drag a donor up or down. It is inserted where it lands and the ones between shift by one (never
   swapped); the order is saved on the server (DM Top sends in it) and survives a reload. Also the big, quiet right tab
   on a computer (name on one left line, its number right after, picked tab solid blue, every tab visible). Fake
   WhatsApp only: nothing is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2701;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

let seeded = 0;
async function seed(prefix, n = 6) {
  for (let i = 1; i <= n; i++) {
    const r = await api(port, '/donors', {
      action: 'add',
      name: `${prefix} ${i}`,
      phone: '0300' + String(5550000 + ++seeded),
    });
    await api(port, '/donors', { action: 'update', id: r.donor.id, important: true });
    await api(port, '/donors', { action: 'update', id: r.donor.id, top_donor: true });
  }
}
async function open(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/top');
  await expect(page.locator('#donorRows .donor-row[data-sort]').first()).toBeVisible();
}
const names = (page) =>
  page
    .locator('#donorRows .donor-row[data-sort] .donor-name')
    .evaluateAll((e) => e.map((x) => x.textContent));
const serverNames = async () =>
  (await api(port, '/donors?tab=top')).items.filter((d) => !d.group).map((d) => d.name);
async function drag(page, from, to) {
  const rows = page.locator('#donorRows .donor-row[data-sort]');
  await rows.nth(Math.max(from, to)).scrollIntoViewIfNeeded(); // the list can be longer than the screen
  const g = await rows.nth(from).locator('.donor-grip').boundingBox();
  const t = await rows.nth(to).boundingBox();
  const x = g.x + g.width / 2;
  await page.mouse.move(x, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, t.y + t.height / 2 + (to < from ? -6 : 6), { steps: 14 });
  await page.mouse.up();
}
function moved(list, name, at) {
  const out = list.filter((n) => n !== name);
  out.splice(at, 0, name);
  return out;
}

for (const [width, height] of [
  [1440, 900],
  [390, 800],
]) {
  test(`drag a Top donor up and down at ${width}px: inserted, the others shift by one, saved`, async ({
    page,
  }) => {
    const p = 'D' + width;
    await seed(p);
    await open(page, width, height);
    const start = await names(page);
    const six = start.indexOf(p + ' 6'),
      two = start.indexOf(p + ' 2');
    expect(six).toBeGreaterThan(two);
    // the grip is a real tap target, inside the screen
    const g = await page.locator('#donorRows .donor-grip').nth(six).boundingBox();
    expect(g.width).toBeGreaterThanOrEqual(44);
    expect(g.height).toBeGreaterThanOrEqual(36);
    expect(g.x + g.width).toBeLessThanOrEqual(width);
    // 6th -> 2nd: the old 2nd..5th each move down by one (an insert, not a swap)
    await drag(page, six, two);
    const up = moved(start, p + ' 6', two);
    await expect.poll(() => names(page)).toEqual(up);
    await expect.poll(serverNames).toEqual(up);
    // the numbers follow the order: 1, 2, 3 …
    const ranks = await page
      .locator('#donorRows .donor-row[data-sort] .donor-name')
      .evaluateAll((e) => e.map((x) => x.dataset.rank));
    expect(ranks).toEqual(up.map((_, i) => String(i + 1)));
    // it stays after a reload (DM Top sends in this order)
    await page.reload();
    await expect(page.locator('#donorRows .donor-row[data-sort]').first()).toBeVisible();
    await expect.poll(() => names(page)).toEqual(up);
    // and back down: 2nd -> 5th
    await drag(page, two, two + 3);
    const down = moved(up, up[two], two + 3);
    await expect.poll(() => names(page)).toEqual(down);
    await expect.poll(serverNames).toEqual(down);
  });
}

test('the keyboard moves a Top donor too: ArrowDown, then ArrowUp', async ({ page }) => {
  await seed('Dk');
  await open(page, 1440, 900);
  const start = await names(page);
  const at = start.indexOf('Dk 3');
  const grip = page.locator('#donorRows .donor-grip').nth(at);
  await grip.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => names(page)).toEqual(moved(start, 'Dk 3', at + 1));
  await page.keyboard.press('ArrowUp'); // the new row keeps the focus
  await expect.poll(() => names(page)).toEqual(start);
  await expect.poll(serverNames).toEqual(start);
});

test('a donor added to Top later joins at the bottom; a search shows no grips', async ({
  page,
}) => {
  await seed('Dn', 3);
  await open(page, 1440, 900);
  const start = await names(page);
  await drag(page, start.indexOf('Dn 3'), start.indexOf('Dn 1')); // owner puts Dn 3 first
  await expect.poll(serverNames).toEqual(moved(start, 'Dn 3', start.indexOf('Dn 1')));
  const r = await api(port, '/donors', { action: 'add', name: 'Dn Late', phone: '03005559999' });
  await api(port, '/donors', { action: 'update', id: r.donor.id, important: true });
  await api(port, '/donors', { action: 'update', id: r.donor.id, normal_amount: 90000 });
  await api(port, '/donors', { action: 'update', id: r.donor.id, top_donor: true });
  await page.reload();
  await expect(page.locator('#donorRows .donor-row[data-sort]').first()).toBeVisible();
  const list = await names(page);
  expect(list[list.length - 1]).toBe('Dn Late'); // biggest money, but the owner's order comes first
  await page.locator('#donorSearch').fill('Dn');
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
  await expect(page.locator('#donorRows .donor-grip')).toHaveCount(0);
});

for (const [width, height] of [
  [900, 800],
  [1000, 720],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
])
  test(`the right tab is big, left-aligned and fully visible at ${width}x${height}`, async ({
    page,
  }) => {
    await seed('Rt', 2);
    await open(page, width, height);
    const info = await page.evaluate(() => {
      const panel = document.querySelector('#donorsPage .donor-tabs').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('#donorsPage .donor-tabs > [data-tab]')].map(
        (b) => {
          const r = b.getBoundingClientRect(),
            n = b.querySelector('.tab-name'),
            c = b.querySelector('.tab-count'),
            nr = n.getBoundingClientRect(),
            cr = c.getBoundingClientRect();
          return {
            tab: b.dataset.tab,
            top: r.top,
            bottom: r.bottom,
            left: r.left,
            right: r.right,
            h: r.height,
            nameLeft: nr.left,
            nameCut: n.scrollWidth > n.clientWidth + 1,
            countRight: cr.right,
            countLeft: cr.left,
            nameRight: nr.right,
            bg: getComputedStyle(b).backgroundColor,
            sel: b.getAttribute('aria-selected') === 'true',
            zero: b.hasAttribute('data-zero'),
            count: c.textContent,
            fs: parseFloat(getComputedStyle(n).fontSize),
          };
        },
      );
      return { panelTop: panel.top, panelBottom: panel.bottom, tabs };
    });
    expect(info.tabs).toHaveLength(12); // + LUMS (owner, 2026-12-21)
    for (const t of info.tabs) {
      expect(t.h, t.tab + ' height').toBeGreaterThanOrEqual(height <= 740 ? 39.9 : 41.9); // 42px rows; on a window 740px high or less the 12 rows shrink to 40px (sub-pixel rounding may show 41.99999)
      expect(t.fs, t.tab + ' text size').toBeGreaterThanOrEqual(18);
      expect(t.top, t.tab + ' inside the panel (top)').toBeGreaterThanOrEqual(info.panelTop - 1);
      expect(t.bottom, t.tab + ' inside the panel (bottom)').toBeLessThanOrEqual(
        info.panelBottom + 1,
      );
      expect(t.nameCut, t.tab + ' name is whole').toBe(false);
      expect(t.countRight, t.tab + ' number inside the row').toBeLessThanOrEqual(t.right - 4);
      expect(t.countLeft - t.nameRight, t.tab + ' number right after the name').toBeLessThanOrEqual(
        14,
      );
      expect(
        Math.abs(t.nameLeft - info.tabs[0].nameLeft),
        t.tab + ' on the same left line',
      ).toBeLessThanOrEqual(1);
      expect(t.zero, t.tab + ' empty fades').toBe(t.count === '0');
    }
    expect(info.tabs.find((t) => t.sel).bg).toBe('rgb(0, 102, 224)');
    expect(info.tabs.find((t) => t.tab === 'top').sel).toBe(true);
  });
