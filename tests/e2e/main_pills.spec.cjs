/* Main Message screen, phone (owner, 2026-12-10: "near thumb"): Prepare case and Pictures have their own row just
   above Rewrite and ‹ ›. A long message never covers them: they always show, 44px, inside the screen, and touch
   neither the message, Rewrite nor the send buttons. Tablet and computer keep Prepare case under the top bar.
   Fake WhatsApp / no real AI. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1311;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const LONG = `🚨 *His doctors said Aon has only a few days. Deadly fluid is filling his brain right now. If no one helps him, his life is at risk.*

*Dangerous fluid is inside Aon's brain. Its name is hydrocephalus. It keeps doubling since June, and now it presses hard on his brain.* 💔

⚠️ Breathing is hard for him too, and antibiotics cannot stop his infection. He needs help today.

🔴 Rs. 12,000 REQUIRED

• _*Only 6 people giving Rs. 2,000 or 1000 by 12 can save Aon*_ 🤲

03097458815
EASYPAISA / JAZZCASH – Wajdan Khan (GiveLife Foundation account)

After you give, reply Done.`;

const apart = (a, b) =>
  a.x + a.width <= b.x + 0.5 ||
  b.x + b.width <= a.x + 0.5 ||
  a.y + a.height <= b.y + 0.5 ||
  b.y + b.height <= a.y + 0.5;

for (const [w, h] of [
  [280, 560],
  [320, 568],
  [360, 640],
  [412, 684],
  [430, 932],
])
  test(`phone ${w}x${h}: a long message never covers Prepare case and Pictures; they sit just above Rewrite`, async ({
    page,
  }) => {
    await api(port, '/focus-bank', { kind: 'group', action: 'save', text: LONG });
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    const prep = page.locator('#ui2SetupCase'),
      pics = page.locator('#ui2PicturesTop');
    await expect(page.locator('#groupPreview')).toContainText('hydrocephalus', { timeout: 20000 });
    await expect(prep).toBeVisible();
    await expect(pics).toBeVisible();
    await page.waitForTimeout(1600); // the page settles (fonts, text fit); the row must stay put
    const box = async (s) => page.locator(s).boundingBox();
    const [p, q, chat, nav, send] = await Promise.all(
      [
        '#ui2SetupCase',
        '#ui2PicturesTop',
        '#chat',
        '#ui2GnavMain',
        '.ui2-message-home .group-send',
      ].map(box),
    );
    for (const b of [p, q]) {
      expect(b.height, 'easy to hit').toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
      expect(apart(b, chat), 'not on the message').toBe(true);
      expect(apart(b, nav), 'not on Rewrite').toBe(true);
      expect(apart(b, send), 'not on the send buttons').toBe(true);
      expect(nav.y - (b.y + b.height), 'just above Rewrite').toBeGreaterThanOrEqual(6);
      expect(nav.y - (b.y + b.height)).toBeLessThanOrEqual(14);
      expect(b.y, 'in the lower half, near the thumb').toBeGreaterThan(h * 0.4);
    }
    expect(apart(p, q)).toBe(true);
    expect(q.x).toBeGreaterThanOrEqual(p.x + p.width); // Pictures right of Prepare case
    const fs = await page
      .locator('#groupPreview')
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fs, 'never under 11px').toBeGreaterThanOrEqual(11);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await prep.click();
    await expect(page.locator('#caseSheet')).toBeVisible({ timeout: 20000 });
  });

test('tablet 820x1180: Prepare case stays under the top bar, Pictures stays beside Rewrite', async ({
  page,
}) => {
  await api(port, '/focus-bank', { kind: 'group', action: 'save', text: LONG });
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(page.locator('#ui2SetupCase')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#ui2PicturesTop')).toBeHidden();
  expect((await page.locator('#ui2SetupCase').boundingBox()).y).toBeLessThan(120);
  expect(await page.evaluate(() => document.body.classList.contains('ui2-pills-low'))).toBe(false);
});

/* First open on a slow network (owner, 2026-12-10: "when page opens it looks like this and everything distorted"):
   while the message is still coming the card is a calm green card (never a thin strip), the buttons are where they
   will stay, and nothing jumps when the text arrives. */
for (const [w, h] of [
  [320, 640],
  [412, 891],
  [820, 1180],
  [1280, 720],
])
  test(`first open ${w}x${h}: a calm card while the message loads, the buttons do not move when it arrives`, async ({
    page,
  }) => {
    await api(port, '/focus-bank', { kind: 'group', action: 'save', text: LONG });
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      // a slow network: every answer from the server (not the page files) comes late
      if (!/\.(js|css|png|svg|ico|woff2?|webmanifest)$/.test(u.pathname) && u.pathname !== '/new')
        await gate;
      await route.continue();
    });
    await page.goto('/new');
    const msg = page.locator('#groupPreview');
    await expect(page.locator('#ui2GnavMain')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(800);
    const snap = () =>
      page.evaluate(() => {
        const r = (s) => {
          const e = document.querySelector(s),
            b = e?.getBoundingClientRect();
          return b ? Math.round(b.top) : null;
        };
        const g = document.getElementById('groupPreview');
        return {
          text: g.textContent.trim().length,
          h: Math.round(g.getBoundingClientRect().height),
          wait: g.classList.contains('ui2-wait'),
          nav: r('#ui2GnavMain'),
          send: r('.ui2-message-home .group-send'),
          prep: document.getElementById('ui2SetupCase').hidden ? null : r('#ui2SetupCase'),
        };
      });
    const before = await snap();
    expect(before.text, 'the message is still on its way').toBe(0);
    expect(before.wait, 'marked as waiting').toBe(true);
    expect(before.h, 'a calm card, not a thin strip').toBeGreaterThanOrEqual(120);
    release();
    await expect(msg).toContainText('hydrocephalus', { timeout: 20000 });
    await page.waitForTimeout(900);
    const after = await snap();
    expect(after.wait).toBe(false);
    // phone and tablet: the buttons are laid out from the bottom and stay put (the computer's Rewrite sits inside
    // the message, so it follows the message height)
    if (w < 900) {
      expect(Math.abs(after.nav - before.nav), 'Rewrite does not move').toBeLessThanOrEqual(1);
      expect(
        Math.abs(after.send - before.send),
        'the send buttons do not move',
      ).toBeLessThanOrEqual(1);
      if (before.prep !== null && after.prep !== null)
        expect(
          Math.abs(after.prep - before.prep),
          'Prepare case does not move',
        ).toBeLessThanOrEqual(1);
    }
  });
