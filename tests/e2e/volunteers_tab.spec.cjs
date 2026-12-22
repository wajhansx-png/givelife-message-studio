/* Volunteers tab (owner, 2026-12-20): a simple list like the others (same rows), plus one option, "Uni name", shown in
   front of the person's name on phone and computer. A Uni name puts the person on the tab, a blank takes them off.
   Search works on it. No bulk DM from it. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2991;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const rows = (page) => page.locator('#donorRows .donor-row');
async function open(page, tab, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/' + tab);
  await expect(page.locator('#donorsPage')).toHaveJSProperty('open', true);
  await page.waitForTimeout(600);
}
const names = (page) => rows(page).locator('.donor-name').allInnerTexts();
const server_vols = async () =>
  (await api(port, '/donors?tab=volunteers')).items.map((d) => d.name);
async function search(page, text, phone) {
  if (phone) {
    const open = await page.evaluate(() =>
      document.querySelector('.donor-shell').hasAttribute('data-ui2-search'),
    );
    if (!open) await page.locator('#dpSearch').tap();
  }
  await page.locator('#donorSearch').fill(text);
  await page.waitForTimeout(400);
}

for (const [label, width, height, phone] of [
  ['phone', 390, 800, true],
  ['computer', 1440, 900, false],
])
  test(`${label}: a Uni name shows in front of the name, puts the person on Volunteers, search finds it, blank removes it`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    const who = 'Uni' + label;
    await api(port, '/donors', { action: 'add', name: who + ' Person', phone: '' });
    await open(page, 'all', width, height);
    // an empty Volunteers tab to begin with
    await page.goto('/new#/donors/volunteers');
    await page.waitForTimeout(500);
    expect(await server_vols()).not.toContain(who + ' Person');
    // set the Uni name from the name menu
    await page.goto('/new#/donors/all');
    await expect(rows(page).first()).toBeVisible();
    await search(page, who, phone);
    const row = rows(page).filter({ hasText: who + ' Person' });
    await expect(row).toHaveCount(1);
    await row.locator('.donor-name').click();
    if (phone) await page.locator('.dp-sheet .dp-acc summary', { hasText: 'Uni name' }).click();
    else await page.locator('.donor-more[open] .donor-menu-edit-toggle').click();
    const box = page.locator('.donor-more[open] input[name="donor_uni"]');
    await expect(box).toBeVisible();
    await box.fill('LUMS');
    await page.locator('.donor-more[open] .donor-uni-box .donor-normal-save').click();
    // the Uni name is in front of the name (read from the page, not from a guess)
    await expect(row.locator('.donor-name')).toHaveAttribute('data-uni', 'LUMS');
    await expect(row.locator('.donor-name > .donor-uni')).toHaveText('LUMS');
    const first = await row
      .locator('.donor-name')
      .evaluate((e) => e.firstElementChild?.classList.contains('donor-uni')); // in front, before the name
    expect(first).toBe(true);
    await expect.poll(server_vols).toContain(who + ' Person');
    // it is on the Volunteers tab, and search works there (by name and by Uni)
    await page.goto('/new#/donors/volunteers');
    await expect(rows(page).first()).toBeVisible();
    await expect(page.locator('#donorVolunteers')).toBeHidden(); // the old screen is not used here
    await expect(rows(page).filter({ hasText: who + ' Person' })).toHaveCount(1);
    await search(page, 'lums', phone);
    await expect(rows(page).filter({ hasText: who + ' Person' })).toHaveCount(1);
    await search(page, who.toLowerCase(), phone);
    await expect(rows(page)).toHaveCount(1);
    await search(page, 'zzzqq', phone);
    await expect(rows(page)).toHaveCount(0);
    await search(page, '', phone);
    // a blank Uni name takes the person off the tab and the tag off the name
    await rows(page)
      .filter({ hasText: who + ' Person' })
      .locator('.donor-name')
      .click();
    if (phone) await page.locator('.dp-sheet .dp-acc summary', { hasText: 'Uni name' }).click();
    else await page.locator('.donor-more[open] .donor-menu-edit-toggle').click();
    await page.locator('.donor-more[open] input[name="donor_uni"]').fill('');
    await page.locator('.donor-more[open] .donor-uni-box .donor-normal-save').click();
    await expect.poll(server_vols).not.toContain(who + ' Person');
    await expect(rows(page).filter({ hasText: who + ' Person' })).toHaveCount(0);
    await ctx.close();
  });

test('Add on the Volunteers tab adds a volunteer; the bulk DM button is off there', async ({
  page,
}) => {
  await open(page, 'volunteers', 1440, 900);
  await page.evaluate(() => document.getElementById('donorAdd').click());
  await expect(page.locator('#donorAddForm').locator('..').locator('h2')).toHaveText(
    'Add volunteer',
  );
  await page.locator('#donorNewName').fill('Added Volunteer One');
  await page.locator('#donorAddSave').click();
  await expect(rows(page).filter({ hasText: 'Added Volunteer One' })).toHaveCount(1);
  await expect.poll(server_vols).toContain('Added Volunteer One');
  // not a donor-tab add: the same dialog says "Add donor" on All
  await page.goto('/new#/donors/all');
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('donorAdd').click());
  await expect(page.locator('#donorAddForm').locator('..').locator('h2')).toHaveText('Add donor');
  await page.locator('#donorAddCancel').click();
  // no bulk DM from the Volunteers list: the button names it and is disabled (it must never fall back to "DM Important")
  await page.goto('/new#/donors/volunteers');
  await page.waitForTimeout(400);
  await expect(page.locator('#donorSendImportant')).toBeDisabled();
  await expect(page.locator('#donorSendImportant')).toHaveText('DM Volunteers');
});

for (const [label, width, height, phone] of [
  ['phone', 390, 800, true],
  ['computer', 1440, 900, false],
])
  test(`${label}: Move to Volunteers from the All tab, and Remove from Volunteers`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    const who = 'Move' + label;
    await api(port, '/donors', { action: 'add', name: who + ' Person', phone: '' });
    await open(page, 'all', width, height);
    await expect(rows(page).first()).toBeVisible();
    await search(page, who, phone);
    const row = rows(page).filter({ hasText: who + ' Person' });
    await expect(row).toHaveCount(1);
    await row.locator('.donor-name').click();
    if (phone) await page.locator('.dp-sheet .dp-switch-row', { hasText: 'Volunteer' }).click();
    else await page.locator('.donor-more[open] .donor-menu-volunteer').click();
    await expect.poll(server_vols).toContain(who + ' Person');
    // no Uni name was needed, and the person is still in All
    await expect(row).toHaveCount(1);
    await page.goto('/new#/donors/volunteers');
    await expect(rows(page).filter({ hasText: who + ' Person' })).toHaveCount(1);
    // take them off again from the Volunteers tab itself (a tap right after a sheet closes is ignored by design)
    await page.waitForTimeout(700);
    await rows(page)
      .filter({ hasText: who + ' Person' })
      .locator('.donor-name')
      .click();
    if (phone) await page.locator('.dp-sheet .dp-switch-row', { hasText: 'Volunteer' }).click();
    else
      await expect(page.locator('.donor-more[open] .donor-menu-volunteer')).toHaveText(
        'Remove from Volunteers',
      );
    if (!phone) await page.locator('.donor-more[open] .donor-menu-volunteer').click();
    await expect.poll(server_vols).not.toContain(who + ' Person');
    await expect(rows(page).filter({ hasText: who + ' Person' })).toHaveCount(0);
    await ctx.close();
  });

test('server: Uni name rules', async () => {
  const added = await api(port, '/donors', { action: 'add', name: 'Rule Person', phone: '' });
  const id = added.donor.id;
  const set = (body) => api(port, '/donors', { action: 'update', id, ...body });
  let r = await set({ uni: '  FAST   Lahore ' });
  expect(r.donor.uni).toBe('FAST Lahore'); // tidy spaces
  expect(r.donor.volunteer).toBe(true); // a Uni name puts the person on the tab
  r = await set({ uni: 'x'.repeat(41) });
  expect(r.error || r.reply || '').toMatch(/40/);
  r = await set({ uni: '' });
  expect(r.donor.uni).toBe('');
  expect(r.donor.volunteer).toBe(false); // blank takes them off
  expect((await api(port, '/donors?tab=volunteers')).items.map((d) => d.id)).not.toContain(id);
  // other tabs still list the person (a volunteer is still a donor)
  expect((await api(port, '/donors?tab=all')).items.map((d) => d.id)).toContain(id);
});
