/* The options the owner uses every day are in front, not hidden in More. Computer: Giki 1, Giki 2 and Thank donors are
   items in the left menu. Phone: Giki 1 and Giki 2 are two small buttons just above the bottom bar (the bar keeps its
   five buttons), and the message is still fully visible. Fake WhatsApp only: nothing is sent. */
const { test, expect } = require('@playwright/test');

async function open(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() =>
    localStorage.setItem('givelife-cloud-key', 'manual-fix-preview-key'),
  );
  await page.goto('/new');
  await expect(page.locator('#groupPreview')).toBeVisible();
  await expect(page.locator('.ui2-tab[data-tab="message"]')).toBeVisible();
}

const LONG =
  "<div><b>A mother has folded her hands for her little girl's life. Mirha's lungs are close to failing.</b></div>" +
  '<div><i>Mirha is just 2. Her lungs are badly affected, and one serious chest infection after another keeps hitting her. Every single breath is hard for her, and her life is at risk.</i></div>' +
  '<div><b>She needs 2 oxygen cylinders, and she needs them right away.</b></div><div>Rs. 18,000 LEFT</div>' +
  '<div><b>Easypaisa ONLY</b><br>03097458815<br><b>Wajdan Khan (GiveLife Foundation account)</b></div>';

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
])
  test(`computer ${width}: Giki 1 and Giki 2 are in the left menu`, async ({ page }) => {
    await open(page, width, height);
    // top to bottom, the way the owner sees the menu
    const shown = await page
      .locator('#ui2Tabs .ui2-tab:visible')
      .evaluateAll((els) =>
        els
          .map((e) => ({ t: e.innerText.trim(), y: e.getBoundingClientRect().y }))
          .sort((a, b) => a.y - b.y),
      );
    const names = shown.map((x) => x.t);
    // the approved picture: the case box, then Notes · Message · Donors · Chat, then the six of More two in a row
    for (const want of [
      'Current case',
      'Notes',
      'Message',
      'Donors',
      'Chat',
      'Receipt',
      'Giki 1',
      'Giki 2',
      'Report',
      'Stats',
      'Settings',
    ])
      expect(
        names.some((n) => n.startsWith(want)),
        want,
      ).toBe(true);
    const at = (w) => names.findIndex((n) => n.startsWith(w));
    expect(at('Current case')).toBe(0);
    expect(at('Notes')).toBeLessThan(at('Message'));
    expect(at('Message')).toBeLessThan(at('Donors'));
    expect(at('Donors')).toBeLessThan(at('Chat'));
    expect(at('Chat')).toBeLessThan(at('Giki 1'));
    expect(at('Giki 2')).toBe(at('Giki 1') + 1);
    // there is no small Giki row any more (phone: More; computer: this menu)
    await expect(page.locator('#ui2Tabs .ui2-quick')).toHaveCount(0);
    // every menu button is fully on the screen (no scroll to reach it)
    for (const b of await page.locator('#ui2Tabs .ui2-tab:visible').all()) {
      const r = await b.boundingBox();
      expect(r.y + r.height).toBeLessThanOrEqual(height);
    }
  });

for (const [width, height] of [
  [390, 844],
  [360, 740],
  [320, 568],
])
  test(`phone ${width}: no Giki row (Giki 1 · Giki 2 are in More), bar keeps five buttons, message fully visible`, async ({
    page,
  }) => {
    await open(page, width, height);
    await page.evaluate((m) => (document.getElementById('groupPreview').innerHTML = m), LONG);
    await page.waitForTimeout(400);
    const bar = await page.locator('#ui2Tabs .ui2-tab:visible').allInnerTexts();
    expect(bar.map((t) => t.trim())).toEqual(['Notes', 'Message', 'Donors', 'Chat', 'More']);
    await expect(page.locator('#ui2Tabs .ui2-chip')).toHaveCount(0); // fewer buttons: no Giki row
    await page.locator('#ui2Tabs [data-tab="more"]').click();
    // the same six as the computer's side bar, in the same order
    await expect(page.locator('#ui2Sheet .ui2-tile')).toHaveText([
      'Receipt',
      'Giki 1',
      'Giki 2',
      'Report',
      'Stats',
      'Settings',
    ]);
    await page.keyboard.press('Escape');
    // the whole message is still visible: nothing scrolls on the page, and the card itself does not scroll
    const m = await page.evaluate(() => {
      const chat = document.getElementById('chat');
      return {
        inner: chat.scrollHeight - chat.clientHeight,
        page: document.documentElement.scrollHeight - innerHeight,
      };
    });
    // a small old phone (320x568) gives a line to the case above the message, so a long message may scroll in its card
    if (height >= 600) expect(m.inner).toBeLessThanOrEqual(1);
    else await expect(page.locator('#ui2SetupCase')).toBeVisible();
    expect(m.page).toBeLessThanOrEqual(1);
  });

test('phone: Giki 1 in More opens that Giki page', async ({ page }) => {
  await open(page, 390, 844);
  await page.locator('#ui2Tabs [data-tab="more"]').click();
  await Promise.all([page.waitForURL(/\/giki$/), page.locator('#ui2GikiTile').click()]);
});

/* Phone: the message is in the middle of its card (top to bottom) so the eyes do not have to look up to the top edge. */
test('phone: a short message sits in the middle, and a long one fills its card from the top', async ({
  page,
}) => {
  await open(page, 390, 844);
  const gaps = () =>
    page.evaluate(() => {
      const c = document.getElementById('chat').getBoundingClientRect();
      const g = document.getElementById('groupPreview').getBoundingClientRect();
      // phone: the message sits right above Pictures · Rewrite · ‹ ›
      const n = document.getElementById('ui2GnavMain').getBoundingClientRect();
      return {
        above: g.top - c.top,
        toNav: n.top - g.bottom,
        scroll:
          document.getElementById('chat').scrollHeight -
          document.getElementById('chat').clientHeight,
      };
    });
  await page.evaluate(
    () =>
      (document.getElementById('groupPreview').innerHTML =
        '<div><b>Short message.</b></div><div>Rs. 18,000 LEFT</div>'),
  );
  // a short message sits in the middle (owner, 2026-12-22): about the same space above and below
  await expect
    .poll(async () => {
      const g = await gaps();
      return Math.abs(g.above - g.toNav);
    })
    .toBeLessThan(30);
  expect((await gaps()).above).toBeGreaterThan(100);
  // a long message: starts at the top, nothing is cut off, never under the buttons
  await page.evaluate(
    (m) => (document.getElementById('groupPreview').innerHTML = m),
    LONG.repeat(4),
  );
  // (under the case line: 52px kept on top of the card)
  await expect.poll(async () => (await gaps()).above).toBeLessThan(55);
  // it scrolls inside its card, and the card's visible part ends above the buttons
  const edge = await page.evaluate(
    () =>
      document.getElementById('ui2GnavMain').getBoundingClientRect().top -
      Math.min(
        document.getElementById('groupPreview').getBoundingClientRect().bottom,
        document.getElementById('chat').getBoundingClientRect().bottom,
      ),
  );
  expect(edge).toBeGreaterThanOrEqual(0);
});

test('computer: the message position is not changed', async ({ page }) => {
  await open(page, 1280, 720);
  await page.evaluate(
    () => (document.getElementById('groupPreview').innerHTML = '<div><b>Short message.</b></div>'),
  );
  await page.waitForTimeout(300);
  await expect(page.locator('#chat')).not.toHaveClass(/ui2-short/);
});
