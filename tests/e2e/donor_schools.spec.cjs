/* Donors: separate Giki, Fast and LSE (Lahore School of Economics) tabs (owner, 2026-12-10: "for fastians gikians make
   separate tabs like Top, and add exact matching people"). A donor is in the tab when the whole word Giki / Fast / LSE
   (or Gikian / Fastian) is in the name:
   "Haris Giki 1500" yes, "Breakfast Club" no. Fake WhatsApp / no real sending. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1414;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await startOwnServer(port);
  const people = [
    ['Haris Giki 1500', '923001110001'],
    ['Muarij Donor Giki', '923001110002'],
    ['GIKIAN Bilal', '923001110003'],
    ['Sara Fast', '923001110004'],
    ['Ali Fastian', '923001110005'],
    ['Breakfast Club', '923001110006'],
    ['Fasting Zain', '923001110007'],
    ['Ahmad Plain', '923001110008'],
    ['Zara LSE 2000', '923001110009'],
    ['Umar lse', '923001110010'],
    ['Else Where', '923001110011'],
    ['Falsely Named', '923001110012'],
    ['Sara Lahore School of Economics', '923001110013'], // the whole name of LSE counts too
    ['Lahore School Only', '923001110014'], // "Lahore School" alone is not LSE
  ];
  for (const [name, phone] of people) await api(port, '/donors', { action: 'add', name, phone });
});
test.afterAll(() => server?.kill());

test('the server lists exactly the whole-word matches, and counts them', async () => {
  const giki = await api(port, '/donors?tab=giki');
  expect(giki.items.map((d) => d.name).sort()).toEqual(
    ['GIKIAN Bilal', 'Haris Giki 1500', 'Muarij Donor Giki'].sort(),
  );
  const fast = await api(port, '/donors?tab=fast');
  expect(fast.items.map((d) => d.name).sort()).toEqual(['Ali Fastian', 'Sara Fast'].sort());
  expect(giki.counts.giki).toBe(3);
  expect(giki.counts.fast).toBe(2);
  const lse = await api(port, '/donors?tab=lse'); // LSE = Lahore School of Economics: the whole word only
  expect(lse.items.map((d) => d.name).sort()).toEqual(
    ['Sara Lahore School of Economics', 'Umar lse', 'Zara LSE 2000'].sort(),
  );
  expect(lse.counts.lse).toBe(3);
  const all = await api(port, '/donors?tab=all');
  for (const n of [
    'Breakfast Club',
    'Fasting Zain',
    'Ahmad Plain',
    'Else Where',
    'Falsely Named',
    'Lahore School Only',
  ])
    expect(all.items.find((d) => d.name === n).school, n).toBe('');
});

for (const [w, h] of [
  [320, 640],
  [412, 891],
  [1280, 720],
])
  test(`donors ${w}x${h}: Giki and Fast tabs next to Top, with counts, showing only the matching people`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new#/donors/all');
    const tabs = page.locator('#donorsPage .donor-tabs');
    await expect(tabs.locator('[data-tab="giki"]')).toHaveCount(1);
    const order = await tabs
      .locator('[role="tab"]')
      .evaluateAll((els) => els.map((e) => e.dataset.tab));
    expect(order.indexOf('giki')).toBe(order.indexOf('top') + 1); // right after Top
    expect(order.indexOf('fast')).toBe(order.indexOf('top') + 2);
    expect(order.indexOf('lse')).toBe(order.indexOf('top') + 3);
    await expect(tabs.locator('[data-tab="giki"] .tab-count')).toHaveText('3');
    await expect(tabs.locator('[data-tab="fast"] .tab-count')).toHaveText('2');
    await expect(tabs.locator('[data-tab="lse"] .tab-count')).toHaveText('3');
    await tabs.locator('[data-tab="giki"]').scrollIntoViewIfNeeded();
    const b = await tabs.locator('[data-tab="giki"]').boundingBox();
    expect(b.height, 'easy to hit').toBeGreaterThanOrEqual(40);
    await tabs.locator('[data-tab="giki"]').click();
    await expect(page).toHaveURL(/#\/donors\/giki$/);
    const names = () =>
      page
        .locator('#donorRows .donor-name')
        .evaluateAll((els) => els.map((e) => e.textContent.trim()));
    await expect.poll(async () => (await names()).length).toBe(3);
    expect((await names()).sort()).toEqual([
      'GIKIAN Bilal',
      'Haris Giki 1500',
      'Muarij Donor Giki',
    ]);
    await expect(tabs.locator('[data-tab="giki"]')).toHaveAttribute('aria-selected', 'true');
    await tabs.locator('[data-tab="fast"]').scrollIntoViewIfNeeded();
    await tabs.locator('[data-tab="fast"]').click();
    await expect.poll(async () => (await names()).length).toBe(2);
    expect((await names()).sort()).toEqual(['Ali Fastian', 'Sara Fast']);
    await tabs.locator('[data-tab="lse"]').scrollIntoViewIfNeeded();
    await tabs.locator('[data-tab="lse"]').click();
    await expect.poll(async () => (await names()).length).toBe(3);
    expect((await names()).sort()).toEqual([
      'Sara Lahore School of Economics',
      'Umar lse',
      'Zara LSE 2000',
    ]);
    await tabs.locator('[data-tab="fast"]').scrollIntoViewIfNeeded();
    await tabs.locator('[data-tab="fast"]').click();
    await expect.poll(async () => (await names()).length).toBe(2);
    // a refresh on the address returns to the same tab
    await page.reload();
    await expect(page.locator('#donorsPage .donor-tabs [data-tab="fast"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  });

/* "Give all options to each user as in other tabs" (owner, 2026-12-10): a school tab has its own DM button, like Top
   and To DM today: the start request is stubbed here, so nothing is sent (fake WhatsApp only). */
const open = async (page, w, h, stub) => {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  page.on('dialog', (d) => d.accept());
  const posts = [];
  if (stub)
    await page.route('**/donor-delivery', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      posts.push(r.request().postDataJSON());
      return r.fulfill({ json: { reply: 'Stubbed: nothing was sent.' } });
    });
  await page.goto('/new#/donors/all');
  await expect(page.locator('.donor-row').first()).toBeVisible();
  return posts;
};
const goTab = async (page, tab) => {
  const b = page.locator(`#donorsPage .donor-tabs [data-tab="${tab}"]`);
  await b.scrollIntoViewIfNeeded();
  await b.click();
  await expect(b).toHaveAttribute('aria-selected', 'true');
};
/* What the eye reads on the DM button: on a phone the words are drawn by CSS (::after), on a computer the text plus " (3)". */
const shown = (dm) =>
  dm.evaluate((b) => {
    const after = getComputedStyle(b, '::after').content;
    const extra =
      after === 'none' || after === 'normal'
        ? ''
        : after.replace(/\s*\/\s*""$/, '').replace(/^"|"$/g, ''); // a label's empty alt text is not read
    return (getComputedStyle(b).fontSize === '0px' ? '' : b.textContent) + extra;
  });
const idsOf = async (tab) => (await api(port, `/donors?tab=${tab}`)).items.map((d) => d.id).sort();

for (const [w, h] of [
  [320, 640],
  [360, 740],
  [768, 1024],
  [1440, 900],
])
  test(`donors ${w}x${h}: DM Giki / DM Fast / DM LSE send to that tab's people only`, async ({
    page,
  }) => {
    const posts = await open(page, w, h, true);
    const dm = page.locator('#donorSendImportant');
    await expect(dm).toHaveText('DM all'); // All sends to everyone not DMed yet
    for (const [tab, label, count] of [
      ['giki', 'DM Giki', 3],
      ['fast', 'DM Fast', 2],
      ['lse', 'DM LSE', 3],
    ]) {
      await goTab(page, tab);
      await expect(dm, tab).toHaveText(label);
      await expect(dm, tab).toBeEnabled();
      await expect(dm, tab).toHaveAttribute('data-ui2-count', String(count)); // the number beside the button
      // what you read (phone: the small pill "DM 3", which opens the send sheet first)
      await expect
        .poll(() => shown(dm), { message: tab })
        .toBe(w < 600 ? `DM ${count}` : w < 900 ? `${label} (${count})` : `${label} · ${count}`);
      await dm.click();
      await expect(page.locator('#batchAudience'), tab).toContainText(`${count} not contacted yet`);
      await expect(page.locator('#batchCount'), tab).toHaveValue(String(count));
      const before = posts.length;
      await page.locator('#batchStart').click();
      await expect.poll(() => posts.length, { message: tab }).toBe(before + 1);
      expect(posts[before].scope, tab).toBe('selected');
      expect([...posts[before].ids].sort(), tab).toEqual(await idsOf(tab));
      expect(posts[before].limit, tab).toBe(count);
      await expect(page.locator('#batchStart')).toBeHidden();
    }
    await goTab(page, 'all');
    await expect(dm).toHaveText('DM all'); // back on All
    await expect.poll(() => shown(dm)).toMatch(w < 600 ? /^DM \d+$/ : /^DM all\b.*\d+\)?$/);
    await goTab(page, 'important');
    await expect(dm).toHaveText('DM Important'); // Important keeps its own list
    await goTab(page, 'top');
    await expect(dm).toHaveText('DM Top');
  });

test('a person in a school tab has the same options as in All', async ({ page }) => {
  await open(page, 1440, 900, false);
  const row = () => page.locator('#donorRows .donor-row', { hasText: 'Haris Giki 1500' }).first();
  const options = () =>
    row().evaluate(
      (r) =>
        [...r.querySelectorAll('button, summary, a, input')]
          .map((b) => b.getAttribute('aria-label') || b.className || b.tagName)
          .filter((n) => !/^Move .*\(drag/.test(n)), // the ≡ drag handle is the one extra a school tab has (owner, 2026-12-20)
    );
  const menu = async () => {
    await row().locator('.donor-identity').click(); // computer: a name tap opens the person's menu
    const text = await row()
      .locator('.donor-more')
      .evaluate((m) => m.innerText.replace(/\s+/g, ' ').replace(' Move up Move down', '').trim()); // a school tab adds Move up / Move down (owner, 2026-12-20)
    await page.keyboard.press('Escape'); // close it again
    return text;
  };
  const inAll = await options();
  expect(inAll.length).toBeGreaterThan(4); // star, DM, donated, calendar, ···
  const menuAll = await menu();
  await goTab(page, 'giki');
  expect(await options()).toEqual(inAll);
  expect(await menu()).toEqual(menuAll);
});

test('a school DM leaves out people already contacted unless Include contacted is ticked', async ({
  page,
}) => {
  const giki = (await api(port, '/donors?tab=giki')).items;
  const first = giki.find((d) => d.name === 'Haris Giki 1500');
  // one fake DM (fake WhatsApp): this person is now contacted
  const sent = await api(port, '/donor-send', {
    id: first.id,
    request_id: 'school-contacted-0001',
    poster: false,
  });
  expect(sent.code).toBe('SUCCESS');
  const posts = await open(page, 1440, 900, true);
  await goTab(page, 'giki');
  const dm = page.locator('#donorSendImportant');
  await expect(dm).toHaveText('DM Giki');
  await dm.click();
  await expect(page.locator('#batchAudience')).toContainText('2 not contacted yet');
  await page.locator('#batchStart').click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].ids).toHaveLength(2);
  expect(posts[0].ids).not.toContain(first.id);
  expect(posts[0].limit).toBe(2);
  await dm.click();
  await page.locator('#ui2SpeedMore summary').click(); // More options
  await page.locator('label.bm-chip:has(#batchIncl)').click(); // Include contacted
  await expect(page.locator('#batchCount')).toHaveValue('3');
  await page.locator('#batchStart').click();
  await expect.poll(() => posts.length).toBe(2);
  expect([...posts[1].ids].sort()).toEqual(await idsOf('giki'));
  expect(posts[1].limit).toBe(3);
});

test('wide screen: the tabs are a side list inside the screen, every tab is reachable, the search stays on screen', async ({
  page,
}) => {
  await open(page, 1280, 720, false);
  const strip = page.locator('#donorsPage .donor-tabs');
  const box = await strip.boundingBox();
  expect(box.x + box.width, 'inside the screen').toBeLessThanOrEqual(1280);
  const search = await page.locator('#donorSearch').boundingBox();
  expect(search.x + search.width, 'search on screen').toBeLessThanOrEqual(1280);
  const over = await strip.evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(over, 'the side list never slides sideways').toBeLessThanOrEqual(0);
  for (const tab of [
    'all',
    'important',
    'today',
    'top',
    'not_contacted',
    'giki',
    'fast',
    'lse',
    'donated',
    'volunteers',
  ]) {
    const b = strip.locator(`[data-tab="${tab}"]`);
    await b.scrollIntoViewIfNeeded();
    const r = await b.boundingBox();
    expect(r.x + r.width, tab).toBeLessThanOrEqual(1280);
    expect(r.height, tab).toBeGreaterThanOrEqual(40);
  }
});

/* Donors phone look (owner, 2026-12-13): one colour per meaning. A school donor's row carries data-school and shows a
   coloured dot; a sent DM is one green tick (no word); the school tabs wear their colour on the number; names that
   still need a DM are brighter than sent ones. */
test('phone: school dot, green tick for sent, school colours on the tabs', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/donors/all');
  await page.waitForSelector('#donorRows .donor-row');
  const dot = async (name) => {
    const row = page.locator('#donorRows .donor-row', { hasText: name }).first();
    return row.locator('.donor-name').evaluate((n) => {
      const cs = getComputedStyle(n, '::after');
      return { content: cs.content, bg: cs.backgroundColor };
    });
  };
  const giki = await page.locator('#donorRows .donor-row', { hasText: 'Haris Giki 1500' }).first();
  await expect(giki).toHaveAttribute('data-school', 'giki');
  expect((await dot('Haris Giki 1500')).bg).toBe('rgb(79, 200, 230)'); // Giki teal
  expect((await dot('Sara Fast')).bg).toBe('rgb(255, 160, 58)'); // Fast orange
  expect((await dot('Zara LSE 2000')).bg).toBe('rgb(184, 134, 255)'); // LSE purple
  expect((await dot('Ahmad Plain')).content).not.toBe('""'); // no school: no dot
  const plain = page.locator('#donorRows .donor-row', { hasText: 'Ahmad Plain' }).first();
  await expect(plain).toHaveAttribute('data-school', '');
  // a sent DM: one green tick, no word
  await plain.evaluate((r) => {
    r.dataset.sent = 'true';
    const b = r.querySelector('.donor-dm');
    b.setAttribute('data-mobile-label', 'Sent ✓');
  });
  const tickStyle = () =>
    plain.locator('.donor-dm').evaluate((b) => {
      const cs = getComputedStyle(b, '::after');
      return { content: cs.content, color: cs.color };
    });
  await expect.poll(tickStyle).toEqual({ content: '"✓"', color: 'rgb(79, 211, 155)' }); // colours ease over 0.2s
  // school tab numbers wear the school colour
  const colour = (t) =>
    page
      .locator(`#donorsPage .donor-tabs [data-tab="${t}"] .tab-count`)
      .evaluate((e) => getComputedStyle(e).color);
  expect(await colour('giki')).toBe('rgb(79, 200, 230)');
  expect(await colour('fast')).toBe('rgb(255, 160, 58)');
  expect(await colour('lse')).toBe('rgb(184, 134, 255)');
});
