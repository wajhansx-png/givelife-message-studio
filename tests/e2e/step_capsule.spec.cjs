/* The group message step has the main message page's tools on a phone and tablet (owner, 2026-12-05): under the message
   box, which keeps its own size, come Copy, Save base, Generate and More, then ‹ Base ›. A wide screen keeps them in its
   right column. Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 931;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

const VERSIONS = ['Version one of the message.', 'Version two of the message.', 'Version three.'];
const NAMES = ['Save base', 'Generate versions', 'More: the files sent with this message'];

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
  return sheet;
}

for (const [width, height] of [
  [280, 653],
  [360, 740],
  [390, 844],
  [412, 915],
  [820, 1180],
]) {
  test(`Copy, Save base, Generate, More and Base are under the message at ${width}x${height}`, async ({
    page,
  }) => {
    const sheet = await openGroup(page, width, height);
    const bar = sheet.locator('.cr-page > .cr-caprow');
    await expect(bar).toHaveCount(1);
    const msg = await sheet.locator('.cr-msg').boundingBox();
    const row = await bar.boundingBox();
    /* under the message box, not inside it: the box keeps its own size */
    expect(row.y, 'under the message').toBeGreaterThanOrEqual(msg.y + msg.height - 1);
    await expect(sheet.locator('.cr-msg .cr-caprow')).toHaveCount(0);
    const col = await sheet.locator('.cr-page').boundingBox();
    for (const n of NAMES) {
      const b = bar.getByRole('button', { name: n });
      await expect(b, n).toBeVisible();
      const r = await b.boundingBox();
      expect(r.height, n + ' height').toBeGreaterThanOrEqual(44);
      expect(r.width, n + ' width').toBeGreaterThanOrEqual(44);
      expect(r.x, n + ' left').toBeGreaterThanOrEqual(col.x - 0.5);
      expect(r.x + r.width, n + ' right').toBeLessThanOrEqual(col.x + col.width + 0.5);
    }
    const nav = await bar.locator('.cr-nav').boundingBox();
    expect(nav.x + nav.width, 'Base inside the screen').toBeLessThanOrEqual(
      col.x + col.width + 0.5,
    );
    /* one of each, never two */
    for (const n of ['Copy the message', 'Save base', 'Generate versions'])
      await expect(sheet.getByRole('button', { name: n })).toHaveCount(1);
    /* Copy and Edit are small icons inside the green box */
    for (const n of ['Copy the message', 'Edit message'])
      await expect(
        sheet.locator('.cr-msg .cr-corner').getByRole('button', { name: n }),
      ).toBeVisible();
    /* the screen does not scroll sideways, and the footer is on screen */
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    const foot = await sheet.locator('#csFoot').boundingBox();
    expect(foot.y + foot.height).toBeLessThanOrEqual(height + 1);
  });
}

test('the tools work: Base moves, Save base wakes on a change, the main screen gets the text, More opens the files', async ({
  page,
}) => {
  const sheet = await openGroup(page, 390, 844);
  const bar = sheet.locator('.cr-page > .cr-caprow');
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'])
    .catch(() => {});
  /* nothing changed: Save base rests */
  await expect(bar.getByRole('button', { name: 'Save base' })).toBeDisabled();
  /* the capsule says Base for your own message, as the main page does */
  const word = () =>
    bar.locator('.cr-count').evaluate((e) => getComputedStyle(e, '::before').content);
  expect(await word()).toBe('"Base"');
  /* › shows version 1 of 3, ‹ comes back to Base */
  await bar.getByRole('button', { name: 'Next version' }).click();
  await expect(bar.locator('.cr-count')).toHaveText('1 of 3');
  await expect(sheet.locator('.cr-read')).toContainText('Version one');
  await bar.getByRole('button', { name: 'Previous version' }).click();
  await expect(bar.locator('.cr-count')).toHaveText('');
  /* a change wakes Save base; More then asks once before leaving the unsaved text */
  await sheet.getByRole('button', { name: 'Edit message' }).first().click();
  await sheet.locator('.cr-text').fill('A new text that is not saved yet.');
  await sheet.getByRole('button', { name: 'Done editing' }).first().click();
  await expect(bar.getByRole('button', { name: 'Save base' })).toBeEnabled();
  await bar.getByRole('button', { name: /^More/ }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  await expect(sheet.locator('.cr-sub')).toContainText('Not saved');
  /* Save base keeps it, and it is the same message on the main screen (one base everywhere) */
  await bar.getByRole('button', { name: 'Save base' }).click();
  await expect(bar.getByRole('button', { name: 'Save base' })).toBeDisabled();
  await expect(page.locator('#group')).toHaveValue('A new text that is not saved yet.');
  /* More opens the poster and files page; Next there comes back to the message */
  await bar.getByRole('button', { name: /^More/ }).click();
  const poster = page.locator('#posterDialog');
  await expect(poster).toBeVisible();
  await expect(poster.locator('.cr-progress small')).toHaveText('Step 2 of 5');
  await poster.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
});

test('a wide screen keeps its own right column and moves the tools when the width changes', async ({
  page,
}) => {
  const sheet = await openGroup(page, 1440, 900);
  await expect(sheet.locator('.cr-page > .cr-caprow')).toHaveCount(0);
  for (const n of ['Copy the message', 'Save base', 'Generate versions'])
    await expect(sheet.getByRole('button', { name: n })).toBeVisible();
  /* a phone width: the same buttons come under the message */
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sheet.locator('.cr-page > .cr-caprow')).toHaveCount(1);
  for (const n of ['Save base', 'Generate versions'])
    await expect(sheet.locator('.cr-caprow').getByRole('button', { name: n })).toBeVisible();
  await expect(
    sheet.locator('.cr-corner').getByRole('button', { name: 'Copy the message' }),
  ).toBeVisible();
  /* and back */
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(sheet.locator('.cr-page > .cr-caprow')).toHaveCount(0);
  for (const n of ['Copy the message', 'Save base', 'Generate versions'])
    await expect(sheet.getByRole('button', { name: n })).toBeVisible();
});

test('tapping the message on the main screen opens the Group message step', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.locator('#card').click();
  await expect(page.locator('#caseSheet #csTitle')).toHaveText('Group message');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/case');
});
