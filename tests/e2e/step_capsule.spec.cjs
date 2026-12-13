/* The Group message step (owner, 2026-12-06: "make the buttons better", "reduce text so much"): the same pieces at
   every width. The message card has its own bottom row (‹ Base ›, Undo and Save only when there is something to undo or
   save, Copy, Edit); under it one bar English · Urdu+En · Trigger · Style and one bar Test · Paste · Generate · ···
   (··· = Build new message, Poster and files). A computer centres one column and the buttons.
   Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 931;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

const VERSIONS = ['Version one of the message.', 'Version two of the message.', 'Version three.'];
const NAMES = [
  'Send 3 tests to the Test group',
  'Paste the message you copied',
  'Generate versions',
  'More',
];

async function openGroup(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  /* the saved wordings are given here, so the ‹ Base › shows without an AI */
  await page.route(/\/focus-bank\?kind=group/, async (route) => {
    try {
      const res = await route.fetch();
      const d = await res.json();
      await route.fulfill({ response: res, json: { ...d, items: VERSIONS } });
    } catch {
      await route.continue().catch(() => {}); // the page moved on: nothing to give
    }
  });
  await page.goto('/new#/case');
  await page.locator('#crPrepare').click();
  const sheet = page.locator('#caseSheet');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  /* the card grows once its words arrive: read it only when two looks in a row agree */
  await expect(sheet.locator('.cr-read')).not.toBeEmpty();
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => {
          const r = document.querySelector('#caseSheet .cr-msg')?.getBoundingClientRect();
          return r ? `${r.top},${r.bottom},${r.width}` : '';
        });
        const same = now !== '' && now === last;
        last = now;
        return same;
      },
      { intervals: [300] },
    )
    .toBe(true);
  return sheet;
}

for (const [width, height] of [
  [280, 653],
  [360, 740],
  [390, 844],
  [412, 915],
  [820, 1180],
  [1280, 800],
  [1920, 1080],
]) {
  test(`the card row, the two bars and Next fit at ${width}x${height}`, async ({ page }) => {
    const sheet = await openGroup(page, width, height);
    const msg = await sheet.locator('.cr-msg').boundingBox();
    const corner = sheet.locator('.cr-msg .cr-corner');
    /* the card's own row is inside the card, under the words (never on top of them) */
    const row = await corner.boundingBox();
    expect(row.y + row.height, 'row inside the card').toBeLessThanOrEqual(msg.y + msg.height + 0.5);
    const words = await sheet.locator('.cr-read').boundingBox();
    expect(row.y, 'row under the words').toBeGreaterThanOrEqual(words.y + words.height - 0.5);
    for (const n of ['Copy the message', 'Edit message', 'Next version'])
      await expect(corner.getByRole('button', { name: n }), n).toBeVisible();
    /* nothing to save or undo: those two wait out of sight */
    await expect(corner.locator('.cr-save')).toBeHidden();
    await expect(corner.locator('.cr-undo')).toBeHidden();
    const col = await sheet.locator('.cr-page').boundingBox();
    const tools = sheet.getByRole('group', { name: 'Message tools' });
    for (const n of NAMES) {
      const b = tools.getByRole('button', { name: n, exact: true });
      await expect(b, n).toBeVisible();
      const r = await b.boundingBox();
      expect(r.height, n + ' height').toBeGreaterThanOrEqual(44);
      expect(r.width, n + ' width').toBeGreaterThanOrEqual(42);
      expect(r.y, n + ' under the message').toBeGreaterThanOrEqual(msg.y + msg.height - 1);
      expect(r.x, n + ' left').toBeGreaterThanOrEqual(col.x - 0.5);
      expect(r.x + r.width, n + ' right').toBeLessThanOrEqual(col.x + col.width + 0.5);
    }
    /* one of each, never two */
    for (const n of ['Copy the message', 'Generate versions', 'Edit message'])
      await expect(sheet.getByRole('button', { name: n, includeHidden: false })).toHaveCount(1);
    const next = await sheet
      .locator('#csFoot')
      .getByRole('button', { name: 'Next', exact: true })
      .boundingBox();
    if (width >= 1180) {
      /* a computer: the tools line and Next are centred under the message */
      const mid = msg.x + msg.width / 2;
      expect(Math.abs(next.x + next.width / 2 - mid), 'Next centred').toBeLessThanOrEqual(2);
      const t1 = await sheet.locator('.cr-tools').boundingBox();
      const t2 = await tools.boundingBox();
      expect(Math.abs((t1.x + t2.x + t2.width) / 2 - mid), 'tools centred').toBeLessThanOrEqual(2);
    }
    /* the screen does not scroll sideways, and the footer is on screen */
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    expect(next.y + next.height).toBeLessThanOrEqual(height + 1);
  });
}

test('the tools work: Base moves, Save shows on a change, the main screen gets the text, ··· opens the files', async ({
  page,
}) => {
  const sheet = await openGroup(page, 390, 844);
  const corner = sheet.locator('.cr-msg .cr-corner');
  const tools = sheet.getByRole('group', { name: 'Message tools' });
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'])
    .catch(() => {});
  /* nothing changed: Save rests out of sight */
  await expect(corner.locator('.cr-save')).toBeDisabled();
  /* the row says Base for your own message, as the main page does */
  const word = () =>
    corner.locator('.cr-count').evaluate((e) => getComputedStyle(e, '::before').content);
  expect(await word()).toBe('"Base"');
  /* › shows version 1 of 3, ‹ comes back to Base */
  await corner.getByRole('button', { name: 'Next version' }).click();
  await expect(corner.locator('.cr-count')).toHaveText('1 of 3');
  await expect(sheet.locator('.cr-read')).toContainText('Version one');
  await corner.getByRole('button', { name: 'Previous version' }).click();
  await expect(corner.locator('.cr-count')).toHaveText('');
  /* a change shows Save (white) and Undo; ··· › Poster and files then asks once before leaving the unsaved text */
  await corner.getByRole('button', { name: 'Edit message' }).click();
  await sheet.locator('.cr-text').fill('A new text that is not saved yet.');
  await sheet.getByRole('button', { name: 'Done editing' }).first().click();
  await expect(corner.getByRole('button', { name: 'Save base' })).toBeVisible();
  await expect(corner.getByRole('button', { name: 'Undo the last change' })).toBeVisible();
  await tools.getByRole('button', { name: 'More', exact: true }).click();
  await sheet.getByRole('menuitem', { name: 'Poster and files' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  await expect(sheet.locator('.cr-sub')).toContainText('Not saved');
  await expect(sheet.locator('.cr-menu')).toBeHidden();
  /* Save keeps it, and it is the same message on the main screen (one base everywhere) */
  await corner.getByRole('button', { name: 'Save base' }).click();
  await expect(corner.locator('.cr-save')).toBeHidden();
  await expect(page.locator('#group')).toHaveValue('A new text that is not saved yet.');
  /* ··· › Poster and files opens the poster and files page; Next there comes back to the message */
  await tools.getByRole('button', { name: 'More', exact: true }).click();
  await sheet.getByRole('menuitem', { name: 'Poster and files' }).click();
  const poster = page.locator('#posterDialog');
  await expect(poster).toBeVisible();
  await expect(poster.locator('.cr-progress small')).toHaveText('Step 2 of 5');
  await poster.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
});

test('a tap outside ··· closes it; the width can change and nothing moves to another place', async ({
  page,
}) => {
  const sheet = await openGroup(page, 1440, 900);
  const tools = sheet.getByRole('group', { name: 'Message tools' });
  await tools.getByRole('button', { name: 'More', exact: true }).click();
  await expect(sheet.getByRole('menuitem')).toHaveCount(2);
  await page.mouse.click(5, 5);
  await expect(sheet.locator('.cr-menu')).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const n of NAMES)
    await expect(tools.getByRole('button', { name: n, exact: true })).toBeVisible();
  await expect(
    sheet.locator('.cr-corner').getByRole('button', { name: 'Copy the message' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const n of NAMES)
    await expect(tools.getByRole('button', { name: n, exact: true })).toBeVisible();
});

test('tapping the message on the main screen opens the Group message step', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.locator('#card').click();
  await expect(page.locator('#caseSheet #csTitle')).toHaveText('Group message');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/case');
});
