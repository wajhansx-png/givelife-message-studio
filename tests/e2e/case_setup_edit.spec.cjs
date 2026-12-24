/* Case setup, the edit screen (owner, 2026-12-24: "world class easier edit screen design, keyboard opens even as well").
   The message as people see it, whole; one tap on a word changes it; with the keyboard open one bar right on it. The text
   that was not touched stays letter by letter. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const { story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1371;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  viewport: { width: 384, height: 637 }, // the owner's phone, with Chrome's two bars
  hasTouch: true,
  isMobile: true,
  permissions: ['clipboard-read', 'clipboard-write'],
});
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
// (serial)

const setup = () => api(port, '/case-setup');
const group = async () => (await setup()).texts.group;
const ed = (page) => page.locator('#suText');
const save = (page) => page.locator('#suGo');
const tool = (page, name) => page.locator(`#suRow [data-k="${name}"]`);
const lit = (page) => page.locator('#suText > .on');
const line = (page, words) => page.locator('#suText > div', { hasText: words });

async function start(page, text, where = { tools: 'group' }) {
  await api(port, '/case-setup', {
    action: 'new',
    text,
    name: 'Ihtehsam',
    left: 49000,
    again: true,
  });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  await page.evaluate((h) => window.CaseSetup.open(h), where);
  await expect(page.locator('#suTools')).toBeVisible();
}
const edit = async (page) => {
  await page.locator('#suTools [data-k="edit"]').click();
  await expect(ed(page)).toBeVisible();
};
/* where these words are on the screen: `end` = just after them */
const spot = (page, words, box = '#suText', end = true) =>
  page.evaluate(
    ([words, box, end]) => {
      const walk = document.createTreeWalker(document.querySelector(box), NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const i = walk.currentNode.data.indexOf(words);
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(walk.currentNode, i);
        r.setEnd(walk.currentNode, i + words.length);
        const q = [...r.getClientRects()].at(end ? -1 : 0);
        return { x: end ? q.right - 1 : q.left + 1, y: q.top + q.height / 2 };
      }
      return null;
    },
    [words, box, end],
  );
const tap = async (page, words, box, end) => {
  const p = await spot(page, words, box, end);
  await page.touchscreen.tap(p.x, p.y);
};
const select = (page, words) =>
  page.evaluate((words) => {
    const walk = document.createTreeWalker(document.querySelector('#suText'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      const i = n.data.indexOf(words);
      if (i >= 0) return getSelection().setBaseAndExtent(n, i, n, i + words.length);
    }
    return null;
  }, words);

test('the whole message at one look, without signs; looking changes nothing', async ({ page }) => {
  const text = story('Ihtehsam', 49000);
  await start(page, text);
  await edit(page);
  await expect(page.locator('#suTitle')).toHaveText('Group message');
  expect(await ed(page).innerText()).not.toMatch(/[*_]/);
  await expect(line(page, 'only hope is you').locator('strong')).toHaveText(/^A Pipe in his head/);
  // whole: nothing to scroll, and in letters that are easy to read
  const see = await page.evaluate(() => {
    const m = document.querySelector('#suMid');
    const t = document.querySelector('#suText');
    return {
      rest: m.scrollHeight - m.clientHeight,
      size: parseFloat(getComputedStyle(t).fontSize),
    };
  });
  expect(see.rest).toBeLessThanOrEqual(1);
  expect(see.size).toBeGreaterThanOrEqual(14);
  // the keyboard stays away until a word is tapped
  await expect(ed(page)).not.toBeFocused();
  await expect(page.locator('#suRow')).toHaveText('Tap a word to change it');
  let sent = 0;
  page.on('request', (r) => r.method() === 'POST' && /case-setup$/.test(r.url()) && sent++);
  await save(page).click();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(sent).toBe(0);
  expect(await group()).toBe(text);
});

test('tap a word, type, Save: only that word is another one', async ({ page }) => {
  const text = story('Ihtehsam', 49000);
  await start(page, text);
  await edit(page);
  await tap(page, 'imam');
  await expect(ed(page)).toBeFocused();
  await expect(lit(page)).toHaveText('His father is an imam. He cannot pay for the treatment.');
  await page.keyboard.type(' and a teacher');
  await tap(page, '7.6 cm', '#suText', false); // a bold word inside an italic line
  await expect(lit(page)).toContainText('His brain cannot');
  await page.keyboard.type('1');
  await save(page).tap();
  await expect(page.locator('#suTop')).toContainText('Saved');
  expect(await group()).toBe(
    text.replace('an imam.', 'an imam and a teacher.').replace('*7.6 cm', '*17.6 cm'),
  );
});

test('a word of the message above the tools is changed right there', async ({ page }) => {
  const text = story('Ihtehsam', 49000);
  await start(page, text);
  await tap(page, 'He cannot', '.su-bub .su-msg');
  await expect(ed(page)).toBeFocused();
  await page.keyboard.type(' ever');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(text.replace('He cannot pay', 'He cannot ever pay'));
  // also in a line with a bullet
  await api(port, '/case-setup', {
    action: 'message',
    kind: 'group',
    text: text.replace('• ', '* '),
  });
  await page.reload();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
  await expect(page.locator('.su-bub .wa-list')).toBeVisible();
  await tap(page, '25 people', '.su-bub .su-msg');
  await page.keyboard.type(' more');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toContain('* _*Only 25 people more giving');
});

for (const [name, size] of [
  ["the owner's phone", { width: 384, height: 400 }],
  ['a small phone', { width: 320, height: 253 }],
])
  test(`the keyboard is open on ${name}: the text and one bar, nothing else`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: 637 });
    await start(page, story('Ihtehsam', 49000));
    await edit(page);
    const lines = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#suText > div')].map((d) => d.offsetHeight),
      );
    const before = await lines();
    await tap(page, 'imam');
    await page.setViewportSize(size); // Android makes the page smaller for its keyboard
    await expect(page.locator('.su-hd')).toBeHidden();
    await page.waitForTimeout(250);
    if (size.width === 384) expect(await lines()).toEqual(before); // no line breaks anew
    const at = await page.evaluate(() => {
      const box = (e) =>
        (({ left, right, top, bottom }) => ({ left, right, top, bottom }))(
          e.getBoundingClientRect(),
        );
      return {
        on: box(document.querySelector('#suText > .on')),
        mid: box(document.querySelector('#suMid')),
        bar: [...document.querySelectorAll('#suRow .su-fb'), document.querySelector('#suGo')].map(
          box,
        ),
        size: parseFloat(getComputedStyle(document.querySelector('#suText')).fontSize),
      };
    });
    expect(at.on.top).toBeGreaterThanOrEqual(at.mid.top);
    expect(at.on.bottom).toBeLessThanOrEqual(at.mid.bottom);
    expect(at.size).toBeGreaterThanOrEqual(15);
    expect(at.bar).toHaveLength(5); // Remove line, Bold, Italic, Undo, Save
    at.bar.forEach((b, i) => {
      expect(b.bottom - b.top).toBeGreaterThanOrEqual(44);
      expect(b.right - b.left).toBeGreaterThanOrEqual(40);
      expect(b.top).toBeGreaterThanOrEqual(at.mid.bottom - 1);
      expect(b.bottom).toBeLessThanOrEqual(size.height);
      expect(b.right).toBeLessThanOrEqual(size.width);
      if (i) expect(b.left).toBeGreaterThanOrEqual(at.bar[i - 1].right - 0.5);
    });
    // the last line stays above the bar too, also while the text grows
    await tap(page, 'imam');
    await page.evaluate(() => {
      const last = document.querySelector('#suText').lastChild;
      getSelection().selectAllChildren(last);
      getSelection().collapseToEnd();
    });
    await page.keyboard.press('Enter');
    await page.keyboard.type('JazakAllah');
    const end = await line(page, 'JazakAllah').boundingBox();
    expect(end.y + end.height).toBeLessThanOrEqual(at.mid.bottom + 1);
    await save(page).tap();
    await expect(page.locator('#suTools')).toBeVisible();
    expect(await group()).toMatch(/after donating\.\nJazakAllah$/);
  });

test('Bold and Italic: the line the cursor is in, or the words that are selected', async ({
  page,
}) => {
  await start(page, 'Rs. 49,000 left\n\n🇵🇰 Rs. 49,000 STILL LEFT 🤲\n\nHis father is an imam.');
  await edit(page);
  await tap(page, 'STILL');
  await expect(tool(page, 'b')).toHaveAttribute('aria-pressed', 'false');
  await tool(page, 'b').tap();
  await expect(ed(page)).toBeFocused(); // the keyboard stays
  await expect(tool(page, 'b')).toHaveAttribute('aria-pressed', 'true');
  await expect(line(page, 'STILL').locator('strong')).toHaveText('Rs. 49,000 STILL LEFT');
  await tool(page, 'i').tap();
  await select(page, 'ather is an im'); // half words: WhatsApp shows only whole ones
  await tool(page, 'b').tap();
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    'Rs. 49,000 left\n\n🇵🇰 *_Rs. 49,000 STILL LEFT_* 🤲\n\nHis *father is an imam*.',
  );
  await edit(page);
  await tap(page, 'STILL');
  await tool(page, 'i').tap();
  await tool(page, 'b').tap(); // and off again
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toContain('\n🇵🇰 Rs. 49,000 STILL LEFT 🤲\n');
});

test('Bold on a new, empty line: the words that are typed next', async ({ page }) => {
  await start(page, 'Rs. 49,000 left');
  await edit(page);
  await tap(page, 'left');
  await page.keyboard.press('Enter');
  await expect(tool(page, 'b')).toHaveAttribute('aria-pressed', 'false');
  await tool(page, 'b').tap();
  await expect(tool(page, 'b')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.type('Please help');
  await page.keyboard.press('Enter');
  await expect(tool(page, 'b')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.type('Thank you');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe('Rs. 49,000 left\n*Please help*\nThank you');
  // a bullet whose words are all taken out waits for the new ones
  await api(port, '/case-setup', {
    action: 'message',
    kind: 'group',
    text: 'Rs. 49,000 left\n* one',
  });
  await page.reload();
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
  await edit(page);
  await tap(page, 'one');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('two');
  await page.evaluate(() => navigator.clipboard.writeText('three four'));
  await select(page, 'two');
  await page.keyboard.press('Control+V');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe('Rs. 49,000 left\n* three four');
});

test('Remove line takes the lit line; Undo brings it back', async ({ page }) => {
  const text = story('Ihtehsam', 49000);
  await start(page, text);
  await edit(page);
  await tap(page, 'imam');
  await expect(tool(page, 'undo')).toBeDisabled();
  await tool(page, 'cut').tap();
  await expect(line(page, 'imam')).toHaveCount(0);
  await expect(tool(page, 'undo')).toBeEnabled();
  await expect(lit(page)).toContainText('STILL LEFT');
  await tool(page, 'cut').tap();
  await expect(line(page, 'STILL LEFT')).toHaveCount(0);
  await tool(page, 'undo').tap();
  await expect(line(page, 'STILL LEFT')).toHaveCount(1);
  await expect(line(page, 'imam')).toHaveCount(0);
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    text.replace('His father is an imam. He cannot pay for the treatment.\n\n', ''),
  );
  await edit(page);
  await tap(page, 'after donating');
  await tool(page, 'cut').tap(); // the last line, with the empty line above it
  await tool(page, 'undo').tap();
  await expect(tool(page, 'undo')).toBeDisabled();
  await tool(page, 'cut').tap();
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toMatch(/\(GiveLife Foundation account\)$/);
});

test('Undo: a run of typing is one step, then the step before it', async ({ page }) => {
  await start(page, story('Ihtehsam', 49000));
  await edit(page);
  await tap(page, 'imam');
  await page.keyboard.type(' and poor');
  await tap(page, 'STILL LEFT');
  await page.keyboard.type(' today');
  await expect(line(page, 'LEFT today')).toHaveCount(1);
  await tool(page, 'undo').tap();
  await expect(line(page, 'LEFT today')).toHaveCount(0);
  await expect(line(page, 'imam and poor')).toHaveCount(1);
  await tool(page, 'undo').tap();
  await expect(line(page, 'imam and poor')).toHaveCount(0);
  await expect(tool(page, 'undo')).toBeDisabled();
  await expect(ed(page)).toBeFocused();
});

test('Enter starts a plain line; Backspace joins lines and takes a bullet away', async ({
  page,
}) => {
  await start(page, 'Rs. 49,000 left\n🚨 *Ihtehsam needs you*\n\n* _Only 25 people_\nThank you');
  await edit(page);
  await tap(page, 'needs you');
  await page.keyboard.press('Enter');
  await page.keyboard.type('He is 5.');
  await tap(page, '25 people');
  await page.keyboard.press('Enter');
  await page.keyboard.type('or one brother');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    'Rs. 49,000 left\n🚨 *Ihtehsam needs you*\nHe is 5.\n\n* _Only 25 people_\nor one brother\nThank you',
  );
  await edit(page);
  await tap(page, 'He is 5', '#suText', false);
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await tap(page, 'Only 25', '#suText', false);
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    'Rs. 49,000 left\n🚨 *Ihtehsam needs youHe* is 5.\n\n_Only 25 people_\nor one brother\nThank you',
  );
});

test('a paste goes in exactly as it was copied', async ({ page }) => {
  await start(page, story('Ihtehsam', 49000));
  await edit(page);
  await ed(page).focus();
  const paste = async (t) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), t);
    await page.keyboard.press('Control+V');
  };
  // over everything: also when the first line was bold
  await page.keyboard.press('Control+A');
  const other =
    '🚨 *Aon needs you.*\n\n_He is *5* years old_\n———\n- Rs. 49,000 left\n  two spaces\nReply *Done*';
  await paste(other);
  expect(await ed(page).innerText()).not.toMatch(/[*]/);
  await expect(line(page, 'Aon needs you').locator('strong')).toHaveCount(1);
  // some words into a line: like typing them there
  await tap(page, 'years old');
  await paste(' and weak');
  // lines into the middle of a line
  await tap(page, 'Reply');
  await paste(' *now*\nand say');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    other
      .replace('years old_', 'years old and weak_')
      .replace('Reply *Done*', 'Reply *now*\nand say *Done*'),
  );
});

test("the phone keyboard's own clipboard, and words typed over everything: nothing turns bold", async ({
  page,
}) => {
  const text = '*Ihtehsam needs you.*\n\n🔴 *Rs. 49,000 left*\n\nReply *Done*';
  await start(page, text);
  await edit(page);
  await ed(page).focus();
  await page.keyboard.press('Control+A');
  const cdp = await page.context().newCDPSession(page);
  const other = 'He is 5.\n\n* _Only 25 people_\nRs. 49,000 *left*';
  await cdp.send('Input.insertText', { text: other }); // it types the whole text at once
  await expect(line(page, 'He is 5.')).toHaveCount(1);
  expect(await page.evaluate(() => document.querySelectorAll('#suText strong').length)).toBe(1);
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(other);
  await api(port, '/case-setup', { action: 'message', kind: 'group', text });
  for (const wipe of [false, true]) {
    await page.reload();
    await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
    await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
    await edit(page);
    await ed(page).focus();
    await page.keyboard.press('Control+A');
    if (wipe) await page.keyboard.press('Backspace');
    await page.keyboard.type('Rs. 49,000 left. Please help');
    await expect(ed(page)).toHaveText('Rs. 49,000 left. Please help');
    expect(
      await page.evaluate(() => document.querySelectorAll('#suText :is(strong, b)').length),
    ).toBe(0);
  }
});

test('a copy has the signs too, so a line can be moved and stays as it was', async ({ page }) => {
  await start(page, 'Rs. 49,000 left\n\n🚨 *He needs you* now\n* _Only 25 people_\nThank you');
  await edit(page);
  await ed(page).focus();
  await select(page, 'needs you');
  await page.keyboard.press('Control+C');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('*needs you*');
  // both lines are cut and go under the last one
  await tap(page, 'He needs', '#suText', false);
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Control+X');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    '🚨 *He needs you* now\n* _Only 25 people_',
  );
  await expect(line(page, 'Only 25')).toHaveCount(0);
  await tap(page, 'Thank you');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+V');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    'Rs. 49,000 left\n\n\nThank you\n🚨 *He needs you* now\n* _Only 25 people_',
  );
});

test('signs that people would see are orange, and one tap mends them', async ({ page }) => {
  const text =
    "🚨 *Ihtehsam's only hope is you.*\n\n*_ From birth he has had Spina Bifida. His life is at stake.*_\n\n🔴 *Rs. 49,000 STILL LEFT\n\nmail a_b@c_d.com, 5 * 3 ★\n———\nReply *Done*";
  await start(page, text);
  await edit(page);
  await expect(page.locator('#suRow')).toHaveText('Fix 3 loose _ * signs');
  expect(await page.evaluate(() => CSS.highlights.get('wa-lost').size)).toBe(3);
  await page.locator('#suRow button').tap();
  await expect(page.locator('#suRow')).toHaveText('FixedUndo');
  await page.locator('#suRow button').tap(); // Undo
  await expect(page.locator('#suRow')).toHaveText('Fix 3 loose _ * signs');
  await page.locator('#suRow button').tap();
  await expect(ed(page)).not.toBeFocused(); // no keyboard for that
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(
    text
      .replace('*_ From', '*_From')
      .replace('stake.*_', 'stake._*')
      .replace('STILL LEFT\n', 'STILL LEFT*\n'),
  );
});

test('words that were not saved come back after a reload; thrown away, they are gone', async ({
  page,
}) => {
  const text = story('Ihtehsam', 49000);
  await start(page, text);
  await edit(page);
  await tap(page, 'imam');
  await page.keyboard.type(' and a teacher');
  await page.waitForTimeout(400);
  await page.reload(); // the phone closed the tab
  await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
  await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
  await edit(page);
  await expect(line(page, 'imam and a teacher')).toHaveCount(1);
  await expect(page.locator('#suRow')).toHaveText('The words you had not saved are back');
  expect(await group()).toBe(text);
  await page.goBack();
  await page
    .locator('dialog[open]', { hasText: 'Keep what you changed?' })
    .getByRole('button', { name: 'Throw it away' })
    .click();
  await expect(page.locator('#suTools')).toBeVisible();
  await edit(page);
  await expect(line(page, 'imam and a teacher')).toHaveCount(0);
  await expect(page.locator('#suRow')).toHaveText('Tap a word to change it');
});

test('words that the phone keyboard is still writing: Bold, Remove and Undo never double them', async ({
  page,
}) => {
  const text = 'Rs. 49,000 left\n\nHis father is an imam.\n\nReply *Done*';
  await start(page, text);
  await edit(page);
  const cdp = await page.context().newCDPSession(page);
  const writing = (t) =>
    cdp.send('Input.imeSetComposition', {
      text: t,
      selectionStart: t.length,
      selectionEnd: t.length,
    });
  await tap(page, 'father');
  await page.keyboard.type(' ');
  for (const t of ['h', 'he', 'her', 'here']) await writing(t);
  await expect(line(page, 'father here is an imam.')).toHaveCount(1);
  await tool(page, 'b').tap();
  await expect(line(page, 'imam').locator('strong')).toHaveText('His father here is an imam.');
  await cdp.send('Input.insertText', { text: 'after' });
  await expect(line(page, 'imam')).toHaveText(/^His father here ?after is an imam\.$/);
  for (const t of ['x', 'xy']) await writing(t);
  await tool(page, 'undo').tap();
  await expect(line(page, 'imam')).not.toContainText('xy');
  await tool(page, 'undo').tap();
  await tool(page, 'undo').tap();
  await expect(tool(page, 'undo')).toBeDisabled();
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe(text);
});

test('an Urdu line sits right, a long message is whole too, and an empty one is not saved', async ({
  page,
}) => {
  await start(
    page,
    'اس بچے کی جان بچا لیں 🚨\n\nRs. 49,000 left. ' + 'He needs help today. '.repeat(20).trim(),
  );
  await edit(page);
  const urdu = await page.evaluate(() => {
    const d = document.querySelector('#suText > div');
    const r = document.createRange();
    r.selectNodeContents(d);
    const [a, b] = [r.getBoundingClientRect(), d.getBoundingClientRect()];
    return { right: b.right - a.right, left: a.left - b.left };
  });
  expect(urdu.right).toBeLessThan(3);
  expect(urdu.left).toBeGreaterThan(40);
  const rest = await page.evaluate(() => {
    const m = document.querySelector('#suMid');
    return m.scrollHeight - m.clientHeight;
  });
  expect(rest).toBeLessThanOrEqual(1);
  await ed(page).focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await save(page).tap();
  await expect(page.locator('#suRow')).toHaveText('The message is empty.');
  await expect(save(page)).toHaveText('Undo');
  await save(page).tap(); // everything is back at once
  await expect(line(page, 'He needs help today')).toHaveCount(1);
  await expect(save(page)).toHaveText('Save');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('New words, Rs. 49,000 left');
  await save(page).tap();
  await expect(page.locator('#suTools')).toBeVisible();
  expect(await group()).toBe('New words, Rs. 49,000 left');
});

test('an iPhone lays its keyboard over the page: the bar still sits right on it', async ({
  page,
}) => {
  await start(page, story('Ihtehsam', 49000));
  await edit(page);
  await tap(page, 'imam');
  await page.evaluate(() => {
    const v = window.visualViewport;
    Object.defineProperty(v, 'height', { configurable: true, get: () => 330 });
    Object.defineProperty(v, 'offsetTop', { configurable: true, get: () => 40 });
    v.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('.su-hd')).toBeHidden();
  const b = await save(page).boundingBox();
  expect(b.y + b.height).toBeLessThanOrEqual(370);
  expect(b.y + b.height).toBeGreaterThan(350);
  await page.evaluate(() => {
    delete window.visualViewport.height;
    delete window.visualViewport.offsetTop;
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('.su-hd')).toBeVisible();
});

test.describe('computer', () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });
  test('the tools have words and stand under the text; the keys work', async ({ page }) => {
    await start(page, 'Rs. 49,000 left\n\nHis father is an imam.');
    await edit(page);
    await expect(ed(page)).toBeFocused(); // no keyboard to wait for
    await expect(page.locator('#suRow .su-fb')).toHaveText([
      'Remove line',
      /Bold$/,
      /Italic$/,
      'Undo',
    ]);
    const [a, b] = [await ed(page).boundingBox(), await tool(page, 'b').boundingBox()];
    expect(b.y - a.y - a.height).toBeLessThan(40);
    await line(page, 'imam').click();
    await page.keyboard.press('Control+B');
    await page.keyboard.press('End');
    await page.keyboard.type(' Help');
    await page.keyboard.press('Control+Z');
    await expect(line(page, 'imam')).toHaveText('His father is an imam.');
    await page.keyboard.press('Control+Shift+Z');
    await expect(line(page, 'imam')).toHaveText('His father is an imam. Help');
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('#suTools')).toBeVisible();
    expect(await group()).toMatch(/\n\*His father is an imam\. Help\*$/);
  });

  test('a button right after a click works on the line that was clicked', async ({ page }) => {
    const text = 'Rs. 49,000 left\n\nHis father is an imam.\n\nPlease help.';
    await start(page, text);
    await edit(page);
    await expect(ed(page)).toBeFocused(); // the cursor is in the first line
    // the browser says that the cursor moved a moment later: here the button comes before that
    const fast = (words, k) =>
      page.evaluate(
        ([words, k]) => {
          const l = [...document.querySelectorAll('#suText > div')].find((d) =>
            d.textContent.includes(words),
          );
          getSelection().collapse(l.firstChild, 3);
          document.querySelector(`#suRow .su-fb[data-k="${k}"]`).click();
        },
        [words, k],
      );
    await fast('imam', 'b');
    await expect(line(page, 'imam').locator('strong')).toHaveText('His father is an imam.');
    await expect(line(page, '49,000').locator('strong')).toHaveCount(0);
    await fast('Please', 'cut');
    await expect(line(page, 'Please')).toHaveCount(0);
    await expect(line(page, 'imam')).toHaveCount(1);
    await save(page).click();
    await expect(page.locator('#suTools')).toBeVisible();
    expect(await group()).toBe('Rs. 49,000 left\n\n*His father is an imam.*');
  });

  test('the mouse: marking words to copy them opens nothing, and dragging words loses nothing', async ({
    page,
  }) => {
    const text = 'Rs. 49,000 left\n\nHis father is an imam.';
    await start(page, text);
    const drag = async (from, to) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
      await page.mouse.move(to.x, to.y, { steps: 4 });
      await page.mouse.up();
    };
    const over = '.su-bub[data-kind="group"] .su-msg';
    await drag(await spot(page, 'His', over, false), await spot(page, 'father', over));
    await page.waitForTimeout(200);
    await expect(ed(page)).toBeHidden();
    await page.evaluate(() => getSelection().removeAllRanges());
    await edit(page);
    await line(page, 'imam').dblclick({ position: { x: 60, y: 10 } });
    await expect(page.locator('#suText')).toBeFocused();
    await drag(await spot(page, 'father', '#suText', false), await spot(page, 'left'));
    await expect(ed(page)).toHaveText(/^Rs\. 49,000 left\s*His father is an imam\.$/);
  });

  test('while it is saved nothing is typed, and a save that fails keeps the words', async ({
    page,
  }) => {
    const text = 'Rs. 49,000 left\n\nHis father is an imam.';
    await start(page, text);
    await edit(page);
    await line(page, 'imam').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Help');
    let answer;
    await page.route('**/case-setup', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await new Promise((r) => (answer = r));
      return route.fulfill({ status: 500, json: { error: 'The app is restarting. Tap again.' } });
    });
    await save(page).click();
    await expect(save(page)).toHaveText('Saving…');
    await page.keyboard.type('lost');
    answer();
    await expect(page.locator('#suRow')).toHaveText('The app is restarting. Tap again.');
    await expect(line(page, 'imam')).toHaveText('His father is an imam. Help');
    await page.unroute('**/case-setup');
    await save(page).click();
    await expect(page.locator('#suTools')).toBeVisible();
    expect(await group()).toBe(text + ' Help');
  });
});

test('Copy and Edit are icons in the message box', async ({ page }) => {
  const text = story('Ihtehsam', 49000);
  await start(page, text);
  const copy = page.getByRole('button', { name: 'Copy the group message' });
  const pen = page.getByRole('button', { name: 'Edit the group message' });
  const words = await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(
      [...document.querySelectorAll('.su-bub .su-msg .wa-ln:not(.wa-gap)')].at(-1),
    );
    const by = document.querySelector('.su-bub .su-by').getBoundingClientRect();
    return { by: by.left, last: r.getBoundingClientRect().right };
  });
  for (const b of [copy, pen]) {
    const r = await b.boundingBox();
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
    expect(r.x + 8).toBeGreaterThanOrEqual(words.by); // never over the words
  }
  await copy.tap();
  await expect(page.locator('.su-cp')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text); // with its * and _
  await expect(page.locator('.su-cp')).toHaveCount(0);
  await expect(page.locator('#suTools')).toBeVisible();
  await pen.tap();
  await expect(ed(page)).toBeVisible();
  await expect(page.locator('#suTitle')).toHaveText('Group message');
});
