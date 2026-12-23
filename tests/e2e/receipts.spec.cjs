/* Donation receipt (More -> Receipt): fill, see it live, send once. Own fake-WhatsApp server: nothing real is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const PORT = 3187;
test.describe.configure({ mode: 'serial' });
let proc;
test.beforeAll(async () => {
  proc = await startOwnServer(PORT);
});
test.afterAll(() => proc?.kill());

async function open(page, w = 386, h = 641) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto(`http://127.0.0.1:${PORT}/new`);
  await page
    .locator('button:visible', { hasText: /^More$/ })
    .first()
    .click();
  await page.locator('#ui2ReceiptTile').click();
  await expect(page.locator('#rcPage')).toBeVisible();
  await expect(page.locator('#rcSaved')).toHaveText(/^GL-\d{6} · New$/);
}
const list = async () => (await api(PORT, '/receipts')).items;
const paper = (page) => page.locator('#rcCanvas');
/* date, from, for, paid by and its ID are under one bar */
const openBar = (page) => page.locator('#rcFold[aria-expanded="false"]').click();

test('phone: a few taps, live, saved by itself, one question, sent once, then locked', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('#rcDateText')).toHaveText('Today');
  await expect(page.locator('#rcGo')).toBeDisabled();
  // two things to fill, name and amount; the rest waits under one bar that says it
  await expect(page.locator('#rcPage .rc-cell:visible')).toHaveCount(2);
  await expect(page.locator('#rcPage')).toHaveAttribute('data-next', 'name');
  await expect(page.locator('#rcFoldText')).toHaveText(/^Today · /);
  await page.fill('#rcName', 'Ali Raza');
  await expect(page.locator('#rcPhone')).toBeVisible(); // a new donor: now the number is asked
  await expect(page.locator('#rcPage')).toHaveAttribute('data-next', 'amount');
  await expect(paper(page)).toBeVisible(); // from the first letter on: the receipt itself
  await page.locator('#rcQuick button', { hasText: '2,000' }).click();
  await openBar(page);
  await expect(page.locator('#rcQuick')).toBeHidden(); // the open bar takes the place of the amounts
  await expect(page.locator('#rcPage .rc-cell:visible')).toHaveCount(8);
  await expect(page.locator('#rcFrom')).toHaveValue('Ali Raza'); // From follows the name…
  await page.fill('#rcFrom', 'Ali'); // …until it is typed
  await page.fill('#rcPhone', '0300 1234567');
  await page.fill('#rcFor', 'Ikhtisham');
  await expect(paper(page)).toHaveAttribute('aria-label', /Rs 2,000 from Ali for Ikhtisham/);
  await expect(page.locator('#rcFoldText')).toHaveText('Today · for Ikhtisham · from Ali');
  await page.locator('#rcFold').click();
  await expect(page.locator('#rcFor')).toBeHidden();
  await expect(page.locator('#rcSaved')).toHaveText(/Saved ✓/);
  const [saved] = await list();
  expect([saved.name, saved.amount, saved.state]).toEqual(['Ali Raza', 2000, 'draft']);
  await expect(page.locator('#rcSaved')).toContainText(saved.number);

  await page.locator('#rcGo', { hasText: /^Send/ }).click();
  const ask = page.locator('#iosActions');
  await expect(ask).toContainText('Is Rs 2,000 in your account?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect((await list())[0].state).toBe('draft'); // no answer: nothing goes
  await page.locator('#rcGo').click();
  await ask.getByRole('button', { name: 'Yes, send' }).click();
  await expect(page.locator('#rcNote')).toHaveText('✓ Sent to Ali');
  await expect(page.locator('#rcGo')).toHaveText('New receipt');
  await expect(page.locator('#rcAmount')).toBeDisabled();
  expect((await list())[0].state).toBe('sent');

  await page.locator('#rcGo').click();
  await expect(page.locator('#rcName')).toHaveValue('');
  await expect(page.locator('#rcSaved')).not.toContainText(saved.number);
});

test('the same payment is pointed out; Fix a mistake cancels the old one', async ({ page }) => {
  await open(page);
  await page.fill('#rcName', 'Ali Raza');
  await page.fill('#rcPhone', '03001234567');
  await page.fill('#rcAmount', '2000');
  await expect(page.locator('#rcNote')).toHaveText(/has the same person, amount and day/);
  await page.locator('#rcMore').click();
  await page.locator('#iosActions').getByRole('button', { name: 'Cancel this receipt' }).click();
  await expect(page.locator('#rcSaved')).toHaveText(/Cancelled/);
  await page.locator('#rcHistory').click();
  await page.locator('.rc-item[data-state="sent"]').click();
  const old = (await page.locator('#rcSaved').textContent()).match(/GL-\d+/)[0];
  await page.locator('#rcMore').click();
  await page.locator('#iosActions').getByRole('button', { name: 'Fix a mistake' }).click();
  await expect(page.locator('#rcSaved')).not.toContainText(old);
  await expect(page.locator('#rcAmount')).toHaveValue('2,000');
  await expect(page.locator('#rcAmount')).toBeEnabled();
  await expect.poll(async () => (await list()).find((r) => r.number === old).state).toBe('void');
});

test('a saved donor fills the name and number; the screenshot fills the payment', async ({
  page,
}) => {
  const all = (await api(PORT, '/donors?tab=all')).items;
  const fits = (x) => all.filter((y) => y.name.startsWith(x.name)).length;
  const d = all.find((x) => x.has_number && fits(x) === 1);
  const two = all.find((x) => x.has_number && fits(x) > 1); // "Demo donor 1" is also the start of 10, 11…
  await open(page);
  await page.locator('#rcName').pressSequentially(d.name.slice(0, 4));
  await expect(page.locator('#rcPage [role="listbox"]:visible')).toHaveCount(0); // no suggestions (owner)
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcHas')).toBeHidden(); // half a name: nobody is guessed
  await page.fill('#rcName', two.name);
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcHas')).toBeHidden(); // more than one fits: nobody is guessed
  await page.fill('#rcName', d.name); // the whole saved name, nobody else fits: that donor
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcPhone')).toHaveValue('Saved number ✓');
  await expect(page.locator('#rcFrom')).not.toHaveValue('');
  await page.evaluate(() => {
    window.GLProofReader = async () => ({
      lines: [
        'easypaisa',
        'Transaction ID 48210077123',
        'Total Amount Rs. 3,500',
        'Sent by Omar Khan',
        'Received by Wajdan Khan',
      ].map((text, i) => ({ text, bbox: { x0: 0, y0: i * 40, x1: 300, y1: i * 40 + 20 } })),
    });
  });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.setInputFiles('#rcShotFile', { name: 's.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#rcAmount')).toHaveValue('3,500');
  await expect(page.locator('#rcTid')).toHaveValue('48210077123');
  await expect(page.locator('#rcMethod')).toHaveValue('Easypaisa');
  await expect(page.locator('#rcName')).toHaveValue(d.name); // the picked donor stays
  await expect(page.locator('#rcFoldText')).toContainText('Easypaisa');
  await openBar(page);
  await page.fill('#rcFor', 'Ikhtisham');
  await page.setInputFiles('#rcPhotoFile', { name: 'c.png', mimeType: 'image/png', buffer: png });
  await page.locator('#rcCropDone').click();
  await expect(page.locator('#rcPhoto')).toHaveAttribute(
    'aria-label',
    'Change the photo of Ikhtisham',
  );
  await expect
    .poll(async () => (await list()).find((r) => r.amount === 3500)?.photo)
    .toMatch(/^\w{32}$/);
});

test('two taps: the donor DMed last, his usual amount; a pasted contact splits itself', async ({
  page,
}) => {
  await page.route('**/donors?tab=all', async (route) => {
    const r = await route.fetch();
    const d = await r.json();
    d.items = d.items.filter((x) => x.has_number).slice(0, 6);
    d.items.forEach((x, i) => (x.last_sent_at = Date.now() / 1000 - 3600 * (i === 3 ? 2 : 50 + i)));
    d.items[3].name_amount = 1500;
    await route.fulfill({ response: r, json: d });
  });
  await open(page);
  // the place of the empty receipt shows who probably gave; no keyboard
  await expect(page.locator('#rcAskTitle')).toHaveText('Who gave?');
  await expect(paper(page)).toBeHidden();
  const tiles = page.locator('#rcTiles button');
  await expect(tiles.first()).toContainText('DMed 2h ago');
  await expect(tiles.last()).toContainText('New donor');
  const name = await tiles.first().locator('b').textContent();
  await tiles.first().click();
  await expect(page.locator('#rcName')).toHaveValue(name);
  await expect(page.locator('#rcHas')).toBeVisible();
  await expect(page.locator('#rcPhone')).toBeHidden(); // the app has the number
  await expect(page.locator('#rcAmount')).toBeFocused();
  await expect(paper(page)).toBeVisible();
  await page.locator('#rcQuick button', { hasText: 'Usual' }).click();
  await expect(page.locator('#rcAmount')).toHaveValue('1,500');
  await expect(page.locator('#rcGo')).toHaveText(/^Send/);
  await expect(page.locator('#rcGo')).toBeEnabled();

  // another person: the old number never stays with the new name
  await page.locator('#rcName').click();
  await page.keyboard.type('Demo');
  const size = page.viewportSize();
  await page.setViewportSize({ width: size.width, height: 320 }); // the keyboard is open
  await expect(paper(page)).toBeHidden(); // no stamp-sized receipt
  await page.setViewportSize(size);
  await expect(paper(page)).toBeVisible();
  await page.keyboard.press('Enter'); // not a whole saved name: nobody is picked by itself
  await expect(page.locator('#rcName')).toHaveValue('Demo');
  await expect(page.locator('#rcHas')).toBeHidden();
  await expect(page.locator('#rcPhone')).toBeVisible();
  await expect(page.locator('#rcPhone')).toHaveValue('');
  await page.fill('#rcName', 'Omar Khan 0300 7654321');
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcName')).toHaveValue('Omar Khan');
  await expect(page.locator('#rcPhone')).toHaveValue('0300 7654321');
});

test('For is always the open case: after a switch, and when it is emptied', async ({ page }) => {
  let current = 'Ihtesham';
  await page.route('**/cases', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const r = await route.fetch();
    const d = await r.json();
    d.cases = ['Ihtesham', 'Baby Zohaib'].map((name, i) => ({
      ...d.cases[0],
      id: 'c' + i,
      name,
      current: name === current,
    }));
    await route.fulfill({ response: r, json: d });
  });
  const again = async () => {
    await page.goBack();
    await expect(page.locator('#rcPage')).toBeHidden();
    await page
      .locator('button:visible', { hasText: /^More$/ })
      .first()
      .click();
    await page.locator('#ui2ReceiptTile').click();
  };
  const bar = page.locator('#rcFoldText');
  await open(page);
  await expect(bar).toHaveText('Today · for Ihtesham');
  await page.fill('#rcName', 'Sara'); // half typed, then the case is switched
  current = 'Baby Zohaib';
  await again();
  await expect(page.locator('#rcName')).toHaveValue('Sara');
  await expect(bar).toHaveText('Today · for Zohaib');
  await openBar(page);
  await page.fill('#rcFor', '');
  await page.locator('#rcFor').blur();
  await expect(page.locator('#rcFor')).toHaveValue('Zohaib');
  await page.fill('#rcFor', 'Aon'); // typed by hand: kept for this receipt only
  await again();
  await expect(bar).toHaveText('Today · for Aon');
});

test('a photo added once stays: next receipt, next day, no internet', async ({ page }) => {
  await open(page);
  await openBar(page);
  await page.fill('#rcFor', 'Hamza');
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 200;
    const g = c.getContext('2d');
    g.fillStyle = '#0000ff';
    g.fillRect(0, 0, 200, 200);
    return c.toDataURL().split(',')[1];
  });
  await page.setInputFiles('#rcPhotoFile', {
    name: 'c.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await page.locator('#rcCropDone').click();
  const blue = () =>
    page.evaluate(() => {
      const c = document.getElementById('rcCanvas').getContext('2d');
      const [r, g, b] = c.getImageData(270, 693, 1, 1).data;
      return b > 200 && r < 60 && g < 60;
    });
  await expect.poll(blue).toBe(true);
  // the app opened again, and the receipt pages do not answer
  await page.route(/\/receipts?(-photo\/\w+)?(\?.*)?$/, (route) => route.abort());
  await page.evaluate(() => localStorage.removeItem('givelife-receipt-draft'));
  await page.reload();
  await page
    .locator('button:visible', { hasText: /^More$/ })
    .first()
    .click();
  await page.locator('#ui2ReceiptTile').click();
  await openBar(page);
  await page.fill('#rcFor', 'Hamza');
  await expect(page.locator('#rcPhoto')).toHaveAttribute('data-has', '1');
  await expect.poll(blue).toBe(true);
});

test('Download: one tap, no question, and it never counts as confirmed money', async ({ page }) => {
  await open(page);
  const go = page.locator('#rcGo');
  await expect(go).toHaveText('Download');
  await expect(page.locator('#rcDown')).toBeHidden();
  await page.fill('#rcName', 'Bilal Ahmed');
  await page.fill('#rcAmount', '750');
  let [file] = await Promise.all([page.waitForEvent('download'), go.click()]);
  await expect(page.locator('#iosActions')).toBeHidden();
  expect(file.suggestedFilename()).toMatch(/^GiveLife receipt GL-\d{6}\.jpg$/);
  const bytes = require('fs').readFileSync(await file.path());
  expect(bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  await expect(page.locator('#rcNote')).toHaveText('✓ Downloaded and saved');
  const row = (await list()).find((r) => r.amount === 750);
  expect([row.state, !!row.checked]).toEqual(['draft', false]);
  await expect(go).toHaveText('New receipt');
  // a number typed after it: Send, which still asks, with Download beside it
  await page.fill('#rcPhone', '03001112223');
  await expect(go).toHaveText(/^Send/);
  [file] = await Promise.all([page.waitForEvent('download'), page.locator('#rcDown').click()]);
  await go.click();
  const ask = page.locator('#iosActions');
  await expect(ask).toContainText('Is Rs 750 in your account?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  // downloaded = done with it: the next opening starts a new one, this one is in Saved
  await expect(ask).toBeHidden();
  await page.waitForTimeout(400); // the question takes its own step out of the history first
  await page.goBack();
  await expect(page.locator('#rcPage')).toBeHidden();
  await page
    .locator('button:visible', { hasText: /^More$/ })
    .first()
    .click();
  await page.locator('#ui2ReceiptTile').click();
  await expect(page.locator('#rcName')).toHaveValue('');
});

test('Back closes one step and the typed receipt is still there', async ({ page }) => {
  await open(page);
  await page.fill('#rcName', 'Sara');
  await page.locator('#rcHistory').click();
  await expect(page.locator('#rcHist')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#rcHist')).toBeHidden();
  await expect(page.locator('#rcPage')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#rcPage')).toBeHidden();
  await page
    .locator('button:visible', { hasText: /^More$/ })
    .first()
    .click();
  await page.locator('#ui2ReceiptTile').click();
  await expect(page.locator('#rcName')).toHaveValue('Sara');
});

for (const [w, h] of [
  [280, 653],
  [320, 568],
  [360, 740],
  [386, 641],
  [600, 960],
  [820, 1180],
  [1024, 768],
  [1366, 700],
  [1920, 1080],
])
  test(`everything is on one screen at ${w}x${h}`, async ({ page }) => {
    await open(page, w, h);
    // who gave: big targets, nothing cut off the screen
    {
      const r = await page.locator('#rcAsk').evaluate((a) => ({
        n: a.querySelectorAll('button').length,
        small: [...a.querySelectorAll('button')].filter((b) => b.offsetHeight < 54).length,
        scroll: a.scrollHeight - a.clientHeight,
      }));
      expect(r.n).toBeGreaterThan(3);
      expect([r.small, r.scroll > 1]).toEqual([0, false]);
    }
    await page.fill('#rcName', 'Muhammad Abdullah Khan');
    await page.fill('#rcPhone', '03001234567');
    await page.fill('#rcAmount', '125000');
    await openBar(page);
    await page.fill('#rcFor', 'Ikhtisham');
    await expect(page.locator('#rcSaved')).toHaveText(/Saved ✓/);
    await page.locator('#rcFor').blur();
    const look = (min) => {
      const out = [];
      const all = [...document.querySelectorAll('#rcPage button, #rcPage .rc-cell, #rcPaper')];
      for (const e of all.filter((x) => x.offsetParent)) {
        const r = e.getBoundingClientRect();
        const id = e.id || e.className || e.textContent;
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
          out.push(id + ' off screen');
        if (e.tagName === 'BUTTON' && r.height < 43.5) out.push(id + ' small');
        if (e.tagName === 'BUTTON' && e.id !== 'rcFold' && e.scrollWidth > e.clientWidth + 1)
          out.push(id + ' cut');
      }
      const p = document.getElementById('rcPaper').getBoundingClientRect();
      if (p.height < min) out.push('receipt too small ' + p.height);
      return out;
    };
    expect(await page.evaluate(look, 170)).toEqual([]); // the bar open
    await page.locator('#rcFold').click();
    await expect.poll(() => page.evaluate(look, 270)).toEqual([]); // and closed: a bigger receipt
  });
