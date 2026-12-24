/* Case setup at every size: all on one screen, nothing cut, nothing on top of something else, big enough for a thumb,
   easy to read, and the blue button always at the same place. How it works: case_setup.spec.cjs. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, KEY, api } = require('./own_server.cjs');
const { JPG, LONG, story } = require('./case_message.cjs');
const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 1251;
let server;
test.use({
  baseURL: `http://127.0.0.1:${port}`,
  permissions: ['clipboard-read', 'clipboard-write'],
  reducedMotion: 'reduce',
});
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

const soft = expect.configure({ soft: true }); // every fault of a size in one run
/* what a person would complain about */
const faults = (page) =>
  page.evaluate(() => {
    const out = [];
    const root = document.getElementById('suPage');
    const wide = innerWidth >= 900;
    const shown = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden';
    };
    const name = (e) =>
      (e.id || e.className + ' ' + (e.getAttribute('aria-label') || e.textContent)).slice(0, 40);
    const area = document.getElementById('suMid');
    const page_ = root.getBoundingClientRect();
    const all = [...root.querySelectorAll('button, textarea')].filter(
      (e) => shown(e) && !e.matches('.su-vh, .su-sum'),
    );
    // where a long message scrolls (a tiny phone), what is not seen now is no fault
    const view = area.getBoundingClientRect();
    const boxes = all
      .map((e) => [e, e.getBoundingClientRect()])
      .filter(
        ([e, r]) => !area.contains(e) || (r.top >= view.top - 1 && r.bottom <= view.bottom + 1),
      );
    for (const [e, r] of boxes) {
      if (r.left < page_.left - 0.5 || r.right > page_.right + 0.5)
        out.push(name(e) + ' off the side');
      if (r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push(name(e) + ' off the screen');
      const least = wide ? 26 : e.matches('.su-mo') ? 38 : 44;
      if (r.height < least - 0.5) out.push(name(e) + ' small ' + r.height);
      if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push(name(e) + ' cut');
      for (const [x, o] of boxes)
        if (
          e !== x &&
          r.left < o.right - 1 &&
          o.left < r.right - 1 &&
          r.top < o.bottom - 1 &&
          o.top < r.bottom - 1
        )
          out.push(name(e) + ' on ' + name(x));
    }
    // words: big enough, and not cut (a long case name may end in …)
    const lum = (c) => {
      const [r, g, b] = c.map((n) =>
        (n /= 255) <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
    const back = (e) => {
      for (let x = e; x; x = x.parentElement) {
        for (const st of [getComputedStyle(x, '::before'), getComputedStyle(x)]) {
          const c = rgb(st.backgroundColor);
          const fake = st.content !== 'normal' && st.content !== 'none';
          if (c.length >= 3 && (c[3] ?? 1) > 0.9 && (fake || st.content === 'normal'))
            if (!fake || parseFloat(st.width) > 20) return c.slice(0, 3);
        }
      }
      return [11, 20, 26];
    };
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const t = walk.currentNode;
      const e = t.parentElement;
      if (
        !t.data.trim() ||
        !shown(e) ||
        e.closest('.su-ruler, .su-vh, .su-grow, textarea, [hidden]')
      )
        continue;
      const st = getComputedStyle(e);
      const size = parseFloat(st.fontSize);
      if (size < 11) out.push('"' + t.data.trim().slice(0, 20) + '" letters ' + size);
      if (e.closest(':disabled')) continue;
      const [a, b] = [lum(rgb(st.color)), lum(back(e))].sort((x, y) => y - x);
      const c = (a + 0.05) / (b + 0.05);
      if (c < 4.5) out.push('"' + t.data.trim().slice(0, 20) + '" pale ' + c.toFixed(1));
    }
    if (area.scrollHeight > area.clientHeight + 1 && !root.matches('[data-at="cases"]'))
      out.push('it scrolls ' + (area.scrollHeight - area.clientHeight));
    if (root.scrollWidth > root.clientWidth + 1) out.push('wider than the screen');
    // the message ends above what is under it
    const under = [...root.querySelectorAll('#suFoot, #suTools')].find(shown);
    for (const m of root.querySelectorAll('.su-md .su-bub'))
      if (under && m.getBoundingClientRect().bottom > under.getBoundingClientRect().top - 3)
        out.push('message under the buttons');
    return [...new Set(out)];
  });

for (const [w, h] of [
  [280, 653],
  [320, 568],
  [360, 640],
  [386, 641], // the owner's phone
  [390, 844],
  [430, 932],
  [600, 960],
  [768, 1024],
  [900, 700],
  [1024, 768],
  [1280, 593],
  [1366, 768],
  [1920, 890],
])
  test(`all on one screen at ${w}x${h}`, async ({ page }) => {
    const small = h < 600 || w < 340; // a long message may scroll there
    const wide = w >= 900;
    const check = async (what, rolls = small) => {
      await soft
        .poll(
          async () =>
            (await faults(page)).filter((f) => !(rolls && /^it scrolls|^message under/.test(f))),
          {
            message: what,
            timeout: 1500,
          },
        )
        .toEqual([]);
    };
    const go = page.locator('#suGo');
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
    await page.evaluate(() => window.CaseSetup.open({ fresh: true }));
    await check('new case');
    const place = await go.boundingBox();
    await page.evaluate(
      (t) => navigator.clipboard.writeText(t),
      story('Ali' + String.fromCharCode(97 + (w % 26)) + String.fromCharCode(97 + (h % 26)), 59500),
    );
    await go.click();
    await expect(go).toHaveText('Add poster');
    await check('pasted');
    expect(await go.boundingBox()).toEqual(place);
    const text = await page.locator('.su-bub .su-msg').first().boundingBox();
    await page.setInputFiles('#suPhoto', { name: 'p.jpg', mimeType: 'image/jpeg', buffer: JPG });
    await expect(go).toHaveText('Done');
    await check('ready');
    expect(await go.boundingBox()).toEqual(place);
    expect(await page.locator('.su-bub .su-msg').first().boundingBox()).toEqual(text);
    if (!wide)
      for (const t of ['Donors', 'Volunteers', 'Group']) {
        await page.locator('#suRow').getByRole('button', { name: t }).click();
        await check(t);
      }
    // the tools: the message they change is still seen whole
    await page.locator('.su-bub[data-kind="group"] .su-msg').click();
    await expect(page.locator('#suTools')).toBeVisible();
    await check('tools');
    const sheet = () => page.locator('#suTools').boundingBox();
    const box = await sheet();
    // a new text: ‹ 2/2 › comes in beside the blue button, which keeps its right end; nothing else moves
    await page.route('**/message-style', (route) => {
      const { current } = route.request().postDataJSON();
      return route.fulfill({ json: { text: current.replace('is an imam', 'leads the prayer') } });
    });
    await page.locator('#suTools [data-k="new"]').click();
    await expect(page.locator('#suVer span')).toHaveText('2/2');
    await expect(page.locator('#suTools [data-k="new"]')).toHaveText('New text');
    await check('tools, 2 texts');
    expect(await sheet()).toEqual(box);
    if (!wide) {
      const b = await go.boundingBox();
      expect([b.x + b.width, b.y, b.height]).toEqual([
        place.x + place.width,
        place.y,
        place.height,
      ]);
      expect(b.width).toBeGreaterThan(100);
    }
    await page.locator('.su-sht:visible').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#suVer')).toBeHidden();
    // a phone: no picture there, and Next is where the blue button always is; nothing jumps from message to message
    if (!wide) await expect(page.locator('.su-po')).toBeHidden();
    for (const t of ['Donor message', 'Volunteer message']) {
      if (!wide) expect(await go.boundingBox()).toEqual(place);
      await (wide ? page.locator('.su-tn') : go).click();
      await expect(page.locator('.su-sht:visible')).toContainText(t);
      await check('tools, ' + t);
      expect(await sheet()).toEqual(box);
    }
    if (!wide) expect(await go.boundingBox()).toEqual(place);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('.su-sht:visible')).toContainText('Group message');
    await page.locator('#suTools [data-k="edit"]').click();
    await check('edit');
    if (!wide) {
      await page.locator('#suText > div', { hasText: 'imam' }).click();
      await check('edit, a line is lit');
      await page.setViewportSize({ width: w, height: Math.max(253, Math.round(h * 0.62)) });
      await check('edit, the keyboard is open', true);
      await page.setViewportSize({ width: w, height: h });
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.getElementById('suMoney').onclick());
    await page.locator('#suSum').fill('45000');
    await expect(page.locator('#suLines')).toBeVisible();
    await check('money');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.getElementById('suName').onclick());
    await check('cases');
    await page.locator('#suList').click();
    await check('cases, edit');
    await page.locator('#suList').click();
    await go.click();
    await page.locator('.su-alt').click();
    await check('say');
  });

/* a long message: every line of it is seen on usual phones, also over the tools (the payment number is near its end) */
for (const [w, h] of [
  [360, 640],
  [384, 637], // the owner's phone
  [390, 780],
  [430, 860],
])
  test(`a long message is whole over its tools at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await api(port, '/case-setup', {
      action: 'new',
      text: story('Ihtehsam', 49000, LONG),
      again: true,
    });
    for (const kind of ['group', 'donor']) {
      // with ‹ 2/2 › on both
      const text = (await api(port, '/case-setup')).texts[kind].replace(
        'is an imam',
        'leads the prayer',
      );
      await api(port, '/case-setup', { action: 'message', kind, text, how: 'new', same: true });
      if (kind === 'group') continue;
      const again = text.replace('leads the prayer', 'is an imam');
      await api(port, '/case-setup', { action: 'message', kind, text: again, how: 'new' });
    }
    await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
    await page.goto('/new');
    await page.waitForFunction(() => window.CaseSetup && window.CaseRun.id());
    await page.evaluate(() => window.CaseSetup.open({ tools: 'group' }));
    for (const t of ['Group message', 'Donor message', 'Volunteer message']) {
      await expect(page.locator('#suTop')).toContainText(t);
      if (t !== 'Volunteer message') await expect(page.locator('#suVer')).toBeVisible();
      await expect.poll(() => faults(page), { message: t, timeout: 1500 }).toEqual([]);
      const last = await page.locator('.su-bub .wa-ln:not(.wa-gap)').last().boundingBox();
      const sheet = await page.locator('#suTools').boundingBox();
      expect(last.y + last.height).toBeLessThan(sheet.y);
      if (t !== 'Volunteer message') await page.locator('#suGo').click();
    }
  });
