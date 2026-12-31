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
  for (const [words, dialog] of [
    ['Report', '.report-dialog'],
    ['New case', '#suPage'],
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
      await expect(page.locator('#suTools')).toBeVisible();
      if (round === 2) await page.locator('#suTop .su-dn').click();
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

  test('More › Sending plan, then Back: one step home (the closed More list leaves no extra step)', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await moreRow(page, 'Sending plan');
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

/* owner, 2026-12-31: Back returns to the screen you came from. Found by a first-time user walking every page. */
const tile = (page, name) => moreRow(page, name);
const plan = (page) => page.locator('#casePage');
const cases = (page) => page.locator('#suPage[data-at="cases"]');
const toPlan = async (page) => {
  await page.locator('#suPage button:visible', { hasText: 'Sending plan' }).click();
  await expect(plan(page)).toBeVisible();
  await page.waitForTimeout(600);
};

test.describe('one step back, inside the pages', () => {
  test('Switch case › Sending plan: the phone’s Back and the plan’s own Back return to the cases', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await tile(page, 'Switch case');
    await expect(cases(page)).toBeVisible();
    await toPlan(page);
    await page.goBack();
    await expect(cases(page)).toBeVisible();
    await expect(plan(page)).toBeHidden();
    await toPlan(page);
    await page.locator('#crBack').click();
    await expect(cases(page)).toBeVisible();
    await page.goBack();
    await atMain(page);
  });

  test('Sending plan: closed once by the phone’s Back, its own Back still leaves no address behind', async ({
    page,
  }) => {
    await home(page, 390, 844);
    await tile(page, 'Sending plan');
    await expect(plan(page)).toBeVisible();
    await page.goBack();
    await atMain(page);
    await tile(page, 'Sending plan');
    await expect(plan(page)).toBeVisible();
    await page.locator('#crBack').click();
    await atMain(page);
  });

  for (const [width, height] of [
    [390, 844],
    [1366, 768],
  ])
    test(`Sending plan › Tools › Thank donors at ${width}px opens it, and Back is the plan again`, async ({
      page,
    }) => {
      await home(page, width, height);
      await page.goto('/new#/case');
      await expect(plan(page)).toBeVisible();
      for (const way of ['phone', 'its own']) {
        await page.locator('#crTools').click();
        await page.locator('#caseSheet button', { hasText: 'Thank donors' }).click();
        const thanks = page.locator('#donorThanksDialog');
        await expect(thanks).toBeVisible();
        await page.waitForTimeout(500);
        if (way === 'phone') await page.goBack();
        else
          await thanks
            .getByRole('button', { name: /close|back|done/i })
            .first()
            .click();
        await expect(thanks).toBeHidden();
        await expect(page.locator('#donorsPage')).toBeHidden();
        await expect(plan(page)).toBeVisible();
      }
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
