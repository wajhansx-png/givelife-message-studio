/* Posters take turns (poster_set.py, donors.js #posterSetWrap): add, Send next, Replace, Remove, drag, and the turn a
   real group post takes. Fake WhatsApp only. */
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port =
  Number(process.env.GIVELIFE_TEST_PORT || 3011) +
  1171 +
  Number(process.env.TEST_WORKER_INDEX || 0);
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

const POSTER = fs.readFileSync(path.join(__dirname, '..', '..', 'poster.jpg'));
const pic = (name) => ({ name, mimeType: 'image/jpeg', buffer: POSTER });

async function open(page, width = 390) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.waitForFunction(() => window.GLMoneyProof && window.GLLoadPosterSet);
  await page.evaluate(() => window.GLMoneyProof.open());
  await expect(page.locator('#posterSetWrap')).toHaveAttribute('data-state', 'ready');
}
const tiles = (page) => page.locator('#posterSet .poster-tile[data-id]');
const ids = (page) => tiles(page).evaluateAll((ts) => ts.map((t) => t.dataset.id));
async function sheet(page, label) {
  await expect(page.locator('#iosActions')).toBeVisible();
  await page.locator('#iosActions button', { hasText: label }).click();
}

test('one poster: only poster 1 and ＋, nothing marked next', async ({ page }) => {
  await open(page);
  await expect(page.locator('#posterSetHead')).toHaveText('Posterstake turns');
  await expect(tiles(page)).toHaveCount(1);
  await expect(page.locator('#posterSetAdd')).toBeVisible();
  await expect(page.locator('#posterSet .is-next')).toHaveCount(0);
  await expect(page.locator('#posterSet .pt-grip')).toHaveCount(0); // poster 1 never moves
});

test('＋ adds several at once; each shows its picture, number and ≡', async ({ page }) => {
  await open(page);
  await page.locator('#posterSetFile').setInputFiles([pic('a.jpg'), pic('b.jpg'), pic('c.jpg')]);
  await expect(page.locator('#posterSetMsg')).toHaveText('3 posters added ✓');
  await expect(tiles(page)).toHaveCount(4);
  await expect(page.locator('#posterSet .pt-num')).toHaveText(['1', '2', '3', '4']);
  await expect(page.locator('#posterSet .pt-grip')).toHaveCount(3);
  await expect(
    page.locator('#posterSet .poster-tile[data-id]:not([data-id=first]):not(.no-pic) img'),
  ).toHaveCount(3);
  await expect(tiles(page).first()).toHaveClass(/is-next/); // nothing sent yet: poster 1 goes first
  await expect(tiles(page).first().locator('.pt-next')).toHaveText('Next');
  expect((await api(port, '/poster-set')).items.map((p) => p.name)).toEqual([
    'a.jpg',
    'b.jpg',
    'c.jpg',
  ]);
});

test('Send next marks it, the server agrees, and it says so where the finger is', async ({
  page,
}) => {
  await open(page);
  const before = await ids(page);
  await page.locator('#posterTile-3').click();
  await sheet(page, 'Send next');
  await expect(page.locator('#posterSetMsg')).toHaveText('Poster 3 goes next in every group.');
  await expect(tiles(page).nth(2)).toHaveClass(/is-next/);
  await expect(page.locator('#posterSet .is-next')).toHaveCount(1);
  expect((await api(port, '/poster-set')).next).toBe(before[2]);
  // the one that is already next does not offer Send next again
  await page.locator('#posterTile-3').click();
  await expect(page.locator('#iosActions button', { hasText: 'Send next' })).toHaveCount(0);
  await page.locator('#iosActions .ios-actions-cancel').click();
});

test('drag ≡ (arrow keys) reorders 2..N and poster 1 stays first', async ({ page }) => {
  await open(page);
  const [first, a, b, c] = await ids(page);
  await tiles(page).nth(3).locator('.pt-grip').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#posterSetMsg')).toHaveText(
    'Poster moved. They take turns in this order.',
  );
  expect(await ids(page)).toEqual([first, a, c, b]);
  expect((await api(port, '/poster-set')).items.map((p) => p.id)).toEqual([a, c, b]);
});

test('Replace keeps the place; Remove (red) takes it out', async ({ page }) => {
  await open(page);
  const [, a, c, b] = await ids(page);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#posterTile-2').click();
  await sheet(page, 'Replace');
  await (await chooser).setFiles([pic('new.jpg')]);
  await expect(page.locator('#posterSetMsg')).toHaveText('Poster replaced ✓');
  const now = await ids(page);
  expect(now[1]).not.toBe(a);
  expect(now.slice(2)).toEqual([c, b]);
  await page.locator('#posterTile-4').click();
  await expect(page.locator('#iosActions .ios-red')).toHaveText('Remove');
  await sheet(page, 'Remove');
  await expect(page.locator('#posterSetMsg')).toHaveText('Poster 4 removed.');
  expect(await ids(page)).toEqual(now.slice(0, 3));
});

test('a group post sends the poster whose turn it is, then the next one', async ({ page }) => {
  await open(page);
  await api(port, '/group-extras', { action: 'text_on', value: 'poster' });
  const next = (await api(port, '/poster-set')).next;
  const r = await api(port, '/send-group', {
    group: 'main',
    message: 'Turn test',
    request_id: 'poster-turn-1',
  });
  expect(r.error || '').toBe('');
  expect(r.job_id).toBeTruthy();
  await expect
    .poll(async () => (await api(port, '/poster-set')).next, { timeout: 15000 })
    .not.toBe(next);
});

test('phone and computer: the row fits, nothing scrolls, 44px+ targets', async ({ page }) => {
  for (const w of [320, 390, 768, 1440]) {
    await open(page, w);
    const box = await page.locator('#posterSet').boundingBox();
    const dlg = await page.locator('#picturesPage').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(dlg.x);
    expect(box.x + box.width).toBeLessThanOrEqual(dlg.x + dlg.width + 1);
    const add = await page.locator('#posterSetAdd').boundingBox();
    if (add && add.x + add.width <= box.x + box.width) {
      expect(add.width).toBeGreaterThanOrEqual(44);
      expect(add.height).toBeGreaterThanOrEqual(44);
    }
    const g = await page.locator('#posterSet .pt-grip').first().boundingBox();
    expect(g.width).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Escape');
  }
});

test('See bigger shows the whole poster; Remove all (asks first) leaves poster 1', async ({
  page,
}) => {
  await open(page);
  await expect(tiles(page).nth(1).locator('img')).toHaveAttribute('src', /^blob:/);
  await page.locator('#posterTile-2').click();
  await sheet(page, 'See bigger');
  await expect(page.locator('#posterBig')).toBeVisible();
  await expect(page.locator('#posterBig img')).toHaveAttribute('src', /^blob:/);
  await page.locator('#posterBig .poster-big-done').click();
  await expect(page.locator('#posterBig')).toBeHidden();
  const clear = page.locator('#posterSetClear');
  await expect(clear).toBeVisible();
  expect((await clear.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await clear.click();
  await page.locator('#iosActions .ios-actions-cancel').click(); // Cancel removes nothing
  expect((await api(port, '/poster-set')).items.length).toBeGreaterThan(0);
  await clear.click();
  await expect(page.locator('#iosActions .ios-red')).toHaveText('Remove all');
  await sheet(page, 'Remove all');
  await expect(page.locator('#posterSetMsg')).toHaveText(
    'Posters removed. Only poster 1 is sent now.',
  );
  expect((await api(port, '/poster-set')).items).toEqual([]);
  await expect(page.locator('#posterSet .poster-tile[data-id]')).toHaveCount(1);
  await expect(clear).toBeHidden();
});

test('several at once: a tile with a bar for each at once; ＋ still works while they go', async ({
  page,
}) => {
  await open(page);
  const before = (await api(port, '/poster-set')).items.length;
  // slow answers, so the tiles and the words can be seen
  await page.route('**/poster-set', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 900));
    await route.continue();
  });
  await page.locator('#posterSetFile').setInputFiles([pic('p1.jpg'), pic('p2.jpg'), pic('p3.jpg')]);
  await expect(page.locator('#posterSet .pt-pending')).toHaveCount(3); // all three at once
  await expect(page.locator('#posterSetMsg')).toHaveText(/^Adding \d of 3…$/);
  await expect(page.locator('#posterSet .pt-pending').first()).toContainText(/Sending|Saving/);
  await expect(page.locator('#posterSet .pt-pending .pt-bar')).toHaveCount(3);
  // ＋ is still there and opens the picker while the others go up
  const plus = page.locator('#posterSetAdd');
  await expect(plus).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), plus.click()]);
  await chooser.setFiles([pic('p4.jpg')]);
  await expect(page.locator('#posterSetMsg')).toHaveText('4 posters added ✓', { timeout: 20000 });
  await expect(page.locator('#posterSet .pt-pending')).toHaveCount(0);
  await expect(tiles(page)).toHaveCount(before + 1 + 4);
  expect((await api(port, '/poster-set')).items.length).toBe(before + 4);
  // the tile numbers follow each other and the page never scrolls sideways past the picture row
  await expect(page.locator('#posterSet .pt-num').last()).toHaveText(String(before + 5));
});

test('a cancelled Replace never turns ＋ into a Replace; a bad file says so in red', async ({
  page,
}) => {
  await open(page);
  const before = (await api(port, '/poster-set')).items.map((p) => p.id);
  expect(before.length).toBeGreaterThan(0);
  // Replace on poster 2, then the picker is closed without a file
  await tiles(page).nth(1).locator('.poster-tile-main').click();
  const [closed] = await Promise.all([page.waitForEvent('filechooser'), sheet(page, 'Replace')]);
  expect(closed).toBeTruthy();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#posterSetAdd').click(),
  ]);
  await chooser.setFiles([pic('new.jpg')]);
  await expect(page.locator('#posterSetMsg')).toHaveText('1 poster added ✓');
  const after = (await api(port, '/poster-set')).items;
  expect(after.length).toBe(before.length + 1);
  expect(after.slice(0, before.length).map((p) => p.id)).toEqual(before); // nothing was replaced
  // a file that is not a picture: plain words, in red, nothing added
  await page
    .locator('#posterSetFile')
    .setInputFiles([
      { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') },
    ]);
  await expect(page.locator('#posterSetMsg')).toContainText('could not be read');
  await expect(page.locator('#posterSetMsg')).toHaveAttribute('data-kind', 'err');
  await expect(page.locator('#posterSetMsg')).toHaveCSS('color', 'rgb(255, 69, 58)');
  expect((await api(port, '/poster-set')).items.length).toBe(after.length);
  await expect(page.locator('#posterSet .pt-pending')).toHaveCount(0);
});
