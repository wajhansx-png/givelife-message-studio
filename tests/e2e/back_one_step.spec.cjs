const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');

/* Going back is always one step (owner, 2026-12-16): the phone's Back closes the sheet on top, never the whole app,
   and a page opened from the main screen closes straight back to it. Fake WhatsApp only: nothing is sent. */
const PORT = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2901;
let server;
test.use({ baseURL: `http://127.0.0.1:${PORT}` });
test.beforeAll(async () => (server = await startOwnServer(PORT)));
test.afterAll(() => server && server.kill());

async function home(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => {
    localStorage.setItem('givelife-cloud-key', k);
    localStorage.removeItem('givelife-last-route');
    sessionStorage.setItem('givelife-tab', '1');
  }, KEY);
  await page.goto('/new');
  await expect(page.locator('#ui2SetupCase')).toBeVisible({ timeout: 20000 });
}
const openDialogs = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('dialog[open]')].map((d) => d.id || d.className.split(' ')[0]),
  );
async function atMain(page) {
  await expect.poll(() => openDialogs(page)).toEqual([]);
  await expect.poll(() => page.evaluate(() => location.pathname + location.hash)).toBe('/new');
}
async function moreRow(page, words) {
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2Sheet button', { hasText: words }).first().click();
}

test.describe('phone 390x844', () => {
  for (const [words, dialog] of [
    ['Report', '.report-dialog'],
    ['New case', '#ui2NewCase'],
    ['Pictures', '#picturesPage'],
    ['Reply', '.replies-dialog'],
  ])
    test(`More › ${words}: the phone's Back closes it and stays in the app`, async ({ page }) => {
      await home(page, 390, 844);
      await moreRow(page, words);
      await expect(page.locator(dialog)).toBeVisible();
      await page.goBack();
      await atMain(page);
      await expect(page.locator('#ui2SetupCase')).toBeVisible();
    });

  test('the More list itself closes with Back', async ({ page }) => {
    await home(page, 390, 844);
    await page.locator('.ui2-tab[data-tab="more"]').click();
    await expect(page.locator('#ui2Sheet')).toBeVisible();
    await page.goBack();
    await atMain(page);
  });

  test('Prepare case from the main screen: Back is one step to the list, one more to the main screen', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await page.locator('#ui2SetupCase').click();
    const title = page.locator('#caseSheet #csTitle');
    await expect(title).toHaveText('Prepare case', { timeout: 20000 });
    await page.locator('#csBody .cr-srow[data-k="group"]').click();
    await expect(page.locator('#csBody .cr-page[data-k="group"]')).toBeVisible();
    await page.goBack(); // a step: back to the list (the step's own ‹ Back)
    await expect(title).toHaveText('Prepare case');
    await page.goBack(); // the list: straight back to the main screen, not the Case page
    await atMain(page);
  });

  test('Prepare case Done goes straight back to the main screen; a second Back never lands on a dead step', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await page.locator('.ui2-tab[data-tab="donors"]').click();
    await expect(page.locator('#donorsPage')).toBeVisible();
    await page.goBack();
    await atMain(page);
    await page.locator('#ui2SetupCase').click();
    await expect(page.locator('#caseSheet #csTitle')).toHaveText('Prepare case', {
      timeout: 20000,
    });
    await page.locator('#csFoot .cr-go').click();
    await atMain(page);
  });

  test('the main message box, then Back, 3 times in a row: each time one step back to the main screen', async ({
    page,
  }) => {
    await home(page, 390, 844);
    for (let round = 1; round <= 3; round++) {
      await page.locator('#groupPreview').click();
      await expect(page.locator('#csBody .cr-page[data-k="group"]')).toBeVisible({
        timeout: 20000,
      });
      if (round === 2) await page.locator('#csFoot .cr-back').click();
      else await page.goBack();
      await atMain(page);
    }
  });

  test('a donor menu closes with Back, then the Donors page', async ({ page }) => {
    await home(page, 390, 844);
    await page.locator('.ui2-tab[data-tab="donors"]').click();
    await page.locator('#donorsPage .donor-row .donor-name').first().click();
    await expect(page.locator('.dp-sheet')).toBeVisible();
    await page.goBack();
    await expect(page.locator('details.donor-more[open]')).toHaveCount(0);
    await expect(page.locator('#donorsPage')).toBeVisible();
    await page.goBack();
    await atMain(page);
  });

  test('More › Case page, then Back: one step home (the closed More list leaves no extra step)', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await moreRow(page, 'Case page');
    await expect(page.locator('#casePage')).toBeVisible();
    await page.goBack();
    await atMain(page);
  });
});

test.describe('computer 1440x900', () => {
  test('Thank donors in the left menu opens it, and its close is one step back to the main screen', async ({
    page,
  }) => {
    await home(page, 1440, 900);
    await page.locator('.ui2-tab[data-tab="thanks"]').click();
    const thanks = page.locator('#donorThanksDialog');
    await expect(thanks).toBeVisible();
    await expect(page.locator('#donorsPage')).toBeVisible();
    await thanks.getByRole('button', { name: /close/i }).first().click();
    await atMain(page);
  });

  test('Giki 1: its Back returns to the main screen without a new page, so the browser Back never loops to Giki', async ({
    page,
  }) => {
    await home(page, 1440, 900);
    await page.locator('.ui2-tab[data-tab="giki"]').click();
    await page.waitForURL('**/giki**');
    const back = page.getByRole('button', { name: 'Back to main screen' });
    await expect(back).toBeVisible({ timeout: 20000 });
    const before = await page.evaluate(() => window.history.length);
    await back.click();
    await page.waitForURL((u) => !u.pathname.startsWith('/giki'));
    await expect(page.locator('#ui2SetupCase')).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(() => window.history.length)).toBe(before);
  });

  test('Report from the left menu: Back closes it', async ({ page }) => {
    await home(page, 1440, 900);
    await page.locator('.ui2-tab[data-tab="report"]').click();
    await expect(page.locator('.report-dialog')).toBeVisible();
    await page.goBack();
    await atMain(page);
  });
});

test('a new case opens Prepare case by itself, and Done there goes back to the main screen', async ({
  page,
}) => {
  await home(page, 390, 844);
  await moreRow(page, 'New case');
  await page.locator('#ui2NcName').fill('Baby Test');
  await page.locator('#ui2NcLeft').fill('40000');
  await page.locator('.ui2-nc-go').click();
  const title = page.locator('#caseSheet #csTitle');
  await expect(title).toHaveText('Prepare case', { timeout: 20000 });
  await expect(page.locator('#caseSheet')).toContainText('Rs. 40,000');
  await page.locator('#csFoot .cr-go').click();
  await atMain(page);
  await expect(page.locator('#ui2SetupCase')).toContainText('Baby Test');
});
