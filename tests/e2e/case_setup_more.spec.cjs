/* Case setup, what hangs on it: the poster and files screen, the sending plan, the share question, the first look at the
   donor message, Back while the app is writing. Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const { JPG, story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1271;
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
const tab = (page, name) => page.locator('#suRow').getByRole('button', { name }).click();
async function open(page, how) {
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await expect(page.locator('#ui2SetupCase')).toBeVisible();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  if (how) await page.evaluate((h) => window.CaseSetup.open(h), how);
}
async function ready(name, left = 59500, done = true) {
  await api(port, '/case-setup', { action: 'new', text: story(name, left), again: true });
  const data = 'data:image/jpeg;base64,' + JPG.toString('base64');
  await api(port, '/upload-image', { data, use: 'poster' });
  if (done) await api(port, '/case-setup', { action: 'done' });
  return setup();
}
const nothingOpen = (page) =>
  expect.poll(() => page.evaluate(() => document.querySelectorAll('dialog[open]').length)).toBe(0);

test('the first donor DM of a new case: its message is shown once, Back sends nothing', async ({
  page,
}) => {
  await ready('Laiba');
  const before = (await events()).length;
  await open(page);
  await page.locator('.ui2-tab[data-tab="donors"]').click();
  const dm = page.locator('#donorRows .donor-row .donor-dm:not(:disabled)').first();
  await dm.click();
  await expect(page.locator('#suTitle')).toHaveText('Donors get this');
  await expect(page.locator('.su-bub .su-msg')).toContainText('Ali Bhai, please read this once.');
  await expect(page.locator('#suRow')).toHaveText(
    'Read it once. Every donor gets it with their own name',
  );
  await page.goBack(); // not good: nothing goes out
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#donorsPage')).toBeVisible();
  await page.waitForTimeout(300);
  expect((await events()).length).toBe(before);
  // a fast second tap lands on "OK, send" before he can read it: it is not a yes
  const twice = await dm.evaluate(async (b) => {
    b.click();
    await new Promise((ok) => setTimeout(ok, 60));
    const again = window.CaseSetup.look();
    document.getElementById('suGo').click();
    return again;
  });
  expect(twice).toBe(false);
  await page.waitForTimeout(300);
  await expect(page.locator('#suTitle')).toHaveText('Donors get this');
  expect((await events()).length).toBe(before);
  // it can be changed right there
  await page.locator('.su-bub .su-msg').click();
  await expect(page.locator('#suTop')).toContainText('Donor message');
  await page.goBack();
  await expect(go(page)).toHaveText('OK, send');
  await page.waitForTimeout(650);
  await go(page).click();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect.poll(async () => (await events()).length).toBeGreaterThan(before);
  expect((await setup()).look).toBe(false);
  // the next one goes out with no question (a tap while the first is still going out does nothing, so wait it out)
  await expect(page.locator('#donorRows .donor-dm', { hasText: 'DM sent' }).first()).toBeVisible();
  const now = (await events()).length;
  await page.locator('#donorRows .donor-row .donor-dm:not(:disabled)').nth(1).click();
  await expect.poll(async () => (await events()).length).toBeGreaterThan(now);
  await expect(page.locator('#suPage')).toBeHidden();
});

test('a donor message that was on this page is not shown again', async ({ page }) => {
  await ready('Mahnoor');
  expect((await setup()).look).toBe(true);
  await open(page, {});
  await tab(page, 'Donors');
  await expect.poll(async () => (await setup()).look).toBe(false);
  await go(page).click();
  await nothingOpen(page);
  expect(await page.evaluate(() => window.CaseSetup.look())).toBe(true);
});

test('Sending plan: one tap from the case page, Back is the case page; its switches show the message once too', async ({
  page,
}) => {
  await ready('Noor');
  const before = (await events()).length;
  await open(page, {});
  await page.locator('#suPlan').click();
  await expect(page.locator('#casePage')).toBeVisible();
  await expect(page.locator('#suPage')).toBeHidden();
  const top = page.locator('.cr-row[data-key="top"] .cr-sw');
  await top.click();
  await expect(page.locator('#suTitle')).toHaveText('Donors get this');
  await page.goBack();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(top).toHaveAttribute('aria-checked', 'false'); // the switch snaps back
  await top.click();
  await page.waitForTimeout(650); // time to read it
  await go(page).click();
  await expect(page.locator('#caseSheet')).toContainText('Top Donors'); // the usual question
  await page.locator('#csFoot').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#caseSheet')).toBeHidden();
  // its own step is off the history first: a Back in the same few milliseconds would only take that one
  await expect.poll(() => page.evaluate(() => !Nav.pending && !history.state?.dead)).toBe(true);
  await page.goBack(); // one step: the case page the plan was opened from
  await expect(page.locator('#casePage')).toBeHidden();
  await expect(page.locator('#suPage')).toBeVisible();
  await page.waitForTimeout(600);
  await page.goBack();
  await nothingOpen(page);
  await expect.poll(() => page.evaluate(() => Nav.path())).toBe('');
  expect((await events()).length).toBe(before);
});

test('the poster opens the poster and files screen, and closing it is back here', async ({
  page,
}) => {
  await ready('Omar');
  await open(page, {});
  await page.locator('.su-po').click();
  await expect(page.locator('#posterDialog')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#posterDialog')).toBeHidden();
  await expect(page.locator('#suPage')).toBeVisible();
  await expect(page.locator('.su-po img')).toBeVisible();
  await page.locator('.su-po').click();
  await page.locator('#posterClose').click();
  await expect(page.locator('#posterDialog')).toBeHidden();
  await expect(go(page)).toHaveText('Done');
  await go(page).click();
  await nothingOpen(page);
  expect(await page.evaluate(() => Nav.path())).toBe('');
});

test('a PDF goes with it in one tap; the share question is written here', async ({ page }) => {
  await ready('Palwasha');
  await open(page, {});
  const pdf = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF',
  );
  const more = page.locator('.su-mo').first();
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), more.click()]);
  await picker.setFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(more).toHaveText('PDF');
  await expect(more).toHaveClass(/is-on/);
  expect((await setup()).files.pdf).toMatchObject({ has: true, on: true });
  await expect(go(page)).toHaveText('Done');
  await tab(page, 'Donors');
  const share = page.locator('.su-mo', { hasText: 'Share question' });
  await expect(share).not.toHaveClass(/is-on/);
  await share.click();
  await expect(page.locator('#suTitle')).toHaveText('Share question');
  await page.locator('#suText').fill('Can you share this in your groups, {name}?');
  await go(page).click();
  await expect(share).toHaveClass(/is-on/);
  expect((await setup()).texts.question).toBe('Can you share this in your groups, {name}?');
  await page.goBack();
  await nothingOpen(page);
});

test('Poster and files is one tap from every message, and Done comes back to it', async ({
  page,
}) => {
  await ready('Rabia');
  await open(page, {});
  await page.locator('.su-bub .su-msg').click();
  for (const [title, after] of [
    ['Group message', 'Donors'],
    ['Donor message', 'Volunteers'],
    ['Volunteer message', ''],
  ]) {
    await expect(page.locator('#suTop')).toContainText(title);
    await page.locator('#suWay .su-fi').click();
    await expect(page.locator('#posterDialog h2')).toHaveText('Poster and files');
    await expect(page.locator('.poster-extra[data-kind="pdf"]')).toBeVisible();
    await page.locator('#posterClose').click();
    await expect(page.locator('#posterDialog')).toBeHidden();
    await expect(page.locator('#suTop')).toContainText(title);
    if (after) await go(page).click();
  }
});

test('the volunteer message: Edit and Paste, nothing else', async ({ page }) => {
  await ready('Qasim');
  await open(page, {});
  await tab(page, 'Volunteers');
  await page.locator('.su-bub .su-msg').click();
  await expect(page.locator('#suTools .su-ti')).toHaveText(['Edit', 'Paste']);
  await page.locator('#suTools [data-k="edit"]').click();
  await page.locator('#suText').fill('Please put this in 3 groups. JazakAllah.');
  await go(page).click();
  await expect(page.locator('.su-bub .su-msg')).toContainText('Please put this in 3 groups.');
  expect((await setup()).texts.volunteers).toBe('Please put this in 3 groups. JazakAllah.');
});

test('Back leaves a long writing, and its late answer changes nothing', async ({ page }) => {
  const was = (await ready('Rameen')).texts.group;
  await open(page, { tools: 'group' });
  let late;
  await page.route('**/message-style', async (route) => {
    await new Promise((r) => (late = r));
    return route.fulfill({ json: { text: was.replace('He cannot pay', 'LATE WORDS') } });
  });
  await page.locator('#suTools [data-k="en"]').click();
  await expect(page.locator('#suTools [data-k="en"]')).toContainText('Writing…');
  await page.goBack();
  await expect(page.locator('#suPage')).toBeHidden(); // at once
  late();
  await page.waitForTimeout(500);
  expect((await setup()).texts.group).toBe(was);
  await page.evaluate(() => window.CaseSetup.open());
  await expect(go(page)).toHaveText('Done');
  await expect(page.locator('.su-bub .su-msg')).not.toContainText('LATE WORDS');
});

test('closed while a slow phone still makes the new case: every screen has it a moment later', async ({
  page,
}) => {
  await ready('Saad');
  await open(page, { fresh: true });
  await page.evaluate((t) => navigator.clipboard.writeText(t), story('Tooba', 31000));
  await page.route('**/case-setup', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 900));
    return route.continue();
  });
  await go(page).click();
  await expect(go(page)).toHaveText('Reading…');
  await page.goBack();
  await expect(page.locator('#suPage')).toBeHidden();
  await expect(page.locator('#ui2SetupCase .cl-name')).toHaveText('Tooba', { timeout: 15000 });
  await expect(page.locator('#groupPreview')).toContainText("Tooba's only hope");
});

test('a look that is older than the new case never brings the old case and its poster back', async ({
  page,
}) => {
  await ready('Rania');
  await open(page, { fresh: true });
  await page.evaluate((t) => navigator.clipboard.writeText(t), story('Zohan', 32000));
  let looks = 0;
  await page.route('**/case-setup', async (route) => {
    const post = route.request().method() === 'POST';
    if (post) await new Promise((r) => setTimeout(r, 900)); // still on its way
    const answer = await route.fetch();
    if (!post) looks += 1;
    if (!post) await new Promise((r) => setTimeout(r, 300));
    return route.fulfill({ response: answer });
  });
  await page.evaluate(() => dispatchEvent(new Event('poster-changed'))); // one look begins before the change
  await go(page).click();
  await expect(go(page)).toHaveText('Reading…');
  await page.evaluate(() => dispatchEvent(new Event('group-extras-changed')));
  await page.waitForTimeout(450);
  await page.evaluate(() => dispatchEvent(new Event('group-extras-changed'))); // and one in the middle of it
  await expect(go(page)).toHaveText('Add poster');
  await expect(page.locator('#suName')).toContainText('Zohan');
  await expect.poll(() => looks).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  await expect(go(page)).toHaveText('Add poster');
  await expect(page.locator('.su-bub .su-msg')).toContainText("Zohan's only hope");
});

test('the microphone: a phone that repeats the sentence writes it once', async ({ page }) => {
  await page.addInitScript(() => {
    window.webkitSpeechRecognition = window.SpeechRecognition = class {
      start() {
        window.mic = this;
      }
      stop() {
        this.onend?.();
      }
    };
  });
  await open(page, { fresh: true });
  await page.locator('.su-alt').click();
  await page.locator('#suMic').click();
  await expect(page.locator('#suTalk')).toHaveText('Listening… tap to stop');
  const say = (list) =>
    page.evaluate((l) => window.mic.onresult({ results: l.map((t) => [{ transcript: t }]) }), list);
  await say(['Umar', 'Umar beemar', 'Umar beemar hai', '50 hazar', '50 hazar chahiye']);
  await expect(page.locator('#suSay')).toHaveValue('Umar beemar hai 50 hazar chahiye');
  await page.locator('#suMic').click();
  await expect(page.locator('#suTalk')).toHaveText('Tap and talk');
  await expect(go(page)).toBeEnabled();
});

test.describe('computer', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test('the first donor DM shows the message by itself; a hidden side bar keeps Back and the name', async ({
    page,
  }) => {
    await ready('Uzair');
    await open(page);
    const yes = page.evaluate(() => window.CaseSetup.look());
    await expect(page.locator('#suTitle')).toHaveText('Donors get this');
    await expect(page.locator('.su-bub')).toHaveCount(1);
    await expect(page.locator('.su-bub .su-msg')).toContainText('Ali Bhai,');
    const middle = async (l) => {
      const b = await l.boundingBox();
      return b && Math.round(b.x + b.width / 2);
    };
    await expect.poll(() => middle(page.locator('.su-bub'))).toBe(await middle(go(page)));
    await page.keyboard.press('Escape');
    expect(await yes).toBe(false);
    await page.locator('#ui2RailHide').click();
    await page.evaluate(() => window.CaseSetup.open());
    await expect(page.locator('#suBack')).toBeVisible();
    await expect(page.locator('#suName')).toHaveText('Uzair');
    await page.locator('#suBack').click();
    await nothingOpen(page);
  });
});
