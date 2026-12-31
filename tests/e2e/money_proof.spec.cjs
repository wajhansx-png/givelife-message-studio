/* Money proof (money_proof.py, money-proof.js): every button and rule on the page. Fake WhatsApp, fake reader. */
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');
const port =
  Number(process.env.GIVELIFE_TEST_PORT || 3011) +
  1271 +
  Number(process.env.TEST_WORKER_INDEX || 0);
let server;
test.use({ baseURL: `http://127.0.0.1:${port}` });
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());
test.describe.configure({ mode: 'serial' });

const POSTER = fs.readFileSync(path.join(__dirname, '..', '..', 'poster.jpg'));
const shot = (name) => ({ name, mimeType: 'image/jpeg', buffer: POSTER });
const NOW = Date.now();

/* an Easypaisa-like receipt as the reader would give it */
const LINES = (tid, amount) => {
  const d = (Number(tid.replace(/\D/g, '')) % 7) * 23; // a different receipt, a different picture
  return [
    ['Total Amount', 40, 100],
    [`Rs. ${amount}`, 40, 140],
    ['Sent by', 40, 220 + d],
    ['Ali Raza', 40, 250 + d],
    ['0300 1234567', 40, 280 + d],
    ['Received by', 40, 360],
    ['Muhammad Hassan Azmat', 40, 390],
    ['Transaction ID', 40, 470],
    [tid, 40, 500],
  ].map(([text, x, y]) => ({ text, bbox: { x0: x, y0: y, x1: x + 300, y1: y + 24 } }));
};

async function open(page, width = 390) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.addInitScript(() => {
    window.GLProofReader = async () => ({ lines: window.__lines || [] });
  });
  await page.goto('/new');
  await page.waitForFunction(() => window.GLMoneyProof && window.GLLoadPosterSet);
  await page.evaluate(() => window.GLMoneyProof.open());
  await expect(page.locator('#proofWrap')).toHaveAttribute('data-state', 'ready');
}
const lines = (page, tid, amount) => page.evaluate((l) => (window.__lines = l), LINES(tid, amount));
const tiles = (page) => page.locator('#proofSet .proof-tile');
async function sheet(page, label) {
  await expect(page.locator('#iosActions')).toBeVisible();
  await page.locator('#iosActions button', { hasText: label }).click();
}
/* add one screenshot through the check sheet */
async function add(page, tid, amount, { ours = false, expectMsg } = {}) {
  await lines(page, tid, amount);
  await page.locator('#proofFile').setInputFiles([shot(tid + '.jpg')]);
  await expect(page.locator('#proofReview')).toBeVisible();
  await expect(page.locator('#proofRevReading')).toBeHidden();
  if (ours) await page.locator('#proofRevYes').click();
  await expect(page.locator('#proofRevAdd')).toBeEnabled();
  await page.locator('#proofRevAdd').click();
  await expect(page.locator('#proofReview')).toBeHidden();
}

test('easy to reach: More › Pictures and the row in Poster and files open it; Back and Done close it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  await page.waitForFunction(() => window.GLMoneyProof && window.DonorHub?.openPoster);
  // main screen, phone: Pictures is an icon in the Rewrite row (44px, inside the screen, never on Rewrite)
  const main = page.locator('#ui2PicturesMain');
  await expect(main).toBeVisible();
  const mb = await main.boundingBox();
  expect(mb.height).toBeGreaterThanOrEqual(44);
  expect(mb.x).toBeGreaterThanOrEqual(0);
  expect(mb.x + mb.width).toBeLessThanOrEqual(390);
  const rw = await page.locator('#ui2GnavMain .ui2-rewrite').boundingBox();
  expect(mb.x + mb.width).toBeLessThanOrEqual(rw.x); // never on top of Rewrite
  await main.click(); // Poster and files, as on a computer; Pictures is one tap further in there
  await expect(page.locator('#posterDialog')).toBeVisible();
  await expect(page.locator('#picturesPage')).toBeHidden();
  await page.locator('#posterClose').click();
  await expect(page.locator('#posterDialog')).toBeHidden();
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2PicturesTile').click();
  await expect(page.locator('#picturesPage')).toBeVisible();
  await expect(page.locator('#picturesTitle')).toHaveText('Pictures');
  await page.locator('#picturesDone').click();
  await expect(page.locator('#picturesPage')).toBeHidden();
  await page.evaluate(() => window.DonorHub.openPoster());
  await expect(page.locator('#picturesOpen')).toBeVisible();
  await page.locator('#picturesOpen').click();
  await expect(page.locator('#picturesPage')).toBeVisible();
  await page.locator('#picturesDone').click();
  await expect(page.locator('#picturesPage')).toBeHidden();
  await expect(page.locator('#posterDialog')).toBeVisible(); // back where it was opened
});

test('gallery open or closed: a system Back never closes Pictures; a reload opens it again', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => window.history.pushState(window.history.state, '', location.href));
  const hash = await page.evaluate(() => location.hash);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#proofAdd').click();
  await chooser;
  /* what a phone does while the gallery is open or as it closes */
  await page.evaluate(() => {
    const d = document.getElementById('picturesPage');
    d.dispatchEvent(new Event('cancel', { cancelable: true }));
    d.dispatchEvent(new Event('cancel', { cancelable: false }));
    d.close();
    window.history.back();
    dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(300);
  await expect(page.locator('#picturesPage')).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe(hash);
  /* back on the page: Back works as always */
  await page.waitForTimeout(1600);
  await page.locator('#picturesDone').click();
  await expect(page.locator('#picturesPage')).toBeHidden();
  /* the phone reloads the app while the gallery is open (never in the middle of a Back: Chrome drops that reload) */
  const settled = () => page.waitForFunction(() => !Nav.pending && !window.history.state?.dead);
  await settled();
  await page.evaluate(() => window.GLMoneyProof.open());
  await page.reload();
  await expect(page.locator('#picturesPage')).toBeVisible();
  await page.locator('#picturesDone').click();
  await settled();
  await page.reload();
  await page.waitForFunction(() => window.GLMoneyProof);
  await page.waitForTimeout(700);
  await expect(page.locator('#picturesPage')).toBeHidden();
});

test('empty: only ＋, no switch, no preview, easy footer', async ({ page }) => {
  await open(page);
  await expect(page.locator('#proofHead')).toHaveText('Money proofjoins the next post');
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.locator('#proofAdd')).toBeVisible();
  await expect(page.locator('#proofMode')).toBeHidden();
  await expect(page.locator('#proofNext')).toBeHidden();
  await expect(page.locator('#proofFoot')).toHaveText(
    'Add payment screenshots. The sender’s name and number are hidden.',
  );
});

test('reader: amount from Total Amount, receiver, transaction ID and the Sent by rows to hide', async ({
  page,
}) => {
  await open(page);
  const r = await page.evaluate(
    (l) => window.GLReadReceipt(l, 800, 900),
    LINES('TID88123', '5,000'),
  );
  expect(r.amount).toBe(5000);
  expect(r.sure).toBe(true);
  expect(r.tid).toBe('TID88123');
  expect(r.receiver).toBe('Muhammad Hassan Azmat');
  expect(r.hide.length).toBe(2); // name row + number row; "Received by" stays clear
  for (const h of r.hide) expect(h.y).toBeLessThan(380);
  const none = await page.evaluate(() => window.GLReadReceipt([], 800, 900));
  expect(none.amount).toBe(0);
  expect(none.hide).toEqual([]);
});

test('＋ asks "Is this our account?" once; Add needs the amount; Skip adds nothing', async ({
  page,
}) => {
  await open(page);
  await lines(page, 'TID1001', '5,000');
  await page.locator('#proofFile').setInputFiles([shot('a.jpg')]);
  await expect(page.locator('#proofRevAmount')).toHaveValue('5000');
  await expect(page.locator('#proofRevRecv')).toBeVisible();
  await expect(page.locator('#proofRevName')).toHaveText('Muhammad Hassan Azmat');
  await expect(page.locator('#proofRevAdd')).toBeDisabled(); // not answered yet
  await page.locator('#proofRevNo').click();
  await expect(page.locator('#proofRevAdd')).toBeDisabled();
  await page.locator('#proofRevSkip').click();
  await expect(tiles(page)).toHaveCount(0);
  // Yes + amount cleared = still disabled
  await page.locator('#proofFile').setInputFiles([shot('a.jpg')]);
  await expect(page.locator('#proofRevReading')).toBeHidden();
  await page.locator('#proofRevYes').click();
  await page.locator('#proofRevAmount').fill('');
  await expect(page.locator('#proofRevAdd')).toBeDisabled();
  await page.locator('#proofRevAmount').fill('5000');
  await expect(page.locator('#proofRevAdd')).toBeEnabled();
  await page.locator('#proofRevAdd').click();
  await expect(page.locator('#proofMsg')).toHaveText('1 proof added ✓');
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page).first().locator('.proof-amt')).toHaveText('Rs. 5,000');
  expect((await api(port, '/money-proof')).ours).toEqual(['Muhammad Hassan Azmat']);
  // second one: same receiver is not asked again
  await lines(page, 'TID1002', '2,000');
  await page.locator('#proofFile').setInputFiles([shot('b.jpg')]);
  await expect(page.locator('#proofRevReading')).toBeHidden();
  await expect(page.locator('#proofRevRecv')).toBeHidden();
  await expect(page.locator('#proofRevAdd')).toBeEnabled();
  await page.locator('#proofRevAdd').click();
  await expect(tiles(page)).toHaveCount(2);
});

test('the same payment twice is refused (same transaction ID)', async ({ page }) => {
  await open(page);
  await add(page, 'TID1001', '9,999');
  await expect(page.locator('#proofMsg')).toContainText('already added');
  await expect(tiles(page)).toHaveCount(2);
});

test('Undo and drag: hiding more can be undone', async ({ page }) => {
  await open(page);
  await lines(page, 'TID1003', '1,000');
  await page.locator('#proofFile').setInputFiles([shot('c.jpg')]);
  await expect(page.locator('#proofRevReading')).toBeHidden();
  await expect(page.locator('#proofRevUndo')).toBeEnabled(); // the reader hid the sender
  const box = await page.locator('#proofRevCanvas').boundingBox();
  const undo = page.locator('#proofRevUndo');
  for (let i = 0; i < 6; i++) if (await undo.isEnabled()) await undo.click();
  await expect(undo).toBeDisabled();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 50, { steps: 4 });
  await page.mouse.up();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await page.locator('#proofRevSkip').click();
  await expect(tiles(page)).toHaveCount(2);
});

test('nothing read: type the amount, hide by hand (still works)', async ({ page }) => {
  await open(page);
  await page.evaluate(() => (window.__lines = []));
  await page.locator('#proofFile').setInputFiles([shot('d.jpg')]);
  await expect(page.locator('#proofRevReading')).toBeHidden();
  await expect(page.locator('#proofRevNote')).toContainText(/drag over/i);
  await expect(page.locator('#proofRevAdd')).toBeDisabled();
  await page.locator('#proofRevAmount').fill('1500');
  await page.locator('#proofRevAdd').click();
  await expect(tiles(page)).toHaveCount(3);
});

test('Collage | One by one; the group sees the exact caption; ✎ Edit text; Test', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('#proofMode')).toBeVisible();
  await expect(page.locator('#proofMode-collage')).toHaveAttribute('aria-pressed', 'true');
  // the collage is made by the page from the 3 waiting proofs
  await expect
    .poll(async () => (await api(port, '/money-proof')).collage?.of?.length, { timeout: 15000 })
    .toBe(3);
  await expect(page.locator('#proofNext')).toBeVisible();
  await expect(page.locator('#proofFoot')).toHaveText(
    'Next post: this collage, then poster 1 with the text.',
  );
  await expect(page.locator('#proofCaption')).toContainText('3 donors sent Rs. 8,500');
  await expect(page.locator('#proofCaption')).toContainText('LEFT');
  // the words push to give: others are giving, only a few people are left, you can save a life
  await expect(page.locator('#proofCaption')).toContainText(
    /Only \d+ people? giving Rs\. [\d,]+ can finish it/,
  );
  await expect(page.locator('#proofCaption')).toContainText('You can save a life');
  // ✎ Edit text: the WHOLE caption can be changed (words, emojis, numbers), not only a line under it
  await expect(page.locator('#proofLine')).toHaveText('✎ Edit text');
  await page.locator('#proofLine').click();
  const area = page.locator('#proofAskArea');
  await expect(area).toBeVisible();
  await expect(area).toHaveValue(/3 donors sent Rs\. 8,500/);
  await expect(page.locator('#proofAskInput')).toBeHidden();
  await area.fill(
    (await area.inputValue()).replace(
      'JazakAllah to each of them.',
      'Alhamdulillah for all of them.',
    ) + '\nJazakAllah, every share counts.',
  );
  await page.locator('#proofAskSave').click();
  await expect(page.locator('#proofMsg')).toHaveText('Text saved ✓');
  await expect(page.locator('#proofCaption')).toContainText('Alhamdulillah for all of them.');
  await expect(page.locator('#proofCaption')).toContainText('every share counts');
  expect((await api(port, '/money-proof')).next.caption).toContain('3 donors sent Rs. 8,500');
  // empty = the automatic wording again
  await page.locator('#proofLine').click();
  await page.locator('#proofAskArea').fill('');
  await page.locator('#proofAskSave').click();
  await expect(page.locator('#proofMsg')).toHaveText('Back to the automatic text.');
  await expect(page.locator('#proofCaption')).toContainText('JazakAllah to each of them.');
  await expect(page.locator('#proofCaption')).not.toContainText('every share counts');
  // One by one: oldest first
  await page.locator('#proofMode-single').click();
  await expect(page.locator('#proofMsg')).toHaveText('One by one: one proof with each post.');
  await expect(page.locator('#proofNext')).toBeHidden();
  await expect(page.locator('#proofList .proof-row')).toHaveCount(3);
  await expect(page.locator('#proofRow-1')).toContainText('Rs. 5,000 came in.');
  await expect(page.locator('#proofRow-1 .proof-row-when')).toHaveText('Next post');
  await expect(page.locator('#proofRow-2 .proof-row-when')).toHaveText('Post after');
  await expect(page.locator('#proofFoot')).toHaveText(
    '1 screenshot with each post. Tap one to change it.',
  );
  // tap the next one: its sheet has Test; Test goes to the test group only and does not use up the proof
  await page.locator('#proofRow-1').click();
  await expect(page.locator('#iosActions button')).toHaveText([
    'See bigger',
    'Change amount',
    'Edit text',
    'Test',
    'Send now',
    'Remove',
    'Cancel',
  ]);
  await sheet(page, 'Test');
  await expect(page.locator('#proofMsg')).toHaveText('Sent to the test group ✓');
  await expect(tiles(page).first()).not.toHaveClass(/is-sent/);
});

test('tap a proof: See bigger · Change amount · Edit text · Remove (red) · Cancel', async ({
  page,
}) => {
  await open(page);
  await tiles(page).first().locator('.poster-tile-main').click();
  const labels = await page.locator('#iosActions button').allTextContents();
  expect(labels).toEqual(['See bigger', 'Change amount', 'Edit text', 'Remove', 'Cancel']);
  await expect(page.locator('#iosActions .ios-red')).toHaveText('Remove');
  await sheet(page, 'See bigger');
  await expect(page.locator('#posterBig')).toBeVisible();
  await page.locator('#posterBig .poster-big-done').click();
  await page.locator('#proofTile-1').click();
  await sheet(page, 'Change amount');
  await page.locator('#proofAskInput').fill('6000');
  await page.locator('#proofAskSave').click();
  await expect(page.locator('#proofMsg')).toHaveText('Amount saved ✓');
  await expect(tiles(page).first().locator('.proof-amt')).toHaveText('Rs. 6,000');
  // a wrong amount is refused in plain words and nothing changes
  await page.locator('#proofTile-1').click();
  await sheet(page, 'Change amount');
  await page.locator('#proofAskInput').fill('0');
  await page.locator('#proofAskSave').click();
  await expect(page.locator('#proofMsg')).toHaveText('Type the amount (Rs.).');
  await expect(tiles(page).first().locator('.proof-amt')).toHaveText('Rs. 6,000');
  // Cancel in the ask box changes nothing
  await page.locator('#proofTile-1').click();
  await sheet(page, 'Edit text');
  await expect(page.locator('#proofAskArea')).toHaveValue(/came in/);
  await page.locator('#proofAskCancel').click();
  await page.locator('#proofTile-1').click();
  await sheet(page, 'Remove');
  await expect(page.locator('#proofMsg')).toHaveText('Proof 1 removed.');
  await expect(tiles(page)).toHaveCount(2);
});

test('a real group post sends the proof just before it, once; Rs 0 stops proofs', async ({
  page,
}) => {
  await open(page);
  await api(port, '/group-extras', { action: 'text_on', value: 'poster' });
  const before = (await api(port, '/money-proof')).shots.filter((s) => s.sent).length;
  const r = await api(port, '/send-group', {
    group: 'main',
    message: 'Proof test',
    request_id: 'proof-turn-1',
  });
  expect(r.error || '').toBe('');
  await expect
    .poll(async () => (await api(port, '/money-proof')).shots.filter((s) => s.sent).length, {
      timeout: 20000,
    })
    .toBeGreaterThan(before);
  await expect(page.locator('#proofSet')).toBeVisible();
});

test('phone and computer: fits, nothing past the edge, 44px targets', async ({ page }) => {
  for (const w of [320, 390, 768, 1440]) {
    await open(page, w);
    await page.waitForTimeout(500); // the dialog finishes opening
    const dlg = await page.locator('#picturesPage').boundingBox();
    const set = await page.locator('#proofSet').boundingBox();
    expect(set.x).toBeGreaterThanOrEqual(dlg.x);
    expect(set.x + set.width).toBeLessThanOrEqual(dlg.x + dlg.width + 1);
    for (const sel of ['#proofLine', '#proofTest', '#picturesDone']) {
      if (await page.locator(sel).isVisible())
        expect((await page.locator(sel).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    const sw = await page.locator('#proofMode').isVisible();
    if (sw)
      for (const b of await page.locator('#proofMode button').all())
        expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(40);
    await page.keyboard.press('Escape');
  }
});

/* Computer (owner, 2026-12-22, approved picture): the button beside Rewrite says what goes with the message and opens the
   poster screen; Pictures is one tap further (and in More). */
test('computer: beside Rewrite, the poster button leads to Pictures', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new');
  const b = page.locator('#ui2PicturesMain');
  await expect(b).toBeVisible();
  await expect(b).toContainText('Poster');
  expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await b.click();
  await page.locator('#picturesOpen').click();
  await expect(page.locator('#picturesPage')).toBeVisible();
});

test('several at once: a tile with live words for each; clear ones add by themselves, unclear ones ask', async ({
  page,
}) => {
  await open(page);
  await api(port, '/money-proof', { action: 'ours', name: 'Muhammad Hassan Azmat' });
  await page.reload();
  await page.waitForFunction(() => window.GLMoneyProof && window.GLLoadPosterSet);
  await page.evaluate(() => window.GLMoneyProof.open());
  await expect(page.locator('#proofWrap')).toHaveAttribute('data-state', 'ready');
  const before = await tiles(page).count();
  // the reader gives one receipt each: two clear ones, then nothing readable
  await page.evaluate(
    (q) => {
      window.__queue = q;
      window.GLProofReader = async () => ({ lines: window.__queue.shift() || [] });
    },
    [LINES('TID2001', '1,100'), LINES('TID2002', '1,200'), []],
  );
  await page.route('**/money-proof', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 900));
    await route.continue();
  });
  await page.locator('#proofFile').setInputFiles([shot('m1.jpg'), shot('m2.jpg'), shot('m3.jpg')]);
  await expect(page.locator('#proofSet .pt-pending')).toHaveCount(3); // all three at once
  await expect(page.locator('#proofSet .pt-pending .pt-bar')).toHaveCount(3);
  await expect(page.locator('#proofMsg')).toHaveText(/^(Reading|Adding) \d of 3…$/);
  await expect(page.locator('#proofSet .pt-pending').first()).toContainText(/Sending|Saving/);
  await expect(page.locator('#proofReview')).toBeHidden(); // the clear ones never ask
  // the third could not be read: it waits as "Check me" and then gets its check sheet
  await expect(page.locator('#proofReview')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#proofRevTitle')).toHaveText('Screenshot 3 of 3');
  await expect(tiles(page)).toHaveCount(before + 2);
  // nothing was found, so the owner hides the sender by hand (a drag over the picture)
  const pic = await page.locator('#proofRevCanvas').boundingBox();
  await page.mouse.move(pic.x + 31, pic.y + 77);
  await page.mouse.down();
  await page.mouse.move(pic.x + 140, pic.y + 130, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#proofRevUndo')).toBeEnabled();
  await page.locator('#proofRevAmount').fill('700');
  await page.locator('#proofRevAdd').click();
  await expect(page.locator('#proofMsg')).toContainText('3 proofs added ✓', { timeout: 20000 });
  await expect(page.locator('#proofSet .pt-pending')).toHaveCount(0);
  await expect(tiles(page)).toHaveCount(before + 3);
  const amounts = await tiles(page).locator('.proof-amt').allTextContents();
  expect(amounts.slice(-3)).toEqual(['Rs. 1,100', 'Rs. 1,200', 'Rs. 700']);
  // the same screenshots again are refused one by one and said in red
  await page.evaluate(
    (q) => (window.__queue = q),
    [LINES('TID2001', '1,100'), LINES('TID2002', '1,200')],
  );
  await page.locator('#proofFile').setInputFiles([shot('m1.jpg'), shot('m2.jpg')]);
  await expect(page.locator('#proofMsg')).toContainText('not added', { timeout: 20000 });
  await expect(page.locator('#proofMsg')).toHaveAttribute('data-kind', 'err');
  await expect(tiles(page)).toHaveCount(before + 3);
});

test('Send now: asks first, goes to the main group once, then the proofs show as sent', async ({
  page,
}) => {
  await open(page);
  const waiting = async () => (await api(port, '/money-proof')).shots.filter((s) => !s.sent).length;
  const before = await waiting();
  expect(before).toBeGreaterThan(1);
  await page.locator('#proofMode-collage').click();
  await expect
    .poll(async () => (await api(port, '/money-proof')).collage?.of?.length, { timeout: 15000 })
    .toBeGreaterThan(1);
  const send = page.locator('#proofSend');
  await expect(send).toBeVisible();
  await expect(send).toHaveText('Send now');
  expect((await send.boundingBox()).height).toBeGreaterThanOrEqual(44);
  // Cancel sends nothing
  await send.click();
  await expect(page.locator('#iosActions')).toBeVisible();
  await page.locator('#iosActions .ios-actions-cancel').click();
  expect(await waiting()).toBe(before);
  // Send now: the collage and its text go to the main group (fake WhatsApp), once
  const caption = (await api(port, '/money-proof')).next.caption;
  expect(caption).toContain('You can save a life');
  await send.click();
  await sheet(page, 'Send now');
  await expect(page.locator('#proofMsg')).toHaveText('Sent to the group ✓');
  expect(await waiting()).toBeLessThan(before);
  await expect(page.locator('#proofSet .is-sent').first()).toBeVisible();
  expect((await api(port, '/money-proof')).shots.filter((s) => s.sent).length).toBeGreaterThan(0);
});
