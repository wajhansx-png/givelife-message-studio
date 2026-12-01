/* Prepare case on the whole screen: one centred column, nothing scrolls, every step says what to do, Next goes on, and
   each message lands in its own place. Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 781;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

async function open(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
  await page.locator('#crPrepare').click();
  await expect(page.locator('#caseSheet #csTitle')).toHaveText('Prepare case');
}

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [412, 915],
  [820, 1180],
  [1440, 900],
  [1920, 1080],
]) {
  test(`Prepare case fills the screen, centred, with no scrolling at ${width}x${height}`, async ({
    page,
  }) => {
    await open(page, width, height);
    const sheet = page.locator('#caseSheet');
    const check = async (name) => {
      const box = await sheet.boundingBox();
      expect(box, name).toMatchObject({ x: 0, y: 0 });
      expect(Math.round(box.width), name + ' width').toBe(width);
      expect(Math.round(box.height), name + ' height').toBe(height);
      const m = await page.evaluate(() => {
        const body = document.querySelector('#csBody');
        const foot = document.querySelector('#caseSheet footer').getBoundingClientRect();
        const col = document.querySelector('#csBody > *').getBoundingClientRect();
        return {
          scroll: body.scrollHeight - body.clientHeight,
          footBottom: foot.bottom,
          colMid: col.left + col.width / 2,
        };
      });
      expect(m.scroll, name + ' scrolls').toBeLessThanOrEqual(1);
      expect(m.footBottom, name + ' footer on screen').toBeLessThanOrEqual(height + 1);
      expect(Math.abs(m.colMid - width / 2), name + ' centred').toBeLessThanOrEqual(2);
    };
    await check('list');
    for (const k of ['case', 'group', 'donor', 'volunteers']) {
      await sheet.locator(`.cr-srow[data-k="${k}"]`).click();
      await expect(sheet.locator('.cr-page')).toHaveAttribute('data-k', k);
      await check(k);
      // the message is never cut: the text shrinks to fit (a short phone may scroll inside the box, never the page)
      const box = sheet.locator('.cr-read');
      if (k !== 'case' && height >= 740 && (await box.isVisible())) {
        await expect
          .poll(() => box.evaluate((t) => t.scrollHeight <= t.clientHeight + 1), { timeout: 4000 })
          .toBe(true);
      }
      await sheet.locator('.cr-back').click();
      await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
    }
  });
}

test('every step says what to do in one easy line, and shows which step it is', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const lines = {
    case: 'Check the amount left. Then tap Next.',
    group: 'Check it. Make versions. Test it.',
    donor: 'Check it and the share question. Test it.',
    volunteers: 'Asks volunteers to share. Tap Done to save.',
  };
  const stepNo = { case: 1, group: 3, donor: 4, volunteers: 5 };
  for (const [k, line] of Object.entries(lines)) {
    await sheet.locator(`.cr-srow[data-k="${k}"]`).click();
    await expect(sheet.locator('.cr-hint')).toHaveText(line);
    await expect(sheet.locator('.cr-progress small')).toHaveText(`Step ${stepNo[k]} of 5`);
    await expect(sheet.locator('.cr-dot')).toHaveCount(5);
    await expect(sheet.locator('.cr-dot[data-s="now"]')).toHaveCount(1);
    await sheet.locator('.cr-back').click();
  }
});

test('Next goes step by step: Case, Poster, Group, Donor, Volunteers, then the list', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  await sheet.locator('.cr-srow[data-k="case"]').click();
  await foot.getByRole('button', { name: 'Next' }).click();
  // step 2 is the poster screen: the same full screen, the bars on top, and Next
  const poster = page.locator('#posterDialog');
  await expect(poster).toBeVisible();
  await expect(poster.locator('.cr-progress small')).toHaveText('Step 2 of 5');
  await expect(poster.locator('.poster-sub')).toHaveText(
    'Add the photo. Video and PDF are optional.',
  );
  const pb = await poster.boundingBox();
  expect(Math.round(pb.width)).toBe(390);
  expect(Math.round(pb.height)).toBe(844);
  await poster.getByRole('button', { name: 'Next' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  await expect(poster.locator('.poster-sub')).toHaveText('Sent in this order, in groups and DMs.');
  await foot.getByRole('button', { name: 'Looks right' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Donor message');
  await foot.getByRole('button', { name: 'Looks right' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Volunteer request');
  await foot.getByRole('button', { name: 'Done' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
  const checks = (await api(port, '/case-run')).checks;
  expect(checks.group).toBe('ok');
  expect(checks.donor).toBe('ok');
});

test('versions: ↻ makes new versions, ‹ 2 of 5 › reads them', async ({ page }) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  await sheet.locator('.cr-srow[data-k="donor"]').click();
  const step = sheet.locator('.cr-page');
  // the versions the app already wrote are read with ‹ ›: the label says which one, the count says how many
  await step.getByRole('button', { name: 'Next version' }).click();
  await expect(step.locator('.cr-text-label').first()).toHaveText('Version 1');
  await expect(step.locator('.cr-count')).toHaveText(/^1 of \d+$/);
  await step.getByRole('button', { name: 'Previous version' }).click();
  await expect(step.locator('.cr-text-label').first()).toHaveText('Goes to Donors › Msgs');
  // ↻ answers on the button itself, then the line below says how it went (the fake AI may not be connected)
  const regen = step.getByRole('button', { name: 'Make new versions' });
  await expect(regen).toBeVisible();
  await regen.click();
  await expect(step.locator('.cr-sub')).toContainText(/versions ready|AI is not connected/, {
    timeout: 20000,
  });
  await expect(regen).not.toHaveClass(/cr-busy/);
  // the volunteers' message has no versions: no ↻ there
  await sheet.locator('#csFoot').getByRole('button', { name: 'Back' }).click();
  await sheet.locator('.cr-srow[data-k="volunteers"]').click();
  await expect(sheet.getByRole('button', { name: 'Make new versions' })).toBeHidden();
});

test('each message lands in its own place: the Main screen, Donors › Msgs and the Volunteers tab', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  const edit = async (k, add) => {
    await sheet.locator(`.cr-srow[data-k="${k}"]`).click();
    const text = sheet.locator('.cr-page textarea').first();
    await expect(text).not.toHaveAttribute('placeholder', 'Loading…');
    // reading comes first: tap the pen to type (a message that is still empty opens ready to type)
    if (!(await text.isVisible()))
      await sheet.locator('.cr-page').getByRole('button', { name: 'Edit message' }).click();
    const was = await text.inputValue();
    await text.fill(was + add);
    await sheet.locator('.cr-page').getByRole('button', { name: 'Save' }).first().click();
    await expect(
      sheet.locator('.cr-page').getByRole('button', { name: 'Save' }).first(),
    ).toBeHidden({
      timeout: 15000,
    });
    await foot.getByRole('button', { name: 'Back' }).click();
    return was + add;
  };
  const group = await edit('group', ' (group line)');
  const donor = await edit('donor', ' (donor line)');
  const volunteers = await edit('volunteers', ' (share line)');
  expect((await api(port, '/focus-bank?kind=group')).source).toBe(group);
  expect((await api(port, '/donor-messages')).base).toBe(donor);
  expect((await api(port, '/volunteers')).message).toBe(volunteers.trim()); // the store trims
  // the label says where each one goes
  await sheet.locator('.cr-srow[data-k="donor"]').click();
  await expect(sheet.locator('.cr-text-label').first()).toHaveText('Goes to Donors › Msgs');
  await foot.getByRole('button', { name: 'Back' }).click();
  await sheet.locator('.cr-srow[data-k="volunteers"]').click();
  await expect(sheet.locator('.cr-text-label').first()).toHaveText('Goes to Volunteers tab');
});

test('Back sits on the right (right-thumb side) and the main action is the wide button beside it', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  for (const [k, main] of [
    ['case', 'Next'],
    ['group', 'Looks right'],
    ['donor', 'Looks right'],
    ['volunteers', 'Done'],
  ]) {
    await sheet.locator(`.cr-srow[data-k="${k}"]`).click();
    const back = await foot.getByRole('button', { name: 'Back' }).boundingBox();
    const go = await foot.getByRole('button', { name: main }).boundingBox();
    expect(
      back.x + back.width / 2,
      k + ': Back is in the right part of the screen',
    ).toBeGreaterThan(390 * 0.7);
    expect(go.x + go.width, k + ': the main action is left of Back').toBeLessThanOrEqual(
      back.x + 1,
    );
    expect(go.width, k + ': the main action is the wide one').toBeGreaterThan(back.width);
    expect(Math.min(back.height, go.height), k + ': 44px taps').toBeGreaterThanOrEqual(44);
    await foot.getByRole('button', { name: 'Back' }).click();
  }
  // the poster step: Done on the right, Next beside it
  await sheet.locator('.cr-srow[data-k="poster"]').click();
  const poster = page.locator('#posterDialog');
  const done = await poster.getByRole('button', { name: 'Done' }).boundingBox();
  const next = await poster.getByRole('button', { name: 'Next' }).boundingBox();
  expect(done.x).toBeGreaterThan(next.x);
  expect(done.x + done.width / 2).toBeGreaterThan(390 * 0.7);
  await poster.getByRole('button', { name: 'Done' }).click();
});

test('verify logic: Looks right needs a message, goes stale when it changes, and Back, Test and ↻ save first', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  const step = sheet.locator('.cr-page');
  const edit = async (change) => {
    const pen = step.getByRole('button', { name: 'Edit message' });
    await expect(pen).toBeEnabled({ timeout: 20000 }); // it opens for typing only once the message has loaded
    await pen.click();
    const text = step.locator('textarea').first();
    await text.fill(change(await text.inputValue()));
    return text;
  };
  await sheet.locator('.cr-srow[data-k="group"]').click();
  // a change that is not saved yet: Looks right saves it first, so what is checked is what is on the screen
  await edit((t) => t + ' Please help.');
  // Looks right: checked, and on to the Donor message
  await foot.getByRole('button', { name: 'Looks right' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Donor message');
  expect((await api(port, '/case-run')).checks.group).toBe('ok');
  expect((await api(port, '/focus-bank?kind=group')).source).toContain('Please help.');
  await foot.getByRole('button', { name: 'Back' }).click();
  // back on the group message it says Checked and rests; a new change makes it the next tap again
  await sheet.locator('.cr-srow[data-k="group"]').click();
  await expect(foot.getByRole('button', { name: 'Checked' })).toBeDisabled();
  const text = await edit((t) => t + ' Thank you.');
  await expect(foot.getByRole('button', { name: 'Looks right' })).toBeEnabled();
  // Test saves first: what is tested is what is on the screen
  await step.getByRole('button', { name: 'Send 3 tests to the Test group' }).click();
  await expect(step.locator('.cr-sub')).toContainText(
    /Sent 3 to your Test group|AI is not connected/,
    {
      timeout: 20000,
    },
  );
  expect((await api(port, '/focus-bank?kind=group')).source).toContain('Thank you.');
  expect((await api(port, '/case-run')).checks.group).toBe('again');
  // nothing written: nothing to check
  await text.fill('');
  await expect(foot.getByRole('button', { name: 'Looks right' })).toBeDisabled();
  // Back saves a change first, so nothing typed is lost
  await text.fill('Help Baby Sara. Rs. 20,000 left. Thank you.');
  await foot.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
  expect((await api(port, '/focus-bank?kind=group')).source).toBe(
    'Help Baby Sara. Rs. 20,000 left. Thank you.',
  );
});
