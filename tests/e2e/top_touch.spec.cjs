/* Top donors on a phone with a real finger (touch events, not a mouse): hold ≡ and drag up or down. Every Top donor has the
   handle, a Giki / Fast / LSE donor too, and there are no group headings. The order is saved on the server. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2801;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 386, height: 641 },
});
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (const [i, name] of ['Sohaib Top', 'Bilal Top'].entries()) {
    const r = await api(port, '/donors', { action: 'add', name, phone: '0300555010' + i });
    await api(port, '/donors', { action: 'update', id: r.donor.id, important: true });
    await api(port, '/donors', { action: 'update', id: r.donor.id, top_donor: true });
  }
  await api(port, '/donors', {
    action: 'group_numbers',
    group: 'GIKI',
    text: '1. Giki Good - 0300 5550201\n2. Giki Two - 0300 5550202',
  });
});
test.afterAll(() => server?.kill());

const serverNames = async () => (await api(port, '/donors?tab=top')).items.map((d) => d.name);
const shown = (page) =>
  page.locator('#donorRows .donor-row .donor-name').evaluateAll((e) => e.map((x) => x.textContent));
/* a finger: touch start on the ≡ of row `from`, slide to row `to`, lift */
async function finger(page, from, to) {
  const rows = page.locator('#donorRows .donor-row');
  const g = await rows.nth(from).locator('.donor-grip').boundingBox();
  const t = await rows.nth(to).boundingBox();
  const x = g.x + g.width / 2;
  const y0 = g.y + g.height / 2;
  const y1 = t.y + t.height / 2 + (to < from ? -6 : 6);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });
  await send('touchStart', y0);
  for (let i = 1; i <= 14; i++) {
    await page.waitForTimeout(16);
    await send('touchMove', y0 + ((y1 - y0) * i) / 14);
  }
  await send('touchEnd', y1);
}

test('every Top donor has a ≡, there are no group headings, and a finger moves a donor up and down', async ({
  page,
}) => {
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/top');
  const rows = page.locator('#donorRows .donor-row');
  await expect(rows).toHaveCount(4);
  await expect(page.locator('#donorRows .donor-grip')).toHaveCount(4); // the Giki ones too
  await expect(page.locator('#donorRows .donor-group-head')).toHaveCount(0);
  const start = await shown(page);
  expect(start.slice(0, 2)).toEqual(['Sohaib Top', 'Bilal Top']);
  // a Giki donor (last row) up to the top
  await finger(page, 3, 0);
  await expect.poll(() => shown(page)).toEqual([start[3], start[0], start[1], start[2]]);
  await expect.poll(serverNames).toEqual([start[3], start[0], start[1], start[2]]);
  await expect(rows.first().locator('.donor-name')).toHaveAttribute('data-rank', '1');
  // and one down again (the first to the third place)
  await finger(page, 0, 2);
  await expect.poll(() => shown(page)).toEqual([start[0], start[1], start[3], start[2]]);
  await expect.poll(serverNames).toEqual([start[0], start[1], start[3], start[2]]);
  // the saved order survives a reload
  await page.reload();
  await expect(rows).toHaveCount(4);
  expect(await shown(page)).toEqual([start[0], start[1], start[3], start[2]]);
});
