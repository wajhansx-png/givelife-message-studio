/* Donors on a phone (< 600px, owner 2026-12-12): header, one-line rows (name · DM · calendar · star), a name opens
   the donor sheet, ⋯ holds the send tools, Messages has no tiles. The bottom dock (owner, 2026-12-13): the five lists as
   equal boxes, the five views as small pills (44px tap), then info · ‹ Back · one small DM pill, or 5/20 with ⏸ / ▶. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');

const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 419;
test.use({ baseURL: `http://127.0.0.1:${port}` });
let server;
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (let i = 0; i < 12; i++)
    await api(port, '/donors', {
      action: 'add',
      name: 'Phone donor ' + i,
      phone: '+92301' + (2000000 + i),
    });
});
test.afterAll(() => server?.kill());

for (const [width, height] of [
  [390, 646],
  [360, 640],
])
  test(`phone donors: one screen, 44px taps, sheet, lists in front ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors/all');
    const shell = page.locator('#donorsPage.gl-dp .donor-shell');
    await expect(shell).toBeVisible();
    await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
    // No sideways scroll; at least 8 donors show without scrolling
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const shown = await page.evaluate(() => {
      const box = document.getElementById('donorTable').getBoundingClientRect();
      return [...document.querySelectorAll('#donorRows .donor-row')].filter((r) => {
        const b = r.getBoundingClientRect();
        return b.top >= box.top - 1 && b.bottom <= box.bottom + 1;
      }).length;
    });
    expect(shown).toBeGreaterThanOrEqual(8);
    // Every tap target is 44px wide and 38px+ high (rows are 38px: owner asked for more names per screen), and the 10 lists are all in front
    // (polled: a row that has just been drawn is still settling for a moment)
    await expect
      .poll(() =>
        page.evaluate(() =>
          [
            ...document.querySelectorAll(
              '#dpHead button, #donorSendImportant, .donor-row:first-child > :is(.donor-dm, .donor-today, .donor-star)',
            ),
          ]
            .map((b) => [b.id || b.className, b.getBoundingClientRect()])
            .filter(([, r]) => r.width && (r.width < 44 || r.height < 38))
            .map(([n]) => n),
        ),
      )
      .toEqual([]);
    for (const tab of [
      'all',
      'important',
      'today',
      'top',
      'not_contacted',
      'donated',
      'volunteers',
      'giki',
      'fast',
      'lse',
    ]) {
      const t = page.locator(`.donor-tabs [data-tab="${tab}"]`);
      await expect(t).toBeVisible();
      const b = await t.boundingBox();
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      const pill = ['all', 'important', 'today', 'top', 'not_contacted'].includes(tab);
      expect(b.height, tab).toBeGreaterThanOrEqual(pill ? 32 : 44);
      if (pill) {
        // a small pill still takes a 44px tap: just above and below it still hit it
        const hit = await page.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-tab]')?.dataset.tab,
          [b.x + b.width / 2, b.y - 5],
        );
        expect(hit, tab + ' tap area above the pill').toBe(tab);
      }
    }
    // A name opens the sheet and leaves the star as it was
    const row = page.locator('#donorRows .donor-row').first();
    const star = row.locator('.donor-star');
    const pressed = await star.getAttribute('aria-pressed');
    await row.locator('.donor-name').click();
    const sheet = page.locator('.dp-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'DM now' })).toBeVisible();
    await expect(star).toHaveAttribute('aria-pressed', pressed);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toBeHidden();
    // The calendar adds the donor to today's list
    const cal = row.locator('.donor-today');
    const before = await cal.getAttribute('data-on');
    await cal.click();
    await expect(cal).not.toHaveAttribute('data-on', before || '');
    await cal.click();
    // ⋯ shows the send tools
    await page.locator('#dpMore').click();
    const panel = page.locator('#donorNavMore .compact-nav-panel');
    await expect(panel.getByRole('button', { name: 'Test DM' })).toBeVisible();
    await expect(panel.getByRole('switch', { name: 'Auto' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'DM all…' })).toBeVisible();
    await page.locator('#dpMore').click();
    // A tile switches the list and the title follows
    await page.locator('.donor-tabs [data-tab="giki"]').click();
    await expect(page.locator('#dpTitle')).toContainText('Giki');
    await page.locator('.donor-tabs [data-tab="all"]').click();
    await expect(page.locator('#dpTitle')).toContainText('Donors');
    // Messages is its own clean screen: no header, list tiles or send line; its Back returns to the list
    await page.locator('#dpMsgs').click();
    await expect(page.locator('#donorMessages')).toBeVisible();
    for (const sel of ['#dpHead', '.donor-tabs [data-tab="all"]', '.donor-bottom'])
      await expect(page.locator('#donorsPage ' + sel)).toBeHidden();
    await page.locator('#donorMessages .bank-back-bottom').click();
    await expect(page.locator('#dpTitle')).toContainText('Donors');
    await expect(page.locator('.donor-tabs [data-tab="all"]')).toBeVisible();
  });

/* Running / paused (owner, 2026-12-13): the DM pill becomes one pill, "5/20" and a ⏸ (running) or ▶ (paused) circle,
   with "15 left" beside it. The old bars stay hidden; resuming asks twice; nothing is sent by the first tap. */
const JOB = {
  paused: false,
  sent: 5,
  original_total: 20,
  total: 20,
  pending: 15,
  resumable: 15,
  scope: 'not_donated',
  id: 'calm1',
  updated_at: 1,
  receipts: [],
};
test('phone donors: the dock shows 5/20 and ▶ while paused; Resume asks twice; the old bars stay hidden', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const job = { ...JOB, state: 'Stopped', paused: true };
  const resumes = [];
  await page.route(/\/donor-delivery$/, (route) => {
    if (route.request().method() === 'POST') resumes.push(route.request().postDataJSON());
    return route.fulfill({ json: job });
  });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors');
  await expect(page.locator('#dpStatusMain')).toHaveText('5/20');
  await expect(page.locator('#dpInfo')).toHaveText('15 left');
  const play = page.getByRole('button', { name: 'Resume the DMs', exact: true });
  await expect(play).toBeVisible();
  for (const hidden of ['#donorResumeStatus', '#donorProgress', '#donorSendImportant'])
    await expect(page.locator(hidden), hidden).toBeHidden(); // the same news twice is clutter
  // Resume restarts real DMs: the first tap only asks, on the pill itself
  await play.click();
  await expect(page.locator('#dpStatusMain')).toHaveText('Tap again');
  await expect(page.getByRole('button', { name: 'Tap again to resume the DMs' })).toBeVisible();
  await expect(page.locator('#dpStatus')).toBeVisible();
  expect(resumes).toHaveLength(0);
  await page.locator('#dpStatusMain').click();
  await expect.poll(() => resumes.length).toBe(1);
  expect(resumes[0].resume).toBe(true);
});
for (const width of [412, 360, 320, 280]) {
  test(`phone donors: "Tap again" is read whole on the pill at ${width}px, and the pill goes back`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    const job = { ...JOB, state: 'Stopped', paused: true };
    await page.route(/\/donor-delivery$/, (route) => route.fulfill({ json: job }));
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors');
    await expect(page.locator('#dpStatusMain')).toHaveText('5/20');
    await page.getByRole('button', { name: 'Resume the DMs', exact: true }).click();
    await expect(page.locator('#dpStatusMain')).toHaveText('Tap again');
    // the pill grows to fit the words: nothing cut, nothing under the ▶ circle, still on screen
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const m = document.getElementById('dpStatusMain').getBoundingClientRect();
          const a = document.getElementById('dpStatusAct').getBoundingClientRect();
          const p = document.getElementById('dpStatus').getBoundingClientRect();
          const el = document.getElementById('dpStatusMain');
          return el.scrollWidth <= el.clientWidth && m.right <= a.left + 1 && p.right <= innerWidth;
        }),
      )
      .toBe(true);
    // not asked again after 4 s: the pill is back to 5/20
    await expect(page.locator('#dpStatusMain')).toHaveText('5/20', { timeout: 7000 });
  });
}
test('phone donors: while sending the pill says 5/20 with ⏸, and ⏸ pauses', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const posts = [];
  const job = { ...JOB, state: 'Sending', sent: 5, current: 'Ali' };
  await page.route(/\/donor-delivery$/, (route) => {
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { reply: 'Stubbed.' } });
    }
    return route.fulfill({ json: job });
  });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors');
  await expect(page.locator('#dpStatusMain')).toHaveText('5/20');
  await expect(page.locator('#dpInfo')).toHaveText('15 left');
  const pause = page.getByRole('button', { name: 'Pause the DMs', exact: true });
  await expect(pause).toBeVisible();
  await expect(page.locator('#donorSendImportant')).toBeHidden();
  await pause.click();
  await expect.poll(() => posts.some((p) => p.stop === true)).toBe(true);
  // ⋯ holds the speed change of a running batch
  await page.locator('#dpMore').click();
  await expect(page.getByRole('button', { name: 'Change sending speed' })).toBeVisible();
});
test('phone donors: the dock is always there: lists, views, info, ‹ Back and the DM pill with its count', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.route(/\/donor-delivery$/, (route) => route.fulfill({ json: { state: 'Idle' } }));
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors');
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
  const box = async (sel) => page.locator(sel).boundingBox();
  const head = await box('#dpHead');
  expect((await box('#dpBack')).y, 'Back is in the dock, not in the header').toBeGreaterThan(
    head.y + head.height,
  );
  const dm = page.locator('#donorSendImportant');
  const pill = await box('#donorSendImportant');
  expect(pill.width).toBeCloseTo(112, 0);
  expect(pill.height).toBeCloseTo(44, 0);
  expect((await box('#dpBack')).x + 44, 'Back sits left of the pill').toBeLessThanOrEqual(pill.x);
  expect(pill.y + pill.height, 'the pill is the lowest thing').toBeGreaterThan(
    (await box('.donor-tabs')).y + (await box('.donor-tabs')).height,
  );
  // the pill says how many it DMs, in every list; the lists and views never hide
  const counts = {};
  let backX;
  for (const tab of ['all', 'important', 'top', 'giki', 'not_contacted', 'today']) {
    await page.locator(`.donor-tabs [data-tab="${tab}"]`).click();
    for (const t of ['donated', 'giki', 'all', 'not_contacted'])
      await expect(
        page.locator(`.donor-tabs [data-tab="${t}"]`),
        tab + ' keeps ' + t,
      ).toBeVisible();
    counts[tab] = await dm.evaluate((e) => e.dataset.dp);
    expect(counts[tab], tab).toMatch(/^DM \d+$/);
    expect(await dm.evaluate((e) => getComputedStyle(e, '::after').content), tab).toContain(
      counts[tab],
    );
    const back = (await box('#dpBack')).x;
    backX ??= back;
    expect(back, tab + ' Back stays put').toBeCloseTo(backX, 0);
  }
  expect(counts.all, 'All sends to everyone not DMed').toBe(counts.not_contacted);
  // Back leaves the Donors page
  await page.locator('#dpBack').click();
  await expect(page.locator('#donorsPage')).toBeHidden();
});
test('phone donors: rows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.route(/\/donor-delivery$/, (route) => route.fulfill({ json: { state: 'Idle' } }));
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors');
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
  // rows are 38px and a donor list shows many names at once
  const rows = await page.evaluate(() => {
    const t = document.getElementById('donorTable').getBoundingClientRect();
    return [...document.querySelectorAll('#donorRows .donor-row')].filter(
      (r) => r.getBoundingClientRect().bottom <= t.bottom + 1,
    ).length;
  });
  expect(rows).toBeGreaterThanOrEqual(9);
  expect((await page.locator('.donor-row').first().boundingBox()).height).toBeCloseTo(38, 0);
});

async function openList(page, width = 360) {
  await page.setViewportSize({ width, height: 680 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/all');
  return page.locator('#donorRows .donor-row').first();
}

test('donor options adapt across rotation, keep drafts and refresh saved labels', async ({
  page,
}) => {
  const row = await openList(page);
  await row.locator('.donor-name').click();
  await row.locator('.dp-acc summary').first().click();
  const input = row.locator('[name=donor_name]');
  await input.fill('New donor name');
  for (const width of [600, 1200, 599, 320]) {
    await page.setViewportSize({ width, height: 630 });
    if (width >= 600) {
      await expect(row.locator('.donor-menu-today')).toBeVisible();
      await expect(page.locator('#dpBack')).toBeHidden();
      await expect(page.locator('#dpInfo')).toBeHidden();
    } else {
      await expect(row.locator('.dp-sheet')).toBeVisible();
      if (!(await input.isVisible())) await row.locator('.dp-acc summary').first().click();
    }
    await expect(input).toHaveValue('New donor name');
  }
  await row.getByRole('button', { name: 'Save name' }).click();
  await expect(row.locator('.dp-sheet')).toBeHidden();
  await row.locator('.donor-name').click();
  await expect(row.locator('.dp-sheet-head strong')).toHaveText('New donor name');
});

test('rejected updates reset donor switches and amount and never reopen a dismissed sheet', async ({
  page,
}) => {
  const row = await openList(page);
  await row.locator('.donor-name').click();
  const updates = [];
  await page.route('**/donors', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    updates.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, json: { error: 'Save rejected' } });
  });
  for (const name of ['Donated', 'Top donor']) {
    const control = row.getByRole('switch', { name });
    await control.click();
    await expect(control).toBeEnabled();
    await expect(control).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#donorNotice')).toContainText('Save rejected');
  }
  expect(updates).toHaveLength(2);
  expect(updates[1]).toMatchObject({ important: true, top_donor: true });
  const amount = row.locator('.donor-menu-amount-input');
  await amount.fill('440');
  await amount.blur();
  await expect.poll(() => updates.length).toBe(3);
  await expect(amount).toHaveValue('');
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/donors', async (route) => {
    await pending;
    await route.fulfill({ status: 409, json: { error: 'Delayed rejection' } });
  });
  await row.getByRole('switch', { name: 'Donated' }).click();
  await row.getByRole('button', { name: 'Done' }).click();
  release();
  await expect(page.locator('#donorNotice')).toContainText('Delayed rejection');
  await expect(row.locator('.dp-sheet')).toBeHidden();
});

test('Today menu adds a Top donor without removing them from Today', async ({ page }) => {
  const first = await openList(page, 1280);
  const row = page.locator('#donorRows .donor-row').last();
  await expect(first).toBeVisible();
  const id = await row.getAttribute('data-donor-id');
  const person = page.locator('[data-donor-id="' + id + '"]');
  await row.locator('.donor-more summary').click();
  await row.locator('.donor-menu-today').click();
  const today = page.locator('.donor-tabs [data-tab=today]');
  await expect(today).toContainText(/[1-9]/);
  await today.click();
  await person.locator('.donor-more summary').click();
  await person.locator('.donor-menu-top').click();
  await expect(person.locator('.donor-menu-top')).toHaveText('Remove from Top donors');
  await expect(person.locator('.donor-top-chip')).toHaveText('Today ✓');
  await page.keyboard.press('Escape');
  await page.locator('.donor-tabs [data-tab=top]').click();
  await page.reload();
  await expect(person).toBeVisible();
  await today.click();
  await expect(person).toBeVisible();
});

test('tablet progress leaves list tabs clickable and desktop pause leaves space for donors', async ({
  page,
}) => {
  let job = { ...JOB, state: 'Sending', current: 'Ali' };
  await page.route(/\/donor-delivery$/, (route) => route.fulfill({ json: job }));
  await openList(page, 600);
  const progress = page.locator('#donorProgress');
  await expect(progress).toBeVisible();
  for (const width of [600, 820, 899]) {
    await page.setViewportSize({ width, height: 600 });
    if (await progress.isHidden()) await page.locator('#donorProgressShow').click();
    await expect(progress).toBeVisible();
    const tabs = page.locator('.donor-tabs');
    await expect
      .poll(async () => {
        const box = await progress.boundingBox();
        return box.y + box.height - (await tabs.boundingBox()).y;
      })
      .toBeLessThanOrEqual(0);
    await tabs.locator('[data-tab=important]').click();
    await tabs.locator('[data-tab=all]').click();
  }
  job = { ...JOB, state: 'Stopped', paused: true };
  await page.setViewportSize({ width: 900, height: 620 });
  await page.reload();
  const paused = page.locator('#donorResumeStatus');
  await expect(paused).toBeVisible();
  for (const width of [900, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 620 });
    await expect.poll(async () => (await paused.boundingBox()).height).toBeLessThan(110);
    await expect
      .poll(async () => (await page.locator('#donorTable').boundingBox()).height)
      .toBeGreaterThan(150);
    await expect(page.locator('#donorResumeNowInline')).toBeInViewport();
  }
});
