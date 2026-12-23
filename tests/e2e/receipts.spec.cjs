/* Donation receipt (More -> Receipt): choose or type who gave, see it live, send once. How it fits and the keyboard:
   receipts_fit.spec.cjs. Own fake-WhatsApp server: nothing real is sent. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api } = require('./own_server.cjs');
const { openReceipt, fromMore } = require('./receipt_page.cjs');
const PORT = 3187;
test.describe.configure({ mode: 'serial' });
let proc;
test.beforeAll(async () => {
  proc = await startOwnServer(PORT);
});
test.afterAll(() => proc?.kill());

const open = (page) => openReceipt(page, PORT);
const list = async () => (await api(PORT, '/receipts')).items;
const paper = (page) => page.locator('#rcCanvas');
const amount = (page, n) => page.locator('#rcQuick button', { hasText: n }).click();
/* date, from, for, paid by and its ID are behind one bar */
const openBar = (page) => page.locator('#rcFold[aria-expanded="false"]').click();
const more = async (page, name) => {
  await page.locator('#rcMore').click();
  await page.locator('#iosActions').getByRole('button', { name }).click();
};

test('a new donor: name, amount, one question, sent once, then locked', async ({ page }) => {
  await open(page);
  const go = page.locator('#rcGo');
  const down = page.locator('#rcDown');
  // nobody chosen yet: who probably gave, and one blue button for a new name
  await expect(page.locator('#rcAskTitle')).toHaveText('Who gave?');
  await expect(paper(page)).toBeHidden();
  await expect(page.locator('#rcPage .rc-cell:visible')).toHaveCount(2);
  await expect(page.locator('#rcPage')).toHaveAttribute('data-next', 'name');
  await expect(go).toHaveText('New donor');
  await go.click();
  await expect(page.locator('#rcName')).toBeFocused();
  await page.keyboard.type('Ali Raza');
  await expect(paper(page)).toBeVisible(); // from the first letter on: the receipt itself
  await expect(page.locator('#rcPage')).toHaveAttribute('data-next', 'amount');
  await expect(page.locator('#rcFoldText')).toHaveText(/^Today · /);
  // Download and Send always have the same places; without a number Download is the blue one
  await expect(down).toHaveText('Download');
  await expect(go).toHaveText('Send');
  await expect(down).toHaveClass(/rc-main/);
  await expect(down).toBeDisabled();
  await amount(page, '2,000');
  await expect(down).toBeEnabled();
  await openBar(page);
  await expect(page.locator('#rcPage .rc-cell:visible')).toHaveCount(7);
  await expect(page.locator('#rcFrom')).toHaveValue('Ali Raza'); // From follows the name…
  await page.fill('#rcFrom', 'Ali'); // …until it is typed
  await page.fill('#rcFor', 'Ikhtisham');
  await expect(paper(page)).toHaveAttribute('aria-label', /Rs 2,000 from Ali for Ikhtisham/);
  await expect(page.locator('#rcFoldText')).toHaveText('Today · for Ikhtisham · from Ali');
  await page.locator('#rcFold').click();
  await expect(page.locator('#rcFor')).toBeHidden();
  await expect(page.locator('#rcSaved')).toHaveText(/Saved ✓/);
  const [saved] = await list();
  expect([saved.name, saved.amount, saved.state]).toEqual(['Ali Raza', 2000, 'draft']);
  await expect(page.locator('#rcSaved')).toContainText(saved.number);

  await expect(page.locator('#rcPhone')).toBeHidden(); // the number is asked when it is needed
  await go.click();
  await expect(page.locator('#rcPhone')).toBeFocused();
  await expect(go).toBeDisabled();
  await page.keyboard.type('0300 12');
  await expect(go).toBeDisabled(); // half a number
  await page.keyboard.type('34567');
  await expect(down).toHaveAccessibleName('Download'); // its icon, beside the number
  await go.click();
  const ask = page.locator('#iosActions');
  await expect(ask).toContainText('Is Rs 2,000 in your account?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect((await list())[0].state).toBe('draft'); // no answer: nothing goes
  await go.click();
  await ask.getByRole('button', { name: 'Yes, send' }).click();
  await expect(page.locator('#rcNote')).toHaveText('✓ Sent to Ali');
  await expect(go).toHaveText('New receipt');
  await expect(page.locator('#rcFoldText')).toHaveText('Sent ✓ · for Ikhtisham');
  await expect(page.locator('#rcAmount')).toBeDisabled();
  await expect(page.locator('#rcQuick')).toBeHidden();
  expect((await list())[0].state).toBe('sent');

  await go.click();
  await expect(page.locator('#rcName')).toHaveValue('');
  await expect(page.locator('#rcSaved')).not.toContainText(saved.number);
  await expect(page.locator('#rcAskTitle')).toBeVisible();
});

test('the same payment is pointed out; Fix a mistake cancels the old one', async ({ page }) => {
  await open(page);
  await page.fill('#rcName', 'Ali Raza');
  await page.fill('#rcAmount', '2000');
  await page.locator('#rcGo').click();
  await page.fill('#rcPhone', '03001234567');
  await expect(page.locator('#rcNote')).toHaveText(/has the same person, amount and day/);
  await more(page, 'Cancel this receipt');
  await expect(page.locator('#rcSaved')).toHaveText(/Cancelled/);
  await expect(page.locator('#rcFoldText')).toHaveText(/^Cancelled/);
  await page.locator('#rcHistory').click();
  await page.locator('.rc-item[data-state="sent"]').click();
  const old = (await page.locator('#rcSaved').textContent()).match(/GL-\d+/)[0];
  await more(page, 'Fix a mistake');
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
  await expect(page.locator('#rcTiles')).toBeHidden(); // no suggestions under the name (owner)
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcHas')).toBeHidden(); // half a name: nobody is guessed
  await page.fill('#rcName', two.name);
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcHas')).toBeHidden(); // more than one fits: nobody is guessed
  await page.fill('#rcName', d.name); // the whole saved name, nobody else fits: that donor
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcHas')).toBeVisible();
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

test('two taps: the donor DMed last, his usual amount; × brings the list back', async ({
  page,
}) => {
  await page.route('**/donors?tab=all', async (route) => {
    const r = await route.fetch();
    const d = await r.json();
    d.items = d.items.filter((x) => x.has_number).slice(-6); // nobody with a receipt today
    d.items.forEach((x, i) => (x.last_sent_at = Date.now() / 1000 - 3600 * (i === 3 ? 2 : 50 + i)));
    d.items[3].name_amount = 1500;
    await route.fulfill({ response: r, json: d });
  });
  await open(page);
  const tiles = page.locator('#rcTiles button');
  await expect(tiles).toHaveCount(6);
  await expect(tiles.first()).toContainText('DMed 2h ago');
  await expect(tiles.nth(1)).toContainText('DMed 2 days ago');
  const name = await tiles.first().locator('b').textContent();
  await tiles.first().click();
  await expect(page.locator('#rcName')).toHaveValue(name);
  await expect(page.locator('#rcHas')).toBeVisible();
  await expect(page.locator('#rcAmount')).toBeFocused(); // a mouse: the amount can be typed at once
  await expect(paper(page)).toBeVisible();
  await amount(page, 'Usual');
  await expect(page.locator('#rcAmount')).toHaveValue('1,500');
  await expect(page.locator('#rcGo')).toHaveText(/^Send/);
  await expect(page.locator('#rcGo')).toBeEnabled();
  await expect(page.locator('#rcGo')).toBeFocused(); // Enter is the next step
  await expect(page.locator('#rcPhone')).toBeHidden(); // the app has the number

  // another person: the old number never stays with the new name
  await page.locator('#rcName').click();
  await page.keyboard.type('Demo'); // the whole old name is replaced
  await page.keyboard.press('Enter');
  await expect(page.locator('#rcName')).toHaveValue('Demo');
  await expect(page.locator('#rcHas')).toBeHidden();
  await page.locator('#rcGo').click();
  await expect(page.locator('#rcPhone')).toHaveValue('');
  // a contact pasted in the name splits itself, on one line or two
  await page.fill('#rcName', 'Omar Khan\n0300 7654321');
  await page.locator('#rcName').blur();
  await expect(page.locator('#rcName')).toHaveValue('Omar Khan');
  await expect(page.locator('#rcPhone')).toHaveValue('0300 7654321');
  await expect(page.locator('#rcGo')).toBeEnabled();
  await page.locator('#rcAmount').blur();
  await page.locator('#rcClear').click(); // a wrong person: one tap, and the list is there again
  await expect(tiles.first()).toBeVisible();
  await expect(page.locator('#rcPhone')).toHaveValue('');
  await expect(page.locator('#rcAmount')).toHaveValue('1,500'); // what was given stays
});

test('the glass finds anybody saved; nothing is saved while searching', async ({ page }) => {
  await open(page);
  await page.fill('#rcAmount', '900');
  await page.locator('#rcAmount').blur();
  await page.locator('#rcSeek').click();
  await expect(page.locator('#rcName')).toBeFocused();
  await page.keyboard.type('donor 1');
  const tiles = page.locator('#rcTiles button');
  await expect(tiles.first()).toBeVisible();
  const names = await tiles.locator('b').allTextContents();
  expect(names.every((n) => /donor 1/i.test(n))).toBe(true);
  await expect(paper(page)).toBeHidden();
  await page.waitForTimeout(700);
  expect((await list()).some((r) => r.amount === 900)).toBe(false);
  await tiles.first().click();
  await expect(page.locator('#rcName')).toHaveValue(names[0]);
  await expect(page.locator('#rcHas')).toBeVisible();
  // nobody has the name: it is used as it is typed
  await page.locator('#rcClear').click();
  await page.locator('#rcAmount').blur();
  await page.locator('#rcSeek').click();
  await page.keyboard.type('Zubair Qazi');
  await expect(page.locator('#rcAskTitle')).toHaveText('Not saved yet');
  await expect(tiles).toHaveCount(0);
  await page.locator('#rcGo').click();
  await expect(page.locator('#rcName')).toHaveValue('Zubair Qazi');
  await expect(paper(page)).toBeVisible();
  await expect
    .poll(async () => (await list()).find((r) => r.amount === 900)?.name)
    .toBe('Zubair Qazi');
});

test('a tap on a line of the receipt changes that line', async ({ page }) => {
  await open(page);
  await page.fill('#rcName', 'Sara');
  await amount(page, '500');
  const at = async (y) => {
    const box = await page.locator('#rcBig').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + (box.height * y) / 1250);
  };
  await at(230);
  await expect(page.locator('#rcAmount')).toBeFocused();
  await at(425);
  await expect(page.locator('#rcFrom')).toBeFocused();
  await page.keyboard.type(' Bano');
  await at(505);
  await expect(page.locator('#rcFor')).toBeFocused();
  await page.locator('#rcFor').blur();
  await expect(page.locator('#rcRest')).toBeHidden(); // closes by itself
  await expect(page.locator('#rcFoldText')).toContainText('from Sara Bano');
  await at(1000);
  await expect(page.locator('#rcZoomed')).toBeVisible();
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
    await fromMore(page);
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
  // while For is typed, the row of amounts is the other cases: one tap
  await page.locator('#rcFor').click();
  await expect(page.locator('#rcQuick button')).toHaveText(['Ihtesham']);
  await page.locator('#rcQuick button').click();
  await expect(bar).toHaveText('Today · for Ihtesham');
  await expect(page.locator('#rcQuick button')).toHaveCount(6);
  await page.fill('#rcFor', 'Aon'); // typed by hand: kept for this receipt only
  await again();
  await expect(bar).toHaveText('Today · for Aon');
});

test('a photo added once stays: next receipt, next day, no internet', async ({ page }) => {
  await open(page);
  await page.fill('#rcName', 'Sara');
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
  await fromMore(page);
  await page.fill('#rcName', 'Sara');
  await openBar(page);
  await page.fill('#rcFor', 'Hamza');
  await expect(page.locator('#rcPhoto')).toHaveAttribute('data-has', '1');
  await expect.poll(blue).toBe(true);
});

test('Download: one tap, no question, and it never counts as confirmed money', async ({ page }) => {
  await open(page);
  const go = page.locator('#rcGo');
  const down = page.locator('#rcDown');
  const ask = page.locator('#iosActions');
  const get = async () => (await Promise.all([page.waitForEvent('download'), down.click()]))[0];
  await page.fill('#rcName', 'Bilal Ahmed');
  await page.fill('#rcAmount', '750');
  const file = await get();
  await expect(ask).toBeHidden();
  expect(file.suggestedFilename()).toMatch(/^GiveLife receipt GL-\d{6}\.jpg$/);
  const bytes = require('fs').readFileSync(await file.path());
  expect(bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  await expect(page.locator('#rcNote')).toHaveText('✓ Downloaded and saved');
  await expect(down).toHaveText(/^(Downloaded|Done)$/); // where the finger is…
  await expect(down).toHaveText('Download'); // …for a moment
  const row = (await list()).find((r) => r.amount === 750);
  expect([row.state, !!row.checked]).toEqual(['draft', false]);
  await expect(go).toHaveText('New receipt');
  // it can still go out by WhatsApp, which still asks
  await more(page, 'Send on WhatsApp');
  await expect(page.locator('#rcPhone')).toBeFocused();
  await page.keyboard.type('03001112223');
  await expect(go).toHaveText('Send');
  await go.click();
  await expect(ask).toContainText('Is Rs 750 in your account?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toBeHidden();
  await get();
  await expect(go).toHaveText('New receipt');
  // downloaded = done with it: the next opening starts a new one, this one is in Saved
  await page.waitForTimeout(400); // the question takes its own step out of the history first
  await page.goBack();
  await expect(page.locator('#rcPage')).toBeHidden();
  await fromMore(page);
  await expect(page.locator('#rcName')).toHaveValue('');

  // a saved donor: the buttons say what they do afterwards too
  await page.locator('#rcTiles button').first().click();
  await amount(page, '3,000');
  await expect(go).toHaveText(/^Send/);
  await get();
  await expect(go).toHaveText('New receipt');
  await more(page, 'Send on WhatsApp');
  await expect(ask).toContainText('Is Rs 3,000 in your account?'); // the number is known
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(go).toHaveText(/^Send/);
});

test('Back closes one step and the typed receipt is still there', async ({ page }) => {
  await open(page);
  await page.fill('#rcName', 'Sara');
  await page.locator('#rcHistory').click();
  await expect(page.locator('#rcHist')).toBeVisible();
  await page.fill('#rcFind', 'nobody at all');
  await expect(page.locator('#rcRows')).toHaveText('No receipt found.');
  await page.goBack();
  await expect(page.locator('#rcHist')).toBeHidden();
  await expect(page.locator('#rcPage')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#rcPage')).toBeHidden();
  await fromMore(page);
  await expect(page.locator('#rcName')).toHaveValue('Sara');
});
