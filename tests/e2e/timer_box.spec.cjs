/* Timer & groups (owner, 2026-12-24: "The design of timer and other group option is sucking"): one box.
   Who (GiveLife · Freelance · All 6, or one freelance group) · when (six times with their clock) · send now. */
const { test, expect } = require('@playwright/test');
const KEY = 'manual-fix-preview-key';
const headers = { Authorization: 'Bearer ' + KEY };

async function open(page, width = 384, height = 700) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(page.locator('#btnGivelife')).toBeVisible();
  await page.waitForFunction(() => draftsReady && liveSnapshot);
  await page.locator('#ui2GroupPicker').click();
  await expect(page.locator('#tmSheet')).toBeVisible();
}
const time = (page, m) => page.locator(`#tmTimes [data-delay="${m}"]`);
const who = (page, k) => page.locator(`#tmSheet [data-who="${k}"]`);
const say = (page) => page.locator('#tmSay');

test.beforeEach(async ({ request }) => {
  // every test starts with no timer and no kept time
  const { status } = await (await request.get('/autopilot', { headers })).json();
  for (const t of Object.values(status.group_timers || {}))
    await request.post('/schedule-group', { headers, data: { cancel: t.id } });
  for (const k of Object.keys(status.timer_picks || {}))
    await request.post('/schedule-group', { headers, data: { forget: k } });
});

for (const [w, h] of [
  [280, 480],
  [320, 568],
  [360, 640],
  [384, 700],
  [430, 932],
  [700, 900],
  [844, 390],
  [1024, 600],
  [1440, 820],
  [1920, 1080],
])
  test(`${w}x${h}: everything is on the screen, big enough, nothing cut or on top of another`, async ({
    page,
    request,
  }) => {
    await request.post('/schedule-group', {
      headers,
      data: { group: 'free', delay_minutes: 60, message: 'Please help today. 03097458815' },
    });
    // the widest clock, whatever the time of the day is while this runs
    await page.addInitScript(() => (Date.prototype.toLocaleTimeString = () => '10:58 PM'));
    await open(page, w, h);
    const look = async (name) => {
      await page.waitForTimeout(300);
      const bad = await page.locator('#tmSheet').evaluate((box) => {
        const out = [],
          b = box.getBoundingClientRect(),
          list = [...box.querySelectorAll('button:not(.tm-grip), #tmSay')]
            .filter((e) => e.offsetParent && e.getBoundingClientRect().width)
            .map((e) => ({ e, r: e.getBoundingClientRect(), n: e.id || e.textContent }));
        if (b.left < 0 || b.right > innerWidth + 0.5 || b.top < 0 || b.bottom > innerHeight + 0.5)
          out.push('the box leaves the screen');
        for (const { e, r, n } of list) {
          if (r.left < b.left || r.right > b.right) out.push(n + ' leaves the box');
          if (e.id !== 'tmSay' && r.height < 43.5) out.push(n + ' is too low: ' + r.height);
          if (e.scrollWidth > e.clientWidth + 1) out.push(n + ' is cut');
          for (const t of e.querySelectorAll('small, b, span'))
            if (t.offsetParent && parseFloat(getComputedStyle(t).fontSize) < 11)
              out.push(n + ' is tiny');
        }
        list.forEach((x, i) =>
          list.slice(i + 1).forEach((y) => {
            const over =
              Math.min(x.r.right, y.r.right) - Math.max(x.r.left, y.r.left) > 1 &&
              Math.min(x.r.bottom, y.r.bottom) - Math.max(x.r.top, y.r.top) > 1;
            if (over) out.push(x.n + ' on ' + y.n);
          }),
        );
        return out;
      });
      expect(bad, name).toEqual([]);
    };
    await look('GiveLife');
    await who(page, 'free').click();
    await expect(say(page)).toContainText(/at|Sends/);
    await look('Freelance with a timer');
    await page.locator('#tmPick').click();
    await look('the groups');
    await page.locator('#tmList [data-one="community"]').click();
    await look('one group');
    await who(page, 'all').click();
    await look('All 6');
  });

test('a time is set, says when it sends, and Cancel takes it back', async ({ page }) => {
  await open(page);
  const asked = page.waitForRequest('**/schedule-group');
  await time(page, 300).click();
  expect((await asked).postDataJSON()).toMatchObject({ group: 'main', delay_minutes: 300 });
  await expect(time(page, 300)).toHaveAttribute('aria-pressed', 'true');
  await expect(say(page)).toHaveText(/^Sends at \d+:\d\d (AM|PM)$/);
  await expect(who(page, 'main').locator('.tm-at')).toHaveText(/⏱ \d+:\d\d/);
  await expect(page.locator('#groupStatus')).toContainText('GiveLife sends at');
  await time(page, 420).click(); // another time takes its place
  await expect(time(page, 420)).toHaveAttribute('aria-pressed', 'true');
  await expect(time(page, 300)).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#tmAct').click();
  await expect(page.locator('#tmAct')).toBeHidden();
  await expect(time(page, 420)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#groupStatus')).toContainText('Timer cancelled');
  expect(await page.evaluate(() => Object.keys(groupTimers))).toEqual([]);
});

test('two quick taps on two times: the last one counts', async ({ page }) => {
  await open(page);
  await page.route('**/schedule-group', async (r) => {
    await new Promise((ok) => setTimeout(ok, 400));
    await r.continue();
  });
  await time(page, 45).click();
  await time(page, 120).click();
  await expect(time(page, 120)).toHaveAttribute('aria-pressed', 'true');
  await expect(say(page)).toContainText('Sends at');
  await expect.poll(() => page.evaluate(() => groupTimers.main?.delay)).toBe(120);
});

test('one group gets the message from one timer only: the newest', async ({ page }) => {
  await open(page);
  await who(page, 'all').click();
  await time(page, 180).click();
  await expect(say(page)).toContainText('Sends at');
  await who(page, 'main').click();
  await expect(say(page)).toHaveText(/^With All 6 at/); // told here too, cancelled there
  await expect(page.locator('#tmAct')).toBeHidden();
  await time(page, 45).click();
  await expect(say(page)).toContainText('Sends at');
  const targets = await page.evaluate(() =>
    Object.fromEntries(Object.entries(groupTimers).map(([k, t]) => [k, t.targets])),
  );
  expect(targets).toEqual({
    main: ['main'],
    free: ['community', 'fiverr', 'upwork', 'uet', 'toprated'],
  });
  await who(page, 'free').click();
  await page.locator('#tmPick').click();
  await page.locator('#tmList [data-one="uet"]').click();
  await expect(page.locator('.tm-send:visible')).toHaveText('Send now to Fiverr UET');
  await time(page, 60).click();
  await expect(say(page)).toContainText('Sends at');
  await page.locator('#tmPick').click();
  await page.locator('#tmList [data-one=""]').click();
  await expect(say(page)).toHaveText(/^4 of 5 at/);
});

test('a time that has sent stays as "Auto waits", and Clear forgets it', async ({
  page,
  request,
}) => {
  await open(page);
  await time(page, 60).click();
  await expect(say(page)).toContainText('Sends at');
  // it has sent: nothing waits any more, the picked time is kept for Auto
  await page.route('**/autopilot', async (r) => {
    const answer = await r.fetch(),
      d = await answer.json();
    d.status.group_timers = {};
    await r.fulfill({ response: answer, json: d });
  });
  await page.evaluate(() => pollAuto());
  await expect(say(page)).toHaveText('Auto waits 1 hour');
  await page.locator('#tmAct').click();
  await expect(say(page)).toHaveText('Send later, or now');
  await expect
    .poll(
      async () => (await (await request.get('/autopilot', { headers })).json()).status.timer_picks,
    )
    .toEqual({});
});

test('a time outside the sending hours is crossed out and says why', async ({ page }) => {
  await page.route('**/autopilot', async (r) => {
    const answer = await r.fetch(),
      d = await answer.json(),
      now = Math.floor(Date.now() / 60000 + 300) % 1440;
    // open for the next 100 minutes, also over midnight
    d.status.send_hours =
      now + 100 <= 1440
        ? [[now, now + 100]]
        : [
            [now, 1440],
            [0, now + 100 - 1440],
          ];
    await r.fulfill({ response: answer, json: d });
  });
  await open(page);
  await expect(time(page, 60)).not.toHaveClass(/is-shut/);
  await expect(time(page, 120)).toHaveClass(/is-shut/);
  let asked = 0;
  await page.route('**/schedule-group', (r) => (asked++, r.continue()));
  await time(page, 120).click();
  await expect(say(page)).toContainText('You send ');
  expect(asked).toBe(0);
});

test('Send now: GiveLife goes with its 5 seconds to undo; the others say on their own button what happens', async ({
  page,
}) => {
  const sends = [];
  await page.route('**/send-group', async (r) => {
    sends.push(r.request().postDataJSON().group);
    await r.fulfill({ status: 409, json: { error: 'Simulated send failure' } });
  });
  await open(page);
  await page.locator('#tmMain').click();
  await expect(page.locator('#tmSheet')).toBeHidden();
  await expect(page.locator('#btnGivelife .ui2-undo')).toContainText('Undo');
  await page.locator('#btnGivelife').click(); // Undo
  await expect(page.locator('#btnGivelife .ui2-undo')).toContainText('Not sent');
  await page.locator('#ui2GroupPicker').click();
  await who(page, 'all').click();
  await page.locator('#sendAll').click();
  await expect(page.locator('#sendAll .gb-progress')).toContainText('Not sent');
  await expect(say(page)).toContainText('Simulated send failure');
  expect(sends).toEqual(['all']);
});

test('Back: the list of groups first, then the box, never the app', async ({ page }) => {
  await open(page);
  await who(page, 'free').click();
  await page.locator('#tmPick').click();
  await page.goBack();
  await expect(page.locator('#tmList')).toBeHidden();
  await expect(page.locator('#tmSheet')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#tmSheet')).toBeHidden();
  await expect(page.locator('#btnGivelife')).toBeVisible();
  await page.locator('#ui2GroupPicker').click();
  await page.mouse.click(190, 60); // beside the box
  await expect(page.locator('#tmSheet')).toBeHidden();
});
