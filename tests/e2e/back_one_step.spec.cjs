const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const { more, casePage, sendingPlan, settingsRow, pictures } = require('./doors.cjs');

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
/* the open case has a message of the owner's own (a tap on a plain starting text asks for one instead) */
const ownMessage = (page) =>
  page.evaluate(
    (k) =>
      fetch('/case-setup', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'message',
          kind: 'group',
          text: '*Aon needs surgery today.*\n\n🔴 *Rs. 25,000 LEFT*\n\n03097458815\n\nReply *Done*.',
        }),
      }).then((r) => r.ok),
    KEY,
  );

test.describe('phone 390x844', () => {
  for (const [words, show, dialog, under] of [
    ['Report', more('Report'), '.report-dialog', []],
    ['the case page', casePage, '#suPage', []],
    ['Auto replies in Settings', settingsRow('Auto replies'), '.replies-dialog', ['#set']],
    ['Pictures', pictures, '#picturesPage', ['#posterDialog']],
  ])
    test(`${words}: the phone's Back closes it and stays in the app`, async ({ page }) => {
      await home(page, 390, 844);
      await show(page);
      await expect(page.locator(dialog)).toBeVisible();
      await page.goBack();
      for (const page_ of under) {
        await expect(page.locator(page_)).toBeVisible();
        await page.goBack();
      }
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

  test('Case setup closes straight back to the main screen; a Back before it never leaves a dead step', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await page.locator('.ui2-tab[data-tab="donors"]').click();
    await expect(page.locator('#donorsPage')).toBeVisible();
    await page.goBack();
    await atMain(page);
    await page.locator('#ui2SetupCase').click();
    await expect(page.locator('#suPage')).toBeVisible();
    await page.locator('#suBack').click();
    await atMain(page);
  });

  test('the main message box, then Back, 3 times in a row: each time one step back to the main screen', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await ownMessage(page);
    for (let round = 1; round <= 3; round++) {
      await page.locator('#groupPreview').click();
      await expect(page.locator('#messageFocus')).toBeVisible();
      await page.waitForTimeout(300);
      if (round === 2) await page.locator('#focusBack').click();
      else await page.goBack();
      await expect(page.locator('#messageFocus')).toBeHidden();
      await atMain(page);
    }
  });

  test('typing on the message page: Back on screen ends the typing, the next one leaves', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await ownMessage(page);
    await home(page, 390, 844);
    await page.locator('#groupPreview').click();
    await page.locator('#focusEdit').click();
    await expect(page.locator('#ui2Live')).toBeVisible();
    await page.waitForTimeout(400);
    await page.locator('#focusBack').click();
    await expect(page.locator('#ui2Live')).toBeHidden();
    await expect(page.locator('#messageFocus')).toBeVisible();
    await page.waitForTimeout(600);
    await page.locator('#focusBack').click();
    await atMain(page);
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

  test('Case name › Sending plan, then Back: the case page, then the main screen', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await ownMessage(page);
    await home(page, 390, 844);
    await sendingPlan(page);
    await page.goBack();
    await expect(page.locator('#suPage')).toBeVisible();
    await expect(page.locator('#casePage')).toBeHidden();
    await page.goBack();
    await atMain(page);
  });
});

test.describe('computer 1440x900', () => {
  test('Thank donors is in Donors: its close is one step back to the list', async ({ page }) => {
    await home(page, 1440, 900);
    await page.locator('.ui2-tab[data-tab="donors"]').click();
    await page.locator('#donorsPage [data-tab="donated"]').click();
    await page.locator('#donorsPage .donor-thanks').click();
    const thanks = page.locator('#donorThanksDialog');
    await expect(thanks).toBeVisible();
    await thanks.getByRole('button', { name: /close/i }).first().click();
    await expect(thanks).toBeHidden();
    await expect(page.locator('#donorsPage')).toBeVisible();
    await page.goBack();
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

/* owner, 2026-12-31: Back returns to the screen you came from. Found by a first-time user walking every page. */
const plan = (page) => page.locator('#casePage');
const caseHome = (page) => page.locator('#suPage[data-at="home"]');

test.describe('one step back, inside the pages', () => {
  test('Sending plan: the phone’s Back and the plan’s own Back both return to the case page', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await ownMessage(page);
    await home(page, 390, 844);
    await sendingPlan(page);
    for (const way of ['phone', 'its own', 'phone', 'its own']) {
      await expect(plan(page)).toBeVisible();
      await page.waitForTimeout(600);
      if (way === 'phone') await page.goBack();
      else await page.locator('#crBack').click();
      await expect(caseHome(page)).toBeVisible();
      await expect(plan(page)).toBeHidden();
      await page.locator('#suPlan').click();
    }
    await expect(plan(page)).toBeVisible();
    await page.waitForTimeout(600); // a person's second Back, not a machine's
    await page.goBack();
    await expect(caseHome(page)).toBeVisible();
    await page.waitForTimeout(600);
    await page.goBack();
    await atMain(page);
  });

  for (const [width, height, msgs] of [
    [390, 844, '#dpMsgs'],
    [768, 1024, '#donorsPage .ui2-msgs-bottom'],
  ])
    test(`Donor messages at ${width}px: the phone’s Back is the list, the same as “Back to donors”`, async ({
      page,
    }) => {
      await home(page, width, height);
      await page.locator('.ui2-tab[data-tab="donors"]').click();
      await expect(page.locator('#donorsPage')).toBeVisible();
      const list = () => page.evaluate(() => location.hash);
      for (const way of ['phone', 'its own']) {
        await page.locator(msgs).click();
        await expect.poll(list).toBe('#/donors/messages');
        await page.waitForTimeout(400);
        if (way === 'phone') await page.goBack();
        else await page.locator('.ui2-bank-back').click();
        await expect.poll(list).toBe('#/donors/all');
        await expect(page.locator('#donorsPage')).toBeVisible();
        await expect(page.locator('#donorMessages')).toBeHidden();
      }
      await page.goBack(); // one more step, and only one: the main screen
      await atMain(page);
    });

  for (const [width, height, more] of [
    [390, 844, '#dpMore'],
    [1366, 768, '#donorNavMore > summary'],
  ])
    test(`Donors ⋯ at ${width}px: Back closes the menu and stays on Donors`, async ({ page }) => {
      await home(page, width, height);
      await page.locator('.ui2-tab[data-tab="donors"]').click();
      await page.locator(more).click();
      await expect(page.locator('#donorNavMore[open]')).toHaveCount(1);
      await page.waitForTimeout(400);
      await page.goBack();
      await expect(page.locator('#donorNavMore[open]')).toHaveCount(0);
      await expect(page.locator('#donorsPage')).toBeVisible();
      await page.goBack();
      await atMain(page);
    });
});
