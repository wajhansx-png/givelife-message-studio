/* Stats (owner, 2026-12-27): how the donor DMs of a case did. The page shows facts only and never sends. Made-up donors
   and results on its own fake server (tests/preview_fake.py, stats_demo). */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 3101;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await startOwnServer(port);
  await api(port, '/__test/seed', { stats_demo: true });
});
test.afterAll(() => server?.kill());

const open = async (page, w, h) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(page.locator('#leftChip')).toContainText('25,000');
  return errors;
};
const fromMore = async (page) => {
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2StatsTile').click();
  await expect(page.locator('#stPage .st-funnel')).toBeVisible();
};
const step = (page, name) => page.locator('#stPage .st-step', { hasText: name }).locator('b');
const lost = (page, name) => page.locator('#stPage .st-lost', { hasText: name });
const closed = (page) => expect(page.locator('#stPage')).not.toHaveAttribute('open', '');

test('phone: More opens Stats; the numbers, the days, all cases; Back goes one step', async ({
  page,
}) => {
  const errors = await open(page, 390, 760);
  await fromMore(page);
  await expect(page.locator('.st-key')).toContainText('72 messaged');
  await expect(page.locator('#stTitle')).toHaveCSS('box-shadow', 'none'); // no ring around "Stats"
  await expect(step(page, 'Saw it')).toHaveText('67');
  await expect(step(page, 'Answered')).toHaveText('33');
  await expect(step(page, 'Donated')).toHaveText('10');
  await expect(page.locator('#stPage .st-split')).toHaveText('Replied 14 · Reacted 10');
  await expect(page.locator('#stPage .st-lost.most')).toHaveCount(1);
  await expect(page.locator('#stPage .st-note')).toContainText('6 more were messaged today');
  await page.locator('#stTabs button', { hasText: 'Days' }).click();
  await expect(page.locator('#stPage .st-verdict b')).toHaveText('Better');
  await expect(page.locator('#stPage .st-day')).toHaveCount(7);
  await page.locator('#stPage .st-span button', { hasText: 'Week' }).click();
  await expect(page.locator('#stPage .st-day')).toHaveCount(8);
  await expect(page.locator('#stPage .st-verdict b')).toHaveText('Too few to compare');
  await page.locator('#stTabs button', { hasText: 'All cases' }).click();
  await expect(page.locator('#stPage .st-case')).toHaveCount(1);
  const back = await page.locator('#stPage .st-back').boundingBox();
  expect((back.x + back.width / 2) / 390).toBeGreaterThan(0.55);
  expect((back.x + back.width / 2) / 390).toBeLessThan(0.82);
  expect(back.height).toBeGreaterThanOrEqual(44);
  await page.locator('#stPage .st-back').click();
  await closed(page);
  expect(errors).toEqual([]);
});

test('phone: the names behind a number; asked to stop and undo; the phone Back closes one thing', async ({
  page,
}) => {
  await open(page, 390, 760);
  await fromMore(page);
  await lost(page, 'Left on seen').click();
  const sheet = page.locator('#stPeople');
  await expect(sheet.locator('h3')).toContainText('Left on seen · 24');
  await expect(sheet.locator('.st-person')).toHaveCount(24);
  await expect(sheet.locator('.st-person').first()).toContainText('Seen ');
  const stop = sheet.locator('.st-stop').first();
  await stop.click();
  await expect(stop).toHaveText('Stopped ✓ Undo');
  await expect(sheet.locator('[role="status"]')).toContainText('left out of bulk DMs');
  await expect(lost(page, 'Asked to stop')).toContainText('1');
  await stop.click();
  await expect(stop).toHaveText('Asked to stop');
  await expect(lost(page, 'Asked to stop')).toHaveCount(0);
  await page.goBack();
  await expect(sheet).not.toHaveAttribute('open', '');
  await expect(page.locator('#stPage')).toHaveAttribute('open', '');
  await page.goBack();
  await closed(page);
});

test('phone: typed numbers are checked, added, changed, deleted; the total shows what is raised', async ({
  page,
}) => {
  await open(page, 390, 760);
  await fromMore(page);
  await page.locator('#stPage .st-foot .st-add').click();
  const form = page.locator('#stAdd');
  await form.locator('input[name="messaged"]').fill('10');
  await form.locator('input[name="replied"]').fill('8');
  await form.locator('input[name="reacted"]').fill('8');
  await expect(form).toContainText('add up to more than Messaged');
  await form.locator('button.st-go').click();
  await expect(form.locator('[role="alert"]')).toContainText('add up to more than Messaged');
  await form.locator('input[name="reacted"]').fill('0');
  await expect(form).toContainText('Not seen yet: 2');
  await form.locator('button.st-link', { hasText: '+ Another field' }).click();
  await form.getByLabel('Name of your field').fill('<img src=x onerror=__hit=1>'); // short enough to be kept whole
  await form.getByLabel('Number', { exact: true }).fill('3');
  await form.locator('button.st-go').click();
  await expect(form).not.toHaveAttribute('open', '');
  await expect(page.locator('.st-key')).toContainText('72 messaged'); // typed today: counts from tomorrow
  await expect(page.locator('#stPage div.st-lost')).toContainText('<img src=x onerror=__hit=1>');
  expect(await page.evaluate(() => window.__hit)).toBeUndefined();
  await page.locator('#stPage .st-foot .st-add').click();
  await form.locator('.st-old button.st-link', { hasText: 'Change' }).click();
  await expect(form.locator('h3')).toHaveText('Change typed numbers');
  await expect(form.locator('input[name="messaged"]')).toHaveValue('10');
  await form.locator('input[name="messaged"]').fill('12');
  await form.locator('button.st-go').click();
  await expect(form).not.toHaveAttribute('open', '');
  await page.locator('#stPage .st-foot .st-add').click();
  await expect(form.locator('.st-old')).toContainText('12 messaged');
  const del = form.locator('.st-old .st-stop');
  await del.click();
  await expect(del).toHaveText('Delete?');
  await del.click();
  await expect(form.locator('.st-old .st-person')).toHaveCount(0);
  await form.locator('.st-x').click();
  await page.locator('#stPage .st-money button', { hasText: 'Add the total needed' }).click();
  const total = page.locator('#stTotal');
  await total.locator('input').fill('100');
  await total.locator('button.st-go').click();
  await expect(total.locator('[role="alert"]')).toContainText('cannot be less');
  await total.locator('input').fill('71,000');
  await total.locator('button.st-go').click();
  await expect(total).not.toHaveAttribute('open', '');
  await expect(page.locator('#stPage .st-money')).toContainText('Rs. 46,000');
  await expect(page.locator('#stPage .st-money')).toContainText('Rs. 25,000 left');
});

test('computer: the side bar opens Stats, everything on one screen, the side bar leaves it', async ({
  page,
}) => {
  const errors = await open(page, 1280, 720);
  const tab = page.locator('.ui2-tab[data-tab="stats"]');
  await tab.click();
  await expect(page.locator('#stPage .st-funnel')).toBeVisible();
  await expect(page.locator('#stPage .st-chart')).toBeVisible();
  await expect(page.locator('#stPage .st-cases')).toBeVisible();
  await expect(tab).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#stPage .st-foot')).toBeHidden();
  await expect(page.locator('#stPage .st-add-top')).toBeVisible();
  const funnel = await page.locator('#stPage .st-funnel').boundingBox();
  expect(funnel.y + funnel.height).toBeLessThanOrEqual(720);
  const menu = await page.locator('.ui2-tab[data-tab="message"]').boundingBox();
  await page.mouse.click(menu.x + menu.width / 2, menu.y + menu.height / 2);
  await closed(page);
  await expect(page.locator('#btnGivelife')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the Giki page opens Stats too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/giki');
  await page.waitForFunction(() => !!window.GLStats);
  await page.evaluate(() => window.GLStats.open());
  await expect(page.locator('#stPage .st-funnel')).toBeVisible();
});
