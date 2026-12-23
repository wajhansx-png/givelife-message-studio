/* Donation receipt: everything on one screen at every size, and above the keyboard of a phone. How it works:
   receipts.spec.cjs. Own fake-WhatsApp server: nothing real is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer } = require('./own_server.cjs');
const { openReceipt } = require('./receipt_page.cjs');
const PORT = 3188;
let proc;
test.beforeAll(async () => {
  proc = await startOwnServer(PORT);
});
test.afterAll(() => proc?.kill());

/* what a person would complain about: off the screen, too small for a thumb, words cut, empty, one on top of the other */
const faults = (page, min) =>
  page.evaluate((least) => {
    const out = [];
    const seen = [...document.querySelectorAll('#rcPage button, #rcPage .rc-cell')].filter(
      (e) => e.offsetParent && !e.closest('#rcTiles, #rcSheet'),
    );
    const paper = document.getElementById('rcPaper');
    const boxes = [...seen, ...(paper.offsetParent ? [paper] : [])].map((e) => [
      e.id || e.htmlFor || e.textContent,
      e.getBoundingClientRect(),
      e,
    ]);
    for (const [id, r, e] of boxes) {
      if (
        r.left < -0.5 ||
        r.top < -0.5 ||
        r.right > innerWidth + 0.5 ||
        r.bottom > innerHeight + 0.5
      )
        out.push(id + ' off the screen');
      if (r.height < 43.5 && e !== paper) out.push(id + ' small');
      const words = e.tagName === 'BUTTON' && e.id !== 'rcFold' ? [e, ...e.children] : [];
      if (
        words.some(
          (w) => w.scrollWidth > w.clientWidth + 1 && getComputedStyle(w).position !== 'absolute',
        )
      )
        out.push(id + ' cut');
      if (e.tagName === 'BUTTON' && e.children.length)
        if (![...e.children].some((x) => x.getBoundingClientRect().width > 4))
          out.push(id + ' empty'); // neither its icon nor its word is seen
      for (const [other, o, x] of boxes)
        if (
          e !== x &&
          e.id !== 'rcClear' &&
          x.id !== 'rcClear' &&
          r.left < o.right - 1 &&
          o.left < r.right - 1 &&
          r.top < o.bottom - 1 &&
          o.top < r.bottom - 1
        )
          out.push(id + ' on ' + other);
    }
    if (least && paper.offsetHeight < least) out.push('receipt too small ' + paper.offsetHeight);
    return out;
  }, min);

for (const [w, h] of [
  [280, 653],
  [320, 568],
  [360, 740],
  [386, 641],
  [412, 915],
  [600, 960],
  [820, 1180],
  [800, 330], // a phone on its side
  [1024, 768],
  [1366, 700],
  [1920, 1080],
])
  test(`everything is on one screen at ${w}x${h}`, async ({ page }) => {
    await openReceipt(page, PORT, w, h);
    // who gave: big targets; only the list itself scrolls
    await expect(page.locator('#rcTiles button').first()).toBeVisible();
    const ask = await page.locator('#rcAsk').evaluate((a) => ({
      small: [...a.querySelectorAll('button')].filter((b) => b.offsetHeight < 54).length,
      bottom: a.getBoundingClientRect().bottom,
      wide: a.scrollWidth - a.clientWidth,
    }));
    expect([ask.small, ask.bottom <= h, ask.wide]).toEqual([0, true, 0]);
    expect(await faults(page, 0)).toEqual([]);
    await page.fill('#rcName', 'Muhammad Abdullah Khan');
    await page.fill('#rcAmount', '125000');
    await expect(page.locator('#rcSaved')).toHaveText(/Saved ✓/);
    const least = h < 400 ? 240 : 270;
    await expect.poll(() => faults(page, least)).toEqual([]);
    await page.locator('#rcGo').click();
    await page.fill('#rcPhone', '03001234567');
    await page.locator('#rcPhone').blur();
    await expect.poll(() => faults(page, least)).toEqual([]); // the number, Download and Send
    if (h < 400) return; // on its side the details are reached by scrolling
    await page.locator('#rcFold').click();
    await expect.poll(() => faults(page, 170)).toEqual([]); // the bar open
  });

test.describe('the keyboard of a phone is open', () => {
  test.use({ hasTouch: true, isMobile: true });
  const kb = (page, height) => page.setViewportSize({ width: 386, height });
  const top = (page) => page.locator('#rcName').evaluate((e) => e.getBoundingClientRect().top);
  /* which lines of the receipt (0-1250) are seen */
  const lines = (page) =>
    page.evaluate(() => {
      const p = document.getElementById('rcPaper').getBoundingClientRect();
      const s = document.getElementById('rcSheet').getBoundingClientRect();
      const at = (y) => ((y - s.top) / s.height) * 1250;
      return [Math.round(at(p.top)), Math.round(at(p.bottom)), Math.round(p.width)];
    });

  // 384: what is left on the owner's phone; 320: with the strip Chrome puts over the keyboard for other kinds of fields
  for (const height of [384, 320])
    test(`386x${height}: the fields, the receipt being typed, the amounts and both buttons`, async ({
      page,
    }) => {
      await openReceipt(page, PORT);
      await page
        .locator('#rcPage')
        .evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished))); // it has opened
      const y = await top(page);
      await page.locator('#rcGo').tap();
      await kb(page, height);
      await page.keyboard.type('Basit');
      await expect(page.locator('#rcQuick button')).toHaveCount(6);
      for (const id of ['#rcAmount', '#rcPaper', '#rcDown', '#rcGo'])
        await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
      await expect(page.locator('#rcFold')).toBeHidden(); // nothing that is not needed now
      await expect.poll(() => faults(page, 130)).toEqual([]);
      expect(await top(page)).toBe(y); // what is typed stays where it was
      // the amount, the date, From and For, as wide as the screen
      await expect.poll(async () => (await lines(page))[0]).toBeLessThanOrEqual(150);
      const [, end, width] = await lines(page);
      expect(end).toBeGreaterThanOrEqual(545);
      expect(width).toBe(362);

      await page.locator('#rcQuick button', { hasText: '2,000' }).tap();
      expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('TEXTAREA');
      await kb(page, 641); // the keyboard goes: the whole receipt
      await expect.poll(async () => (await lines(page)).slice(0, 2)).toEqual([0, 1250]);
      await expect(page.locator('#rcFold')).toBeVisible();
      await expect(page.locator('#rcDown')).toBeEnabled();

      // the number and what sends it, right over the keyboard
      await page.locator('#rcGo').tap();
      await kb(page, height);
      await page.keyboard.type('0300 1234567');
      for (const id of ['#rcPhone', '#rcDown', '#rcGo'])
        await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
      await expect(page.locator('#rcGo')).toBeEnabled();
      await expect.poll(() => faults(page, 130)).toEqual([]);

      // a line of the receipt: its field on top, the line in sight, the cases one tap away
      await kb(page, 641);
      await expect(page.locator('#rcFold')).toBeVisible();
      await page.locator('#rcFold').tap();
      await page.locator('#rcFor').tap();
      await kb(page, height);
      await page.keyboard.type('Aon');
      await expect(page.locator('#rcName')).toBeHidden();
      await expect(page.locator('#rcFor')).toBeInViewport({ ratio: 1 });
      await expect.poll(async () => (await lines(page))[1]).toBeGreaterThanOrEqual(545);
      await expect.poll(() => faults(page, 80)).toEqual([]);
    });

  test('Next goes to the amount; the phone’s own key ends the typing', async ({ page }) => {
    await openReceipt(page, PORT);
    await page.locator('#rcGo').tap();
    await kb(page, 384);
    await page.keyboard.type('Basit');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rcAmount')).toBeFocused();
    await expect(page.locator('#rcName')).toHaveValue('Basit'); // one line, whatever the key
    await page.keyboard.type('700');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rcAmount')).not.toBeFocused();
    await kb(page, 641);
    await expect(page.locator('#rcFold')).toBeVisible();
    // × while nothing is typed: the list; a tap on Name and the keyboard put away: the list again
    await page.locator('#rcClear').tap();
    await expect(page.locator('#rcTiles button').first()).toBeVisible();
    await page.locator('#rcName').tap();
    await expect(page.locator('#rcPaper')).toBeVisible();
    await kb(page, 384);
    await kb(page, 641);
    await expect(page.locator('#rcTiles button').first()).toBeVisible();
    await expect(page.locator('#rcName')).not.toBeFocused();
  });

  test('every typed field is a text area: Chrome puts no strip of its own over the keyboard', async ({
    page,
  }) => {
    await openReceipt(page, PORT);
    const kinds = await page.evaluate(() =>
      [...document.querySelectorAll('#rcPage :is(input, textarea)')].map((e) => e.type),
    );
    expect(kinds.filter((t) => !['textarea', 'date', 'file'].includes(t))).toEqual([]);
    expect(kinds.filter((t) => t === 'textarea')).toHaveLength(6);
  });
});
