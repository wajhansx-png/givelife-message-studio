/* The words of the old message builder (GLBuild in case-run.js): every combination of answers keeps the owner's rules.
   Its page opens from nowhere now (Case setup took its place). Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 771;
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

async function open(page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new#/case');
  await expect(page.locator('#casePage .cr-row')).toHaveCount(6);
}
test('every answer combination keeps the owner rules (amount, counts, icons, payment, no made-up numbers)', async ({
  page,
}) => {
  test.setTimeout(240000);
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
