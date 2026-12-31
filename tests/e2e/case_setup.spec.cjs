/* Case setup (owner, 2026-12-23, approved pictures, "build it"): one pasted message makes the whole case. One blue button
   that never moves: Paste message → Add poster → Done. Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const { JPG, story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1231;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  viewport: { width: 390, height: 844 },
  permissions: ['clipboard-read', 'clipboard-write'],
});
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

const setup = () => api(port, '/case-setup');
const events = async () => (await api(port, '/__test/events')).events;
const go = (page) => page.locator('#suGo');
const copy = (page, text) => page.evaluate((t) => navigator.clipboard.writeText(t), text);
/* where the blue button is, once the page stands still */
async function spot(page) {
  let was = null;
  await expect
    .poll(async () => {
      const last = JSON.stringify(was);
      was = await go(page).boundingBox();
      return JSON.stringify(was) === last;
    })
    .toBe(true);
  return was;
}
const photo = (page) =>
  page.setInputFiles('#suPhoto', { name: 'poster.jpg', mimeType: 'image/jpeg', buffer: JPG });

async function open(page, how) {
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(page.locator('#ui2SetupCase')).toBeVisible();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  if (how) await page.evaluate((h) => window.CaseSetup.open(h), how);
}
/* Back to the main screen after another case: the app starts again, with that case on every screen */
async function leave(page, name) {
  await page.evaluate(() => (window.oldApp = true));
  await page.goBack();
  await page.waitForFunction(() => !window.oldApp && window.CaseSetup && window.CaseRun.id());
  await expect(page.locator('#ui2SetupCase .cl-name')).toHaveText(name);
}
/* a case that has its message (and poster), made on the server */
async function ready(name, left = 59500, more = {}) {
  await api(port, '/case-setup', { action: 'new', text: story(name, left), again: true });
  if (more.poster !== false) {
    const data = 'data:image/jpeg;base64,' + JPG.toString('base64');
    expect((await api(port, '/upload-image', { data, use: 'poster' })).id).toBe('poster');
  }
  return setup();
}

test('three taps make a new case: Paste message, Add poster, Done. Nothing is sent', async ({
  page,
}) => {
  const before = (await events()).length;
  await open(page);
  // from the main screen: the case name, the list of cases, New case
  await page.locator('#ui2SetupCase').click();
  await page.locator('#suName').click();
  await expect(page.locator('#suTitle')).toHaveText('Cases');
  await go(page).click();
  await expect(page.locator('#suTitle')).toHaveText('New case');
  await expect(page.getByRole('heading', { name: 'Paste your message' })).toBeVisible();
  await expect(go(page)).toHaveText('Paste message');
  const place = await go(page).boundingBox();

  await copy(page, story('Ihtehsam', 59500));
  await go(page).click();
  // the text is there at once; the name and the money are filled in from it
  await expect(page.locator('.su-bub .su-msg')).toContainText("Ihtehsam's only hope is you.");
  await expect(page.locator('#suName')).toHaveText('Ihtehsam');
  await expect(page.locator('#suMoney')).toHaveText('Rs. 59,500 left');
  await expect(page.locator('#suRow')).toHaveText('Name and money filled in for you');
  await expect(go(page)).toHaveText('Add poster');
  expect(await go(page).boundingBox()).toEqual(place); // the button never moves
  const text = await page.locator('.su-bub .su-msg').boundingBox();

  // the button opens the phone's own photo picker, nothing in between
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), go(page).click()]);
  await picker.setFiles({ name: 'poster.jpg', mimeType: 'image/jpeg', buffer: JPG });
  await expect(page.locator('.su-po img')).toBeVisible();
  await expect(go(page)).toHaveText('Done');
  expect(await go(page).boundingBox()).toEqual(place);
  expect(await page.locator('.su-bub .su-msg').boundingBox()).toEqual(text); // nothing jumps
  await expect(page.locator('#suRow').getByRole('button')).toHaveText([
    'Group',
    'Donors',
    'Volunteers',
  ]);

  // the donor message is the owner's own words, to one person
  await page.locator('#suRow').getByRole('button', { name: 'Donors' }).click();
  const donor = page.locator('.su-bub .su-msg');
  await expect(donor).toContainText('Ali Bhai, please read this once.');
  await expect(donor).toContainText("Ihtehsam's only hope is you.");
  await expect(donor).toContainText('Will you be one of them?');
  await page.locator('#suRow').getByRole('button', { name: 'Volunteers' }).click();
  await expect(donor).toContainText('Please share this case in your groups');

  await go(page).click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#ui2SetupCase .cl-name')).toHaveText('Ihtehsam');
  await expect(page.locator('#ui2SetupCase .cl-why')).toContainText('Ready ✓');
  await expect(page.locator('#leftChip')).toContainText('59,500');
  await expect(page.locator('#groupPreview')).toContainText("Ihtehsam's only hope is you.");
  const now = await setup();
  expect(now.case).toMatchObject({ name: 'Ihtehsam', left: 59500 });
  expect(now.texts.group).toBe(story('Ihtehsam', 59500)); // exactly as pasted
  expect(now.ready).toBe(true);
  expect((await events()).length).toBe(before); // Done saves, it never sends
});

test('only what cannot be read is asked: the name, or the money', async ({ page }) => {
  await open(page, { fresh: true });
  const count = (await setup()).cases.length;
  await copy(page, story('Areeba', 41000).replace(/Areeba('s)?/g, 'she'));
  await go(page).click();
  await expect(page.getByRole('heading', { name: 'Who is it for?' })).toBeVisible();
  await expect(page.locator('.su-ln')).toContainText('only hope is you'); // what it is about
  expect((await setup()).cases.length).toBe(count); // nothing is made yet
  // Back drops the question, and nothing was made
  await page.goBack();
  await expect(go(page)).toHaveText('Paste message');
  await go(page).click();
  await page.locator('#suCase').fill('Areeba');
  await page.keyboard.press('Enter');
  await expect(page.locator('#suName')).toHaveText('Areeba');
  await expect(page.locator('#suMoney')).toHaveText('Rs. 41,000 left');
  await leave(page, 'Areeba');

  await page.evaluate(() => window.CaseSetup.open({ fresh: true }));
  await copy(page, story('Rayyan', 1).replace(/🔴[^\n]*\n\n|• Only[^\n]*\n\n/g, ''));
  await go(page).click();
  await expect(page.getByRole('heading', { name: 'How much is needed?' })).toBeVisible();
  await expect(go(page)).toBeDisabled();
  await page.locator('#suSum').fill('72000');
  await expect(page.locator('#suSum')).toHaveValue('72,000');
  await go(page).click();
  await expect(page.locator('#suName')).toHaveText('Rayyan');
  await expect(page.locator('#suMoney')).toHaveText('Rs. 72,000 left');
});

test('a name that is already there: put the message in it, or make "2"', async ({ page }) => {
  await ready('Hooria', 30000);
  await open(page, { fresh: true });
  await copy(page, story('Hooria', 28000));
  await go(page).click();
  const ask = page.locator('dialog[open]', { hasText: 'You already have a case called Hooria.' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: /Put this message in Hooria/ }).click();
  await expect(page.locator('#suName')).toHaveText('Hooria');
  // the message says less than the case: the owner decides
  const which = page.locator('dialog[open]', { hasText: 'The message says Rs. 28,000' });
  await which.getByRole('button', { name: 'Use Rs. 28,000' }).click();
  await expect(page.locator('#suMoney')).toHaveText('Rs. 28,000 left');
  expect((await setup()).cases.filter((c) => c.name.startsWith('Hooria')).length).toBe(1);
  await leave(page, 'Hooria');
  await page.evaluate(() => window.CaseSetup.open({ fresh: true }));
  await go(page).click();
  await page.getByRole('button', { name: 'Make a new case: Hooria 2' }).click();
  await expect(page.locator('#suName')).toHaveText('Hooria 2');
});

test('tap the money: type it, see what changes, Save. All three messages follow', async ({
  page,
}) => {
  await ready('Moosa', 59500);
  await open(page, {});
  await page.locator('#suMoney').click();
  await expect(page.locator('#suSum')).toBeFocused();
  await expect(page.locator('#suSum')).toHaveValue('59,500');
  await page.keyboard.type('45000'); // the old one is picked: typing replaces it
  await expect(page.locator('#suSum')).toHaveValue('45,000');
  await expect(page.locator('#suLines mark')).toHaveText(['Rs. 45,000', '23 people']);
  await expect(page.locator('#suAll')).toHaveText('Changes in all 3 messages');
  await go(page).click();
  await expect(page.locator('#suMoney')).toHaveText('Rs. 45,000 left');
  await expect(page.locator('.su-msg').first()).toContainText('Rs. 45,000 STILL LEFT');
  const now = await setup();
  expect(now.case.left).toBe(45000);
  expect(now.texts.group).toContain('Only 23 people giving Rs. 2,000');
  expect(now.texts.donor).toContain('Rs. 45,000 STILL LEFT');
  await page.goBack();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#leftChip')).toContainText('45,000');
  await expect(page.locator('#groupPreview')).toContainText('45,000 STILL LEFT');
});

test('tap the name: open another case, rename, delete, restore', async ({ page }) => {
  await ready('Hadi', 12000);
  const now = await ready('Sana', 15000);
  const sana = now.case.id;
  await open(page, { cases: true });
  const row = (n) => page.locator('.su-cs', { hasText: n });
  await expect(row('Sana')).toHaveClass(/is-on/);
  await row('Hadi').getByRole('button').click();
  await expect(page.locator('#suName')).toHaveText('Hadi');
  await expect(page.locator('#suMoney')).toHaveText('Rs. 12,000 left');
  await expect(page.locator('.su-msg').first()).toContainText("Hadi's only hope");

  await page.locator('#suName').click();
  await page.locator('#suList').click(); // Edit
  await page.getByRole('button', { name: 'Rename Hadi' }).click();
  await page.locator('#suCase').fill('Hadi Khan');
  await go(page).click();
  await expect(row('Hadi Khan')).toBeVisible();
  // the open case has no Delete; another one needs two taps, and can come back
  await expect(page.getByRole('button', { name: 'Delete Hadi Khan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete Sana' }).click();
  expect((await setup()).cases.some((c) => c.id === sana)).toBe(true);
  await page.getByRole('button', { name: 'Tap again to delete Sana' }).click();
  await expect(page.getByRole('heading', { name: 'Deleted' })).toBeVisible();
  expect((await setup()).cases.some((c) => c.id === sana)).toBe(false);
  await page
    .locator('.su-cs', { hasText: 'Sana' })
    .getByRole('button', { name: 'Restore' })
    .click();
  await expect(page.getByRole('button', { name: 'Rename Sana' })).toBeVisible();
  expect((await setup()).cases.some((c) => c.name === 'Sana')).toBe(true);
  await page.goBack();
  await expect(page.locator('#suName')).toHaveText('Hadi Khan');
  await leave(page, 'Hadi Khan');
});

test('tap the message: Edit, Paste with Undo, the writing tools, Test', async ({ page }) => {
  await ready('Aon', 20000);
  await open(page, {});
  const msg = page.locator('.su-bub .su-msg');
  const tools = page.locator('#suTools');
  await msg.click();
  await expect(tools).toBeVisible();
  await expect(tools.locator('.su-ti')).toHaveText([
    'Edit',
    'Paste',
    'New text',
    'Test',
    /English/,
    /Urdu \+ Eng/,
    'Trigger',
    'Style fix',
  ]);
  // Edit: the exact text, Save, and it is on the page
  await tools.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('#suText')).toContainText('Now his head is 7.6 cm bigger.');
  await page.locator('#suText').fill(story('Aon', 20000).replace('7.6 cm', '8 cm'));
  await go(page).click();
  await expect(msg).toContainText('8 cm bigger');
  await expect(page.locator('#suTop')).toContainText('Saved');
  expect((await setup()).texts.group).toBe(story('Aon', 20000).replace('7.6 cm', '8 cm'));
  // Undo is there for a few seconds
  await page.locator('#suTop').getByRole('button', { name: 'Undo' }).click();
  await expect(msg).toContainText('7.6 cm bigger');
  expect((await setup()).texts.group).toContain('7.6 cm bigger');
  // Paste replaces this message, never the case
  await copy(page, story('Aon', 20000).replace('7.6 cm', '9 cm'));
  await tools.getByRole('button', { name: 'Paste' }).click();
  await expect(msg).toContainText('9 cm bigger');
  expect((await setup()).case.name).toBe('Aon');
  // a rewrite says Writing…, lands in the message, is saved, and Undo is there
  const was = (await setup()).texts.group;
  const asked = [];
  await page.route('**/message-style', async (route) => {
    asked.push(route.request().postDataJSON());
    await new Promise((r) => setTimeout(r, 500));
    return route.fulfill({ json: { text: was.replace('He cannot pay', 'He has NOTHING to pay') } });
  });
  await tools.getByRole('button', { name: 'Trigger' }).click();
  await expect(tools.locator('[data-k="en_more"]')).toHaveText('Writing…');
  await expect(msg).toContainText('He has NOTHING to pay');
  await expect(page.locator('#suTop')).toContainText('Trigger');
  await expect(page.locator('#suTop').getByRole('button', { name: 'Undo' })).toBeVisible();
  expect(asked).toEqual([
    expect.objectContaining({ style: 'en_more', kind: 'group', current: was }),
  ]);
  expect((await setup()).texts.group).toContain('He has NOTHING to pay');
  // one that fails changes nothing and says so in plain words
  await page.unroute('**/message-style');
  await page.route('**/message-style', (route) =>
    route.fulfill({
      status: 400,
      json: {
        error: 'Could not rewrite it (it dropped a fact (brain)). Your message is unchanged.',
      },
    }),
  );
  await tools.locator('[data-k="en"]').click();
  await expect(page.locator('#suTop .su-bad')).toHaveText(
    'Could not rewrite it. Your message is unchanged.',
  );
  await expect(msg).toContainText('He has NOTHING to pay');
  // Test: 3 messages to the test group only
  const before = (await events()).length;
  await tools.locator('[data-k="test"]').click();
  await expect(tools.locator('[data-k="test"]')).toContainText('✓ Sent 3', { timeout: 20000 });
  const sent = (await events()).slice(before);
  expect(sent.length).toBeGreaterThanOrEqual(3);
  await page.locator('#suTop .su-dn').click();
  await expect(tools).toBeHidden();
  await expect(go(page)).toHaveText('Done');
});

test('Back is always one step, and a changed text is never lost', async ({ page }) => {
  await ready('Yousuf', 20000);
  await open(page);
  await page.locator('#ui2SetupCase').click();
  await page.locator('.su-bub .su-msg').click();
  await page.locator('#suTools [data-k="edit"]').click();
  await page.locator('#suText').fill('Something else');
  await page.goBack(); // the phone's Back: it asks first
  const ask = page.locator('dialog[open]', { hasText: 'Keep what you changed?' });
  await ask.getByRole('button', { name: 'Throw it away' }).click();
  await expect(page.locator('#suTools')).toBeVisible(); // one step: the tools
  await page.goBack();
  await expect(page.locator('#suTools')).toBeHidden();
  await expect(page.locator('.su-bub .su-msg')).toContainText("Yousuf's only hope");
  await page.locator('#suName').click();
  await go(page).click(); // New case
  await page.locator('.su-alt').click(); // Write it for me
  for (const title of ['New case', 'Cases']) {
    await page.goBack();
    await expect(page.locator('#suTitle')).toHaveText(title);
  }
  await page.goBack();
  await expect(page.locator('#suName')).toHaveText('Yousuf');
  await page.goBack();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#groupPreview')).toBeVisible();
  expect((await setup()).texts.group).toBe(story('Yousuf', 20000));
  // the main message opens the message page, as Rewrite does; Back is the main screen again
  await page.locator('#groupPreview').click();
  await expect(page.locator('#messageFocus')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(page.locator('#messageFocus')).toBeHidden();
});

test('a message with its tools: no picture, and Next goes through the messages to Done', async ({
  page,
}) => {
  await ready('Rehan', 20000);
  await open(page);
  await page.locator('#ui2SetupCase').click();
  await expect(page.locator('.su-po img')).toBeVisible(); // the first page has the poster
  const place = await spot(page);
  // the message of the case page: only its words, its tools and Next
  await page.locator('.su-bub .su-msg').click();
  const tools = page.locator('#suTools');
  const title = page.locator('#suTop');
  const msg = page.locator('.su-bub .su-msg');
  await expect(title).toContainText('Group message');
  await expect(msg).toContainText("Rehan's only hope");
  await expect(page.locator('.su-po')).toBeHidden();
  await expect(go(page)).toHaveText('Next: Donors');
  expect(await spot(page)).toEqual(place); // the blue button never moves
  // while a text is written Next waits; "✓ Done" stays with the message it was for
  const was = (await setup()).texts.group;
  await page.route('**/message-style', async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    return route.fulfill({ json: { text: was.replace('He cannot pay', 'He has NOTHING to pay') } });
  });
  await tools.locator('[data-k="en_more"]').click();
  await expect(tools.locator('[data-k="en_more"]')).toHaveText('Writing…');
  await expect(go(page)).toBeDisabled();
  await expect(go(page)).toHaveText('Next: Donors');
  await expect(tools.locator('[data-k="en_more"]')).toHaveText('✓ Done');
  await go(page).click();
  await expect(title).toContainText('Donor message');
  await expect(tools.locator('[data-k="en_more"]')).toHaveText('Trigger');
  await expect(msg).toContainText('Ali Bhai');
  await expect(go(page)).toHaveText('Next: Volunteers');
  // Back is the message before
  await page.goBack();
  await expect(go(page)).toHaveText('Next: Donors');
  await expect(msg).toContainText('He has NOTHING to pay');
  await go(page).click();
  await expect(title).toContainText('Donor message');
  await go(page).click();
  await expect(title).toHaveText('Volunteer message'); // the last one: only the blue button says Done
  await expect(tools).toContainText('They get the case first, then this.');
  await expect(go(page)).toHaveText('Done');
  expect(await spot(page)).toEqual(place);
  await go(page).click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#groupPreview')).toBeVisible();
  expect((await setup()).ready).toBe(true);
});

test('Done closes the tools from any message; without a poster Next ends at the poster', async ({
  page,
}) => {
  await ready('Usman', 20000, { poster: false });
  await open(page, {});
  const tools = page.locator('#suTools');
  await page.locator('.su-bub .su-msg').click();
  await go(page).click();
  await expect(page.locator('#suTop')).toContainText('Donor message');
  await page.locator('#suTop .su-dn').click();
  await expect(tools).toBeHidden();
  await expect(page.locator('#suRow [aria-pressed="true"]')).toHaveText('Donors'); // the message that was looked at stays
  await expect(go(page)).toHaveText('Add poster');
  await page.locator('.su-bub .su-msg').click();
  await go(page).click();
  await expect(go(page)).toHaveText('Next: Poster');
  await go(page).click();
  await expect(tools).toBeHidden();
  await expect(page.locator('.su-po')).toBeVisible();
  await expect(go(page)).toHaveText('Add poster');
  await page.goBack();
  await expect(page.locator('#suTop')).toContainText('Volunteer message');
  await tools.getByRole('button', { name: 'Edit' }).click();
  await page.goBack(); // from the edit screen back to the same message
  await expect(page.locator('#suTop')).toContainText('Volunteer message');
});

test('the clipboard is not allowed: a box to paste in, and it goes on by itself', async ({
  page,
}) => {
  await open(page, { fresh: true });
  await page.evaluate(() => {
    navigator.clipboard.readText = () => Promise.reject(new Error('no'));
  });
  await go(page).click();
  await expect(page.locator('#suBox')).toBeFocused();
  await copy(page, story('Zoya', 33000));
  await page.keyboard.press('Control+V');
  await expect(page.locator('#suName')).toHaveText('Zoya');
  await expect(go(page)).toHaveText('Add poster');
});

test('no message: say what happened, and it is written', async ({ page }) => {
  await open(page, { fresh: true });
  await page.getByRole('button', { name: 'No message? Write it for me' }).click();
  await expect(go(page)).toBeDisabled();
  await page
    .locator('#suSay')
    .fill('Ayaan is 4. He has cancer. His father drives a rickshaw. 85,000 needed.');
  await go(page).click();
  await expect(page.locator('#suName')).toHaveText('Ayaan', { timeout: 20000 });
  await expect(page.locator('#suMoney')).toHaveText('Rs. 85,000 left');
  await expect(page.locator('#suRow')).toHaveText('Written for you. Read it once');
  const now = await setup();
  expect(now.texts.group).toContain('85,000');
  expect(now.texts.group).toContain('cancer');
});

test('a photo that does not save: Try again sends the same photo', async ({ page }) => {
  await ready('Dua', 20000, { poster: false });
  await open(page, {});
  await expect(go(page)).toHaveText('Add poster');
  let bad = true;
  await page.route('**/upload-image', (route) =>
    route.request().method() === 'POST' && bad ? route.abort() : route.continue(),
  );
  await photo(page);
  await expect(go(page)).toHaveText('Try again');
  bad = false;
  await go(page).click();
  await expect(go(page)).toHaveText('Done');
  expect((await setup()).checks.poster).toBe('ok');
});

test('no payment number in the message: one tap adds the owner’s own', async ({ page }) => {
  await api(port, '/case-setup', {
    action: 'new',
    text: story('Bilal', 20000).split('03097458815')[0].trim(),
  });
  await open(page, {});
  const warn = page.locator('.su-wn');
  await expect(warn).toContainText('No payment number in it');
  await expect(warn).toBeVisible();
  await page.locator('.su-msg').first().click(); // it is about this message: also there while its tools are open
  await expect(page.locator('#suTools')).toBeVisible();
  await expect(warn).toBeVisible();
  await warn.click();
  await expect(warn).toHaveCount(0);
  await expect(page.locator('.su-msg').first()).toContainText('EASYPAISA');
  expect((await setup()).payment).toBe('');
});

test('Done never approves a text that was not on this screen', async ({ page }) => {
  await ready('Emaan', 20000);
  await open(page, {});
  await expect(go(page)).toHaveText('Done');
  await page.locator('#suBack').click();
  // meanwhile the message changes on another phone; this one still holds the old copy, and the net is slow
  const text = story('Emaan', 20000).replace('7.6 cm', '8.8 cm');
  await api(port, '/case-setup', { action: 'message', kind: 'group', text });
  await page.route('**/case-setup', async (route) => {
    if (route.request().method() === 'GET') await new Promise((r) => setTimeout(r, 900));
    return route.continue();
  });
  await page.evaluate(() => window.CaseSetup.open());
  await expect(page.locator('.su-msg').first()).toContainText('7.6 cm'); // shown at once
  await go(page).click();
  await expect(page.locator('#suRow')).toContainText('A message changed just now');
  await expect(page.locator('.su-msg').first()).toContainText('8.8 cm');
  expect((await setup()).ready).toBe(false);
  await expect(page.locator('#suPage')).toBeVisible();
});

test.describe('computer', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test('the poster and all 3 messages at one look; Ctrl V and a dropped photo work', async ({
    page,
  }) => {
    await open(page);
    // the case box of the side bar: the name = the case page; its Switch case = the list of cases
    await page.locator('.ui2-tab[data-tab="case"]').click();
    await page.locator('#suCases').click();
    await expect(page.locator('#suTitle')).toHaveText('Cases');
    await go(page).click();
    const box = (q) => page.locator('#ui2Tabs ' + q);
    await expect(box('[data-tab="case"]')).toHaveText('New case');
    await expect(box('#ui2SetupCase .cl-why')).toHaveText('Add the message');
    await copy(page, story('Fatima', 64000));
    await page.keyboard.press('Control+V');
    await expect(go(page)).toHaveText('Add poster');
    await expect(box('[data-tab="case"]')).toHaveText('Fatima');
    await expect(box('#leftChip')).toContainText('64,000');
    await expect(box('#ui2SetupCase .cl-why')).toHaveText('Add the poster');
    await expect(page.locator('.su-col .su-msg')).toHaveCount(3);
    await expect(page.locator('.su-col .su-msg').nth(1)).toContainText('Ali Bhai,');
    // a photo dropped anywhere is the poster
    const data = await page.evaluateHandle((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const d = new DataTransfer();
      d.items.add(new File([bytes], 'poster.jpg', { type: 'image/jpeg' }));
      return d;
    }, JPG.toString('base64'));
    await page.dispatchEvent('#suMid', 'drop', { dataTransfer: data });
    await expect(go(page)).toHaveText('Done');
    // Ctrl V never replaces a whole message by accident
    await copy(page, 'hello');
    await page.keyboard.press('Control+V');
    await expect(page.locator('.su-col .su-msg').first()).toContainText("Fatima's only hope");
    // the pencil of the side bar changes the money here
    await page.mouse.click(195, 80);
    await expect(page.locator('#suTitle')).toHaveText('Money left');
    await page.keyboard.press('Escape');
    // another button of the side bar leaves, and opens its own page
    const donors = await box('[data-tab="donors"]').boundingBox();
    await page.mouse.click(donors.x + donors.width / 2, donors.y + donors.height / 2);
    await expect(page.locator('#donorsPage')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#suPage')).toBeHidden();
    await expect(box('[data-tab="case"]')).toHaveText('Fatima');
  });

  test('Esc is one step, and a message opens its tools under it', async ({ page }) => {
    await ready('Hamza', 20000);
    await open(page, {});
    await page.locator('.su-bub[data-kind="donor"] .su-msg').click();
    await expect(page.locator('#suTools')).toContainText('Donor message');
    await page.locator('#suTools [data-k="edit"]').click();
    await expect(page.locator('#suText')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#suTools')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#suTools')).toBeHidden();
    await expect(go(page)).toHaveText('Done');
    await page.keyboard.press('Escape');
    await expect(page.locator('#suPage')).toBeHidden();
  });

  test('Next stands beside the tools: the next message, one step back with Esc', async ({
    page,
  }) => {
    await ready('Kamran', 20000);
    await open(page, { tools: 'group' });
    const tools = page.locator('#suTools');
    await expect(tools).toContainText('Group message');
    await expect(page.locator('.su-col .su-po')).toBeVisible(); // here the poster has its own place
    await tools.locator('.su-tn').click();
    await expect(tools).toContainText('Donor message');
    await tools.locator('.su-tn').click();
    await expect(tools).toContainText('Volunteer message');
    await expect(tools.locator('.su-tn')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(tools).toContainText('Donor message');
    await tools.locator('.su-dn').click();
    await expect(page.locator('#suPage')).toBeHidden();
  });
});
