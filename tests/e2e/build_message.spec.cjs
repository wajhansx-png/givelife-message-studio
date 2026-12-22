/* Build message (Case page, and inside Prepare case > Group / Donor message): short questions, the message builds
   itself live; every line has other wordings; Use saves it. Fake WhatsApp only: nothing here can reach a real chat. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 771;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

/* Build message is opened from inside a message step (the Case page has no second Build row) */
async function openBuild(page, step = 'group') {
  const sheet = page.locator('#caseSheet');
  const title = (await sheet.isVisible()) ? await sheet.locator('#csTitle').innerText() : '';
  if (title !== 'Prepare case') await page.locator('#crPrepare').click();
  await sheet.locator(`.cr-srow[data-k="${step}"]`).click();
  const tools = sheet.getByRole('group', { name: 'Message tools' });
  await tools.getByRole('button', { name: 'More', exact: true }).click(); // Build new message waits in ···
  await tools.getByRole('menuitem', { name: 'Build message' }).click();
  await expect(sheet.locator('#csTitle')).toHaveText('Build message');
}

async function open(page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
}
/* a clean start: no answers kept from an earlier test */
async function resetAnswers() {
  const v = await api(port, '/case-message');
  await api(port, '/case-message', {
    action: 'save',
    case_id: v.case_id,
    revision: v.revision,
    details: v.details,
    text: v.text,
    style: v.style,
    builder: {},
  });
}
const sheetOf = (page) => page.locator('#caseSheet');
const foot = (page) => sheetOf(page).locator('#csFoot');
const line = (page, key) => sheetOf(page).locator(`.mb-line[data-key="${key}"]`);
async function answer(
  page,
  { who = 'Boy', name = 'Yousuf', age = '2', ill = ['Brain'], words = '' } = {},
) {
  const s = sheetOf(page);
  if (who) await s.getByRole('button', { name: who, exact: true }).click();
  await s.getByLabel('Name', { exact: true }).fill(name);
  await s.getByLabel('Age', { exact: true }).fill(age);
  await foot(page).getByRole('button', { name: 'Next' }).click();
  for (const x of ill) await s.getByRole('button', { name: x, exact: true }).click();
  if (words) await s.getByLabel('In your words').fill(words);
  await foot(page).getByRole('button', { name: 'Next' }).click(); // 3 steps: Who, Problem, First line
}

test('every answer combination keeps the owner rules (amount, counts, icons, payment, no made-up numbers)', async ({
  page,
}) => {
  test.setTimeout(120000);
  await open(page);
  const verses = (await api(port, '/case-message')).verses;
  expect(verses.length).toBeGreaterThan(3);
  const out = await page.evaluate((verses) => {
    const B = window.GLBuild;
    const errs = [];
    const PAYS = [
      '', // nothing saved: the default lines
      'Old message\n\n📲 *03097458815*\nEASYPAISA ONLY\nWajdan Khan (GiveLife Foundation account)\n\nReply *Done* after donating.',
      'Story\n\nJazzCash ONLY\n0300 1234567\nAli (GiveLife Foundation)\n— GiveLife Foundation',
    ];
    const FOOTER =
      '03097458815\nEASYPAISA ONLY – Wajdan Khan (GiveLife Foundation account)\n— GiveLife Foundation';
    const nums = (s) =>
      (s.match(/\d[\d,]*/g) || [])
        .map((n) => Number(n.replace(/,/g, '')))
        .filter((n) => !Number.isNaN(n));
    const emoji = /\p{Extended_Pictographic}/u;
    const urdu = /[؀-ۿ]/;
    const money = (n) => n.toLocaleString('en-US');
    let count = 0;
    const whos = ['', ...Object.keys(B.WHO)];
    const ills = [
      [],
      ['brain'],
      ['fees'],
      ['heart', 'kidney', 'surgery'],
      ['rent', 'food'],
      ['accident', 'burns'],
    ];
    const wordsList = [
      '',
      'fluid is filling his brain',
      'Doctors said 3 operations are needed.',
      'needs rs. 39,000 for surgery',
    ];
    const names = ['', 'Yousuf', 'Ayesha Bibi'];
    const lefts = [39000, 25500, 1000, 999, 150000];
    for (const who of whos)
      for (const ill of ills)
        for (const words of wordsList)
          for (const name of names)
            for (const left of lefts)
              for (const target of ['group', 'donor'])
                for (const lang of ['en', 'ur_en'])
                  for (const soon of ['none', 'today', 'week']) {
                    const pay = PAYS[count % PAYS.length];
                    const p = count % 9; // walk every wording of every line across the run
                    const pick = {
                      hook: p,
                      story: p,
                      verse: p,
                      amount: p,
                      soon: p,
                      people: p,
                      ask: p,
                      done: p,
                    };
                    const forK = Object.keys(B.FOR)[count % Object.keys(B.FOR).length];
                    const a = {
                      who,
                      name,
                      age: count % 2 ? '2' : '',
                      ill,
                      words,
                      for: forK,
                      soon,
                      lang,
                      target,
                      pick,
                    };
                    const c = { left, verses, footer: FOOTER, pay: { group: pay, donor: pay } };
                    count++;
                    const L = B.lines(a, c);
                    const t = B.text(L);
                    const ck = B.check(a, c, t);
                    const say = (why) =>
                      errs.length < 25 &&
                      errs.push(why + ' :: ' + JSON.stringify(a) + ' left=' + left + '\n' + t);
                    if (
                      /undefined|NaN|null|\{|\}/.test(t) ||
                      t.split('\n').some((ln) => /\s\.|\.\.|  |^\s|\s$/.test(ln))
                    )
                      say('broken text');
                    if (/\b1 people\b/.test(t)) say('"1 people"');
                    if (B.NEVER.test(t) && !B.NEVER.test(words)) say('a word the owner bans');
                    if (!t.includes(`Rs. ${money(left)}`)) say('amount left is missing');
                    const n2 = Math.ceil(left / 2000),
                      n1 = Math.ceil(left / 1000);
                    if (!t.includes(money(n2) + ' ') || !t.includes(money(n1) + ' '))
                      say('donor counts are wrong');
                    const hook = L.find((l) => l.key === 'hook');
                    if (name || who) {
                      if (!hook.text) say('no first line');
                      if (emoji.test(hook.text)) say('an icon in the first line');
                      if (lang === 'ur_en' && !urdu.test(hook.text))
                        say('Urdu + English first line is not Urdu');
                      if (lang === 'en' && hook.text.split(/\s+/).length > 15)
                        say('first line too long');
                    }
                    if (lang === 'en' && urdu.test(t)) say('English message has Urdu');
                    const story = L.find((l) => l.key === 'story');
                    const hasFacts = !!(words || ill.length);
                    if (hasFacts && !story.text.endsWith(' 💔')) say('💔 does not end the story');
                    if (!hasFacts && story.text.includes('💔')) say('💔 with no story');
                    const people = L.find((l) => l.key === 'people');
                    if (!people.text.endsWith('🤲')) say('🤲 not after the Rs. 1,000 line');
                    if (target === 'group' && !L.some((l) => l.key === 'verse'))
                      say('group message has no verse');
                    if (target === 'donor' && L.some((l) => l.key === 'verse'))
                      say('donor message has a verse');
                    if (!/Reply \*Done\*/.test(L.at(-1).text)) say('Reply Done is not last');
                    // the owner's payment lines, exactly as written (JazzCash stays JazzCash)
                    const block = B.payment(pay) || FOOTER;
                    for (const ln of block.split('\n'))
                      if (!t.includes(ln)) say('payment line changed: ' + ln);
                    if (
                      /^\s*—/.test(block.split('\n').at(-1)) &&
                      !t.trimEnd().endsWith(block.split('\n').at(-1))
                    )
                      say('signature not last');
                    // only numbers from the case, the counts, the fixed amounts, the age, the verse and what was typed
                    const ok = new Set([
                      left,
                      n2,
                      n1,
                      2000,
                      1000,
                      2,
                      ...nums(words),
                      ...nums(block),
                      ...verses.flatMap((v) => nums(v.en + v.ur)),
                    ]);
                    for (const n of nums(t)) if (!ok.has(n)) say('a made-up number: ' + n);
                    // the check under the preview
                    if (!name && ck.ok) say('no name but marked safe');
                    if (!hasFacts && ck.ok) say('no story but marked safe');
                    if (name && hasFacts && /rs\. 39,000/.test(words) && left !== 39000 && ck.ok)
                      say('amount mismatch marked safe');
                    if (name && hasFacts && !/rs\./.test(words) && !ck.ok)
                      say('a good message marked not safe: ' + ck.why);
                    // other wordings are really different, and the 9 first lines are 9 different ideas
                    for (const l of L) {
                      if (l.n < 2) continue;
                      const seen = new Set();
                      for (let i = 0; i < l.n; i++)
                        seen.add(
                          B.lines({ ...a, pick: { ...pick, [l.key]: i } }, c).find(
                            (x) => x.key === l.key,
                          ).text,
                        );
                      if (seen.size !== l.n) say('same wording twice in ' + l.key);
                    }
                    if (new Set(B.hooks(a, c)).size !== B.hooks(a, c).length)
                      say('a first line repeats');
                  }
    return { count, errs };
  }, verses);
  expect(out.errs, out.errs.join('\n\n')).toEqual([]);
  expect(out.count).toBeGreaterThan(10000);
});

test('Case page: tap or type and the message builds live; lines, versions and first lines all change; Use saves the donor message', async ({
  page,
}) => {
  test.setTimeout(90000);
  await resetAnswers();
  await open(page);
  await openBuild(page);
  const s = sheetOf(page);
  await expect(s.locator('#csTitle')).toHaveText('Build message');
  await expect(line(page, 'amount')).toContainText('Rs.'); // the case is already in it, before any answer
  await s.getByRole('button', { name: 'Boy', exact: true }).click();
  await s.getByLabel('Name', { exact: true }).fill('Yousuf');
  await expect(line(page, 'story')).toContainText('Yousuf'); // builds as you type
  await s.getByLabel('Age', { exact: true }).fill('2');
  await expect(line(page, 'story')).toContainText('Yousuf is 2.');
  await foot(page).getByRole('button', { name: 'Next' }).click();
  await expect(s.locator('.mb-h')).toHaveText('What is wrong?');
  await expect(s.locator('.mb-step')).toHaveAttribute('aria-label', 'Step 2 of 3');
  // the four questions are named steps on top: Who is done, Problem is now
  await expect(s.locator('.mb-step .cr-pstep[data-s="ok"]')).toHaveText(/Who/);
  await expect(s.locator('.mb-step .cr-pstep[aria-current="step"]')).toHaveText(/Problem/);
  await s.getByRole('button', { name: 'Brain', exact: true }).click();
  await expect(line(page, 'story')).toContainText('He needs brain treatment.');
  await s.getByLabel('In your words').fill('fluid is filling his brain');
  await expect(line(page, 'story')).toContainText('Fluid is filling his brain. 💔');
  await expect(s.locator('.mb-pill')).toContainText('✓ Ready');
  // tap a line: only that line changes
  const before = {};
  for (const k of ['hook', 'story', 'amount', 'people', 'ask'])
    before[k] = await line(page, k).textContent();
  await line(page, 'amount').click();
  await expect(line(page, 'amount')).not.toHaveText(before.amount);
  for (const k of ['hook', 'story', 'people', 'ask'])
    await expect(line(page, k)).toHaveText(before[k]);
  // › a new version: every line moves; ‹ brings the last one back exactly
  const v1 = await s.locator('.mb-bubble').textContent();
  await expect(s.getByRole('button', { name: 'Previous version' })).toBeHidden(); // nothing to go back to yet
  await s.getByRole('button', { name: 'Try another' }).click();
  await expect(s.getByRole('button', { name: 'Previous version' })).toBeVisible();
  await expect(line(page, 'hook')).not.toHaveText(before.hook);
  await expect(line(page, 'people')).not.toHaveText(before.people);
  await s.getByRole('button', { name: 'Previous version' }).click();
  await expect(s.locator('.mb-bubble')).toHaveText(v1);
  await foot(page).getByRole('button', { name: 'Next' }).click(); // no money screen: straight to the first line
  // First line: language, 3 new first lines, pick one
  await s.getByRole('radio', { name: 'English', exact: true }).click();
  const radios = s.locator('.mb-hook');
  await expect(radios).toHaveCount(3);
  const first = await radios.allTextContents();
  await s.getByRole('button', { name: '3 new first lines' }).click();
  await expect(radios.nth(0)).not.toHaveText(first[0]);
  await radios.nth(2).click();
  await expect(radios.nth(2)).toHaveAttribute('aria-checked', 'true');
  const chosen = (await radios.nth(2).textContent()).replace(/^✓/, '');
  await expect(line(page, 'hook')).toHaveText(chosen);
  await s.getByRole('radio', { name: 'Urdu + English' }).click();
  await expect(line(page, 'hook')).toHaveText(/[؀-ۿ]/);
  await s.getByRole('radio', { name: 'English', exact: true }).click();
  await s.getByRole('radio', { name: 'Donor message' }).click();
  await expect(line(page, 'amount')).toContainText('💰');
  const built = await page.evaluate(() => {
    const s = document.querySelector('#caseSheet .mb-bubble');
    return [...s.querySelectorAll('.mb-line')].map((e) => e.dataset.text);
  });
  await foot(page).getByRole('button', { name: 'Use this message' }).click();
  // it is now the donor message, and the app writes its other wordings from it
  await expect(s.locator('#csTitle')).toHaveText('Donor message');
  const base = (await api(port, '/donor-messages')).base;
  expect(base.startsWith(built[0])).toBe(true);
  for (const t of built.filter(Boolean)) expect(base).toContain(t);
  await expect(s.getByLabel('Donor message', { exact: true })).toHaveValue(base);
  // the answers are kept with the case
  const kept = (await api(port, '/case-message')).builder;
  expect(kept).toMatchObject({
    who: 'boy',
    name: 'Yousuf',
    age: '2',
    ill: ['brain'],
    lang: 'en',
    target: 'donor',
  });
  await s.locator('#csFoot').getByRole('button', { name: 'Back' }).click();
  await s
    .locator('#csFoot')
    .getByRole('button', { name: /^(Back|Done)$/ })
    .click();
  await openBuild(page);
  await expect(s.getByLabel('Name', { exact: true })).toHaveValue('Yousuf');
  await expect(s.getByRole('button', { name: 'Boy', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // ‹ Back on the first question goes back to the message step it was opened from
  await foot(page).getByRole('button', { name: 'Back' }).click();
  await expect(s.locator('#csTitle')).toHaveText('Group message');
});

test('inside Group message: Build message, Back returns to it, Use saves the group message with the owner payment', async ({
  page,
}) => {
  test.setTimeout(90000);
  await resetAnswers();
  const pay =
    '\n\nJazzCash ONLY\n0300 1234567\nAli Raza (GiveLife Foundation)\n— GiveLife Foundation';
  await api(port, '/focus-bank', { kind: 'group', text: 'Old group message' + pay });
  await open(page);
  await page.locator('#crPrepare').click();
  const s = sheetOf(page);
  await s.locator('.cr-srow[data-k="group"]').click();
  await expect(s.getByLabel('Group message', { exact: true })).toHaveValue(/Old group message/);
  await s.getByRole('button', { name: 'More', exact: true }).click();
  await s.getByRole('menuitem', { name: 'Build message' }).click();
  await expect(s.locator('#csTitle')).toHaveText('Build message');
  await foot(page).getByRole('button', { name: 'Back' }).click();
  await expect(s.locator('#csTitle')).toHaveText('Group message');
  await s.getByRole('button', { name: 'More', exact: true }).click();
  await s.getByRole('menuitem', { name: 'Build message' }).click();
  await answer(page, { name: 'Amina', who: 'Mother', age: '', ill: ['Heart'] });
  await expect(line(page, 'verse')).toBeVisible(); // a group message carries a verse (tap for another)
  await expect(line(page, 'pay')).toContainText('JazzCash ONLY'); // the owner payment, exactly
  await expect(s.getByRole('radio', { name: 'Group message' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await foot(page).getByRole('button', { name: 'Use this message' }).click();
  await expect(s.locator('#csTitle')).toHaveText('Group message');
  const source = (await api(port, '/focus-bank?kind=group')).source;
  expect(source).toContain('_This is Amina, a mother. She needs heart treatment._ 💔');
  expect(source).toContain('JazzCash ONLY\n0300 1234567\nAli Raza (GiveLife Foundation)');
  expect(source.trimEnd().endsWith('Reply *Done* after you donate.\n— GiveLife Foundation')).toBe(
    true,
  );
  expect(source).not.toMatch(/EASYPAISA/);
});

test('it never lets a wrong message through: no name, a banned word, a wrong amount', async ({
  page,
}) => {
  test.setTimeout(60000);
  await open(page);
  await openBuild(page);
  const s = sheetOf(page);
  const pill = s.locator('.mb-pill');
  await s.getByLabel('Name', { exact: true }).fill('');
  await expect(pill).toContainText('Add a name');
  await expect(pill).toHaveAttribute('data-ok', '0');
  await s.getByLabel('Name', { exact: true }).fill('Bilal');
  await foot(page).getByRole('button', { name: 'Next' }).click();
  const box = s.getByLabel('In your words');
  await box.fill('He is in danger');
  await expect(pill).toContainText('Take out "danger"');
  const left = (await api(port, '/case-message')).left;
  await box.fill(`He needs Rs. ${(left + 5000).toLocaleString('en-US')} for surgery`);
  await expect(pill).toContainText('the case says');
  await foot(page).getByRole('button', { name: 'Next' }).click();
  await expect(foot(page).getByRole('button', { name: 'Use this message' })).toBeDisabled();
  await s.locator('.mb-step .cr-pstep').nth(1).click(); // the named steps are tappable
  await box.fill('He needs surgery');
  await expect(pill).toContainText('✓ Ready');
  await s.locator('.mb-step .cr-pstep').nth(2).click();
  await expect(foot(page).getByRole('button', { name: 'Use this message' })).toBeEnabled();
});

test('slow server: the builder opens at once, and late answers never wipe what was typed', async ({
  page,
}) => {
  test.setTimeout(60000);
  await open(page);
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route('**/case-message', async (route) => {
    if (route.request().method() === 'GET') await gate;
    await route.continue().catch(() => {});
  });
  await openBuild(page);
  const s = sheetOf(page);
  await expect(line(page, 'amount')).toContainText('Rs.'); // already built from the case
  await s.getByLabel('Name', { exact: true }).fill('Typed While Slow');
  release();
  await page.waitForTimeout(800);
  await expect(s.getByLabel('Name', { exact: true })).toHaveValue('Typed While Slow');
  await expect(line(page, 'story')).toContainText('Typed While Slow');
  await page.unroute('**/case-message');
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
]) {
  test(`${width}px: nothing cut or off screen, 44px taps, the message and the buttons in view`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await open(page, width, height);
    await openBuild(page);
    const s = sheetOf(page);
    for (let i = 0; i < 3; i++) {
      await s.locator('.mb-step .cr-pstep').nth(i).click();
      const m = await page.evaluate(() => {
        const body = document.getElementById('csBody');
        const r = (e) => e.getBoundingClientRect();
        return {
          over: body.scrollWidth - body.clientWidth,
          pageOver: document.documentElement.scrollWidth - innerWidth,
          bubble: r(document.querySelector('.mb-bubble')),
          buttons: [...document.querySelectorAll('#csFoot button')].map(r),
          small: [
            ...document.querySelectorAll(
              '#caseSheet .mb-chip, #caseSheet .mb-hook, #caseSheet .mb-seg-b, #caseSheet .mb-vnav button',
            ),
          ]
            .map((e) => r(e).height)
            .filter((h) => h > 0 && h < 40),
        };
      });
      expect(m.over, 'sheet scrolls sideways').toBeLessThanOrEqual(1);
      expect(m.pageOver).toBeLessThanOrEqual(1);
      expect(m.bubble.height).toBeGreaterThan(80);
      for (const b of m.buttons) {
        expect(b.bottom).toBeLessThanOrEqual(height + 1);
        expect(b.right).toBeLessThanOrEqual(width + 1);
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      expect(m.small, 'taps under 40px').toEqual([]);
    }
  });
}
