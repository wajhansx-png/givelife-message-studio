/* Computer (owner, 2026-12-22: "left side bar no button is clickable and check from other screens as well"): the left
   menu works from every page, over any window, and the last of two quick clicks wins. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const PORT =
  Number(process.env.GIVELIFE_TEST_PORT || 3003) +
  1340 +
  Number(process.env.TEST_WORKER_INDEX || 0);
const base = `http://127.0.0.1:${PORT}`;
let server;
test.beforeAll(async () => {
  server = await startOwnServer(PORT);
});
test.afterAll(() => server?.kill());
test.use({ viewport: { width: 1280, height: 593 } });

const PAGES = ['message', 'case', 'donors', 'thanks', 'chat', 'report', 'notes', 'settings'];
async function open(page, path = '/new') {
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto(base + path);
  await page.waitForSelector('.ui2-tab[data-tab="more"]', { state: 'attached' });
  await page.waitForTimeout(800);
}
// a real mouse at the button's place, as the owner clicks (never locator.click, which waits for the button to be on top)
async function menu(page, key) {
  const box = await page.locator(`.ui2-tab[data-tab="${key}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
// the case name opens the list of cases (Case setup): a box of its own, no menu button is lit
const on = (page, key) =>
  key === 'case'
    ? expect(page.locator('#suPage[open] #suTitle')).toHaveText('Cases')
    : expect(page.locator(`.ui2-tab[data-tab="${key}"]`)).toHaveAttribute('aria-current', 'true');

for (const from of PAGES)
  test(`every menu button works from ${from}`, async ({ page }) => {
    test.setTimeout(60000);
    await open(page);
    for (const to of PAGES) {
      if (to === from) continue;
      await menu(page, from);
      await on(page, from);
      await page.waitForTimeout(250);
      await menu(page, to);
      await on(page, to);
      await page.waitForTimeout(250);
    }
    await menu(page, 'more');
    await expect(page.locator('dialog.ui2-sheet[open]')).toBeVisible();
  });

test('the Giki pages: every menu button opens the real page', async ({ page }) => {
  test.setTimeout(60000);
  for (const [giki, to] of [
    ['/giki', 'message'],
    ['/giki', 'case'],
    ['/giki', 'donors'],
    ['/giki2', 'thanks'],
    ['/giki2', 'chat'],
    ['/giki2', 'notes'],
    ['/giki2', 'settings'],
  ]) {
    await open(page, giki);
    await menu(page, to);
    await page.waitForURL((u) => !u.pathname.startsWith('/giki'));
    await on(page, to);
  }
  await open(page, '/giki');
  await menu(page, 'report');
  await expect(page.locator('dialog.report-dialog[open]')).toBeVisible();
});

test('two quick clicks: the last one wins', async ({ page }) => {
  await open(page);
  for (const [a, b] of [
    ['donors', 'chat'],
    ['report', 'case'],
    ['settings', 'donors'],
  ]) {
    await menu(page, 'chat');
    await page.waitForTimeout(400);
    await menu(page, a);
    await menu(page, b);
    await page.waitForTimeout(900);
    await on(page, b);
  }
});

test('any window on top of a page never blocks the menu, and the menu lights up under the mouse', async ({
  page,
}) => {
  await open(page);
  await menu(page, 'chat');
  await on(page, 'chat');
  await page.evaluate(() => {
    const d = document.createElement('dialog');
    d.id = 'strayWindow';
    d.textContent = 'x';
    document.body.append(d);
    d.showModal();
  });
  const box = await page.locator('.ui2-tab[data-tab="donors"]').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 10);
  await expect(page.locator('.ui2-tab[data-tab="donors"]')).toHaveClass(/ui2-hover/);
  await menu(page, 'donors');
  await on(page, 'donors');
  await expect(page.locator('#strayWindow')).toBeHidden();
});
