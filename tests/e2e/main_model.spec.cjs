/* Every state the main Message screen (Rewrite page) can reach (tests/e2e/main_model.cjs, an XState machine; paths
   made by @xstate/graph), walked on the real page. After each tap the screen must show exactly what the machine says:
   the text, the pill (Base · Base +1 · 1/1 · Save), whether Generate can be tapped, the Save base box and its button.
   At the end of each path Test is tapped: it sends the saved message (or the wording on show), never an unsaved text.
   The server is faked (a Save and each rewrite are held until the machine says they arrive, so a late answer can meet
   any state). Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { getShortestPaths } = require('@xstate/graph');
const { startOwnServer, KEY } = require('./own_server.cjs');
const { machine, EVENTS, unsaved, testSends, testAllowed } = require('./main_model.cjs');
const port =
  Number(process.env.GIVELIFE_TEST_PORT || 3011) +
  1133 +
  Number(process.env.TEST_WORKER_INDEX || 0);
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'parallel' }); // each worker has its own private server (port + worker number)

const all = getShortestPaths(machine, { events: EVENTS }).filter((p) => p.steps.length > 1);
const key = (p) =>
  p.steps
    .slice(1)
    .map((s) => s.event.type)
    .join(' > ');
const keys = all.map(key);
const paths = all
  .filter((p) => !keys.some((k) => k !== key(p) && k.startsWith(key(p) + ' > ')))
  .sort((a, b) => a.steps.length - b.steps.length);

async function routes(page, b) {
  await page.route(/\/focus-bank/, async (route) => {
    const req = route.request();
    if (new URL(req.url()).pathname !== '/focus-bank') return route.continue();
    const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    const row = () => ({
      source: b.saved,
      items: b.items,
      state: b.genLive ? 'Generating' : b.items.length ? 'Ready' : 'Not generated',
      revision: 'r' + b.saved,
      batch: { goal: 1 },
      drafts: {},
    });
    if (req.method() === 'GET') return route.fulfill({ json: row() });
    b.calls.push(body.action);
    if (body.action === 'generate' || body.action === 'regenerate') {
      if (body.action === 'regenerate') b.items = []; // the fresh 5 replace the old wordings
      b.genLive = true;
      const token = b.token;
      b.held.gen.push(() => {
        if (token === b.token) {
          b.items = ['V'];
          b.genLive = false;
        }
      });
      return route.fulfill({ json: row() }); // the batch runs on; the page looks again every second
    }
    return b.held.save.push(() => {
      // like the real server: a save that carries an old revision is refused
      if (body.revision !== undefined && body.revision !== 'r' + b.saved)
        return route.fulfill({
          status: 400,
          json: { error: 'This message changed on another screen. Reload before saving.' },
        });
      b.saved = body.text;
      b.items = [];
      b.genLive = false;
      b.token++; // a new base ends the batch that was writing from the old one
      return route.fulfill({ json: row() });
    });
  });
  await page.route(/\/message-style/, (route) =>
    b.held.style.push(() => route.fulfill({ json: { text: 'R' + b.rn++ } })),
  );
  await page.route(/\/test$/, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    b.sent.push(body.version || body.message);
    return route.fulfill({ json: { code: 'SUCCESS', message: 'Sent', files_ok: true } });
  });
}

async function open(page, b) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await routes(page, b);
  await page.goto('/new#/preview');
  await expect(page.locator('#focusFormatted')).toHaveText('S');
}

const look = (page) =>
  page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const gen = document.querySelector('.ui2-gen-btn');
    return {
      box: $('focusText').value,
      card: $('focusFormatted').textContent.trim(),
      pill: document.querySelector('.ui2-ver').textContent.trim(),
      genOff: gen.disabled,
      dlg: $('focusBaseDialog').open,
      dlgBtn: $('focusBaseSave').textContent.trim(),
    };
  });

function expectScreen(ui, c, where, afterSave) {
  const m = (what, got, want) => expect(got, `${where}: ${what}`).toEqual(want);
  m('the box holds the text', ui.box, c.cur);
  m('the card shows the text', ui.card, c.cur);
  // the pill is checked when no save is on its way (while saving it may still show the old wording's place)
  if (c.saving === null) {
    const want = c.draft ? 'Save' : c.view === 'v1' ? '1/1' : c.items ? 'Base +1' : 'Base';
    expect(afterSave ? [want, 'Saved'] : [want], `${where}: the pill`).toContain(ui.pill);
  }
  m(
    'Generate can be tapped only when nothing is being written or waiting',
    !ui.genOff,
    !c.gen && !c.pg,
  );
  m('the Save base box is open only while the machine says so', ui.dlg, c.dlg !== 'none');
  if (c.dlg !== 'none')
    m(
      'the box button says what will happen',
      ui.dlgBtn,
      unsaved(c) ? (c.rewriteAtOpen ? 'Save + write 5 new' : 'Save') : 'OK',
    );
}

async function act(page, b, type, after) {
  const release = async (kind) => {
    const go = b.held[kind].shift();
    expect(go, `${type}: an answer was waiting`).toBeTruthy();
    await go();
  };
  if (type === 'EDIT') {
    await page.locator('#focusEdit').click();
    await page.locator('#ui2Live').fill(after.cur);
    await page.locator('#focusEdit').click();
  } else if (type === 'REWRITE')
    await page
      .locator('#messageFocus')
      .getByRole('button', { name: 'English', exact: true })
      .click();
  else if (type === 'REWRITE_DONE') await release('style');
  else if (type === 'OPEN_SAVE') await page.locator('.ui2-base-btn').click();
  else if (type === 'CANCEL') await page.locator('#focusBaseCancel').click();
  else if (type === 'CONFIRM') await page.locator('#focusBaseSave').click();
  else if (type === 'SAVE_DONE') await release('save');
  else if (type === 'GENERATE') await page.locator('.ui2-gen-btn').click();
  else if (type === 'GEN_DONE') await release('gen');
  else if (type === 'NEXT') await page.locator('.ui2-swipe-next').click();
  // the page looks at a running batch every second
  await page.waitForTimeout(type === 'GEN_DONE' ? 1400 : type.endsWith('DONE') ? 450 : 260);
}

for (const p of paths) {
  test(key(p), async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const b = {
      saved: 'S',
      items: [],
      genLive: false,
      token: 0,
      rn: 0,
      calls: [],
      sent: [],
      held: { save: [], style: [], gen: [] },
    };
    await open(page, b);
    let c = machine.getInitialSnapshot().context;
    expectScreen(await look(page), c, 'start');
    let said = '';
    for (const step of p.steps.slice(1)) {
      said += (said ? ' > ' : '') + step.event.type;
      c = step.state.context;
      await act(page, b, step.event.type, c);
      expectScreen(await look(page), c, said, step.event.type === 'SAVE_DONE');
    }
    /* Test at the end of the path: it sends the saved message (or the wording on show), never an unsaved text */
    if (testAllowed(c)) {
      const before = b.sent.length;
      await page.locator('#focusTest').click();
      await page.waitForTimeout(700);
      const want = testSends(c);
      expect(b.sent.slice(before), `${said} > TEST: what the test group gets`).toEqual(
        want === 'refused' ? [] : [want],
      );
    }
    /* the Save base box is closed, then everything still in flight arrives: the screen settles, nothing is left half done */
    if (await page.locator('#focusBaseCancel').isVisible())
      await page.locator('#focusBaseCancel').click();
    for (let i = 0; i < 8; i++) {
      const next = ['save', 'style', 'gen'].find((k) => b.held[k].length);
      if (!next) break;
      await b.held[next].shift()();
      await page.waitForTimeout(next === 'gen' ? 1400 : 450);
    }
    await page.waitForTimeout(1300);
    const end = await look(page);
    expect(end.dlg, `${said}: the Save base box is closed at the end`).toBe(false);
    expect(end.genOff, `${said}: Generate can be tapped again at the end`).toBe(false);
    expect(end.box, `${said}: box and card agree at the end`).toBe(end.card);
    expect(errors, `${said}: no page errors`).toEqual([]);
  });
}

/* A second tap on Generate while the first one is on its way (the save, then the request) used to run "replace" again:
   the server dropped the 5 that were being written and started over. */
test('a double tap on Generate starts one batch, and Done then Generate saves once', async ({
  page,
}) => {
  const b = {
    saved: 'S',
    items: [],
    genLive: false,
    token: 0,
    rn: 0,
    calls: [],
    sent: [],
    held: { save: [], style: [], gen: [] },
  };
  await open(page, b);
  await page.locator('#focusEdit').click();
  await page.locator('#ui2Live').fill('E0');
  await page.locator('#focusEdit').click(); // Done: the save is on its way
  await page.evaluate(() => {
    const g = document.querySelector('.ui2-gen-btn');
    g.click();
    g.click();
  });
  await expect(page.locator('.ui2-gen-btn')).toBeDisabled(); // it rests at once, before the save is answered
  await page.waitForTimeout(300);
  expect(b.held.save.length, 'one save, not two').toBe(1);
  await b.held.save.shift()();
  await page.waitForTimeout(500);
  expect(
    b.calls.filter((c) => c === 'regenerate'),
    'one batch',
  ).toHaveLength(1);
});
