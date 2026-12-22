/* Prepare case on a slow phone line (owner, 2026-12-22: "it loads slow + the next button works slow"): a step shows its
   message at once, Next goes on at once and saves its check mark behind, and a message that was not read is never marked. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');

const PORT = 4691;
const base = `http://127.0.0.1:${PORT}`;
test.use({ viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true });
let server;
test.beforeEach(async () => (server = await startOwnServer(PORT)));
test.afterEach(() => server?.kill());

const GROUP = (who) =>
  `💔 *${who} needs help getting treatment.*\n\n💰 *Rs. 25,000 LEFT*\n\n📲 *03097458815*\n\nReply *Done* after donating.`;
const api = (page, url, body) =>
  page.evaluate(
    async ([u, b]) =>
      (
        await fetch(
          u,
          b && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(b),
          },
        )
      ).json(),
    [url, body],
  );
async function open(page) {
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto(base + '/new');
  await expect(page.locator('#ui2SetupCase')).toBeVisible();
  await page.waitForFunction(() => window.CaseRun?.brief());
}
/* from now on every answer takes `ms` */
const slow = (page, ms) =>
  page.route(
    (u) => ['/case-run', '/focus-bank', '/donor-messages', '/volunteers'].includes(u.pathname),
    async (r) => {
      await new Promise((z) => setTimeout(z, ms));
      await r.continue().catch(() => {});
    },
  );
const title = (page) => page.locator('#csTitle');
const go = (page) => page.locator('#csFoot .cr-go');

test('a step opens with its message at once, and Next goes on at once while the mark is saved behind', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => window.CaseRun.prepare());
  await page.waitForTimeout(1200); // the list asks for the messages
  await slow(page, 1500);
  await page.locator('.cr-srow[data-k="group"]').click();
  await expect(page.locator('#caseSheet .cr-read .wa-ln').first()).toBeVisible({ timeout: 700 });
  await page.waitForTimeout(3600); // read it: the fresh answer and the rules are in
  await go(page).click();
  if (/anyway/.test(await go(page).innerText())) await go(page).click(); // the rules had something to say
  await expect(title(page)).toHaveText('Donor message', { timeout: 700 });
  await expect(page.locator('#caseSheet .cr-read .wa-ln').first()).toBeVisible({ timeout: 700 });
  await page.waitForTimeout(3500);
  expect((await api(page, '/case-run')).checks.group).toBe('ok'); // really saved on the server
  // checked and unchanged: Back, then Next again, saves nothing and does not wait
  await page.locator('#csFoot .cr-back').click();
  await expect(title(page)).toHaveText('Group message', { timeout: 700 });
  await go(page).click();
  await expect(title(page)).toHaveText('Donor message', { timeout: 700 });
});

test('a message changed on another device is shown first: Next never marks a text that was not read', async ({
  page,
}) => {
  await open(page);
  await api(page, '/focus-bank', { kind: 'group', text: GROUP('Ali') });
  await page.evaluate(() => window.CaseRun.prepare());
  await page.waitForTimeout(1200);
  await api(page, '/focus-bank', { kind: 'group', text: GROUP('Sara') }); // the other device
  await slow(page, 1200);
  await page.locator('.cr-srow[data-k="group"]').click();
  await expect(page.locator('#caseSheet .cr-read')).toContainText('Ali', { timeout: 700 });
  await go(page).click(); // before the fresh answer is here
  await expect(page.locator('#caseSheet .cr-read')).toContainText('Sara', { timeout: 6000 });
  await page.waitForTimeout(1500);
  await expect(title(page)).toHaveText('Group message'); // stays on this step
  expect((await api(page, '/case-run')).checks.group).not.toBe('ok');
});

test('no connection when Next is tapped: it says so, and the step is To do again', async ({
  page,
}) => {
  await open(page);
  await api(page, '/focus-bank', { kind: 'group', text: GROUP('Ali') });
  await page.evaluate(() => window.CaseRun.prepare());
  await page.waitForTimeout(1200);
  await page.locator('.cr-srow[data-k="group"]').click();
  await page.waitForTimeout(1200);
  await page.route('**/case-run', (r) =>
    r.request().method() === 'POST' && r.request().postDataJSON().action === 'check'
      ? r.abort()
      : r.continue(),
  );
  await go(page).click();
  if (/anyway/.test(await go(page).innerText())) await go(page).click();
  await expect(page.locator('#csError')).toContainText('Group message was not marked');
  expect((await api(page, '/case-run')).checks.group).not.toBe('ok');
});
