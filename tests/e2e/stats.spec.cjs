/* Stats (owner, 2026-12-28): is it going better? Blue = now, grey = before. The page shows facts only and never sends.
   Made-up donors, a team of three and the case before, on its own fake server (tests/preview_fake.py, stats_demo). */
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

const start = async (page, w = 390, h = 752) => {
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
  await expect(page.locator('#stPage .st-list')).toBeVisible();
};
const tab = (page, name) =>
  page.locator('#stTabs').getByRole('button', { name, exact: true }).click();
const row = (page, name) => page.locator('#stPage .st-list > button', { hasText: name });
const words = (page) => page.locator('#stPage .st-line b');
const rows = (page) => page.locator('#stPage .st-list > button');
const closed = (page) => expect(page.locator('#stPage')).not.toHaveAttribute('open', '');

test('phone: today and yesterday, 3 days, week and case; a tap on a number shows its line', async ({
  page,
}) => {
  const errors = await start(page);
  await fromMore(page);
  await expect(words(page)).toHaveText('Rs. 5,000 more');
  // the app's own five of today and the four the team typed; every person is in exactly one line
  await expect(rows(page)).toHaveText([
    'Raised9,0004,000',
    'Donated11',
    'Messaged912',
    'Answered45',
    'Left on seen23',
    'Not seen34',
  ]);
  await row(page, 'Answered').click();
  await expect(words(page)).toHaveText('1 to reach yesterday'); // the day is not over: never "fewer"
  await expect(page.locator('#stPage .st-line h3')).toHaveText('Answered');
  await expect(page.locator('#stPage .st-axis > div')).toHaveCount(7);
  await tab(page, 'Week');
  await expect(page.locator('#stPage .st-legend')).toContainText('Last 7 days7 days before');
  await expect(row(page, 'Answered')).toHaveText('Answered3531');
  await expect(words(page)).toHaveText('4 more');
  await expect(page.locator('#stPage .st-axis')).not.toContainText('Today'); // finished days only
  await tab(page, '3 days');
  await expect(row(page, 'Raised')).toHaveText('Raised14,00010,000');
  await tab(page, 'Case');
  await row(page, 'Raised').click();
  await expect(page.locator('#stPage .st-line h3')).toHaveText('Raised in 7 days');
  await expect(words(page)).toHaveText('Rs. 11,000 more');
  await expect(row(page, 'Raised')).toHaveText('Raised33,00022,000');
  await page.locator('#stPage .st-other').click();
  await expect(page.locator('#stCases .st-row')).toContainText('Sample case');
  await page.locator('#stCases .st-row').click();
  await expect(page.locator('#stCases')).not.toHaveAttribute('open', '');
  const back = await page.locator('#stPage .st-back').boundingBox();
  expect((back.x + back.width / 2) / 390).toBeGreaterThan(0.55);
  expect((back.x + back.width / 2) / 390).toBeLessThan(0.82);
  expect(back.height).toBeGreaterThanOrEqual(44);
  await page.locator('#stPage .st-back').click();
  await closed(page);
  expect(errors).toEqual([]);
});

test('phone: the names behind a number; asked to stop and undo; Back closes one thing', async ({
  page,
}) => {
  await start(page);
  await fromMore(page);
  await expect(page.locator('#stPage .st-names')).toHaveCount(0); // money has no names
  await row(page, 'Left on seen').click();
  await page.locator('#stPage .st-names').click();
  const sheet = page.locator('#stPeople');
  await expect(sheet.locator('h3')).toHaveText('Left on seen · 2');
  await expect(sheet.locator('.st-person')).toHaveCount(2);
  await expect(sheet.locator('.st-person').first()).toContainText('Seen ');
  const stop = sheet.locator('.st-stop').first();
  await stop.click();
  await expect(stop).toHaveText('Stopped ✓ Undo');
  await expect(sheet.locator('[role="status"]')).toContainText('left out of bulk DMs');
  await stop.click();
  await expect(stop).toHaveText('Asked to stop');
  await page.goBack();
  await expect(sheet).not.toHaveAttribute('open', '');
  await expect(page.locator('#stPage')).toHaveAttribute('open', '');
  await tab(page, 'Case');
  await row(page, 'Donated').click();
  await page.locator('#stPage .st-names').click();
  await expect(sheet.locator('.st-person')).toHaveCount(7);
  await sheet.locator('.st-go').click();
  await row(page, 'Answered').click();
  await page.locator('#stPage .st-names').click();
  await expect(sheet).toContainText('Donated ✓');
  await expect(sheet).toContainText('Reacted');
  await expect(sheet).toContainText('typed by the team (no names)');
  await sheet.locator('.st-go').click();
  await page.waitForFunction(() => !window.history.state.dead); // Done has taken its own step
  await page.goBack();
  await closed(page);
});

test('what the app did not count yet is a dash, never 0, and is not compared', async ({ page }) => {
  await start(page);
  await page.route('**/stats', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.days.slice(0, -1).forEach((d) => (d.raised = null));
    await route.fulfill({ response, json });
  });
  await fromMore(page);
  await expect(row(page, 'Raised')).toHaveText('Raised9,000–');
  await expect(words(page)).toHaveText('');
  await expect(page.locator('#stPage .st-list p')).toContainText('did not count this yet');
  await tab(page, 'Week');
  await expect(row(page, 'Raised')).toHaveText('Raised––');
});

test('a teammate gets a link, types a day on their own page, and the owner sees it', async ({
  page,
  browser,
}) => {
  await start(page);
  await fromMore(page);
  const foot = page.locator('#stPage .st-foot .st-team');
  await expect(foot).toHaveText('Team 2 of 3 ›');
  await foot.click();
  const team = page.locator('#stTeam'),
    mate = page.locator('#stMate');
  await expect(team.locator('.st-person').first()).toContainText('5 messaged, counted by itself');
  await expect(team.locator('.st-person', { hasText: 'Omar' })).toContainText(
    'Not yet · missing: ',
  );
  await expect(team.getByRole('button', { name: 'Remind' })).toHaveCount(1);
  const name = '<img src=x onerror=__hit=1>'; // short enough to be kept whole
  await team.locator('input').fill(name);
  await team.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(mate.locator('h3')).toHaveText(name);
  await page.evaluate(() => (window.open = (url) => (window.__sent = url)));
  await mate.getByRole('button', { name: 'Send link' }).click();
  const link = decodeURIComponent(await page.evaluate(() => window.__sent))
    .split(' ')
    .at(-1);
  expect(link).toMatch(/\/team#[0-9a-f]{12}-[0-9a-f]{40}$/);

  const context = await browser.newContext({ viewport: { width: 390, height: 752 } });
  const own = await context.newPage();
  await own.goto(link);
  await expect(own.locator('#name')).toHaveText(name);
  await expect(own.locator('#day')).toHaveText('Today');
  await own.locator('[name="messaged"]').fill('5');
  await own.locator('[name="answered"]').fill('6');
  await expect(own.locator('#say')).toContainText('more than Messaged');
  await own.locator('#save').click();
  await expect(own.locator('#save')).toHaveText('Save');
  await own.locator('[name="answered"]').fill('2');
  await own.locator('[name="left_seen"]').fill('1');
  await expect(own.locator('#rest')).toHaveText('2');
  await own.locator('[name="donated"]').fill('1');
  await own.locator('[name="donated"]').press('Enter');
  await expect(own.locator('#save')).toHaveText('✓ Saved');
  // another day saves what is typed first, and the day comes back as it was
  await own.locator('[name="messaged"]').fill('7');
  await own.locator('#older').click();
  await expect(own.locator('#day')).toHaveText('Yesterday');
  await expect(own.locator('[name="messaged"]')).toHaveValue('');
  await own.locator('#newer').click();
  await expect(own.locator('[name="messaged"]')).toHaveValue('7');
  // the keyboard open: every field and Save stay in sight
  await own.setViewportSize({ width: 360, height: 400 });
  const save = await own.locator('#save').boundingBox();
  expect(save.y + save.height).toBeLessThanOrEqual(400);
  await context.close();

  await mate.locator('.st-soft', { hasText: 'Done' }).click();
  await team.locator('.st-go').click();
  await page.locator('#stPage .st-back').click();
  await closed(page);
  await fromMore(page);
  await expect(foot).toHaveText('Team 3 of 4 ›');
  await expect(row(page, 'Messaged')).toHaveText('Messaged1612');
  // the owner puts it right, then takes them off: the link is dead, the numbers stay
  await foot.click();
  await team.locator('.st-row', { hasText: name }).click();
  await expect(mate.locator('[name="messaged"]')).toHaveValue('7');
  await mate.locator('[name="messaged"]').fill('5');
  await mate.getByRole('button', { name: 'Save' }).click();
  await expect(mate.locator('.st-go')).toHaveText('✓ Saved');
  await mate.getByRole('button', { name: 'Remove from team' }).click();
  await mate.getByRole('button', { name: 'Remove? Their link stops' }).click();
  await expect(mate).not.toHaveAttribute('open', '');
  await expect(team.locator('.st-row')).toHaveCount(3);
  await team.locator('.st-go').click();
  await expect(row(page, 'Messaged')).toHaveText('Messaged1412');
  expect(await page.evaluate(() => window.__hit)).toBeUndefined();
  const gone = await browser.newPage();
  await gone.goto(link);
  await expect(gone.locator('#say')).toContainText('This link does not work');
  await expect(gone.locator('#numbers')).toBeHidden();
  await gone.close();
});

test('every size: nothing cut, nothing wider than the screen, Back in sight', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.GLStats.open());
  await expect(page.locator('#stPage .st-list')).toBeVisible();
  for (const [w, h] of [
    [280, 653],
    [320, 568],
    [360, 640],
    [390, 752],
    [430, 932],
    [600, 960],
    [820, 1180],
    [900, 600],
    [1280, 720],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    for (const name of ['Day', '3 days', 'Week', 'Case']) {
      await tab(page, name);
      const bad = await page.evaluate(() => {
        const box = document.getElementById('stPage');
        return [...box.querySelectorAll('h2, h3, button, b, i, span')]
          .filter((n) => n.offsetParent && n.textContent.trim())
          .filter((n) => {
            const r = n.getBoundingClientRect();
            return (
              r.right > innerWidth + 1 ||
              r.left < 0 ||
              n.scrollWidth > n.clientWidth + 1 + (n.clientWidth ? 0 : 1e6)
            );
          })
          .map((n) => n.className + ':' + n.textContent.slice(0, 30));
      });
      expect(bad, `${w}x${h} ${name}`).toEqual([]);
    }
    const last = page.locator(w < 900 ? '#stPage .st-back' : '#stPage .st-list > button >> nth=-1');
    const box = await last.boundingBox();
    expect(box.y + box.height, `${w}x${h}`).toBeLessThanOrEqual(h);
  }
});

test('computer: the side bar opens Stats, everything on one screen, the side bar leaves it', async ({
  page,
}) => {
  const errors = await start(page, 1280, 720);
  const side = page.locator('.ui2-tab[data-tab="stats"]');
  await side.click();
  await expect(page.locator('#stPage .st-graph svg')).toBeVisible();
  await expect(page.locator('#stPage .st-list')).toBeVisible();
  await expect(side).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#stPage .st-foot')).toBeHidden();
  await expect(page.locator('#stPage .st-top .st-team')).toHaveText('Team 2 of 3 ›');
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
  await expect(page.locator('#stPage .st-list')).toBeVisible();
});
