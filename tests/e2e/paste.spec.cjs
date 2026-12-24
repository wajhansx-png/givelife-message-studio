/* Paste on the message page (owner, 2026-12-01: "copy from ChatGPT, Edit, paste, Done is too many steps"): one tap puts
   the copied message in, exactly as copied, and saves it as the base; the same button then says Undo for a moment. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 787;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const PASTED = [
  '🚨 *Aon has a life-threatening brain condition.*',
  '',
  '_Aon has *hydrocephalus*. His August scan showed the spaces grew since June._',
  '',
  '🔴 *Rs. 90,000 LEFT*',
  '',
  '• *_Just 45 people donating Rs. 2,000 can help Aon._* 🤲',
  '• *Every day counts. Please do not wait.*',
  '',
  '03097458815',
  'EASYPAISA ONLY – Wajdan Khan (GiveLife Foundation account)',
  '— GiveLife Foundation',
].join('\n');

for (const [width, height] of [
  [390, 844],
  [320, 640],
  [1280, 800],
]) {
  test(`one tap Paste puts the copied message in and saves it, Undo puts it back, at ${width}x${height}`, async ({
    page,
  }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    const before = (await api(port, '/focus-bank?kind=group')).source;
    await page
      .getByRole('button', { name: /Rewrite/ })
      .first()
      .click();
    const paste = page.locator('#focusPaste');
    await expect(paste).toBeVisible();
    // it sits first in the row under the message, one line, nothing cut
    const row = await page.locator('#ui2RewriteRow').boundingBox();
    expect(row.x + row.width).toBeLessThanOrEqual(width + 1);
    const box = await paste.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(40);
    expect(await paste.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
    await page.evaluate((t) => navigator.clipboard.writeText(t), PASTED);
    await paste.click();
    await expect(paste).toHaveText('Undo');
    await expect(page.locator('#focusFormatted')).toContainText('hydrocephalus');
    await expect.poll(async () => (await api(port, '/focus-bank?kind=group')).source).toBe(PASTED);
    // Undo: the message as it was, saved again
    await paste.click();
    await expect(paste).toHaveText('Undone ✓');
    await expect.poll(async () => (await api(port, '/focus-bank?kind=group')).source).toBe(before);
  });
}

test('nothing copied: the box opens for a long-press paste and says so', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page
    .getByRole('button', { name: /Rewrite/ })
    .first()
    .click();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.locator('#focusPaste').click();
  // the editor is open (the live editor takes the box's place) with its Done, ready for a long-press paste
  await expect(page.locator('#focusEdit')).toHaveText('Done');
});

test('slow internet: Paste tapped before the message is there still opens the box, or puts the copied text in', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.route('**/focus-bank?*', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => {});
  });
  const rewrite = page.getByRole('button', { name: /Rewrite/ }).first();
  await rewrite.click();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.locator('#focusPaste').click();
  await expect(page.locator('#focusEdit')).toHaveText('Done');
  await page.waitForTimeout(1800); // the message has arrived meanwhile: the box stays open
  await expect(page.locator('#focusEdit')).toHaveText('Done');
  await page.reload();
  await expect(page.locator('#focusPaste')).toBeVisible();
  await page.evaluate((t) => navigator.clipboard.writeText(t), PASTED);
  await page.locator('#focusPaste').click();
  await expect(page.locator('#focusPaste')).toHaveText('Undo');
  await page.waitForTimeout(1800);
  await expect(page.locator('#focusFormatted')).toContainText('life-threatening brain condition');
});
