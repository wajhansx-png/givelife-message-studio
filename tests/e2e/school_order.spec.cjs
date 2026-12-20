/* Giki / Fast / LSE tabs and the Giki page list: hold ≡ and drag a person up or down (like Top donors), or use Move up /
   Move down in the name menu (computer and phone). The order is saved (DM Giki / DM all send in it) and survives a reload.
   Fake WhatsApp only: nothing is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2911;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const WORD = { giki: 'Giki', fast: 'Fast', lse: 'LSE' };
let seeded = 0;
async function seed(school, tag, n = 5) {
  for (let i = 1; i <= n; i++)
    await api(port, '/donors', {
      action: 'add',
      name: `${tag} ${i} ${WORD[school]}`,
      phone: '0300' + String(6660000 + ++seeded),
    });
}
async function open(page, school, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/' + school);
  await expect(page.locator('#donorRows .donor-row[data-sort]').first()).toBeVisible();
}
const names = (page) =>
  page
    .locator('#donorRows .donor-row[data-sort] .donor-name')
    .evaluateAll((e) => e.map((x) => x.textContent));
const serverNames = async (school) =>
  (await api(port, '/donors?tab=' + school)).items.map((d) => d.name);
async function drag(
  page,
  from,
  to,
  rowSel = '#donorRows .donor-row[data-sort]',
  grip = '.donor-grip',
) {
  const rows = page.locator(rowSel);
  await rows.nth(Math.max(from, to)).scrollIntoViewIfNeeded();
  const g = await rows.nth(from).locator(grip).boundingBox();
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

for (const school of ['giki', 'fast', 'lse'])
  for (const [width, height] of [
    [1440, 900],
    [390, 800],
  ])
    test(`${WORD[school]} tab at ${width}px: drag ≡ moves a person, numbers follow, saved and kept after a reload`, async ({
      page,
    }) => {
      const tag = 'O' + school[0] + width;
      await seed(school, tag);
      await open(page, school, width, height);
      const start = await names(page);
      expect(start.filter((n) => n.startsWith(tag))).toHaveLength(5);
      const grips = page.locator('#donorRows .donor-grip');
      expect(await grips.count()).toBe(start.length);
      const g = await grips.nth(0).boundingBox();
      expect(g.width).toBeGreaterThanOrEqual(44);
      expect(g.x + g.width).toBeLessThanOrEqual(width);
      const last = start.length - 1;
      await drag(page, last, 0);
      const up = moved(start, start[last], 0);
      await expect.poll(() => names(page)).toEqual(up);
      await expect.poll(() => serverNames(school)).toEqual(up);
      const ranks = await page
        .locator('#donorRows .donor-row[data-sort] .donor-name')
        .evaluateAll((e) => e.map((x) => x.dataset.rank));
      expect(ranks).toEqual(up.map((_, i) => String(i + 1)));
      await page.reload();
      await expect(page.locator('#donorRows .donor-row[data-sort]').first()).toBeVisible();
      await expect.poll(() => names(page)).toEqual(up);
      // down again: first -> third
      await drag(page, 0, 2);
      const down = moved(up, up[0], 2);
      await expect.poll(() => names(page)).toEqual(down);
      await expect.poll(() => serverNames(school)).toEqual(down);
    });

test('the keyboard moves a person in a school tab', async ({ page }) => {
  await seed('fast', 'Ok');
  await open(page, 'fast', 1440, 900);
  const start = await names(page);
  const at = start.findIndex((n) => n.startsWith('Ok 3'));
  await page.locator('#donorRows .donor-grip').nth(at).focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => names(page)).toEqual(moved(start, start[at], at + 1));
  await expect.poll(() => serverNames('fast')).toEqual(moved(start, start[at], at + 1));
});

test('one school order does not touch another tab, and a search shows no grips', async ({
  page,
}) => {
  await seed('lse', 'Ow');
  await open(page, 'lse', 1440, 900);
  const before = await serverNames('giki');
  const start = await names(page);
  await drag(
    page,
    start.findIndex((n) => n.startsWith('Ow 3')),
    0,
  );
  await expect.poll(() => serverNames('lse').then((n) => n[0])).toMatch(/^Ow 3/);
  expect(await serverNames('giki')).toEqual(before);
  await page.locator('#donorSearch').fill('Ow 2');
  await expect(page.locator('#donorRows .donor-row')).toHaveCount(1);
  await expect(page.locator('#donorRows .donor-grip')).toHaveCount(0);
});

test('computer: the name menu has Move up / Move down and it follows the ≡ order', async ({
  page,
}) => {
  await seed('giki', 'Om');
  await open(page, 'giki', 1440, 900);
  const start = await names(page);
  const at = start.findIndex((n) => n.startsWith('Om 3'));
  await page.locator('#donorRows .donor-row .donor-name').nth(at).click();
  const down = page.locator('.donor-more[open] [data-move="down"]');
  const up = page.locator('.donor-more[open] [data-move="up"]');
  await expect(down).toBeVisible();
  await expect(up).toBeVisible();
  await down.click();
  await expect.poll(() => names(page)).toEqual(moved(start, start[at], at + 1));
  await expect.poll(() => serverNames('giki')).toEqual(moved(start, start[at], at + 1));
  // the first person cannot go up
  await page.locator('#donorRows .donor-row .donor-name').first().click();
  await expect(page.locator('.donor-more[open] [data-move="up"]')).toBeDisabled();
});

test('phone: a name picked in the sheet can be moved down, and the sheet stays open for another move', async ({
  page,
}) => {
  await seed('fast', 'Op');
  await open(page, 'fast', 390, 800);
  const start = await names(page);
  const at = start.findIndex((n) => n.startsWith('Op 2'));
  await page.locator('#donorRows .donor-row .donor-name').nth(at).click();
  const down = page.locator('.donor-more[open] [data-move="down"]');
  await expect(down).toBeVisible();
  await down.click();
  await expect.poll(() => names(page)).toEqual(moved(start, start[at], at + 1));
  const again = page.locator('.donor-more[open] [data-move="down"]');
  await expect(again).toBeVisible(); // the sheet is still open
  await again.click();
  await expect.poll(() => names(page)).toEqual(moved(start, start[at], at + 2));
  await expect.poll(() => serverNames('fast')).toEqual(moved(start, start[at], at + 2));
});

test('DM Giki sends in the dragged order', async ({ page }) => {
  await seed('giki', 'Oq');
  await open(page, 'giki', 1440, 900);
  const start = await names(page);
  const mine = start.filter((n) => n.startsWith('Oq'));
  await drag(page, start.indexOf(mine[mine.length - 1]), 0);
  const order = (await api(port, '/donors?tab=giki')).items.map((d) => d.name);
  expect(order[0]).toBe(mine[mine.length - 1]);
});

for (const [width, height] of [
  [1440, 900],
  [390, 800],
])
  test(`Giki page at ${width}px: ≡ on every person, drag saves the order (DM all sends in it)`, async ({
    page,
  }) => {
    const tag = 'Gp' + width;
    for (let i = 1; i <= 4; i++)
      await api(port, '/giki/volunteers', {
        action: 'add',
        name: `${tag} ${i}`,
        phone: '1555' + String(7770000 + ++seeded),
      });
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/giki');
    await expect(page.locator('#donorVolunteers .vol-row').first()).toBeVisible();
    const rows = page.locator('#donorVolunteers .vol-row[data-sort]');
    const list = () =>
      rows
        .locator('.vol-name')
        .evaluateAll((e) => e.map((x) => x.textContent.replace(/^\d+\.\s*/, '')));
    const start = await list();
    expect(start.length).toBeGreaterThanOrEqual(4);
    const g = await rows.first().locator('.vol-grip').boundingBox();
    expect(g.width).toBeGreaterThanOrEqual(44);
    expect(g.x + g.width).toBeLessThanOrEqual(width);
    const last = start.length - 1;
    await drag(page, last, 0, '#donorVolunteers .vol-row[data-sort]', '.vol-grip');
    const up = moved(start, start[last], 0);
    await expect.poll(list).toEqual(up);
    const saved = async () =>
      (await api(port, '/giki/volunteers')).items.map((d) => d.name).filter((n) => up.includes(n));
    await expect.poll(saved).toEqual(up);
    await page.reload();
    await expect(page.locator('#donorVolunteers .vol-row').first()).toBeVisible();
    await expect.poll(list).toEqual(up);
    // the keyboard too
    await rows.first().locator('.vol-grip').focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(list).toEqual(moved(up, up[0], 1));
    await expect.poll(saved).toEqual(moved(up, up[0], 1));
  });
