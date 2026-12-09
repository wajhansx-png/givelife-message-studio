/* Every state the Group message step can reach (tests/e2e/step_model.cjs, an XState machine; paths made by
   @xstate/graph), walked on the real page. After each click the screen must show exactly what the machine says:
   the text, whether Save and Generate can be tapped, the ‹ › wordings, the "Changed" line. The server is faked here
   (each answer is held until the machine says it arrives), so a late answer can meet any state. Fake WhatsApp only. */
const { test, expect } = require('@playwright/test');
const { getShortestPaths } = require('@xstate/graph');
const { startOwnServer, KEY } = require('./own_server.cjs');
const { machine, EVENTS, shown, changed } = require('./step_model.cjs');
const port =
  Number(process.env.GIVELIFE_TEST_PORT || 3011) + 933 + Number(process.env.TEST_WORKER_INDEX || 0);
let server;
test.use({ baseURL: `http://127.0.0.1:${port}`, reducedMotion: 'reduce' });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'parallel' }); // each worker has its own private server (port + worker number)

/* Every reachable state is on some path; the walk takes the longest ones (a path that is the start of another is
   walked as part of it), and checks the screen after each click. The Group step is walked in full; the Donor step
   shares the same page code, so it walks the paths up to 5 clicks (its own loaders and server calls). */
const all = getShortestPaths(machine, { events: EVENTS }).filter((p) => p.steps.length > 1);
const key = (p) =>
  p.steps
    .slice(1)
    .map((s) => s.event.type)
    .join(' > ');
const pathsUpTo = (depth) => {
  const part = all.filter((p) => p.steps.length - 1 <= depth);
  const keys = part.map(key);
  return part
    .filter((p) => !keys.some((k) => k !== key(p) && k.startsWith(key(p) + ' > ')))
    .sort((a, b) => a.steps.length - b.steps.length);
};
const KINDS = [
  { name: 'group', title: 'Group message', depth: 99 },
  { name: 'donor', title: 'Donor message', depth: 5 },
];

async function routeGroup(page, b) {
  await page.route(/\/focus-bank/, async (route) => {
    const req = route.request();
    const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    const row = () => ({
      source: b.saved,
      items: b.items,
      state: b.genHeld ? 'Generating' : b.items.length ? 'Ready' : 'Not generated',
      revision: 'r' + b.saved,
      batch: { goal: 1 },
      drafts: {},
    });
    if (req.method() === 'GET') return route.fulfill({ json: row() });
    if (body.action === 'generate') {
      b.genHeld = true;
      return b.held.gen.push(() => {
        b.items = ['V'];
        b.genHeld = false;
        return route.fulfill({ json: row() });
      });
    }
    return b.held.save.push(() => {
      b.saved = body.text;
      b.items = [];
      return route.fulfill({ json: row() });
    });
  });
}

/* The Donor message step talks to /donor-messages: the base, the wordings ("regenerate"), the share question. */
async function routeDonor(page, b) {
  await page.route(/\/donor-messages/, async (route) => {
    const req = route.request();
    const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    const row = (d = {}) => ({
      ...d,
      base: b.saved,
      origin: b.saved,
      items: b.items.map((text) => ({ text })),
      generation: { state: b.genHeld ? 'Generating' : 'Ready' },
    });
    if (req.method() === 'GET') {
      const res = await route.fetch();
      return route.fulfill({ response: res, json: row(await res.json()) });
    }
    if (body.action === 'regenerate') {
      b.genHeld = true;
      return b.held.gen.push(() => {
        b.items = ['V'];
        b.genHeld = false;
        return route.fulfill({ json: row() });
      });
    }
    if (body.action === 'base') {
      return b.held.save.push(() => {
        b.saved = body.text;
        b.items = [];
        return route.fulfill({ json: row() });
      });
    }
    return route.continue();
  });
}

async function open(page, b, kind = KINDS[0]) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  if (kind.name === 'group') await routeGroup(page, b);
  else await routeDonor(page, b);
  await page.route(/\/message-style/, (route) =>
    b.held.style.push(() => route.fulfill({ json: { text: 'R' + b.rn++ } })),
  );
  await page.goto('/new#/case');
  await page.locator('#crPrepare').click();
  const sheet = page.locator('#caseSheet');
  await sheet.locator(`.cr-srow[data-k="${kind.name}"]`).click();
  await expect(sheet.locator('#csTitle')).toHaveText(kind.title);
  await expect(sheet.locator('.cr-msg textarea.cr-text')).toHaveValue('S');
  return sheet;
}

const look = (sheet) =>
  sheet.evaluate((s) => {
    const q = (x) => s.querySelector(x);
    const save = q('.cr-corner .cr-save');
    const gen = q('[aria-label="Generate versions"]');
    const nav = q('.cr-corner .cr-nav');
    const undo = q('.cr-corner .cr-undo');
    return {
      text: q('.cr-msg textarea.cr-text').value,
      read: (q('.cr-read-in')?.textContent || '').trim(),
      saveOff: save.disabled,
      saveWord: save.textContent.trim(),
      genOff: gen.disabled || gen.classList.contains('cr-busy'),
      navHidden: nav.hidden,
      undoOff: undo.disabled,
      hint: q('.cr-hint')?.textContent || '',
    };
  });

function expectScreen(ui, c, where) {
  const m = (what, got, want) => expect(got, `${where}: ${what}`).toEqual(want);
  m('the box holds the text', ui.text, c.cur);
  m('the card shows the text', ui.read, shown(c));
  m('Save can be tapped only for an unsaved text', !ui.saveOff, changed(c) && c.saving === null);
  m(
    'Generate can be tapped only when saved and nothing is being written',
    !ui.genOff,
    !changed(c) && !c.gen && c.saving === null,
  );
  m('‹ › shows only for a saved message with wordings', !ui.navHidden, c.versions && !changed(c));
  m('Undo can be tapped only when there is something to undo', !ui.undoOff, c.hist.length > 0);
  m('the "Changed" line shows only for an unsaved text', /^Changed/.test(ui.hint), changed(c));
}

const TOOL = '[aria-label^="English"]';
async function act(page, sheet, b, type, after) {
  const release = async (kind) => {
    const go = b.held[kind].shift();
    expect(go, `${type}: an answer was waiting`).toBeTruthy();
    await go();
  };
  if (type === 'EDIT') {
    await sheet.locator('.cr-corner-b[aria-label="Edit message"]').click();
    await sheet.locator('.cr-msg textarea.cr-text').fill(after.cur);
    await sheet.locator('.cr-etools .cr-done-edit').click();
  } else if (type === 'SAVE') await sheet.locator('.cr-corner .cr-save').click();
  else if (type === 'UNDO') await sheet.locator('.cr-corner .cr-undo').click();
  else if (type === 'SAVE_DONE') await release('save');
  else if (type === 'REWRITE') await sheet.locator(TOOL).click();
  else if (type === 'REWRITE_DONE') await release('style');
  else if (type === 'GENERATE') await sheet.locator('[aria-label="Generate versions"]').click();
  else if (type === 'GEN_DONE') await release('gen');
  else if (type === 'NEXT') await sheet.locator('.cr-corner [aria-label="Next version"]').click();
  else if (type === 'PREV')
    await sheet.locator('.cr-corner [aria-label="Previous version"]').click();
  await page.waitForTimeout(type.endsWith('DONE') ? 450 : 220);
}

for (const kind of KINDS)
  for (const p of pathsUpTo(kind.depth)) {
    test(`${kind.name}: ${key(p)}`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const b = {
        saved: 'S',
        items: [],
        genHeld: false,
        rn: 0,
        held: { save: [], style: [], gen: [] },
      };
      const sheet = await open(page, b, kind);
      let c = machine.getInitialSnapshot().context;
      expectScreen(await look(sheet), c, 'start');
      let said = '';
      for (const step of p.steps.slice(1)) {
        said += (said ? ' > ' : '') + step.event.type;
        c = step.state.context;
        await act(page, sheet, b, step.event.type, c);
        expectScreen(await look(sheet), c, said);
      }
      /* everything still in flight arrives: the screen settles and nothing is left half done */
      for (const kind of ['save', 'style', 'gen', 'save', 'gen']) {
        while (b.held[kind].length) await b.held[kind].shift()();
        await page.waitForTimeout(500);
      }
      await expect
        .poll(async () => (await look(sheet)).saveWord, {
          message: 'Save says Save when it rests',
          timeout: 4000,
        })
        .toBe('Save');
      expect(errors, 'no script errors').toEqual([]);
    });
  }

/* The owner's screen (a slow phone): Save said "Saved", then "Save" again with "Changed" and a grey Generate until the
   page had reloaded. The screen must settle the moment the save is done, however slow the reload is. */
test('after Save the screen settles at once, even when the reload is slow', async ({ page }) => {
  const b = {
    saved: 'S',
    items: [],
    genHeld: false,
    rn: 0,
    held: { save: [], style: [], gen: [] },
  };
  const sheet = await open(page, b);
  let slow = false;
  await page.route(/\/case-run$/, async (route) => {
    if (slow) await new Promise((r) => setTimeout(r, 4000));
    await route.continue().catch(() => {});
  });
  await sheet.locator('.cr-corner-b[aria-label="Edit message"]').click();
  await sheet.locator('.cr-msg textarea.cr-text').fill('E0');
  await sheet.locator('.cr-etools .cr-done-edit').click();
  slow = true;
  await sheet.locator('.cr-corner .cr-save').click();
  await b.held.save.shift()();
  await page.waitForTimeout(700);
  let ui = await look(sheet);
  expect(ui.saveOff, 'Save rests (nothing to save)').toBe(true);
  expect(/^Changed/.test(ui.hint), 'no "Changed" line').toBe(false);
  expect(ui.text).toBe('E0');
  await b.held.gen.shift()(); // the wordings arrive
  await page.waitForTimeout(500);
  ui = await look(sheet);
  expect(ui.navHidden, '‹ › shows').toBe(false);
  expect(ui.genOff, 'Generate can be tapped again').toBe(false);
});
