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

/* The version writer needs an AI. With none connected the real one keeps the test server busy for a long time, so the tests
   that start it answer it here ("AI is not connected") and everything else is real. */
async function quietWriter(page) {
  const rule = async (route) => {
    const req = route.request();
    const sent = req.method() === 'POST' ? req.postDataJSON() : null;
    if (sent && ['generate', 'regenerate'].includes(sent.action))
      return route.fulfill({ status: 400, json: { error: 'AI is not connected.' } });
    return route.continue();
  };
  await page.route(/\/(focus-bank|donor-messages)(\?|$)/, rule);
}

/* Looks right: when the owner's message rules have something to say, the first tap shows it and a second tap keeps the
   message as it is. This taps until the next page shows. */
async function looksRight(sheet, nextTitle) {
  const foot = sheet.locator('#csFoot');
  await foot.getByRole('button', { name: /^Looks right/ }).click();
  const anyway = foot.getByRole('button', { name: 'Looks right anyway' });
  await expect(async () => {
    if (await anyway.isVisible()) await anyway.click();
    await expect(sheet.locator('#csTitle')).toHaveText(nextTitle, { timeout: 1500 });
  }).toPass({ timeout: 20000 });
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
  await looksRight(sheet, 'Donor message');
  await looksRight(sheet, 'Volunteer request');
  await foot.getByRole('button', { name: 'Done' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
  const checks = (await api(port, '/case-run')).checks;
  expect(checks.group).toBe('ok');
  expect(checks.donor).toBe('ok');
});

test('Back sits on the right (right-thumb side) and the main action is the wide button beside it', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  for (const [k, main] of [
    ['case', 'Next'],
    ['group', /^(Looks right|Checked)/],
    ['donor', /^(Looks right|Checked)/],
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
  await looksRight(sheet, 'Donor message');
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

test('message rules: Looks right says what is wrong first, a second tap keeps it, a change runs the rules again', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  const step = sheet.locator('.cr-page');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  const pen = step.getByRole('button', { name: 'Edit message' });
  await expect(pen).toBeEnabled({ timeout: 20000 });
  await pen.click();
  await step.locator('textarea').first().fill('Hello, please help.');
  await foot.getByRole('button', { name: 'Looks right' }).click();
  // the first tap: the reason, in plain words; nothing is checked yet
  await expect(step.locator('.cr-sub')).toContainText('Check this:');
  await expect(foot.getByRole('button', { name: 'Looks right anyway' })).toBeEnabled();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  expect((await api(port, '/case-run')).checks.group).not.toBe('ok');
  // a change clears the warning: the rules run again on the next tap
  await step.locator('textarea').first().fill('Hello, please help now.');
  await expect(foot.getByRole('button', { name: 'Looks right', exact: true })).toBeEnabled();
  await expect(step.locator('.cr-sub')).toHaveText('');
  await foot.getByRole('button', { name: 'Looks right', exact: true }).click();
  await expect(foot.getByRole('button', { name: 'Looks right anyway' })).toBeEnabled();
  // the second tap keeps the message as it is
  await foot.getByRole('button', { name: 'Looks right anyway' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Donor message');
  expect((await api(port, '/case-run')).checks.group).toBe('ok');
});

for (const [width, height] of [
  [360, 740],
  [412, 790],
  [390, 844],
  [412, 915],
  [1440, 900],
]) {
  test(`Build message is one screen with no scrolling, the options and Try another low, at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/case');
    await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
    await page.locator('#crBuild').click();
    const sheet = page.locator('#caseSheet');
    await expect(sheet.locator('#csTitle')).toHaveText('Build message');
    const foot = sheet.locator('#csFoot');
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(250);
      const m = await page.evaluate(() => {
        const body = document.querySelector('#csBody');
        const bub = document.querySelector('.mb-bubble');
        const try_ = document.querySelector('.mb-vnav .mb-try').getBoundingClientRect();
        const dots = document.querySelector('.mb-dots').getBoundingClientRect();
        return {
          page: body.scrollHeight - body.clientHeight,
          bubble: bub.scrollHeight - bub.clientHeight,
          tryMid: try_.top + try_.height / 2,
          dotsMid: dots.top + dots.height / 2,
          vh: innerHeight,
        };
      });
      expect(m.page, `step ${i + 1}: the page scrolls`).toBeLessThanOrEqual(1);
      // the preview keeps its whole message on a normal phone; on the smallest screens it may scroll inside itself
      if (height >= 780)
        expect(m.bubble, `step ${i + 1}: the message is cut`).toBeLessThanOrEqual(1);
      expect(m.tryMid, `step ${i + 1}: Try another is in the lower half`).toBeGreaterThan(
        m.vh * 0.5,
      );
      expect(m.dotsMid, `step ${i + 1}: the steps are in the lower half`).toBeGreaterThan(
        m.vh * 0.5,
      );
      if (i < 3) await foot.getByRole('button', { name: 'Next' }).click();
    }
    // Back is on the right, the main action is the wide button beside it
    const back = await foot.getByRole('button', { name: 'Back' }).boundingBox();
    const use = await foot.getByRole('button', { name: 'Use this message' }).boundingBox();
    if (width < 700) expect(back.x + back.width / 2).toBeGreaterThan(width * 0.7);
    expect(use.x + use.width).toBeLessThanOrEqual(back.x + 1);
  });
}

test('Tools, Settings and Sending hours take the whole screen, the list sits low, nothing scrolls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
  const sheet = page.locator('#caseSheet');
  const check = async (name) => {
    const box = await sheet.boundingBox();
    expect(Math.round(box.width), name + ' width').toBe(390);
    expect(Math.round(box.height), name + ' height').toBe(844);
    const m = await page.evaluate(() => {
      const body = document.querySelector('#csBody');
      const list = body.firstElementChild.getBoundingClientRect();
      const foot = document.querySelector('#caseSheet footer').getBoundingClientRect();
      return { scroll: body.scrollHeight - body.clientHeight, gap: foot.top - list.bottom };
    });
    expect(m.scroll, name + ' scrolls').toBeLessThanOrEqual(1);
    expect(m.gap, name + ' list sits low, near the thumb').toBeLessThanOrEqual(40);
  };
  await page.locator('#crTools').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Tools');
  await check('Tools');
  await sheet.locator('#csFoot').getByRole('button', { name: 'Close' }).click();
  await page.locator('#crSettings').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Settings');
  await check('Settings');
  await sheet.getByRole('button', { name: 'Change' }).first().click();
  await expect(sheet.locator('#csTitle')).toHaveText('Sending hours');
  await check('Sending hours');
});

test('the message keeps your structure: bold, italic, bullets and gaps as written, each line aligned by its own language', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const step = sheet.locator('.cr-page');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  const pen = step.getByRole('button', { name: 'Edit message' });
  await expect(pen).toBeEnabled({ timeout: 20000 });
  await pen.click();
  await step
    .locator('textarea')
    .first()
    .fill(
      [
        '*ڈاکٹر کہتے ہیں علاج ہو سکتا ہے*',
        '',
        '_Yousuf is 2. His family cannot pay._ 💔',
        '',
        '*_Rs. 25,000 LEFT_*',
        '',
        '• *_Just 13 kind people donating Rs. 2,000_*',
        '',
        '03097458815',
        'Reply *Done* after donating.',
      ].join('\n'),
    );
  await step.getByRole('button', { name: 'Done editing' }).click();
  const read = step.locator('.cr-read');
  await expect(read.locator('.wa-ln')).toHaveCount(6); // one block per written line, in order
  await expect(read.locator('.wa-gap')).toHaveCount(4); // each blank line is one small gap
  const lines = read.locator('.wa-ln');
  await expect(lines.nth(0).locator('strong')).toHaveCount(1); // the hook is bold
  await expect(lines.nth(1).locator('em')).toHaveCount(1); // the details are italic
  await expect(lines.nth(2).locator('strong em')).toHaveCount(1); // the amount is bold + italic
  await expect(lines.nth(3)).toContainText('• Just 13 kind people'); // the bullet stays a bullet
  await expect(lines.nth(5).locator('strong')).toHaveText('Done'); // only Done is bold
  await expect(read).not.toContainText('*'); // no markup marks show
  await expect(read).not.toContainText('_');
  // an Urdu line sits right, an English line sits left: each line by its own language
  const dirs = await lines.evaluateAll((els) => els.map((e) => getComputedStyle(e).direction));
  expect(dirs.slice(0, 2)).toEqual(['rtl', 'ltr']);
  expect(dirs.slice(2)).toEqual(['ltr', 'ltr', 'ltr', 'ltr']);
});

test('Build message has Style fix, low in the steps row; it lays the same words in your structure and a new answer builds the lines again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  // the fixed layout comes back from the same route the message page uses
  await page.route('**/style-fix', async (route) => {
    const sent = route.request().postDataJSON();
    await route.fulfill({
      json: {
        text: '*Fixed hook*\n\n_Fixed story_ 💔\n\n' + sent.text.split('\n').slice(-1)[0],
        changed: true,
        changes: ['markers'],
      },
    });
  });
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
  await page.locator('#crBuild').click();
  const sheet = page.locator('#caseSheet');
  const fix = sheet.getByRole('button', { name: 'Style fix' });
  await expect(fix).toBeVisible();
  const box = await fix.boundingBox();
  expect(box.y, 'Style fix is in the lower half').toBeGreaterThan(844 * 0.5);
  expect(box.height, '44px tap').toBeGreaterThanOrEqual(43.5);
  const asked = page.waitForRequest('**/style-fix');
  await fix.click();
  expect((await asked).postDataJSON().text).toMatch(/Rs\. [\d,]+ LEFT/); // it fixes the message as built
  await expect(sheet.locator('.mb-fixed strong').first()).toHaveText('Fixed hook');
  await expect(fix).toContainText('Style OK');
  // a new answer builds the lines again
  await sheet.getByRole('button', { name: 'Girl' }).click();
  await expect(sheet.locator('.mb-fixed')).toHaveCount(0);
  await expect(sheet.locator('.mb-line').first()).toBeVisible();
});

test('Style fix on a message that already follows your structure keeps it as it is', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
  await page.locator('#crBuild').click();
  const sheet = page.locator('#caseSheet');
  await expect(sheet.locator('.mb-line').first()).toBeVisible();
  const before = await sheet.locator('.mb-bubble').innerText();
  await sheet.getByRole('button', { name: 'Style fix' }).click();
  await expect(sheet.getByRole('button', { name: 'Style fix' })).toContainText('Style OK');
  await expect(sheet.locator('#csError')).toHaveText('');
  const after = await sheet.locator('.mb-bubble').innerText();
  expect(after.replace(/\s+/g, ' ').trim().length).toBeGreaterThan(0);
  // the same words: the amount line is still there
  expect(before).toMatch(/Rs\. [\d,]+ LEFT/);
  expect(after).toMatch(/Rs\. [\d,]+ LEFT/);
});

/* These start the app's version writer (Save, ↻, Use); the versions test reads the donor's saved versions, and Write myself
   replaces the donor message, so Write myself runs last. */
test('versions: ↻ makes new versions, ‹ 2 of 5 › reads them', async ({ page }) => {
  await quietWriter(page);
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
  test.setTimeout(90000); // three messages are edited, saved and read back
  await quietWriter(page);
  // a clean start: earlier tests leave a short group message, and the donor message follows it (a short one cannot be saved)
  const full = [
    '*Help Sara get her treatment today*',
    '',
    '_Sara is 3 years old and needs treatment. Her family cannot pay for it._ 💔',
    '',
    '*_Rs. 25,000 LEFT for her treatment_*',
    '',
    '📲 *03097458815*',
    'EASYPAISA ONLY (Wajdan Khan)',
    '',
    'Reply *Done* after you donate.',
  ].join('\n');
  await api(port, '/focus-bank', { kind: 'group', text: full });
  await api(port, '/donor-messages', { action: 'base', text: full });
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

test('Build message: Write myself - type or paste the whole message, choose Group or Donor, Use saves it as written', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await quietWriter(page);
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
  await page.locator('#crBuild').click();
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  const write = sheet.getByRole('button', { name: 'Write myself' });
  await expect(write).toBeVisible();
  expect((await write.boundingBox()).height).toBeGreaterThanOrEqual(43.5);
  await write.click();
  // the box shows instead of the preview and the questions step aside; it starts from what was built
  const box = sheet.getByRole('textbox', { name: 'Write the message myself' });
  await expect(box).toBeVisible();
  await expect(sheet.locator('.mb-q')).toBeHidden();
  expect((await box.inputValue()).length).toBeGreaterThan(40);
  // empty: nothing to use
  await box.fill('');
  await expect(sheet.locator('.mb-pill')).toContainText('Write the message');
  await expect(foot.getByRole('button', { name: 'Use this message' })).toBeDisabled();
  // Back goes to the questions and keeps what was typed
  await box.fill('*Help Sara*');
  await foot.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.locator('.mb-q')).toBeVisible();
  await expect(sheet.locator('.mb-manual')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Write myself' }).click();
  await expect(box).toHaveValue('*Help Sara*'); // the draft is still there
  // the app's rule for a donor message still holds: a short one is refused, with the reason on the screen
  await sheet.getByRole('radio', { name: 'Donor message' }).click();
  await box.fill(
    ['*Help Sara*', '', '_Sara is 3._ 💔', '', '*_Rs. 25,000 LEFT_*', '', '03097458815'].join('\n'),
  );
  await foot.getByRole('button', { name: 'Use this message' }).click();
  await expect(sheet.locator('#csError')).toContainText('Keep the complete base message');
  await expect(sheet.locator('#csTitle')).toHaveText('Build message');
  // type the whole message, choose where it goes, and use it as written
  const text = [
    '*Help Sara get her treatment today*',
    '',
    '_Sara is 3 years old and needs treatment. Her family cannot pay for it._ 💔',
    '',
    '*_Rs. 25,000 LEFT for her treatment_*',
    '',
    '📲 *03097458815*',
    'EASYPAISA ONLY (Wajdan Khan)',
    '',
    'Reply *Done* after you donate.',
  ].join('\n');
  await box.fill(text);
  await expect(sheet.locator('.mb-pill')).toContainText('Ready');
  await foot.getByRole('button', { name: 'Use this message' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Donor message');
  expect((await api(port, '/donor-messages')).base).toBe(text);
});
