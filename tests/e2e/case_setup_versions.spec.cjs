/* ‹ 2/4 › on the message tools (owner, 2026-12-24: "Next message showing when generated multiple versions"): every text a
   message had stays one tap away; a wrong copy is asked about; the text on screen is the text that is sent.
   Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const { JPG, story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1291;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  viewport: { width: 384, height: 637 }, // the owner's phone
  permissions: ['clipboard-read', 'clipboard-write'],
});
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

const setup = () => api(port, '/case-setup');
const group = async () => (await setup()).texts.group;
const go = (page) => page.locator('#suGo');
const count = (page) => page.locator('#suVer span');
const msg = (page) =>
  page.locator('.su-bub[data-kind="group"] .su-msg, .su-md > .su-bub .su-msg').first();
const tile = (page, k) => page.locator(`#suTools [data-k="${k}"]`);
const step = (page, name) =>
  page.locator('#suVer').getByRole('button', { name: name + ' version' });
const copy = (page, text) => page.evaluate((t) => navigator.clipboard.writeText(t), text);
const WAYS = [
  'His father is an imam.',
  'His father leads the prayer.',
  'The father is an imam.',
  'He is the son of an imam.',
];
const way = (name, n) => story(name, 20000).replace(WAYS[0], WAYS[n]);
const poster = async () =>
  api(port, '/upload-image', {
    data: 'data:image/jpeg;base64,' + JPG.toString('base64'),
    use: 'poster',
  });

async function open(page, name, { picture = true, tools = 'group' } = {}) {
  await api(port, '/case-setup', { action: 'new', text: story(name, 20000), again: true });
  if (picture) await poster();
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  if (tools) {
    await page.evaluate((k) => window.CaseSetup.open({ tools: k }), tools);
    await expect(page.locator('#suTools')).toBeVisible();
  }
}
/* the writer: each tap on English is the next way to say it */
async function writer(page, name) {
  const asked = [];
  await page.route('**/message-style', (route) => {
    const body = route.request().postDataJSON();
    asked.push(body);
    const text = body.current.replace(
      /His father[^.]*\.|The father[^.]*\.|He is the son[^.]*\./,
      WAYS[asked.length],
    );
    return route.fulfill({ json: { text } });
  });
  return asked;
}

test('every new text stays: ‹ 2/3 › goes through them, and the one on screen is the message', async ({
  page,
}) => {
  await open(page, 'Noor');
  const asked = await writer(page, 'Noor');
  await expect(page.locator('#suVer')).toBeHidden(); // one text: nothing to go through
  const place = await go(page).boundingBox();
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('2/2');
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('3/3');
  await expect(msg(page)).toContainText(WAYS[2]);
  expect(asked[1].avoid).toEqual([way('Noor', 0), way('Noor', 1)]); // the next one is a really new one
  // the blue button keeps its right end and its height
  await expect
    .poll(async () => {
      const b = await go(page).boundingBox();
      return [b.x + b.width, b.y, b.height, b.width < place.width];
    })
    .toEqual([place.x + place.width, place.y, place.height, true]);
  // ‹: on screen at once, saved behind it; the donor message follows
  await step(page, 'Previous').click();
  await expect(count(page)).toHaveText('2/3');
  await expect(msg(page)).toContainText(WAYS[1]);
  await expect.poll(group).toBe(way('Noor', 1));
  expect((await setup()).texts.donor).toContain(WAYS[1]);
  await step(page, 'Previous').click();
  await step(page, 'Previous').click(); // before the first one: the last one
  await expect(count(page)).toHaveText('3/3');
  await expect.poll(group).toBe(way('Noor', 2));
  // many fast taps: what is on screen is what is saved
  for (let i = 0; i < 4; i++) await step(page, 'Next').click();
  await expect(count(page)).toHaveText('1/3');
  await expect.poll(group).toBe(way('Noor', 0));
  // the donor message has its own; volunteers have none
  await go(page).click();
  await expect(page.locator('#suTop')).toContainText('Donor message');
  await expect(page.locator('#suVer')).toBeHidden();
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('2/2');
  await go(page).click();
  await expect(page.locator('#suTop')).toContainText('Volunteer message');
  await expect(page.locator('#suVer')).toBeHidden();
  // still there tomorrow, and on the main screen the same text
  await page.reload();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  await expect(page.locator('#groupPreview')).toContainText(WAYS[0]);
  await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
  await expect(count(page)).toHaveText('1/3');
});

test('New text writes 5 at a time: they come one by one, the next 5 take their place', async ({
  page,
}) => {
  await open(page, 'Zoya');
  const own = way('Zoya', 0);
  const shown = async () => (await setup()).versions.group;
  await tile(page, 'new').click();
  await expect(tile(page, 'new')).toHaveText('Writing 5…');
  await expect(tile(page, 'new')).toHaveText(/^[1-4] of 5…$/);
  // the first one is on screen while the others are written, and ‹ › works meanwhile
  await expect(count(page)).toHaveText(/^2\/[2-5]$/);
  await expect(page.locator('#suTop')).toContainText('New text');
  await expect(page.locator('#suTop').getByRole('button', { name: 'Undo' })).toBeVisible();
  const first = await group();
  expect(first).not.toBe(own);
  await step(page, 'Previous').click();
  await expect(msg(page)).toContainText('He cannot pay for the treatment.');
  await step(page, 'Next').click();
  await expect(tile(page, 'new')).toHaveText('New text', { timeout: 15000 });
  await expect(count(page)).toHaveText('2/6'); // his own text and 5 new ones
  await expect.poll(group).toBe(first);
  const one = await shown();
  expect([one[0], new Set(one).size]).toEqual([own, 6]);
  // the next 5: not 11, his own text is still there
  await tile(page, 'new').click();
  await expect(tile(page, 'new')).toHaveText(/of 5…$/);
  await expect(tile(page, 'new')).toHaveText('New text', { timeout: 15000 });
  await expect(count(page)).toHaveText('2/6');
  const two = await shown();
  expect(two[0]).toBe(own);
  expect(two.slice(1).filter((t) => one.includes(t))).toEqual([]);
  // closed while they are written: they are there the next time, and nothing on screen was changed
  const now = await group();
  await tile(page, 'new').click();
  await expect(tile(page, 'new')).toHaveText('Writing 5…');
  await page.locator('#suTop .su-dn').click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect.poll(async () => (await setup()).making, { timeout: 15000 }).toBe(null);
  expect(await group()).toBe(now);
  expect((await shown()).filter((t) => !two.includes(t)).length).toBe(5);
});

test('Undo takes the new text away; Done right after ‹ keeps the text on screen', async ({
  page,
}) => {
  await open(page, 'Hina', { tools: '' });
  await writer(page, 'Hina');
  await page.evaluate(() => window.CaseSetup.open({}));
  await msg(page).click();
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('2/2');
  await page.locator('#suTop').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#suVer')).toBeHidden();
  await expect(msg(page)).toContainText(WAYS[0]);
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('2/2');
  await page.route('**/case-setup', async (route) => {
    await new Promise((r) => setTimeout(r, 400)); // a slow phone
    return route.continue();
  });
  await step(page, 'Previous').click();
  await page.locator('#suTop .su-dn').click();
  await expect(go(page)).toHaveText('Done');
  await go(page).click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#groupPreview')).toContainText(WAYS[0]);
  const v = await setup();
  expect([v.texts.group, v.ready]).toEqual([way('Hina', 0), true]);
});

test('no internet at ‹: the text that is saved comes back, and it says so', async ({ page }) => {
  await open(page, 'Omar');
  await writer(page, 'Omar');
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('2/2');
  await page.route('**/case-setup', (route) => route.abort());
  await step(page, 'Previous').click();
  await expect(page.locator('#suTop .su-bad')).toContainText('No internet');
  await expect(msg(page)).toContainText(WAYS[1]);
  await expect(count(page)).toHaveText('2/2');
  expect(await group()).toBe(way('Omar', 1));
});

test('computer: ‹ 2/3 › above Next, ← and → too, and nothing moves', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, 'Sara');
  await writer(page, 'Sara');
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('2/2');
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('3/3');
  const box = await page.locator('#suVer').boundingBox();
  const next = await page.locator('.su-tn').boundingBox();
  expect(Math.round(box.x + box.width)).toBe(Math.round(next.x + next.width));
  await page.keyboard.press('ArrowLeft');
  await expect(count(page)).toHaveText('2/3');
  await expect(msg(page)).toContainText(WAYS[1]);
  await expect(page.locator('.su-bub[data-kind="donor"] .su-msg')).toContainText(WAYS[1]);
  await page.keyboard.press('ArrowRight');
  await expect(count(page)).toHaveText('3/3');
  await step(page, 'Next').click();
  await expect(count(page)).toHaveText('1/3');
  await expect.poll(group).toBe(way('Sara', 0));
  await page.waitForTimeout(300);
  expect(await page.locator('#suVer').boundingBox()).toEqual(box);
});

test('Paste: “hello” is asked about, the same text says so, a real message goes straight in', async ({
  page,
}) => {
  await open(page, 'Adil');
  const sheet = page.locator('#iosActions');
  await copy(page, 'hello');
  await tile(page, 'paste').click();
  await expect(sheet).toContainText('You copied “hello”. This is not a case message.');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  expect(await group()).toBe(way('Adil', 0));
  await tile(page, 'paste').click();
  await sheet.getByRole('button', { name: 'Use it anyway' }).click();
  await expect(msg(page)).toHaveText('hello');
  await step(page, 'Previous').click(); // the message is still there
  await expect(msg(page)).toContainText(WAYS[0]);
  await expect.poll(group).toBe(way('Adil', 0));
  await copy(page, way('Adil', 0));
  await tile(page, 'paste').click();
  await expect(tile(page, 'paste')).toHaveText('✓ Same text');
  await expect(tile(page, 'paste')).toHaveText('Paste');
  await copy(page, way('Adil', 3));
  await tile(page, 'paste').click();
  await expect(tile(page, 'paste')).toHaveText('✓ Pasted');
  await expect(msg(page)).toContainText(WAYS[3]);
  await expect(sheet).toBeHidden();
  // a volunteer message is short and has no number: no question
  await page.evaluate(() => window.CaseSetup.open({}));
  await go(page).click();
  await expect(page.locator('#suTop')).toContainText('Donor message');
  await go(page).click();
  await expect(page.locator('#suTop')).toContainText('Volunteer message');
  await copy(page, 'Please share this case in your groups today.');
  await tile(page, 'paste').click();
  await expect(tile(page, 'paste')).toHaveText('✓ Pasted');
  expect((await setup()).texts.volunteers).toBe('Please share this case in your groups today.');
});

test('a paste with another amount: the whole question can be read', async ({ page }) => {
  await open(page, 'Zara');
  await copy(page, way('Zara', 1).replace('20,000', '30,000'));
  await tile(page, 'paste').click();
  const title = page.locator('#iosActions .ios-actions-title');
  await expect(title).toHaveText('The message says Rs. 30,000. The case says Rs. 20,000.');
  const cut = await title.evaluate((e) => [
    e.scrollWidth - e.clientWidth,
    e.scrollHeight - e.clientHeight,
  ]);
  expect(Math.max(...cut)).toBeLessThanOrEqual(1);
  await page.locator('#iosActions').getByRole('button', { name: 'Keep Rs. 20,000' }).click();
  await expect(msg(page)).toContainText('Rs. 20,000 STILL LEFT');
});

test('Test without a poster says one thing, and the blue button adds it', async ({ page }) => {
  await open(page, 'Musa', { picture: false });
  const before = (await api(port, '/__test/events')).events.length;
  await tile(page, 'test').click();
  await expect(page.locator('#suTop .su-bad')).toHaveText('Add a poster first');
  await expect(go(page)).toHaveText('Add poster');
  const chooser = page.waitForEvent('filechooser');
  await go(page).click();
  await (await chooser).setFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: JPG });
  await expect(go(page)).toHaveText('Done');
  expect((await api(port, '/__test/events')).events.length).toBe(before); // nothing was sent
});

test('main screen: its versions stay after a rewrite, its count is right, and what it shows is what is sent', async ({
  page,
}) => {
  await open(page, 'Laiba', { tools: '' });
  const saved = [1, 2].map((n) => way('Laiba', n).replace('imam', 'imam in a village'));
  await api(port, '/focus-bank', { kind: 'group', action: 'manual', messages: saved });
  await page.reload();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  const nav = page.locator('#ui2VerNav .ui2-ver-count');
  await expect(nav).toHaveText('1/3');
  await writer(page, 'Laiba');
  await page.route('**/message-style', (r) => r.fulfill({ json: { text: way('Laiba', 3) } }));
  await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
  await expect(count(page)).toHaveText('1/3'); // the versions of the main screen are here too
  await tile(page, 'en').click();
  await expect(count(page)).toHaveText('4/4');
  await page.locator('#suTop .su-dn').click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#groupPreview')).toContainText(WAYS[3]);
  await expect(nav).toHaveText('1/3'); // both are still there
  // Send: the text on screen goes out, not one of the versions
  const before = (await api(port, '/__test/events')).events.length;
  await page.locator('#btnGivelife').click();
  await expect
    .poll(
      async () =>
        (await api(port, '/__test/events')).events
          .slice(before)
          .map((e) => e.fields?.caption)
          .find(Boolean),
      { timeout: 15000 },
    )
    .toContain(WAYS[3]);
  // another message is pasted: the old versions do not belong to it, and the count says so at once
  await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
  await copy(page, story('Laiba', 20000).replace(WAYS[0], 'Her father is ill.'));
  await tile(page, 'paste').click();
  await expect(tile(page, 'paste')).toHaveText('✓ Pasted');
  await page.locator('#suTop .su-dn').click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#groupPreview')).toContainText('Her father is ill.');
  await expect(nav).not.toHaveText('1/3');
});

test('another case and back: the saved versions are still there', async ({ page }) => {
  await api(port, '/case-setup', { action: 'new', text: story('Sana', 20000), again: true });
  await open(page, 'Hania', { tools: '' });
  const saved = [1, 2].map((n) => way('Hania', n).replace('imam', 'imam in a village'));
  await api(port, '/focus-bank', { kind: 'group', action: 'manual', messages: saved });
  await page.reload();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  const nav = page.locator('#ui2VerNav .ui2-ver-count');
  await expect(nav).toHaveText('1/3');
  const to = async (name) => {
    await page.evaluate(() => window.CaseSetup.open());
    await page.locator('#suName').click();
    await page.locator('.su-csl').getByText(name, { exact: true }).click();
    await expect(page.locator('#suName')).toHaveText(name);
    await page.goBack(); // the app reads the other case once
    await expect(page.locator('#suPage')).toBeHidden();
    await expect(page.locator('#groupPreview')).toContainText(name, { timeout: 15000 });
  };
  await to('Sana');
  await expect(nav).not.toHaveText('1/3');
  await to('Hania');
  await expect(nav).toHaveText('1/3');
  await expect(page.locator('#groupPreview')).toContainText('Hania');
});
