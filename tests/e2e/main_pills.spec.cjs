/* Main Message screen (owner, 2026-12-11, Apple style): one case line right above the message (case name, what is
   left or Ready, Case ›) opens Case setup; Pictures is an icon in the Rewrite row on a phone. A long message never
   covers them: they always show, 44px, inside the screen, and touch neither the message, Rewrite nor the send
   buttons. Fake WhatsApp / no real AI. */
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
  test(`phone ${w}x${h}: the chat header holds the case, Pictures is in the Rewrite row`, async ({
    page,
  }) => {
    await api(port, '/focus-bank', { kind: 'group', action: 'save', text: LONG });
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    const line = page.locator('#ui2SetupCase'),
      pics = page.locator('#ui2PicturesMain');
    await expect(page.locator('#groupPreview')).toContainText('hydrocephalus', { timeout: 20000 });
    await expect(line).toBeVisible();
    await expect(pics).toBeVisible();
    await page.waitForTimeout(1600); // the page settles (fonts, text fit); the line must stay put
    const box = async (s) => page.locator(s).boundingBox();
    const [p, q, msg, rw, ver, send] = await Promise.all(
      [
        '#ui2SetupCase',
        '#ui2PicturesMain',
        '#groupPreview',
        '#ui2GnavMain .ui2-rewrite',
        '#ui2VerNav',
        '.ui2-message-home .group-send',
      ].map(box),
    );
    for (const b of [p, q]) {
      expect(b.height, 'easy to hit').toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
      expect(apart(b, send), 'not on the send buttons').toBe(true);
    }
    expect(apart(p, msg), 'the line is not on the message').toBe(true);
    expect(p.y + p.height, 'in the header at the top').toBeLessThanOrEqual(60);
    await expect(line, 'the money left is in the header').toContainText(/Rs\. [\d,]+ left/);
    expect(apart(q, rw) && apart(q, ver), 'Pictures beside Rewrite and ‹ ›').toBe(true);
    expect(Math.abs(q.y - rw.y), 'one row').toBeLessThanOrEqual(1);
    // (a very small phone needs the whole width for the row)
    if (w >= 360)
      expect(ver.x + ver.width, '‹ › ends where the thumb rests').toBeLessThanOrEqual(w * 0.8);
    // Test · Timer · Send to GiveLife: one row, one height, 8px or more apart, Send the widest and whole
    const row = await Promise.all(['.test-row', '#ui2GroupPicker', '#btnGivelife'].map(box));
    for (const b of row) {
      expect(Math.abs(b.y - row[0].y), 'one row').toBeLessThanOrEqual(1);
      expect(b.height).toBe(50);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    expect(row[1].x - row[0].x - row[0].width).toBeGreaterThanOrEqual(7.5);
    expect(row[2].x - row[1].x - row[1].width).toBeGreaterThanOrEqual(7.5);
    expect(row[2].x + row[2].width).toBeLessThanOrEqual(w);
    expect(row[2].width).toBeGreaterThan(row[0].width);
    await expect(page.locator('#btnGivelife .gb-name')).toContainText('Send to GiveLife');
    // the pill says when GiveLife last got a message
    await expect(page.locator('#ui2SentPill')).toHaveText(/Not sent yet|Sent /);
    const fs = await page
      .locator('#groupPreview')
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fs, 'never under 11px').toBeGreaterThanOrEqual(11);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await line.click();
    await expect(page.locator('#suPage')).toBeVisible({ timeout: 20000 });
  });

test('phone: a short message is in the middle of the screen; the pill opens WhatsApp when it is off', async ({
  page,
}) => {
  await api(port, '/focus-bank', {
    kind: 'group',
    action: 'save',
    text: 'Help Aon.\n\nReply Done.',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(page.locator('#groupPreview')).toContainText('Help Aon', { timeout: 20000 });
  await page.waitForTimeout(1600);
  const b = (s) => page.locator(s).boundingBox();
  const [msg, pill, nav] = await Promise.all(
    ['#groupPreview', '#ui2SentPill', '#ui2GnavMain'].map(b),
  );
  const above = msg.y - (pill.y + pill.height),
    below = nav.y - (msg.y + msg.height);
  expect(Math.abs(above - below), 'the same room above and below').toBeLessThanOrEqual(30);
  expect(Math.abs(msg.x + msg.width / 2 - 195), 'centred left to right').toBeLessThanOrEqual(1);
  await expect(page.locator('#ui2SentPill')).toBeDisabled();
  await page.evaluate(() => {
    document.body.dataset.wa = 'offline';
    dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('#ui2SentPill')).toHaveText('Connect WhatsApp');
  await page.locator('#ui2SentPill').click();
  await expect(page.locator('#whatsappDialog')).toBeVisible();
});

for (const [w, h] of [
  [820, 1180],
  [1440, 900],
  [1920, 1080],
])
  test(`${w}x${h}: where the case line stands; a computer centres the message box`, async ({
    page,
  }) => {
    await api(port, '/focus-bank', { kind: 'group', action: 'save', text: LONG });
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    await expect(page.locator('#ui2SetupCase')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => {
      const b = (id) => document.getElementById(id).getBoundingClientRect();
      const ws = b('main-workspace');
      return {
        line: b('ui2SetupCase'),
        card: b('card'),
        msg: b('groupPreview'),
        ws,
        vw: innerWidth,
      };
    });
    expect(r.line.height).toBeGreaterThanOrEqual(44);
    if (w < 900) {
      expect(r.msg.top - r.line.bottom, 'right above the message').toBeLessThanOrEqual(26);
      expect(r.msg.top - r.line.bottom).toBeGreaterThanOrEqual(4);
    } else {
      // computer (owner, 2026-12-22, approved picture): the case line is the last row of the side bar's case box
      expect(r.line.right).toBeLessThan(r.card.left);
    }
    if (w >= 1440) {
      // centred on the SCREEN, not on the page beside the left menu (owner, 2026-12-16)
      const mid = r.vw / 2;
      expect(
        Math.abs(r.card.left + r.card.width / 2 - mid),
        'the box is centred',
      ).toBeLessThanOrEqual(2);
    }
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
    }
  });

test('phone: a timer of 5h or 7h is set, and its note never squeezes Send to GiveLife', async ({
  page,
}) => {
  await page.setViewportSize({ width: 386, height: 641 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  const send = page.locator('#btnGivelife');
  await expect(send).toBeVisible();
  await expect.poll(async () => (await send.boundingBox()).width).toBeGreaterThan(150);
  const before = await send.boundingBox();
  await page.locator('#ui2GroupPicker').click();
  const pill = (t) => page.locator('#timerFree .delay-pill', { hasText: new RegExp(`^${t}$`) });
  for (const [t, minutes] of [
    ['5h', 300],
    ['7h', 420],
  ]) {
    const asked = page.waitForRequest('**/schedule-group');
    await pill(t).click();
    expect((await asked).postDataJSON()).toMatchObject({ group: 'free', delay_minutes: minutes });
    await expect(pill(t)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#groupStatus')).toContainText('sends at');
    const [note, now] = [
      await page.locator('#groupStatus').boundingBox(),
      await send.boundingBox(),
    ];
    expect(now).toEqual(before);
    expect(note.y + note.height).toBeLessThanOrEqual(now.y);
  }
  await pill('7h').click(); // off again
  await expect(pill('7h')).toHaveAttribute('aria-pressed', 'false');
});

test('phone: a timer set with a time that is no longer a choice keeps its button until it is cancelled', async ({
  page,
  request,
}) => {
  const old = { group: 'free', delay_minutes: 90, message: 'Please help today. 03097458815' };
  const set = await request.post('/schedule-group', {
    headers: { Authorization: 'Bearer ' + KEY },
    data: old,
  });
  expect(set.ok()).toBe(true);
  await page.setViewportSize({ width: 386, height: 641 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.locator('#ui2GroupPicker').click();
  const all = page.locator('#timerFree .delay-pill');
  await expect(all).toHaveText(['1h 30', '45m', '1h', '2h', '3h', '5h', '7h']);
  await expect(all.first()).toHaveAttribute('aria-pressed', 'true');
  const cut = (e) => e.scrollWidth > e.clientWidth + 1;
  expect(await all.first().evaluate(cut)).toBe(false);
  await expect(page.locator('#timerMain .delay-pill')).toHaveCount(6);
  await all.first().click(); // cancelled: only the new choices are left
  await expect(all).toHaveText(['45m', '1h', '2h', '3h', '5h', '7h']);
  await expect(page.locator('#groupStatus')).toContainText('Timer cancelled');
});
