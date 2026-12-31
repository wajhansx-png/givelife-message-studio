/* owner, 2026-12-31: every page opens the same way on phone, tablet and computer. Every menu button is pressed at
   390, 768 and 1366 px: the same name opens the same page, and Back returns to the screen it was pressed on.
   Fake WhatsApp only; nothing is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 3121;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

// what each name opens: the page, and words on it
const PAGES = {
  Notes: ['#foundationNotes', 'My Notes'],
  Donors: ['#donorsPage', 'Donors'],
  Chat: ['#hist', 'Chat'],
  Settings: ['#set', 'Settings'],
  Report: ['dialog.report-dialog', 'Activity Report'],
  Reply: ['.replies-dialog', 'Reply'],
  Pictures: ['#picturesPage', 'Pictures'],
  Resume: ['.resume-groups-dialog', 'Resume messages'],
  'Sending plan': ['#casePage', ''],
  'New case': ['#suPage[data-new="1"]', 'New case'],
  'Switch case': ['#suPage[data-at="cases"]', 'Cases'],
  'Amount left': ['#caseSheet', 'Amount still needed'],
  Stats: ['#stPage', 'Stats'],
  Thanks: ['#donorThanksDialog', 'Thank donors'],
  Receipt: ['#rcPage', 'Receipt'],
  'Giki 1': ['#donorsPage', 'Giki 1', '/giki'],
  'Giki 2': ['#donorsPage', 'Giki 2', '/giki2'],
  'Case setup': ['#suPage[data-at="home"][data-new=""]', ''],
  WhatsApp: ['#whatsappDialog', 'WhatsApp'],
  'Poster and files': ['#posterDialog', 'Poster and files'],
};
// the buttons outside More, by what they are called
const BUTTONS = {
  '.ui2-tab[data-tab="notes"]': 'Notes',
  '.ui2-tab[data-tab="donors"]': 'Donors',
  '.ui2-tab[data-tab="chat"]': 'Chat',
  '.ui2-tab[data-tab="case"]': 'Switch case', // computer: the case name = the list of cases
  '.ui2-tab[data-tab="giki"]': 'Giki 1',
  '.ui2-tab[data-tab="giki2"]': 'Giki 2',
  '.ui2-tab[data-tab="thanks"]': 'Thanks',
  '.ui2-tab[data-tab="report"]': 'Report',
  '.ui2-tab[data-tab="stats"]': 'Stats',
  '.ui2-tab[data-tab="settings"]': 'Settings',
  '#leftChip': 'Amount left',
  '#ui2SetupCase': 'Case setup',
  '#whatsappConnection': 'WhatsApp',
  '#ui2PicturesMain': 'Poster and files',
};

const ready = async (page) => {
  await page.waitForFunction(
    () => window.GLMoneyProof && window.GLReceipt && window.GLStats && window.CaseSetup,
  );
  await expect(page.locator('.ui2-tab[data-tab="more"]')).toBeVisible();
  await expect(page.locator('#ui2SetupCase')).toBeVisible(); // the case line comes with the case
  await page.waitForTimeout(300);
};
const home = async (page) => {
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const at = new URL(page.url());
  expect(at.pathname + at.hash.replace(/^#\/?$/, '')).toBe('/new');
};
const opens = async (page, name, how) => {
  const [sel, words, path] = PAGES[name];
  const box = page.locator(sel);
  await expect(box, `${how}: ${name}`).toBeVisible();
  await expect(box, `${how}: ${name}`).toContainText(words);
  if (path) expect(new URL(page.url()).pathname, how).toBe(path);
  await expect
    .poll(
      () =>
        page.evaluate(
          (s) => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(s),
          sel,
        ),
      { message: `${how}: ${name} is on top` },
    )
    .toBe(true);
};

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1366, 768],
])
  test(`every menu button at ${width}px opens the page of its name, and Back returns`, async ({
    page,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    await ready(page);
    const pressed = new Set();
    const back = async () => {
      await page.goBack();
      if (/\/giki/.test(page.url())) await page.goBack();
      await home(page);
      await ready(page);
    };

    // the main screen and the bar / side menu
    for (const [sel, name] of Object.entries(BUTTONS)) {
      const b = page.locator(sel);
      if (!(await b.isVisible())) continue;
      await b.click();
      await opens(page, name, `${width}px button ${sel}`);
      pressed.add(name);
      await back();
    }

    // every button in More
    const tiles = () => page.locator('#ui2Sheet .ui2-sheet-grid > *:visible');
    const more = async () => {
      await page.locator('.ui2-tab[data-tab="more"]').click();
      await expect(page.locator('#ui2Sheet')).toBeVisible();
    };
    await more();
    const names = await tiles().locator('b').allTextContents();
    await page.goBack();
    await home(page);
    for (const name of names) {
      expect(Object.keys(PAGES), 'a More button with no page listed here').toContain(name);
      await more();
      await tiles()
        .filter({ has: page.getByText(name, { exact: true }) })
        .click();
      await opens(page, name, `${width}px More`);
      pressed.add(name);
      await back();
    }

    // no name is missing at any size
    expect([...pressed].sort()).toEqual(Object.keys(PAGES).sort());
  });

test('the pages that moved: their own buttons close back to the main screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await ready(page);
  // Poster and files (the main screen's button keeps its word and says what it opens)
  const pics = page.locator('#ui2PicturesMain');
  await expect(pics).toHaveText('Pictures');
  await expect(pics).toHaveAccessibleName('Pictures: poster and files');
  await pics.click();
  await page.locator('#posterClose').click();
  await home(page);
  // the amount box, from More
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2Sheet .ui2-tile', { hasText: 'Amount left' }).click();
  await page.locator('#caseSheet').getByRole('button', { name: 'Cancel' }).click();
  await home(page);
  // Thank donors, from More
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2ThanksTile').click();
  const thanks = page.locator('#donorThanksDialog');
  await expect(thanks).toBeVisible();
  await thanks
    .getByRole('button', { name: /Back|Close|Done/ })
    .first()
    .click();
  await home(page);
});

for (const [width, height] of [
  [320, 568],
  [386, 641],
  [390, 844],
])
  test(`More at ${width}×${height}: everything on one screen, no cut word`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    await ready(page);
    await page.locator('.ui2-tab[data-tab="more"]').click();
    await expect(page.locator('#ui2ThanksTile')).toBeVisible();
    const got = await page.evaluate(() => {
      const d = document.getElementById('ui2Sheet');
      return {
        scroll: d.scrollHeight - d.clientHeight,
        cut: [...d.querySelectorAll('.ui2-sheet-grid b, .ui2-sheet-grid small')]
          .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth)
          .map((e) => e.textContent),
        small: [...d.querySelectorAll('.ui2-sheet-grid > *')]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width && (r.height < 44 || r.width < 44)).length,
      };
    });
    expect(got).toEqual({ scroll: 0, cut: [], small: 0 });
  });
