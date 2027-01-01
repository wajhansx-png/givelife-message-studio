/* owner, 2026-12-31: one door for each page, the same on phone, tablet and computer. Every button of the main screen
   and the menus is pressed at 390, 768 and 1366 px: it opens its page, and Back returns to where it was pressed.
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
  Stats: ['#stPage', 'Stats'],
  Receipt: ['#rcPage', 'Receipt'],
  'Giki 1': ['#donorsPage', 'Giki 1', '/giki'],
  'Giki 2': ['#donorsPage', 'Giki 2', '/giki2'],
  'Case page': ['#suPage[data-at="home"][data-new=""]', ''],
  Money: ['#suPage[data-at="money"]', 'left'],
  'Message page': ['#messageFocus', ''],
  WhatsApp: ['#whatsappDialog', 'WhatsApp'],
  'Poster and files': ['#posterDialog', 'Poster and files'],
};
/* The doors: one button for each page. The computer's case box has two rows that open the case page. */
const BUTTONS = {
  '.ui2-tab[data-tab="notes"]': 'Notes',
  '.ui2-tab[data-tab="donors"]': 'Donors',
  '.ui2-tab[data-tab="chat"]': 'Chat',
  '.ui2-tab[data-tab="case"]': 'Case page',
  '.ui2-tab[data-tab="receipt"]': 'Receipt',
  '.ui2-tab[data-tab="giki"]': 'Giki 1',
  '.ui2-tab[data-tab="giki2"]': 'Giki 2',
  '.ui2-tab[data-tab="report"]': 'Report',
  '.ui2-tab[data-tab="stats"]': 'Stats',
  '.ui2-tab[data-tab="settings"]': 'Settings',
  '#leftChip': 'Money',
  '#ui2SetupCase': 'Case page',
  '.ui2-rewrite': 'Message page',
  '#card': 'Message page',
  '#whatsappConnection': 'WhatsApp',
  '#ui2PicturesMain': 'Poster and files',
};
const MORE = ['Receipt', 'Giki 1', 'Giki 2', 'Report', 'Stats', 'Settings'];

/* a message of the owner's own: a tap on a plain starting case asks for one instead */
const ownMessage = (page) =>
  page.request.post('/case-setup', {
    headers: { Authorization: 'Bearer ' + KEY },
    data: {
      action: 'message',
      kind: 'group',
      text: '*Aon needs surgery today.*\n\n🔴 *Rs. 25,000 LEFT*\n\n03097458815\n\nReply *Done*.',
    },
  });

const ready = async (page) => {
  await page.waitForFunction(
    () => window.GLMoneyProof && window.GLReceipt && window.GLStats && window.CaseSetup,
  );
  await expect(page.locator('.ui2-tab[data-tab="donors"]')).toBeVisible();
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
    await ownMessage(page);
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
      await b.click(
        name === 'Message page' && sel === '#card' ? { position: { x: 60, y: 60 } } : {},
      );
      await opens(page, name, `${width}px button ${sel}`);
      pressed.add(name);
      await back();
    }

    // More (phone and tablet): the same six, in the same order; a computer has them in the side bar and no More
    const more = page.locator('.ui2-tab[data-tab="more"]');
    if (width >= 900) await expect(more).toBeHidden();
    else {
      const tiles = () => page.locator('#ui2Sheet .ui2-sheet-grid > *:visible');
      await more.click();
      await expect(tiles().locator('b')).toHaveText(MORE);
      await page.goBack();
      await home(page);
      for (const name of MORE) {
        await more.click();
        await tiles()
          .filter({ has: page.getByText(name, { exact: true }) })
          .click();
        await opens(page, name, `${width}px More`);
        pressed.add(name);
        await back();
      }
    }

    // no name is missing at any size
    expect([...pressed].sort()).toEqual(Object.keys(PAGES).sort());
  });

for (const [width, height] of [
  [390, 844],
  [1366, 768],
])
  test(`inside the pages at ${width}px: one door each, and Back is one step`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await ownMessage(page);
    await page.goto('/new');
    await ready(page);
    const casePage = page.locator('#suPage');

    // the sending plan: only from the case page, and Back is the case page again, then the main screen
    await page.locator('#ui2SetupCase').click();
    await casePage.locator('#suPlan').click();
    await expect(page.locator('#casePage')).toBeVisible();
    await expect(
      page.locator('#casePage').getByRole('button', { name: /^(Tools|Settings)$/ }),
    ).toHaveCount(0);
    await page.goBack();
    await expect(casePage).toBeVisible();
    await expect(page.locator('#casePage')).toBeHidden();
    await page.goBack();
    await home(page);

    // the list of cases (and New case) from the case page
    await page.locator('#ui2SetupCase').click();
    await (width < 900 ? casePage.locator('#suName') : casePage.locator('#suCases')).click();
    await expect(casePage).toHaveAttribute('data-at', 'cases');
    await expect(casePage.getByText('Sending plan')).toBeHidden();
    await page.goBack();
    await expect(casePage).toHaveAttribute('data-at', 'home');
    await page.goBack();
    await home(page);

    // Settings holds how it runs: sending hours, alerts, auto replies, resume
    const settings = async () => {
      if (width < 900) {
        await page.locator('.ui2-tab[data-tab="more"]').click();
        await page.locator('#ui2Sheet .ui2-tile', { hasText: 'Settings' }).click();
      } else await page.locator('.ui2-tab[data-tab="settings"]').click();
      await expect(page.locator('#set')).toBeVisible();
    };
    await settings();
    await expect(page.locator('#set #swAlerts')).toBeVisible();
    await expect(page.locator('#set #setHours small')).not.toBeEmpty();
    for (const [row, box] of [
      ['Sending hours', '#caseSheet'],
      ['Auto replies', '.replies-dialog'],
      ['Resume paused groups', '.resume-groups-dialog'],
    ]) {
      await page.locator('#set .cr-runs', { hasText: row }).getByRole('button').click();
      await expect(page.locator(box)).toBeVisible();
      await page.goBack();
      await expect(page.locator(box)).toBeHidden();
      await expect(page.locator('#set')).toBeVisible();
    }
    await page.goBack();
    await home(page);

    // Thank donors is inside Donors, on the Donated tab
    await page.locator('.ui2-tab[data-tab="donors"]').click();
    await page.locator('#donorsPage [data-tab="donated"]').click();
    await page.locator('#donorsPage .donor-thanks').click();
    await expect(page.locator('#donorThanksDialog')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#donorThanksDialog')).toBeHidden();
    await expect(page.locator('#donorsPage')).toBeVisible();
    await page.goBack();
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
    await expect(page.locator('#ui2ReceiptTile')).toBeVisible();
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

/* The case name is the one door to the case page: a short screen or a long message never takes it away. */
for (const [width, height] of [
  [667, 375],
  [844, 390],
  [768, 1024],
])
  test(`the case page has its door at ${width}×${height}, also over a long message`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    await ready(page);
    await page.evaluate(() => {
      document.getElementById('group').value = 'One more line of a long message.\n'.repeat(40);
      window.render?.();
    });
    const door = page.locator('#ui2SetupCase');
    await expect(door).toBeVisible();
    // the name and the words under it are read whole
    await expect
      .poll(() =>
        door.evaluate((b) =>
          [...b.querySelectorAll('.cl-why')].filter((e) => e.scrollWidth > e.clientWidth + 1),
        ),
      )
      .toHaveLength(0);
    await door.click();
    await expect(page.locator('#suPage[data-at="home"]')).toBeVisible();
  });

test('a computer on a Giki page: the amount opens the money view, and one Back is Giki again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/giki');
  await expect(page.locator('#leftChip')).toContainText('Rs');
  await page.waitForTimeout(800);
  const box = await page.locator('#leftChip').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // the menu is worked by place
  await expect(page.locator('#suPage[data-at="money"]')).toBeVisible();
  await page.waitForTimeout(400);
  await page.goBack();
  await expect(page).toHaveURL(/\/giki/);
});

test('a phone: Thank donors has its words', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/donated');
  const thanks = page.locator('#donorsPage .donor-bottom > .donor-thanks');
  await expect(thanks).toBeVisible();
  await expect(thanks).toHaveCSS('font-size', '15px');
});
