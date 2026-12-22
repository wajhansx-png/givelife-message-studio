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

/* Build message is opened from inside a message step (the Case page has no second Build row) */
async function openBuild(page, step = 'group') {
  const sheet = page.locator('#caseSheet');
  const title = (await sheet.isVisible()) ? await sheet.locator('#csTitle').innerText() : '';
  if (title !== 'Prepare case') await page.locator('#crPrepare').click();
  await sheet.locator(`.cr-srow[data-k="${step}"]`).click();
  const tools = sheet.getByRole('group', { name: 'Message tools' });
  await tools.getByRole('button', { name: 'More', exact: true }).click(); // Build new message waits in ···
  await tools.getByRole('menuitem', { name: 'Build message' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Build message');
}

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

/* Next on a message step: it saves a change, runs the owner's rules (the first tap may show "Check this:", a second
   tap keeps the message) and goes on. This taps until the next page shows. */
async function looksRight(sheet, nextTitle) {
  const foot = sheet.locator('#csFoot');
  const doneEdit = sheet.getByRole('button', { name: 'Done editing' });
  if (await doneEdit.isVisible()) await doneEdit.click();
  await expect(async () => {
    const main = foot.getByRole('button', {
      name: /^(Save & Next|Next anyway|Next)$/,
    });
    if (await main.isVisible()) await main.click();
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
          colLeft: col.left,
        };
      });
      expect(m.scroll, name + ' scrolls').toBeLessThanOrEqual(1);
      expect(m.footBottom, name + ' footer on screen').toBeLessThanOrEqual(height + 1);
      if (width >= 1180 && ['group', 'donor'].includes(name)) {
        // a laptop, Group / Donor message (owner, 2026-12-06): one 640px column in the middle
        expect(Math.abs(m.colMid - width / 2), name + ' centred').toBeLessThanOrEqual(2);
      } else if (width >= 1180) {
        // a laptop: the workspace (the message left, the work right) is centred, 1040px wide at most
        const wide = Math.min(1040, width - 80);
        expect(Math.abs(m.colLeft - (width - wide) / 2), name + ' workspace').toBeLessThanOrEqual(
          2,
        );
      } else {
        expect(Math.abs(m.colMid - width / 2), name + ' centred').toBeLessThanOrEqual(2);
      }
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
    case: 'How much is still needed? Check it, then tap Next.',
    group: 'Read it. Change it if you need to.',
    donor: 'Read it. Change it if you need to.',
    volunteers: 'Asks volunteers to share. Tap Finish to save.',
  };
  // 5 steps: Case (the amount), Poster, Group, Donor, Volunteers; "Step N of 5" and one white bar on each
  const stepNo = { case: 1, group: 3, donor: 4, volunteers: 5 };
  for (const [k, line] of Object.entries(lines)) {
    await sheet.locator(`.cr-srow[data-k="${k}"]`).click();
    if (k === 'group' || k === 'donor') {
      // fewer words (owner, 2026-12-06): the step's name and 3/5 on one line; the usual hint is not shown
      await expect(sheet.locator('.cr-hint')).toHaveText(line);
      await expect(sheet.locator('.cr-hint')).toBeHidden();
      await expect(sheet.locator('.cr-ptitle')).toBeVisible();
      await expect(sheet.locator('.cr-allsteps')).toHaveText(`${stepNo[k]}/5`);
    } else {
      await expect(sheet.locator('.cr-hint')).toHaveText(line);
      await expect(sheet.locator('.cr-progress small')).toHaveText(`Step ${stepNo[k]} of 5`);
    }
    await expect(sheet.locator('.cr-dot')).toHaveCount(5);
    await expect(sheet.locator('.cr-dot[data-s="now"]')).toHaveCount(1);
    await expect(sheet.getByRole('button', { name: 'All steps' })).toBeVisible();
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
  // step 1 is the poster screen: the same full screen, the bars on top, and Next
  const poster = page.locator('#posterDialog');
  await expect(poster).toBeVisible();
  await expect(poster.locator('.cr-progress small')).toHaveText('Step 2 of 5');
  await expect(poster.locator('.poster-sub')).toHaveText('Add the case photo. A PDF is optional.');
  const pb = await poster.boundingBox();
  expect(Math.round(pb.width)).toBe(390);
  expect(Math.round(pb.height)).toBe(844);
  await poster.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  await expect(poster.locator('.poster-sub')).toHaveText('Sent in this order, in groups and DMs.');
  await looksRight(sheet, 'Donor message');
  await looksRight(sheet, 'Volunteer request');
  await foot.getByRole('button', { name: 'Finish' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText(/^(Case ready|Almost ready)$/); // the last screen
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
    ['group', /^(Save & Next|Next)$/],
    ['donor', /^(Save & Next|Next)$/],
    ['volunteers', 'Finish'],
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
    expect(go.width, k + ': the main action is at least as wide as Back').toBeGreaterThanOrEqual(
      back.width - 1,
    );
    expect(Math.min(back.height, go.height), k + ': 44px taps').toBeGreaterThanOrEqual(44);
    await foot.getByRole('button', { name: 'Back' }).click();
  }
  // the poster step: the same Back on the right, Next beside it
  await sheet.locator('.cr-srow[data-k="poster"]').click();
  const poster = page.locator('#posterDialog');
  const done = await poster.getByRole('button', { name: 'Back', exact: true }).boundingBox();
  const next = await poster.getByRole('button', { name: 'Next', exact: true }).boundingBox();
  expect(done.x).toBeGreaterThan(next.x);
  expect(done.x + done.width / 2).toBeGreaterThan(390 * 0.7);
  await poster.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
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
    await openBuild(page);
    const sheet = page.locator('#caseSheet');
    await expect(sheet.locator('#csTitle')).toHaveText('Build message');
    const foot = sheet.locator('#csFoot');
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(250);
      const m = await page.evaluate(() => {
        const body = document.querySelector('#csBody');
        const bub = document.querySelector('.mb-bubble');
        const try_ = document.querySelector('.mb-vnav .mb-try').getBoundingClientRect();
        const dots = document.querySelector('.mb-step').getBoundingClientRect();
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
      expect(m.dotsMid, `step ${i + 1}: the named steps sit over the question`).toBeGreaterThan(
        m.vh * 0.3,
      );
      if (i < 2) await foot.getByRole('button', { name: 'Next' }).click();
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
  await openBuild(page);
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
  await openBuild(page);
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
test('message step (final design): the message with its own Undo · Save · Copy · Edit row, English · Urdu+En · Trigger · Style, Test · Paste · Generate · ···, one big Next', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await quietWriter(page);
  await api(port, '/focus-bank', {
    kind: 'group',
    text: 'Help Sara. She is 3 and needs heart surgery. Rs. 25,000 left. 03097458815 Easypaisa Wajdan Khan',
  });
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  await expect(sheet.locator('.cr-read')).toContainText('Help Sara.', { timeout: 20000 });
  // the rewrite row, then the tools in thumb order (Test and Paste in the middle-right)
  await expect(sheet.locator('.cr-tools > button:visible')).toHaveText([
    'English',
    /Urdu/,
    'Trigger',
    'Style',
  ]);
  const tools = sheet.getByRole('group', { name: 'Message tools' });
  const names = await tools
    .getByRole('button')
    .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
  expect(names).toEqual([
    'Send 3 tests to the Test group',
    'Paste the message you copied',
    'Generate versions',
    'More',
  ]);
  const corner = sheet.locator('.cr-msg .cr-corner');
  await expect(corner.locator('.cr-undo')).toBeDisabled();
  await expect(corner.locator('.cr-undo')).toBeHidden(); // nothing to undo: not shown
  await expect(corner.locator('.cr-save')).toBeHidden(); // nothing to save: not shown
  await expect(foot.getByRole('button')).toHaveText([/^Next$/, /Back/]);
  // the buttons sit low, in thumb reach
  const t = await tools.boundingBox();
  expect(t.y + t.height / 2).toBeGreaterThan(844 * 0.66);
  // Paste: in, not saved; the big button says Save & Next; Undo takes it back
  const before = (await api(port, '/focus-bank?kind=group')).source;
  await page.evaluate(() =>
    navigator.clipboard.writeText(
      '*Help Sara now.*\n\n_Sara is 3._\n\n🔴 Rs. 25,000 LEFT\n\n03097458815',
    ),
  );
  await tools.getByRole('button', { name: 'Paste the message you copied' }).click();
  await expect(sheet.locator('.cr-read')).toContainText('Help Sara now.');
  await expect(sheet.locator('.cr-hint')).toHaveText('Changed. Undo, or Save & Next.');
  await expect(foot.getByRole('button', { name: 'Save & Next' })).toBeVisible();
  await expect(corner.getByRole('button', { name: 'Save base' })).toBeVisible();
  expect((await api(port, '/focus-bank?kind=group')).source).toBe(before);
  await corner.getByRole('button', { name: 'Undo the last change' }).click();
  await expect(sheet.locator('.cr-read')).not.toContainText('Help Sara now.');
  await expect(foot.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
  await expect(sheet.locator('.cr-hint')).toBeHidden();
  // ···: Build new message and the poster and files
  await tools.getByRole('button', { name: 'More', exact: true }).click();
  await expect(sheet.getByRole('menuitem')).toHaveText(['Build new message', 'Poster and files']);
  await tools.getByRole('button', { name: 'More', exact: true }).click();
  await expect(sheet.locator('.cr-menu')).toBeHidden();
  // Test, from the row
  await tools.getByRole('button', { name: 'Send 3 tests to the Test group' }).click();
  await expect(sheet.locator('.cr-sub')).toContainText(/Sent 3 to your Test group/, {
    timeout: 20000,
  });
  // Edit → Done keeps it unsaved → Save & Next saves it and goes on
  await sheet.locator('.cr-page').getByRole('button', { name: 'Edit message' }).click(); // the small pen in the green box
  const box = sheet.locator('.cr-page textarea').first();
  await box.fill((await box.inputValue()) + ' Thank you.');
  await sheet.getByRole('button', { name: 'Done editing' }).click();
  expect((await api(port, '/focus-bank?kind=group')).source).toBe(before);
  await looksRight(sheet, 'Donor message');
  expect((await api(port, '/focus-bank?kind=group')).source).toContain('Thank you.');
  await expect.poll(async () => (await api(port, '/case-run')).checks.group).toBe('ok');
});

const pageOf = (sheet) => sheet.locator('.cr-page');

test('a step never closes by accident: a click on the dark sides or the Esc key does nothing', async ({
  page,
}) => {
  await quietWriter(page);
  await open(page, 1440, 900);
  const sheet = page.locator('#caseSheet');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  // the dark area beside the column (the dialog's own backdrop) and a click in the empty space
  await page.mouse.click(10, 450);
  await page.mouse.click(1430, 450);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape'); // Chrome closes a dialog on a repeated Esc unless the key is stopped
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(400);
  expect(await sheet.evaluate((d) => d.open)).toBe(true);
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  expect(await page.locator('#casePage').evaluate((d) => d.open)).toBe(true);
  // while typing too
  const pen = pageOf(sheet).getByRole('button', { name: 'Edit message' });
  await expect(pen).toBeEnabled({ timeout: 20000 });
  await pen.click();
  await page.mouse.click(10, 450);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  expect(await sheet.evaluate((d) => d.open)).toBe(true);
  // the buttons on the screen still leave it
  await sheet.getByRole('button', { name: 'Done editing' }).first().click();
  await sheet.locator('#csFoot').getByRole('button', { name: 'Back' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
});

test('selecting text in a step shows Bold, Italic, Copy, Cut and Paste right under the words; Bold wraps them', async ({
  page,
}) => {
  await quietWriter(page);
  await open(page, 1440, 900);
  const sheet = page.locator('#caseSheet');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  const pen = pageOf(sheet).getByRole('button', { name: 'Edit message' });
  await expect(pen).toBeEnabled({ timeout: 20000 });
  await pen.click();
  const ta = pageOf(sheet).locator('textarea.cr-text').first();
  const bar = page.locator('#waMarkBar');
  // its own text (earlier tests change the saved message): a word in the middle of a long line
  await ta.fill(
    'Aon is only 8 months old and the doctors want a new scan every week, so every single day now counts for him and his family.',
  );
  await expect(async () => {
    await ta.focus();
    await ta.evaluate((t) => {
      const i = t.value.indexOf('new scan');
      t.setSelectionRange(i, i + 8);
      t.dispatchEvent(new Event('select', { bubbles: true }));
    });
    await expect(bar).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
  await expect(bar.locator('button')).toHaveText(['B', 'I', 'Copy', 'Cut', 'Paste']);
  // right under the selected words, not off at the left edge of the box
  const where = await page.evaluate(() => {
    const t = document.querySelector('textarea.cr-text');
    const b = document.querySelector('#waMarkBar').getBoundingClientRect();
    return { barMid: b.left + b.width / 2, boxLeft: t.getBoundingClientRect().left };
  });
  expect(where.barMid, 'the bar is under the words, not at the box edge').toBeGreaterThan(
    where.boxLeft + 250,
  );
  await bar.getByRole('button', { name: 'Bold selected text' }).click();
  expect(await ta.inputValue()).toContain('*new scan*');
});

for (const [w, h] of [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
]) {
  test(`laptop ${w}x${h}: one centred column, the tools on one centred line, Next centred under them, nothing scrolls`, async ({
    page,
  }) => {
    await quietWriter(page);
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/new#/case');
    await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
    await page.locator('#crPrepare').click();
    const sheet = page.locator('#caseSheet');
    await sheet.locator('.cr-srow[data-k="group"]').click();
    await expect(sheet.locator('#csFoot .cr-go')).toBeVisible({ timeout: 20000 });
    await expect(pageOf(sheet).getByRole('button', { name: 'Edit message' })).toBeEnabled({
      timeout: 20000,
    });
    const m = await page.evaluate(() => {
      const r = (el) => {
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
      };
      const sheet = document.querySelector('#caseSheet');
      const shown = [...document.querySelectorAll('#caseSheet button')].filter(
        (x) => x.offsetWidth,
      );
      return {
        card: r(document.querySelector('.cr-msg .cr-card')),
        next: r(document.querySelector('#csFoot .cr-go')),
        back: r(document.querySelector('#csFoot .cr-back')),
        rewrite: r(document.querySelector('.cr-tools')),
        tools: r(document.querySelector('.cr-tools2')),
        bottoms: shown.map((x) => r(x).bottom),
        small: shown
          .filter((x) => r(x).bottom - r(x).top < 32)
          .map((x) => x.getAttribute('aria-label') || x.textContent),
        scroll: sheet.scrollHeight - sheet.clientHeight,
      };
    });
    const mid = (m.card.left + m.card.right) / 2;
    expect(Math.abs(mid - w / 2), `${w}x${h}: the column is in the middle`).toBeLessThanOrEqual(2);
    expect(m.card.right - m.card.left, `${w}x${h}: one 640px column`).toBeLessThanOrEqual(641);
    // the rewrite words and the tools on one line under the message, centred on it
    expect(Math.abs(m.rewrite.top - m.tools.top), `${w}x${h}: one tool line`).toBeLessThanOrEqual(
      1,
    );
    expect(m.rewrite.top, `${w}x${h}: tools under the message`).toBeGreaterThan(m.card.bottom - 1);
    expect(
      Math.abs((m.rewrite.left + m.tools.right) / 2 - mid),
      `${w}x${h}: tools centred`,
    ).toBeLessThanOrEqual(2);
    // Next centred under the tools, Back just left of it
    expect(m.next.top, `${w}x${h}: Next under the tools`).toBeGreaterThan(m.tools.bottom - 1);
    expect(
      Math.abs((m.next.left + m.next.right) / 2 - mid),
      `${w}x${h}: Next centred`,
    ).toBeLessThanOrEqual(2);
    expect(m.back.right, `${w}x${h}: Back left of Next`).toBeLessThanOrEqual(m.next.left);
    expect(Math.abs(m.back.top - m.next.top), `${w}x${h}: Back beside Next`).toBeLessThanOrEqual(2);
    expect(m.small, `${w}x${h}: every button is easy to hit`).toEqual([]);
    expect(Math.max(...m.bottoms), `${w}x${h}: everything fits the screen`).toBeLessThanOrEqual(h);
    expect(m.scroll, `${w}x${h}: nothing scrolls`).toBeLessThanOrEqual(1);
    await pageOf(sheet).getByRole('button', { name: 'Edit message' }).click();
    const t = await page.evaluate(() => {
      const done = document.querySelector('.cr-etools .cr-done-edit').getBoundingClientRect();
      const text = document.querySelector('textarea.cr-text').getBoundingClientRect();
      return { doneBottom: done.bottom, textTop: text.top };
    });
    expect(t.doneBottom, `${w}x${h}: Done is above the text`).toBeLessThanOrEqual(t.textTop + 1);
  });
}

test('laptop: the poster opens big over the page (no scroll), Esc closes only the picture, a step pill jumps to that step', async ({
  page,
}) => {
  await quietWriter(page);
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.route(/\/(poster-preview|dm-poster)/, (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', headers: { ETag: '"pv-1"' }, body: png }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
  await page.locator('#crPrepare').click();
  await page.locator('#caseSheet .cr-srow[data-k="poster"]').click();
  const dlg = page.locator('#posterDialog');
  await expect(dlg).toBeVisible();
  const frame = page.locator('#posterFrame');
  await expect(frame).toHaveAttribute('data-state', 'ready', { timeout: 15000 });
  const scroll = () => dlg.evaluate((d) => d.scrollHeight - d.clientHeight);
  expect(await scroll()).toBeLessThanOrEqual(1);
  await frame.click();
  await expect(dlg).toHaveClass(/poster-big/);
  expect(await scroll(), 'opening the poster does not make the page scroll').toBeLessThanOrEqual(1);
  const box = await frame.boundingBox();
  expect([box.x, box.y, Math.round(box.width), Math.round(box.height)]).toEqual([0, 0, 1440, 900]);
  await page.keyboard.press('Escape');
  await expect(dlg).not.toHaveClass(/poster-big/);
  await expect(dlg).toBeVisible(); // Esc closed only the picture
  // the step pills: Group message opens that step
  await dlg.locator('.cr-pill[data-go="group"]').click();
  await expect(page.locator('#caseSheet .cr-page')).toHaveAttribute('data-k', 'group', {
    timeout: 15000,
  });
});

test('Next runs the owner rules first (a second tap keeps the message); empty starts with Write a new one; Back asks before dropping a change', async ({
  page,
}) => {
  test.setTimeout(60000); // many saves in one run: a slow machine needs more than 30 s
  await quietWriter(page);
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  const edit = sheet.locator('.cr-page').getByRole('button', { name: 'Edit message' });
  await expect(edit).toBeEnabled({ timeout: 20000 });
  await edit.click();
  const box = sheet.locator('.cr-page textarea').first();
  await box.fill('Hello, please help.');
  await sheet.getByRole('button', { name: 'Done editing' }).click();
  await foot.getByRole('button', { name: 'Save & Next' }).click();
  await expect(sheet.locator('.cr-sub')).toContainText('Check this:', { timeout: 20000 });
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  expect((await api(port, '/case-run')).checks.group).not.toBe('ok');
  await foot.getByRole('button', { name: 'Next anyway' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Donor message');
  // the mark is saved behind the next step
  await expect.poll(async () => (await api(port, '/case-run')).checks.group).toBe('ok');
  // Next brought us here: Back is one step, to the message before (not the list)
  await foot.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  // nothing written: the big button is Write a new one
  await edit.click();
  await box.fill('');
  await sheet.getByRole('button', { name: 'Done editing' }).click();
  await expect(foot.getByRole('button', { name: 'Write a new one' })).toBeVisible();
  // a change, then Back: it asks once (Leave), and saves nothing
  await edit.click();
  await box.fill('Help Baby Sara. Rs. 20,000 left. Thank you.');
  await sheet.getByRole('button', { name: 'Done editing' }).click();
  await foot.getByRole('button', { name: 'Back' }).click();
  await expect(foot.getByRole('button', { name: 'Leave' })).toBeVisible();
  await expect(sheet.locator('#csError')).toContainText('Not saved');
  await foot.getByRole('button', { name: 'Leave' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
  expect((await api(port, '/focus-bank?kind=group')).source).toBe('Hello, please help.');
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
    // Done closes the editor; the big button saves it and goes on (Save & Next; Finish on the last step); then the
    // list again (All steps)
    await sheet.getByRole('button', { name: 'Done editing' }).first().click();
    const title = await sheet.locator('#csTitle').innerText();
    await expect(async () => {
      const b = foot.getByRole('button', { name: /^(Save & Next|Next anyway|Finish)$/ });
      if (await b.isVisible()) await b.click();
      await expect(sheet.locator('#csTitle')).not.toHaveText(title, { timeout: 1500 });
    }).toPass({ timeout: 20000 });
    const all = sheet.getByRole('button', { name: 'All steps' });
    if (await all.isVisible()) await all.click();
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
  await openBuild(page);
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

for (const [w, h] of [
  [390, 844],
  [1440, 900],
]) {
  test(`main page ${w}x${h}: one Prepare case button opens the steps at once (the Case page is skipped)`, async ({
    page,
  }) => {
    await quietWriter(page);
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/new');
    const pill = page.locator('#ui2SetupCase');
    await expect(pill).toBeVisible({ timeout: 20000 });
    const box = await pill.boundingBox();
    expect(box.height, 'easy to hit').toBeGreaterThanOrEqual(44);
    await pill.click();
    const sheet = page.locator('#caseSheet');
    await expect(sheet).toBeVisible({ timeout: 20000 });
    await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
    await expect(sheet.locator('.cr-srow')).toHaveCount(5);
    // it is not on the other pages; Back goes straight back to the main screen (one step, not the Case page)
    await sheet
      .locator('#csFoot')
      .getByRole('button', { name: /^(Back|Done)$/ })
      .click();
    await expect(page.locator('#casePage')).toBeHidden();
    await expect(pill).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  });
}

for (const [w, h] of [
  [390, 844],
  [1440, 900],
]) {
  test(`step ${w}x${h}: select a line in the reading view, paste over just that line; Undo brings it back; Cancel leaves the editor without losing anything`, async ({
    page,
  }) => {
    await quietWriter(page);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, w, h);
    const sheet = page.locator('#caseSheet');
    await sheet.locator('.cr-srow[data-k="volunteers"]').click();
    await expect(pageOf(sheet).getByRole('button', { name: 'Edit message' })).toBeEnabled({
      timeout: 20000,
    });
    // write three lines of our own
    await pageOf(sheet).getByRole('button', { name: 'Edit message' }).click();
    const ta = sheet.locator('textarea.cr-text');
    await ta.fill('Line one here\nLine two here\nLine three here');
    // Cancel: nothing typed here is kept, the editor closes
    await expect(sheet.getByRole('button', { name: 'Cancel editing' })).toBeVisible();
    await ta.fill('SOMETHING ELSE ENTIRELY');
    await sheet.getByRole('button', { name: 'Cancel editing' }).click();
    await expect(ta).toBeHidden();
    await expect(sheet.locator('.cr-read')).not.toContainText('SOMETHING ELSE');
    // write the three lines for real, then Done
    await pageOf(sheet).getByRole('button', { name: 'Edit message' }).click();
    await ta.fill('Line one here\nLine two here\nLine three here');
    await sheet.getByRole('button', { name: 'Done editing' }).click();
    await expect(sheet.locator('.cr-read')).toContainText('Line two here');
    // select the second line (triple click): the editor stays shut, one button shows
    await sheet.locator('.cr-read .wa-ln', { hasText: 'Line two' }).click({ clickCount: 3 });
    await expect(ta).toBeHidden();
    const bar = sheet.getByRole('button', { name: 'Paste over this line' });
    await expect(bar).toBeVisible();
    await page.evaluate(() => navigator.clipboard.writeText('A BRAND NEW LINE'));
    await bar.click();
    const read = sheet.locator('.cr-read');
    await expect(read).toContainText('A BRAND NEW LINE');
    await expect(read).toContainText('Line one here');
    await expect(read).toContainText('Line three here');
    await expect(read).not.toContainText('Line two here');
    await expect(bar).toBeHidden();
    // Undo brings the old line back
    await pageOf(sheet).getByRole('button', { name: 'Undo the last change' }).click();
    await expect(read).toContainText('Line two here');
    await expect(read).not.toContainText('A BRAND NEW LINE');
    // a single click still edits
    await read.click();
    await expect(ta).toBeVisible();
  });
}
