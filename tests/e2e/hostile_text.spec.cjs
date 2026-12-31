/* Hostile text (script injection): every text the server gives carries a piece of HTML, as if somebody had saved it as a
   name, a note, a group or a WhatsApp answer. Every screen must show it as plain letters and never make an element of
   it. The page's own rule against foreign code is switched off here, so only the screens themselves are judged. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1711;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, bypassCSP: true });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const BAD = `"'><hostile-text></hostile-text>`;
// what a screen decides by (not text for people) stays as it is, so every screen still opens
const KEPT =
  /^(id|ids|key|state|status|code|kind|type|action|token|created|updated|updated_at|created_at|date|time|url|src|href|phone|phones|jid|version|mode|revision|tab|row|look|how|step|data|image|poster|video|thumb|preview|sha|profile|text_on|lead|order|task_id|job_id|request_id|number|day)$/i;
const poison = (value, name = '') => {
  if (typeof value === 'string')
    return KEPT.test(name) || /^(data:|\/|http)/.test(value) ? value : value + BAD;
  if (Array.isArray(value)) return value.map((x) => poison(x, name));
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, poison(x, k)]));
  return value;
};

async function open(page, width, path) {
  await page.setViewportSize({ width, height: 850 });
  page.on('dialog', (d) => d.dismiss());
  await page.addInitScript((key) => {
    localStorage.setItem('givelife-cloud-key', key);
    window.found = [];
    new MutationObserver(() => {
      for (const e of document.querySelectorAll('hostile-text')) {
        const holder = e.parentElement;
        window.found.push(holder?.id || holder?.className || holder?.localName);
        e.remove();
      }
    }).observe(document, { childList: true, subtree: true });
  }, KEY);
  let poisoned = 0;
  await page.route(/127\.0\.0\.1/, async (route) => {
    if (/\.(js|css|woff2|png|jpg|svg|ico)$/.test(new URL(route.request().url()).pathname))
      return route.continue();
    try {
      const answer = await route.fetch();
      if (!/json/.test(answer.headers()['content-type'] || ''))
        return await route.fulfill({ response: answer });
      poisoned++;
      return await route.fulfill({ response: answer, json: poison(await answer.json()) });
    } catch (e) {
      return route.abort().catch(() => {}); // the page went on meanwhile
    }
  });
  await page.goto(path);
  await expect.poll(() => poisoned).toBeGreaterThan(0);
  await page.waitForTimeout(700);
}
const press = async (page, target) => {
  await target.first().click({ timeout: 4000 });
  await page.waitForTimeout(700);
};
const more = (word) => async (page) => {
  await press(page, page.locator('.ui2-tab[data-tab="more"]'));
  await press(page, page.locator('#ui2Sheet').getByText(word, { exact: true }));
};

const SCREENS = [
  ['Message', '/new'],
  ['Timer & groups', '/new', (page) => press(page, page.locator('#ui2GroupPicker'))],
  ['Case setup', '/new', (page) => press(page, page.locator('#ui2SetupCase'))],
  ['Message page', '/new#/preview'],
  ['Donors', '/new#/donors/all'],
  ['a donor', '/new#/donors/all', (page) => press(page, page.locator('#donorRows .donor-name'))],
  ['Volunteers', '/new#/donors/volunteers'],
  ['Donor messages', '/new#/donors/messages'],
  ['Chat', '/new#/chat'],
  ['Notes', '/new#/notes'],
  ['Settings', '/new#/settings'],
  ['Case page', '/new#/case'],
  ['Giki', '/giki'],
  ['Group finder', '/group-finder'],
];
const ON_A_PHONE = [
  ['Receipt', '/new', more('Receipt')],
  ['Report', '/new', more('Report')],
  [
    'Pictures',
    '/new',
    async (page) => {
      await press(page, page.locator('#ui2PicturesMain'));
      await press(page, page.locator('#picturesOpen'));
    },
  ],
];

for (const width of [390, 1280])
  for (const [name, path, go] of width < 900 ? [...SCREENS, ...ON_A_PHONE] : SCREENS)
    test(`${name} shows hostile text as plain letters at ${width}px`, async ({ page }) => {
      await open(page, width, path);
      if (go) await go(page);
      expect(await page.evaluate(() => window.found)).toEqual([]);
      // the watcher itself works
      await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<hostile-text>'));
      await expect.poll(() => page.evaluate(() => window.found.length)).toBe(1);
    });
