/* The way out on a phone (owner, 2026-12-24): "in each app screen, back button should be near to thumb", "add there direct
   main page option", "modals when opened from down … could be swiped down". Real touch events. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY, api } = require('./own_server.cjs');
const { more, sendingPlan, settingsRow, posterAndFiles, pictures } = require('./doors.cjs');
const { story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 3301;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  viewport: { width: 384, height: 700 },
  hasTouch: true,
  isMobile: true,
});
test.beforeAll(async () => {
  server = await startOwnServer(port);
  await api(port, '/case-setup', { action: 'new', text: story('Ayaan', 20000), again: true });
});
test.afterAll(() => server?.kill());

const go = (path) => (page) =>
  page.evaluate((path) => {
    Nav.go(path);
    renderNav();
  }, path);
const tab = (name) => (page) => page.locator(`.ui2-tab[data-tab="${name}"]`).click();
const setup = (how) => (page) => page.evaluate((how) => window.CaseSetup.open(how), how);

async function home(page) {
  await page.addInitScript((k) => {
    localStorage.setItem('givelife-cloud-key', k);
    localStorage.removeItem('givelife-last-route');
  }, KEY);
  await page.goto('/new');
  await expect(page.locator('#ui2SetupCase')).toBeVisible({ timeout: 20000 });
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun?.id?.());
}
const open = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('dialog[open]')].map((d) => d.id || d.className),
  );
const atMain = async (page) => {
  await expect.poll(() => open(page)).toEqual([]);
  await expect.poll(() => page.evaluate(() => Nav.path())).toBe('');
};
/* one finger, from here, this far down */
async function pull(page, x, y, far, { hold = 0, end = true } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, at) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x, y: at }] : [] });
  await touch('touchStart', y);
  if (hold) await page.waitForTimeout(hold);
  for (let i = 1; i <= 10; i += 1) {
    await touch('touchMove', y + (far * i) / 10);
    await page.waitForTimeout(16);
  }
  if (!end) return () => touch('touchEnd');
  await page.waitForTimeout(120); // a slow pull, no flick
  await touch('touchEnd');
  return null;
}
const topOf = (page, sel) =>
  page.locator(sel).evaluate((d) => {
    const r = d.getBoundingClientRect();
    return { top: r.top, height: r.height, width: r.width };
  });

/* the way out of every screen: how far across and how far down the screen */
const OUT = [
  ['Case setup', setup({}), '#suBack'],
  ['the message with its tools', setup({ tools: 'group' }), '#suBack'],
  ['the cases', setup({ cases: true }), '#suBack'],
  ['a new case', setup({ fresh: true }), '#suBack'],
  ['Notes', tab('notes'), '#notesBack'],
  ['Donors', tab('donors'), '#donorsPage [aria-label="Back to main screen"]'],
  ['Chat', tab('chat'), '#histMain'],
  ['Receipt', more('Receipt'), '#rcBack'],
  ['Pictures', pictures, '#picturesDone', 1], // under it: poster and files
  ['Report', more('Report'), '.report-dialog [aria-label="Close"], .report-dialog footer button'],
  ['Sending plan', sendingPlan, '#crBack', 1], // under it: the case page
  ['Settings', more('Settings'), '#setCloseBottom'],
  ['the message page', go('preview'), 'button:has-text("← Back")'],
];
test('Back is near the thumb on every screen', async ({ page }) => {
  await home(page);
  const wrong = [];
  for (const [name, show, back, under] of OUT) {
    await show(page);
    const b = page.locator(back).filter({ visible: true }).last();
    await expect(b, name).toBeVisible();
    await page.waitForTimeout(350); // the page has come in
    const r = await b.boundingBox();
    const x = Math.round(((r.x + r.width / 2) / 384) * 100);
    const y = Math.round(((r.y + r.height / 2) / 700) * 100);
    if (x < 45 || x > 85 || y < 80 || r.height < 43.5)
      wrong.push(`${name}: ${x}% ${y}% ${r.height}`);
    await b.click();
    if (under) {
      await expect.poll(async () => (await open(page)).length, name).toBe(1);
      await page.goBack();
    }
    await expect.poll(() => open(page), name).toEqual([]);
  }
  expect(wrong).toEqual([]);
});

test('Main page: from deep inside Case setup it is one tap, and the phone Back never opens the old page again', async ({
  page,
}) => {
  await home(page);
  await setup({ tools: 'group' })(page);
  await expect(page.locator('#suMain')).toBeHidden(); // Back is the main page already
  await page.locator('#suGo').click(); // Next: Donors
  await expect(page.locator('#suTop')).toContainText('Donor message');
  await page.locator('#suTools').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#suMain')).toBeVisible();
  const [a, b] = [
    await page.locator('#suMain').boundingBox(),
    await page.locator('#suBack').boundingBox(),
  ];
  expect(a.x + a.width + 12).toBeLessThanOrEqual(b.x);
  await page.locator('#suMain').click();
  await atMain(page);
  await expect
    .poll(() =>
      page.evaluate(() => !Nav.pending && !history.state?.dead && !(history.state?.i > 0)),
    )
    .toBe(true);
});

test('Main page asks about a changed text first; Save keeps it and goes on to the main page', async ({
  page,
}) => {
  await home(page);
  await setup({ tools: 'group' })(page);
  await page.locator('#suTools').getByRole('button', { name: 'Edit', exact: true }).click();
  const words = page.locator('.su-wa, #suMid [contenteditable="true"]').first();
  await words.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' JazakAllah');
  await page.locator('#suMain').click();
  await expect(page.getByText('Keep what you changed?')).toBeVisible();
  await page.locator('#iosActions').getByRole('button', { name: 'Save', exact: true }).click();
  await atMain(page);
  const now = await api(port, '/case-setup');
  expect(now.texts.group).toContain('JazakAllah');
});

test('Notes from Donors: Main page is one tap past Donors', async ({ page }) => {
  await home(page);
  await tab('donors')(page);
  await expect(page.locator('#donorsPage')).toBeVisible();
  await go('donors/all/notes')(page);
  await expect(page.locator('#foundationNotes')).toBeVisible();
  await page.locator('#notesMain').click();
  await atMain(page);
  await tab('notes')(page);
  await expect(page.locator('#notesBack')).toBeVisible();
  await expect(page.locator('#notesMain')).toBeHidden(); // from the main page Back is enough
  await page.locator('#notesBack').click();
  await atMain(page);
});

test('Pictures on the poster screen on the case page: Main page closes all three', async ({
  page,
}) => {
  await home(page);
  await setup({ tools: 'group' })(page);
  await page.locator('.su-fi').click();
  await expect(page.locator('#posterDialog')).toBeVisible();
  await expect(page.locator('#posterDialog .ui2-main')).toBeVisible();
  await page.locator('#picturesOpen').click();
  await expect(page.locator('#picturesPage')).toBeVisible();
  await page.locator('#picturesPage .ui2-main').click();
  await atMain(page);
  await posterAndFiles(page);
  await expect(page.locator('#posterDialog')).toBeVisible();
  await expect(page.locator('#posterDialog .ui2-main')).toBeHidden(); // Back is the main page already
});

test('Report is never opened on top of a page that was opened just after the start', async ({
  page,
}) => {
  await home(page);
  await more('Report')(page);
  await expect(page.locator('.report-dialog')).toBeVisible();
  await page.reload(); // still open after a refresh
  await expect(page.locator('.report-dialog')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => localStorage.setItem('givelife-report-open', '1'));
  await page.reload();
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.waitForTimeout(900);
  await expect(page.locator('.report-dialog')).toBeHidden();
  await expect(page.locator('#ui2Sheet')).toBeVisible();
});

test('⋯ More of the message page closes with a pull down', async ({ page }) => {
  await home(page);
  await go('preview')(page);
  await page.getByText('More', { exact: true }).last().click();
  const list = '.focus-rail-more[open] > div';
  await expect(page.locator(list)).toBeVisible();
  await page.waitForTimeout(350);
  const at = await topOf(page, list);
  await pull(page, 150, at.top + 8, at.height * 0.6);
  await expect(page.locator(list)).toBeHidden();
  await expect(page.getByText('← Back').last()).toBeVisible(); // still on the message page
});

/* every sheet, how it is opened, and what must be open after the pull */
const SHEETS = [
  ['More', tab('more'), '#ui2Sheet'],
  ['Timer & groups', (page) => page.locator('#ui2GroupPicker').click(), '#tmSheet'],
  ['Settings', more('Settings'), '#set'],
  ['Reply', settingsRow('Auto replies'), '.replies-dialog'],
  ['Resume', settingsRow('Resume paused groups'), '.resume-groups-dialog'],
  ['WhatsApp', go('whatsapp'), '#whatsappDialog'],
  ['Memory', go('settings/memory'), '#memoryDialog'],
  ['the poster', go('settings/poster'), '#posterDialog'],
  ['Add donor', go('donors/all/add'), '#donorAddDialog'],
  ['Bulk message', go('donors/all/bulk'), '#donorPasteDialog'],
  ['DM speed', go('donors/all/pace'), '#donorBatchPicker'],
  ['Add numbers', go('donors/all/numbers'), '#donorNumbersDialog'],
  ['Base message', go('donors/all/base'), '#baseMessageDialog'],
  ['Resume DMs', go('donors/all/resume'), '#donorResumeDialog'],
  ['Thank donors', go('donors/all/thanks'), '#donorThanksDialog'],
];
for (const part of [0, 1, 2])
  test(`every sheet closes with a pull down, a short pull springs back (${part + 1})`, async ({
    page,
  }) => {
    for (const [name, show, sel] of SHEETS.filter((_, i) => i % 3 === part)) {
      await home(page);
      await show(page);
      const d = page.locator(sel);
      await expect(d, name).toBeVisible();
      await page.waitForTimeout(350);
      const at = await topOf(page, sel);
      expect(at.top, name).toBeGreaterThan(4);
      expect(700 - at.top - at.height, name + ' stands at the bottom').toBeLessThan(26);
      await pull(page, 192, at.top + 12, 40);
      await page.waitForTimeout(300);
      await expect(d, name + ' after a short pull').toBeVisible();
      expect((await topOf(page, sel)).top, name + ' is back at its place').toBeCloseTo(at.top, 0);
      await pull(page, 192, at.top + 12, Math.min(at.height * 0.6, 690 - at.top - 12));
      await expect(d, name + ' after a pull').toBeHidden();
      expect(await page.evaluate(() => document.querySelectorAll('[data-pulled]').length)).toBe(0);
    }
  });

test('a pull that starts on a button only closes; the question sheet on Case setup is pulled down too', async ({
  page,
}) => {
  await home(page);
  await tab('more')(page);
  const tile = page.locator('#ui2Sheet').getByText('Settings', { exact: true });
  await expect(tile).toBeVisible();
  await page.waitForTimeout(350);
  const r = await tile.boundingBox();
  await pull(page, r.x + r.width / 2, r.y + r.height / 2, 240, { hold: 600 }); // also after a rest of the finger
  await atMain(page);
  await page.waitForTimeout(300);
  expect(await open(page)).toEqual([]); // Settings did not open
  await setup({ tools: 'group' })(page);
  await page.locator('#suTools').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('#suMid [contenteditable="true"]').first().click();
  await page.keyboard.type('x');
  await page.locator('#suBack').click();
  await expect(page.locator('#iosActions')).toBeVisible();
  await page.waitForTimeout(350);
  const at = await topOf(page, '#iosActions');
  await pull(page, 192, at.top + 10, at.height * 0.7);
  await expect(page.locator('#iosActions')).toBeHidden();
  await expect(page.locator('#suTitle')).toHaveText('Group message'); // still here, nothing thrown away
  await expect(page.locator('#suMid [contenteditable="true"]').first()).toContainText('x');
  await page.locator('#suBack').click();
  await page.locator('#iosActions').getByRole('button', { name: 'Throw it away' }).click();
});

test('a pull follows the finger; a list that is scrolled down only scrolls; a pull in a box to type in is not one', async ({
  page,
}) => {
  await home(page);
  await more('Settings')(page);
  await page.waitForTimeout(350);
  const at = await topOf(page, '#set');
  const up = await pull(page, 192, at.top + 20, 120, { end: false });
  expect((await topOf(page, '#set')).top).toBeCloseTo(at.top + 120, -1);
  await up();
  await page.waitForTimeout(300);
  await expect(page.locator('#set')).toBeVisible();
  // scrolled down: the finger scrolls it back up, nothing closes
  const inner = await page.evaluate(() => {
    const set = document.getElementById('set');
    const box = [set, ...set.querySelectorAll('*')].find((e) => {
      e.scrollTop = 200;
      return e.scrollTop > 100;
    });
    return !!box;
  });
  expect(inner).toBe(true);
  await pull(page, 120, 300, 300);
  await page.waitForTimeout(300);
  await expect(page.locator('#set')).toBeVisible();
  await go('donors/all/bulk')(page);
  const box = page.locator('#donorPasteDialog textarea').first();
  await expect(box).toBeVisible();
  await page.waitForTimeout(350);
  const r = await box.boundingBox();
  await pull(page, 192, r.y + 20, 300);
  await page.waitForTimeout(300);
  await expect(page.locator('#donorPasteDialog')).toBeVisible();
});
