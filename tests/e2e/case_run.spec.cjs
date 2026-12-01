/* One page to run the whole case (/new). Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 401;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

async function open(page, width, height, hash = '#/case') {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new' + hash);
  await expect(page.locator('#casePage')).toBeVisible();
  await expect(page.locator('.cr-row')).toHaveCount(6);
}
const inView = async (page, locator) => {
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  expect(box, 'not on screen').not.toBeNull();
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
};

for (const [width, height] of [
  [320, 568],
  [360, 740],
  [375, 667],
  [390, 844],
  [844, 390],
  [1440, 900],
]) {
  test(`the case page shows the six rows and the three main buttons at ${width}x${height}`, async ({
    page,
  }) => {
    await open(page, width, height);
    await expect(page.locator('.cr-row .cr-name b')).toHaveText([
      'GiveLife Group',
      'GIKI 1',
      'GIKI 2',
      'Top Donors',
      'Volunteers',
      'Important Donors',
    ]);
    await expect(page.locator('#crNeedsSec')).toBeHidden(); // nothing needs you: no empty box
    /* every phone (even 320x568) and desktop: the whole page is on screen, nothing to scroll */
    expect(
      await page.locator('.cr-main').evaluate((e) => e.scrollHeight <= e.clientHeight + 1),
      'the page should not need scrolling',
    ).toBe(true);
    for (const id of ['#crSettings', '#crTools', '#crBack']) await inView(page, page.locator(id));
    await expect(page.locator('#casePage .cr-bar')).toBeHidden(); // no Start button: a row's switch starts it
    await expect(page.locator('.cr-row .cr-sw')).toHaveCount(6);
    for (const sw of await page.locator('.cr-row .cr-sw').all())
      await expect(sw).toHaveAttribute('aria-checked', 'false'); // nothing is on before you switch it on
    await expect(page.locator('#crPause')).toBeHidden(); // Pause all and Finish appear only while it runs
    await expect(page.locator('#crFinish')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await inView(page, page.locator('#crPrepare'));
  });
}

test('phone: Case opens from More (Notes took its tab), and Tools opens the existing tools and comes back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  const tabs = page.locator('#ui2Tabs .ui2-tab:visible');
  await expect(tabs.first()).toHaveText('Notes'); // owner's phone bar: Notes, Message, Donors, Chat, More
  await page.locator('#ui2Tabs .ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2Sheet .ui2-tile', { hasText: 'Case page' }).click();
  await expect(page.locator('#casePage')).toBeVisible();
  await page.locator('#crTools').click();
  await expect(page.locator('#crMenu .cr-tool-h')).toHaveText(['Daily', 'Messages', 'Setup']);
  await expect(page.locator('#crMenu .cr-tool')).toContainText([
    'Donors',
    'Message and send',
    'Chat',
    'Notes',
    'Reports',
    'Message versions and tests',
    'Case Writer',
    'Find groups',
  ]);
  await page.locator('#crMenu').getByRole('button', { name: 'Donors', exact: true }).click();
  await expect(page.locator('#donorsPage')).toBeVisible();
  await page.locator('#donorMainBottom').click();
  await expect(page.locator('#donorsPage')).toBeHidden();
  await expect(page.locator('#casePage')).toBeVisible(); // back exactly where you were
});

test('switching a row on asks once; Cancel starts nothing and the switch snaps back', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sw = page.locator('.cr-row[data-key="group"] .cr-sw');
  await sw.click();
  const sheet = page.locator('#caseSheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('#csTitle')).toHaveText('Start GiveLife Group?');
  await expect(sheet.locator('.cr-sum-row').first()).toContainText('45 min');
  await expect(sw).toHaveAttribute('aria-checked', 'true'); // stays on while it asks
  await expect(sheet.locator('#csFoot button')).toHaveText(['Cancel', 'Start sending']); // Start on the right
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  const view = await api(port, '/case-run');
  expect(view.status).toBe('idle');
  const jobs = await api(port, '/donor-delivery');
  expect(['Starting', 'Sending', 'Waiting']).not.toContain(jobs.state);
  expect((await api(port, '/auto-controls')).controls.group.on).toBe(false);
});

test('saving settings never starts sending, and Important stays off until people are chosen', async ({
  page,
}) => {
  await open(page, 390, 844);
  await page.locator('.cr-row[data-key="top"] .cr-name b').click();
  const sheet = page.locator('#caseSheet');
  await sheet.getByRole('button', { name: 'Settings', exact: true }).click();
  const gap = sheet.locator('input[type=number]').first();
  await gap.fill('4');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await page.locator('.cr-row[data-key="top"] .cr-name b').click();
  await sheet.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(sheet.locator('input[type=number]').first()).toHaveValue('4');
  await sheet.locator('#csFoot').getByRole('button', { name: 'Close' }).click();
  expect((await api(port, '/case-run')).status).toBe('idle');
  expect((await api(port, '/auto-controls')).controls.group.on).toBe(false);
  const imp = page.locator('.cr-row[data-key="important"] .cr-sw');
  await imp.click(); // Important cannot be switched on before people are chosen
  await expect(page.locator('#crSay')).toContainText('Select the Important donors first');
  await expect(sheet).toBeVisible(); // it opens the people list to choose from
  await expect(sheet.getByRole('button', { name: 'Back to settings' })).toBeVisible();
  await sheet.locator('#csFoot').getByRole('button', { name: 'Close' }).click();
  await expect(imp).toHaveAttribute('aria-checked', 'false');
  expect((await api(port, '/case-run')).status).toBe('idle');
});

for (const [key, title] of [
  ['giki1', 'GIKI 1'],
  ['giki2', 'GIKI 2'],
  ['top', 'Top Donors'],
]) {
  test(`${title} switch selects only its own sending row`, async ({ page }) => {
    await open(page, 390, 844);
    const request = page.waitForRequest(
      (r) =>
        r.url().endsWith('/case-run') &&
        r.method() === 'POST' &&
        r.postDataJSON().action === 'plan',
    );
    await page.locator(`.cr-row[data-key="${key}"] .cr-sw`).click();
    const plan = (await request).postDataJSON().plan;
    expect(
      Object.entries(plan)
        .filter(([, row]) => row.enabled)
        .map(([name]) => name),
    ).toEqual([key]);
    const sheet = page.locator('#caseSheet');
    await expect(sheet.locator('#csTitle')).toHaveText(`Start ${title}?`);
    await expect(sheet.locator('.cr-sub')).toContainText(`Mode: ${title} →`);
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    expect((await api(port, '/case-run')).status).toBe('idle');
    expect(['Starting', 'Sending', 'Waiting']).not.toContain(
      (await api(port, '/donor-delivery')).state,
    );
  });
}

test('each row has a small settings icon that opens its timing in one tap, and it hides while sending', async ({
  page,
}) => {
  await open(page, 390, 844);
  await expect(page.locator('.cr-row .cr-gear')).toHaveCount(6);
  const box = await page.locator('.cr-row[data-key="top"] .cr-gear').evaluate((e) => ({
    width: e.offsetWidth,
    height: e.offsetHeight,
  }));
  expect(box.width).toBeGreaterThanOrEqual(40);
  expect(box.height).toBeGreaterThanOrEqual(40);
  await page.getByRole('button', { name: 'Edit timing: Top Donors' }).click();
  const sheet = page.locator('#caseSheet');
  await expect(sheet.locator('.cr-seg-b[data-on="1"]')).toHaveText('Settings');
  const gap = sheet.locator('input[type=number]').first();
  await expect(gap).toBeVisible();
  const v0 = Number(await gap.inputValue());
  await sheet.getByRole('button', { name: /^More: Minutes between DMs/ }).click();
  await expect(gap).toHaveValue(String(Math.min(10, v0 + 1)));
  for (let i = 0; i < 12; i++)
    await sheet.getByRole('button', { name: /^Less: Minutes between DMs/ }).click();
  await expect(gap).toHaveValue('1'); // stops at the lowest allowed value
  await sheet.getByRole('button', { name: 'People', exact: false }).first().click();
  await expect(sheet.getByRole('button', { name: 'Back to settings' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Back to settings' }).click();
  await sheet.locator('#csFoot').getByRole('button', { name: 'Close' }).click();
  expect((await api(port, '/case-run')).status).toBe('idle'); // opening timing never starts anything
  // 320px phone: the row name stays on one line
  await page.setViewportSize({ width: 320, height: 568 });
  const names = page.locator('.cr-row .cr-name');
  for (let i = 0; i < 5; i++) expect((await names.nth(i).boundingBox()).height).toBeLessThan(50);
});

test('start one row, switch rows on and off on their own, pause all, resume and finish', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const sw = (key) => page.locator(`.cr-row[data-key="${key}"] .cr-sw`);
  const row = async (key) => (await api(port, '/case-run')).rows.find((r) => r.key === key);
  await sw('group').click();
  await page.getByRole('button', { name: 'Start sending' }).click();
  await expect(page.locator('#crPause')).toBeVisible();
  await expect(page.locator('#crResume')).toBeHidden();
  await expect(sw('group')).toHaveAttribute('aria-checked', 'true');
  expect((await api(port, '/auto-controls')).controls.group.on).toBe(true);

  /* each switch is its own control: the group row goes off and on, the case keeps running */
  await sw('group').click();
  await expect(sw('group')).toHaveAttribute('aria-checked', 'false');
  await expect.poll(async () => (await api(port, '/auto-controls')).controls.group.on).toBe(false);
  expect((await api(port, '/case-run')).status).toBe('running');
  await sw('group').click();
  await expect(sw('group')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await api(port, '/auto-controls')).controls.group.on).toBe(true);

  /* a row that was never approved asks first, says why when nobody is waiting, and snaps back */
  await sw('top').click();
  await expect(sheet).toContainText('No one is waiting in Top Donors.');
  await expect(sheet.getByRole('button', { name: 'Start sending' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sw('top')).toHaveAttribute('aria-checked', 'false');
  expect((await row('top')).state).toBe('off');

  await page.goto('/new'); // reopening the app while a case runs
  await expect(page.locator('#casePage')).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe('#/case');

  await page.locator('#crPause').click();
  await expect(page.locator('#crResume')).toHaveText('Resume all');
  await expect.poll(async () => (await api(port, '/case-run')).status).toBe('paused');
  await expect.poll(async () => (await api(port, '/auto-controls')).controls.group.on).toBe(false);
  await sw('group').click(); // switching one row on while paused runs only that row
  await expect(page.locator('#crPause')).toBeVisible();
  await expect.poll(async () => (await api(port, '/case-run')).status).toBe('running');
  await page.locator('#crPause').click();
  await page.locator('#crResume').click();
  await expect(page.locator('#crPause')).toBeVisible();
  expect((await api(port, '/case-run')).status).toBe('running');

  await page.locator('#crFinish').click();
  await expect(sheet).toContainText('Confirmed so far');
  expect((await api(port, '/case-run')).status).toBe('running'); // asking changes nothing
  await sheet.getByRole('button', { name: 'Finish case' }).click();
  await expect(page.locator('#crDone')).toBeVisible();
  await expect(page.locator('#crResume')).toBeHidden();
  await expect(page.locator('#crFinish')).toBeHidden();
  expect((await api(port, '/case-run')).status).toBe('finished');
  expect((await api(port, '/auto-controls')).controls.group.on).toBe(false);
});

test('Needs you: a payment claim is confirmed once with the amount the owner types', async ({
  page,
}) => {
  const claim = {
    id: 'pay:1',
    type: 'payment',
    title: 'Ali Raza says they donated',
    name: 'Ali Raza',
    text: 'Done bhai, sent 2000',
    actions: ['check_payment', 'not_paid'],
  };
  const seen = [];
  let view = null;
  await page.route('**/case-run', async (route) => {
    if (route.request().method() === 'POST') {
      seen.push(route.request().postDataJSON());
      view = { ...view, needs: [] };
      return route.fulfill({ json: view });
    }
    const real = await (await route.fetch()).json();
    view = view || { ...real, needs: [claim] };
    return route.fulfill({ json: view });
  });
  await open(page, 390, 844);
  await expect(page.locator('.cr-need')).toHaveCount(1);
  await expect(page.locator('#crNeedsN')).toHaveText('1');
  await page.getByRole('button', { name: 'Check payment' }).click();
  const sheet = page.locator('#caseSheet');
  await expect(sheet).toContainText('This is only a claim');
  await sheet.locator('input[type=number]').fill('2000');
  await sheet.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(sheet).toBeHidden();
  expect(seen).toEqual([{ action: 'need', id: 'pay:1', op: 'check_payment', amount: 2000 }]);
  await expect(page.locator('.cr-need')).toHaveCount(0);
  await expect(page.locator('#crNeedsSec')).toBeHidden();
});

test('one page controls the amount, the case and WhatsApp, and Tools reaches every other tool', async ({
  page,
}) => {
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  const settings = () => page.locator('#crSettings').click();
  /* the amount and the case live in Prepare case, step 1 (one place each): its own page */
  await page.locator('#crPrepare').click();
  await sheet.locator('.cr-srow[data-k="case"]').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Case');
  await sheet.locator('.cr-page').getByRole('button', { name: 'Change amount' }).click();
  await sheet.locator('input[type=number]').fill('19000');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect((await api(port, '/case-run')).case.left).toBe(19000);
  // Save goes back to the Case step, with the new amount
  await expect(sheet.locator('#csTitle')).toHaveText('Case');
  const step = sheet.locator('.cr-page');
  await expect(step.locator('.cr-li2-val').nth(1)).toHaveText('Rs. 19,000');
  await step.getByRole('button', { name: 'Switch or new case' }).click();
  await expect(sheet.locator('select option')).not.toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Start new case' })).toBeVisible();
  await sheet.locator('#csFoot').getByRole('button', { name: 'Close' }).click();
  await page.locator('#crTools').click();
  // other pages only: nothing here is also in Settings or Prepare case
  await expect(page.locator('#crMenu .cr-tool')).toHaveText([
    'Donors',
    'Message and send',
    'Chat',
    'Notes',
    'Thank donors',
    'Reports',
    'Message versions and tests',
    'Case Writer',
    'Volunteers',
    'Resume group messages',
    'Find groups',
  ]);
  await page.locator('#caseSheet #csFoot').getByRole('button', { name: 'Close' }).click();
  await page.locator('#crWa').click();
  await expect(page.locator('#whatsappDialog')).toBeVisible();
  await page.evaluate(() => document.getElementById('whatsappDialog').close());
  // every Settings line is there, nothing to look for elsewhere
  await settings();
  await expect(sheet.locator('.cr-li b')).toHaveText([
    'Sending hours',
    'Alerts on my WhatsApp',
    'WhatsApp',
    'Auto replies',
    'App settings',
  ]);
});

test('Prepare case is one list; a step opens on its own page with Back and its main action at the bottom', async ({
  page,
}) => {
  await open(page, 390, 844);
  await page.locator('#crPrepare').click();
  const sheet = page.locator('#caseSheet');
  const foot = sheet.locator('#csFoot');
  await expect(sheet.locator('.cr-srow b')).toHaveText([
    'Case',
    'Poster and files',
    'Group message',
    'Donor message',
    'Volunteer request',
  ]);
  await expect(sheet.locator('.cr-prep-top')).toContainText(/^\d of 4 ready · /);
  await sheet.locator('.cr-srow[data-k="group"]').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Group message');
  const step = sheet.locator('.cr-page');
  const text = step.locator('textarea').first();
  await expect(text).not.toHaveValue('');
  // the message reads like WhatsApp (bold shown, no * marks) and is not a box to type in until you tap it
  const read = step.locator('.cr-read');
  await expect(read).toBeVisible();
  await expect(read.locator('strong').first()).toBeVisible();
  await expect(read).not.toContainText('*');
  await expect(text).toBeHidden();
  const save = step.getByRole('button', { name: 'Save base', exact: true });
  await expect(save).toBeDisabled(); // nothing changed, nothing to save (it stays in its place)
  // the label says where the message goes; ‹ › reads the versions the app wrote from it, in the same place
  await expect(step.locator('.cr-text-label').first()).toHaveText('Goes to Main screen');
  const next = step.getByRole('button', { name: 'Next version' });
  if (await next.isVisible()) {
    await next.click();
    await expect(step.locator('.cr-text-label').first()).toHaveText('Version 1');
    await expect(step.locator('.cr-count')).toHaveText(/^1 of \d+$/);
    await expect(text).toBeHidden();
    await step.getByRole('button', { name: 'Previous version' }).click();
    await expect(step.locator('.cr-text-label').first()).toHaveText('Goes to Main screen');
  }
  // the message's own steps: 1 Write is done, 2 Test is now, and the big button sends the test
  await expect(sheet.locator('.cr-pstep[data-k="test"]')).toHaveAttribute('data-s', 'now');
  await foot.getByRole('button', { name: 'Send 3 tests to the Test group' }).click();
  await expect(step.locator('[role=status]')).toContainText('Sent 3 to your Test group', {
    timeout: 20000,
  });
  // tap the message (or the pen) to edit: a change shows Save and the header says so; undoing it hides Save
  await step.getByRole('button', { name: 'Edit message' }).click();
  await expect(step.locator('.cr-text-label').first()).toHaveText('Editing');
  const saved = await text.inputValue();
  await text.fill(saved + ' Thank you.');
  // Done closes the editor (it does not save): Save base is ready, the line says Not saved
  await step.getByRole('button', { name: 'Done editing' }).click();
  await expect(save).toBeEnabled();
  await expect(step.locator('.cr-text-label').first()).toHaveText('Not saved');
  // Undo takes the typing back: nothing to save
  await step.getByRole('button', { name: 'Undo the last change' }).click();
  await expect(save).toBeDisabled();
  // Looks right, at the bottom: it goes on to the next step (the Donor message); the list shows this one ready
  // tested: 2 Test is done, and Looks right is the big button
  await expect(sheet.locator('.cr-pstep[data-k="test"]')).toHaveAttribute('data-s', 'ok');
  await foot.getByRole('button', { name: /^Looks right/ }).click();
  // the owner's message rules may speak first; a second tap keeps the message
  await expect(async () => {
    const anyway = sheet.getByRole('button', { name: 'Looks right anyway' });
    if (await anyway.isVisible()) await anyway.click();
    await expect(sheet.locator('#csTitle')).toHaveText('Donor message', { timeout: 1500 });
  }).toPass({ timeout: 20000 });
  await foot.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
  await expect(sheet.locator('.cr-srow[data-k="group"]')).toHaveAttribute('data-s', 'ok');
  expect((await api(port, '/case-run')).checks.group).toBe('ok');
  await sheet.locator('.cr-srow[data-k="group"]').click();
  await expect(foot.getByRole('button', { name: 'Next' })).toBeVisible(); // done: the big button goes on
  await foot.getByRole('button', { name: 'Back' }).click();
  // the volunteers' message: Finish saves it and goes back to the list (Back alone never saves)
  await sheet.locator('.cr-srow[data-k="volunteers"]').click();
  const vol = sheet.locator('.cr-page textarea');
  await expect(vol).toHaveAttribute('placeholder', /share this case/);
  await vol.fill('Please share this case in your groups.');
  await foot.getByRole('button', { name: /^Finish/ }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case');
  await expect(sheet.locator('.cr-srow[data-k="volunteers"]')).toHaveAttribute('data-s', 'ok');
  expect((await api(port, '/volunteers')).message).toBe('Please share this case in your groups.');
  const before = (await api(port, '/case-run')).status;
  expect(['idle', 'finished']).toContain(before); // preparing never starts sending
  expect(['Starting', 'Sending', 'Waiting']).not.toContain(
    (await api(port, '/donor-delivery')).state,
  );
});

test('GiveLife Group shows ON when the main page Auto is ON, and its switch turns that Auto OFF', async ({
  page,
}) => {
  await api(port, '/autopilot', { on: false });
  await api(port, '/cases', { action: 'new', name: 'Live mirror case', left: 30000 }); // an idle case (earlier tests finished theirs)
  await open(page, 390, 740);
  const row = page.locator('.cr-row[data-key="group"]');
  const sw = row.locator('.cr-sw');
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(row.locator('.cr-live-line')).toHaveCount(0);
  // The owner switches Auto ON on the main page: the open Case page follows (it refreshes every few seconds).
  await api(port, '/autopilot', { on: true });
  await expect(sw).toHaveAttribute('aria-checked', 'true', { timeout: 8000 });
  await expect(row.locator('.cr-live-line')).toContainText('main page');
  // Other rows are not touched.
  await expect(page.locator('.cr-row[data-key="top"] .cr-sw')).toHaveAttribute(
    'aria-checked',
    'false',
  );
  // Switching it OFF here switches the real Auto OFF (it overwrites).
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect.poll(async () => (await api(port, '/autopilot')).on).toBe(false);
  await expect(row.locator('.cr-live-line')).toHaveCount(0);
});

/* Top Donors / Important Donors: the Start question also offers PDF and Video (the files saved for the groups). */
const PDF =
  'data:application/pdf;base64,' +
  Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 120)]).toString('base64');
const MP4 =
  'data:video/mp4;base64,' +
  Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(300)]).toString(
    'base64',
  );

test('Top Donors start question: PDF and Video ticks are disabled with no file, then tick-able once added; the group row has none', async ({
  page,
}) => {
  await api(port, '/cases', { action: 'new', name: 'Extras case', left: 30000 });
  await api(port, '/group-extras', { action: 'remove', kind: 'pdf' });
  await api(port, '/group-extras', { action: 'remove', kind: 'video' });
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  await page.locator('.cr-row[data-key="top"] .cr-sw').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Start Top Donors?');
  await expect(sheet.locator('.cr-extras-label')).toHaveText('Also send:');
  await expect(sheet.locator('#crX-pdf')).toBeDisabled();
  await expect(sheet.locator('#crX-video')).toBeDisabled();
  await expect(sheet.locator('.cr-extras-note')).toContainText('add it in Poster');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  // with files saved for the groups, the same two ticks can be set (nothing is sent by ticking)
  await api(port, '/group-extras', { action: 'add', kind: 'pdf', data: PDF, name: 'report.pdf' });
  await api(port, '/group-extras', { action: 'add', kind: 'video', data: MP4, name: 'clip.mp4' });
  await page.locator('.cr-row[data-key="top"] .cr-sw').click();
  await expect(sheet.locator('#crX-pdf')).toBeEnabled();
  await expect(sheet.locator('#crX-pdf')).not.toBeChecked();
  await sheet.locator('#crX-pdf').check();
  await sheet.locator('#crX-video').check();
  await expect(sheet.locator('#crX-pdf')).toBeChecked();
  await expect(sheet.locator('#crX-video')).toBeChecked();
  await sheet.locator('#crX-video').uncheck(); // PDF only
  await expect(sheet.locator('#crX-video')).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  expect((await api(port, '/case-run')).status).toBe('idle'); // ticking never starts anything
  await page.locator('.cr-row[data-key="group"] .cr-sw').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Start GiveLife Group?');
  await expect(sheet.locator('.cr-extras')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
});

for (const width of [280, 320, 360, 412])
  test(`Top Donors start question at ${width}px: the PDF / Video ticks fit inside the sheet with 44px targets`, async ({
    page,
  }) => {
    await api(port, '/cases', { action: 'new', name: 'Extras width ' + width, left: 30000 });
    await api(port, '/group-extras', { action: 'add', kind: 'pdf', data: PDF, name: 'report.pdf' });
    await api(port, '/group-extras', { action: 'add', kind: 'video', data: MP4, name: 'clip.mp4' });
    await open(page, width, 740);
    await page.locator('.cr-row[data-key="top"] .cr-sw').click();
    const sheet = page.locator('#caseSheet');
    await expect(sheet.locator('#crX-pdf')).toBeVisible();
    const m = await page.evaluate(() => {
      const r = (e) => e.getBoundingClientRect();
      const dlg = r(document.getElementById('caseSheet'));
      return {
        dlg,
        chips: [...document.querySelectorAll('#caseSheet .cr-xi')].map(r),
        sw: document.documentElement.scrollWidth,
        w: innerWidth,
      };
    });
    expect(m.sw).toBeLessThanOrEqual(m.w + 1);
    for (const c of m.chips) {
      expect(c.height).toBeGreaterThanOrEqual(43);
      expect(c.x).toBeGreaterThanOrEqual(m.dlg.x - 1);
      expect(c.x + c.width).toBeLessThanOrEqual(m.dlg.x + m.dlg.width + 1);
    }
    await sheet.getByRole('button', { name: 'Cancel' }).click();
  });

test('Settings: sending hours and WhatsApp alerts change with one tap each, and the tap answers', async ({
  page,
}) => {
  await api(port, '/cases', { action: 'new', name: 'Hours and alerts', left: 30000 });
  try {
    await open(page, 390, 844);
    const sheet = page.locator('#caseSheet');
    await page.locator('#crSettings').click();
    const hours = sheet.locator('.cr-li', { hasText: 'Sending hours' });
    await expect(hours.locator('.cr-cnt')).toHaveText('Any time'); // the fake preview sends at any hour
    await hours.getByRole('button', { name: 'Change' }).click();
    await expect(sheet.locator('#csTitle')).toHaveText('Sending hours');
    await expect(sheet.getByRole('button', { name: /^✓ Any time/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await sheet.getByRole('button', { name: /^Team hours/ }).click();
    await expect(sheet.getByRole('button', { name: '✓ Saved' })).toBeVisible();
    await expect(sheet.locator('#csTitle')).toHaveText('Settings'); // back, showing the new choice
    await expect(hours.locator('.cr-cnt')).toHaveText('Team hours');
    expect((await api(port, '/case-run')).settings.hours).toBe('team');
    const alerts = sheet.locator('.cr-li', { hasText: 'Alerts on my WhatsApp' });
    await expect(alerts.locator('.cr-cnt')).toHaveText('Off');
    await alerts.getByRole('button', { name: 'Turn on' }).click();
    await expect(alerts.locator('.cr-cnt')).toHaveText('On');
    expect((await api(port, '/case-run')).settings.alerts).toBe(true);
  } finally {
    // the other specs run at any hour
    await api(port, '/case-run', { action: 'settings', settings: { hours: 'any', alerts: false } });
  }
});

test('the top line says what is happening and Prepare says what is missing', async ({ page }) => {
  /* what the server says is shaped here, so each state can be shown in turn */
  let shape = (d) => d;
  await page.route('**/case-run', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    await route.fulfill({ response: res, json: shape(await res.json()) });
  });
  const checks = (c) => (shape = (d) => ({ ...d, checks: { ...d.checks, ...c } }));
  checks({ case: 'ok', poster: 'check', group: 'check', donor: 'check' });
  await open(page, 390, 844);
  const why = page.locator('.cr-prep-row .cr-prep-why');
  await expect(why).toHaveText('Poster missing');
  await expect(page.locator('#crPrepare')).toHaveText('Open');
  for (const [c, words] of [
    [{ case: 'ok', poster: 'ok', group: 'check', donor: 'again' }, 'Check the 2 messages'],
    [{ case: 'ok', poster: 'ok', group: 'ok', donor: 'check' }, 'Check the donor message'],
    [{ case: 'check', poster: 'ok', group: 'ok', donor: 'ok' }, 'Set the amount left'],
  ]) {
    checks(c);
    await expect(why).toHaveText(words, { timeout: 8000 });
  }
  checks({ case: 'ok', poster: 'ok', group: 'ok', donor: 'ok' });
  await expect(why).toHaveCount(0, { timeout: 8000 }); // ready: nothing to say
  await expect(page.locator('#crWa .cr-state')).toHaveCount(0); // nothing runs: just "WhatsApp"
  // outside the sending hours: the words say when it starts again, and the waiting row stays ON
  shape = (d) => ({
    ...d,
    rows: d.rows.map((r) => (r.key === 'top' ? { ...r, state: 'night' } : r)),
    status: 'running',
    night: true,
    opens_at: '6:00 PM',
    needs: [],
  });
  await expect(page.locator('#crWa .cr-state')).toHaveText('· Resumes at 6:00 PM', {
    timeout: 8000,
  });
  await expect(page.locator('.cr-row[data-key="top"] .cr-sw')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  shape = (d) => ({ ...d, status: 'paused' });
  await expect(page.locator('#crWa .cr-state')).toHaveText('· Paused', { timeout: 8000 });
  await page.unroute('**/case-run');
});

test('the poster row opens the poster screen, and closing it comes back to Prepare case (never Settings)', async ({
  page,
}) => {
  await open(page, 390, 844);
  await page.locator('#crPrepare').click();
  const sheet = page.locator('#caseSheet');
  await expect(sheet.locator('.cr-srow .cr-stepno')).toHaveCount(5);
  await expect(sheet.locator('.cr-prep-detail').first()).not.toBeEmpty(); // the case line says what is there
  await sheet.locator('.cr-srow[data-k="poster"]').click();
  await expect(page.locator('#posterDialog')).toBeVisible();
  await page.locator('#posterClose').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case'); // back to the list by itself
  await expect(page.locator('#set')).toBeHidden();
  await expect(page.locator('#casePage')).toBeVisible();
  // a very slow connection: Done still brings the list back at once (it never waits for the answer)
  let hold = true;
  await page.route(/\/case-run(\?|$)/, async (route) => {
    if (route.request().method() === 'GET')
      while (hold) await new Promise((r) => setTimeout(r, 100));
    await route.continue().catch(() => {}); // a request released after the test let go of it
  });
  await sheet.locator('.cr-srow[data-k="poster"]').click();
  await expect(page.locator('#posterDialog')).toBeVisible();
  await page.locator('#posterClose').click();
  await expect(sheet.locator('#csTitle')).toHaveText('Prepare case', { timeout: 3000 });
  await expect(sheet.locator('.cr-srow')).toHaveCount(5);
  hold = false;
  await page.unroute(/\/case-run(\?|$)/);
  await sheet
    .locator('#csFoot')
    .getByRole('button', { name: /^(Close|Done)$/ })
    .click();
});

test('Case step is one row each; the share question and Build message are inside the donor step', async ({
  page,
}) => {
  test.setTimeout(60000);
  await open(page, 390, 844);
  await page.locator('#crPrepare').click();
  const sheet = page.locator('#caseSheet');
  await sheet.locator('.cr-srow[data-k="case"]').click();
  const step = sheet.locator('.cr-page');
  await expect(step.locator('.cr-li2-name')).toHaveText(['Case', 'Amount left', 'Payment']);
  await expect(step.locator('.cr-li2-val').nth(1)).toHaveText(/^Rs\. [\d,]+$/);
  await expect(step.locator('textarea')).toHaveCount(0); // the case facts moved to the donor message
  await sheet.locator('#csFoot').getByRole('button', { name: 'Back' }).click();
  await sheet.locator('.cr-srow[data-k="donor"]').click();
  const donor = sheet.locator('.cr-page');
  const main = donor.getByLabel('Donor message', { exact: true });
  await expect(main).not.toHaveAttribute('placeholder', 'Loading…');
  // the share question saves from its own label, and only once it is changed
  // the share question is one row (its words) until tapped; then the box opens
  await donor.getByRole('button', { name: 'Change the share question' }).click();
  const ask = donor.getByLabel('Share question (GIKI)');
  const askSave = donor.locator('.cr-sec').nth(1).getByRole('button', { name: 'Save' });
  await expect(askSave).toBeHidden();
  await ask.fill('{name}, are you from GIKI? Please share this.');
  await askSave.click();
  await expect(askSave).toBeHidden();
  expect((await api(port, '/donor-messages')).follow_up).toBe(
    '{name}, are you from GIKI? Please share this.',
  );
  // the empty facts box became Build message (short questions, it builds itself): one tinted row in More
  await expect(donor.locator('.cr-fold')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Build message' }).click(); // in the bottom row: Build · Test · Back
  await expect(sheet.locator('#csTitle')).toHaveText('Build message');
  await expect(sheet.locator('.mb-line[data-key="amount"]')).toContainText('💰'); // the donor message format
  await sheet.locator('#csFoot').getByRole('button', { name: 'Back' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Donor message');
});

test('opened before the first answer: rows by name, no buttons, never blank; a slow answer gets a note', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  let hold = true; // the server does not answer yet (the live server can be slow)
  await page.route(/\/case-run(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    while (hold) await new Promise((r) => setTimeout(r, 100));
    await route.continue();
  });
  await page.goto('/new');
  await page.waitForFunction(() => window.CaseRun && typeof Nav !== 'undefined');
  await page.evaluate(() => window.CaseRun.open());
  await expect(page.locator('#casePage')).toBeVisible();
  await expect(page.locator('#crWa')).toHaveText('Loading…');
  await expect(page.locator('#crRows .cr-row-wait b')).toHaveText([
    'GiveLife Group',
    'GIKI 1',
    'GIKI 2',
    'Top Donors',
    'Volunteers',
    'Important Donors',
  ]);
  await expect(page.locator('#casePage .cr-bar')).toBeHidden(); // no Resume / Pause / Finish yet
  // no answer for 12 s: a plain note, and it asks again by itself
  await expect(page.locator('#crSay')).toHaveText('Still loading. It keeps trying by itself.', {
    timeout: 16000,
  });
  hold = false;
  await expect(page.locator('.cr-row')).toHaveCount(6, { timeout: 15000 });
  await expect(page.locator('#crSay')).toBeEmpty();
  await expect(page.locator('#crWa')).toContainText('WhatsApp');
});

test('the next visit shows the last saved page at once on a slow connection, and updates by itself', async ({
  page,
}) => {
  test.setTimeout(60000);
  await open(page, 390, 844); // a first visit: the answer is kept on this phone
  await expect(page.locator('.cr-row')).toHaveCount(6);
  let hold = true;
  await page.route(/\/case-run(\?|$)/, async (route) => {
    if (route.request().method() === 'GET')
      while (hold) await new Promise((r) => setTimeout(r, 100));
    await route.continue().catch(() => {}); // a request released after the test let go of it
  });
  await page.reload();
  // at once: the real rows and the Prepare line, no "Loading…"; what sends rests meanwhile
  await expect(page.locator('#casePage')).toBeVisible({ timeout: 4000 });
  await expect(page.locator('.cr-row')).toHaveCount(6);
  await expect(page.locator('#crWa')).toContainText('Updating…');
  await expect(page.locator('#casePage')).toHaveAttribute('data-stale', '1');
  hold = false;
  await expect(page.locator('#casePage')).toHaveAttribute('data-stale', '0', { timeout: 15000 });
  await expect(page.locator('#crWa')).not.toContainText('Updating…');
  await page.unroute(/\/case-run(\?|$)/);
});

test('a saved case can be deleted with two taps, is kept as a backup, and restores', async ({
  page,
}) => {
  await api(port, '/cases', { action: 'new', name: 'To delete', left: 1000 });
  await api(port, '/cases', { action: 'new', name: 'Keeper', left: 2000 }); // "To delete" is saved
  await open(page, 390, 844);
  const sheet = page.locator('#caseSheet');
  await page.locator('#crPrepare').click();
  await sheet.locator('.cr-srow[data-k="case"]').click();
  await sheet.locator('.cr-page').getByRole('button', { name: 'Switch or new case' }).click();
  const del = sheet.getByRole('button', { name: 'Delete this case' });
  await expect(del).toBeDisabled(); // the open case cannot be deleted
  await sheet.locator('select').selectOption({ label: 'To delete' });
  await expect(del).toBeEnabled();
  await del.click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet.locator('.cr-done-note')).toHaveText(
    '✓ Deleted "To delete". It is kept as a backup.',
  );
  await expect(sheet.locator('select option', { hasText: 'To delete' })).toHaveCount(0);
  const backup = sheet.locator('.cr-li', { hasText: 'To delete' });
  await expect(backup).toBeVisible();
  await backup.getByRole('button', { name: 'Restore' }).click();
  await expect(sheet.locator('.cr-done-note')).toContainText('✓ Restored "To delete"');
  await expect(sheet.locator('select option', { hasText: 'To delete' })).toHaveCount(1);
  expect((await api(port, '/cases')).deleted).toEqual([]);
});
